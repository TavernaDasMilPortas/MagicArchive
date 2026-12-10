import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { id } from '../domain/index.mjs';
import { digest, fail } from '../domain/commands.mjs';
import { buildAgentDefinition } from '../domain/mages.mjs';
import { resolveSafeProjectPath, writeAtomicSafe } from '../project-kit/safe-path.mjs';

const sha256 = v => createHash('sha256').update(v, 'utf8').digest('hex');

function writeJsonAtomic(targetPath, data) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmp = `${targetPath}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, targetPath);
}

function journalPath(dataDir, projectId) {
  return join(dataDir, 'agent-materializer', id(projectId, 'projectId'), 'journal.json');
}

function readJournal(dataDir, projectId) {
  const f = journalPath(dataDir, projectId);
  if (!existsSync(f)) return [];
  return JSON.parse(readFileSync(f, 'utf8'));
}

function validatePortableRefs(refs = []) {
  const out = [];
  for (const r of refs) {
    if (typeof r !== 'string' || !r.trim() || isAbsolute(r) || /^[A-Za-z]:/.test(r) || r.includes('..')) {
      fail('INVALID_INPUT', `Portable reference must be a safe project-relative ref or ID, got: ${String(r)}`);
    }
    out.push(r.trim());
  }
  return [...new Set(out)].sort();
}

function renderCustomAgentMarkdown({ definition, toolScope, portableRefs, hostSyntaxVersion }) {
  const lines = [
    '---',
    `id: ${definition.id}`,
    `version: ${JSON.stringify(definition.version)}`,
    `role: ${definition.role}`,
    `hostSyntax: ${JSON.stringify(hostSyntaxVersion ?? 'local_definition_v1')}`,
    `tools: ${JSON.stringify(toolScope)}`,
    '---',
    '',
    `# Custom Agent — ${definition.id}`,
    '',
    `- **Versão:** \`${definition.version}\``,
    `- **OwnershipScope:** ${definition.ownershipPaths.map(p => `\`${p}\``).join(', ') || '(somente consulta)'}`,
    `- **Escopo de ferramentas:** ${toolScope.map(t => `\`${t}\``).join(', ') || '(read-only)'}`,
    '',
    '## Referências Portáteis',
    ...(portableRefs.length ? portableRefs.map(r => `- \`${r}\``) : ['- (nenhuma referência adicional)']),
    ''
  ];
  return lines.join('\n');
}

export function previewAgentMaterialization({
  root,
  definition: rawDef,
  toolScope = ['read_file', 'buscar_conhecimento'],
  portableRefs = [],
  hostContract = null,
  projectToHostAgentsDir = false,
  lastKnownHashes = {}
} = {}) {
  if (!root) fail('INVALID_INPUT', 'Project root required');
  const def = rawDef?.definitionHash ? rawDef : buildAgentDefinition(rawDef);
  if (def.artifactKind === 'skill_only') {
    fail('SKILL_ONLY_NOT_AGENT', `Entity "${def.id}" is skill_only and cannot be materialized as a Custom Agent`, 422);
  }
  const cleanTools = [...new Set((Array.isArray(toolScope) ? toolScope : []).map(String).filter(Boolean))].sort();
  const cleanRefs = validatePortableRefs(portableRefs);

  const hostVerified = Boolean(hostContract?.customAgentsVerified === true && typeof hostContract?.syntaxVersion === 'string' && hostContract.syntaxVersion.trim());
  if (projectToHostAgentsDir && !hostVerified) {
    const blockedPreview = {
      ready: false,
      blockedReason: 'HOST_CONTRACT_UNVERIFIED',
      message: 'Cannot write .agents/agents without a verified host Custom Agent syntax contract.',
      definitionId: def.id,
      version: def.version,
      hostDiscoveryStatus: hostContract ? 'unavailable' : 'not_tested',
      fallbackTargets: [`docs/magicarchive/agents/${def.id}.json`, `docs/magicarchive/agents/${def.id}.md`],
      files: []
    };
    return { ...blockedPreview, previewHash: digest(blockedPreview) };
  }

  const targetMdPath = projectToHostAgentsDir
    ? `.agents/agents/${def.id}.md`
    : `docs/magicarchive/agents/${def.id}.md`;
  const targetManifestPath = projectToHostAgentsDir
    ? `.agents/agents/${def.id}.manifest.json`
    : `docs/magicarchive/agents/${def.id}.json`;

  const manifestPayload = {
    schemaVersion: 1,
    definitionId: def.id,
    version: def.version,
    role: def.role,
    artifactKind: def.artifactKind,
    toolScope: cleanTools,
    ownershipPaths: def.ownershipPaths,
    portableRefs: cleanRefs,
    hostProjection: projectToHostAgentsDir
      ? { surface: '.agents/agents', syntaxVersion: hostContract.syntaxVersion, verified: true }
      : { surface: 'docs/magicarchive/agents', syntaxVersion: 'local_definition_v1', verified: false }
  };
  const manifestHash = digest(manifestPayload);
  const manifestJson = JSON.stringify({ ...manifestPayload, manifestHash }, null, 2) + '\n';
  const mdContent = renderCustomAgentMarkdown({
    definition: def,
    toolScope: cleanTools,
    portableRefs: cleanRefs,
    hostSyntaxVersion: manifestPayload.hostProjection.syntaxVersion
  });

  const planned = [
    { path: targetManifestPath, content: manifestJson },
    { path: targetMdPath, content: mdContent }
  ];

  const files = planned.map(item => {
    const { fullPath } = resolveSafeProjectPath(root, item.path, { allowedPrefixes: ['docs/magicarchive/agents/', '.agents/agents/'] });
    const exists = existsSync(fullPath);
    const currentContent = exists ? readFileSync(fullPath, 'utf8') : null;
    const baseHash = currentContent !== null ? sha256(currentContent) : null;
    const nextHash = sha256(item.content);
    const priorKnown = lastKnownHashes[item.path] ?? null;
    const customizationConflict = Boolean(exists && priorKnown && baseHash !== priorKnown) || Boolean(exists && !priorKnown && baseHash !== nextHash);
    return {
      path: item.path,
      action: !exists ? 'create' : baseHash === nextHash ? 'unchanged' : 'update',
      baseHash,
      nextHash,
      customizationConflict,
      content: item.content
    };
  });

  const body = {
    ready: true,
    blockedReason: null,
    definitionId: def.id,
    version: def.version,
    manifestHash,
    hostProjectionSurface: manifestPayload.hostProjection.surface,
    hostDiscoveryStatus: 'not_tested',
    files: files.map(({ content: _c, ...meta }) => meta)
  };
  return {
    ...body,
    files,
    previewHash: digest(body)
  };
}

export function applyAgentMaterialization({
  root,
  dataDir,
  projectId,
  preview,
  expectedPreviewHash,
  expectedBaseHashes = null,
  confirm = false,
  preserveCustomizations = true
} = {}) {
  if (confirm !== true) fail('LOCAL_CONFIRMATION_REQUIRED', 'Custom Agent materialization requires explicit local confirmation');
  if (!root || !dataDir || !preview) fail('INVALID_INPUT', 'root, dataDir and preview required');
  id(projectId, 'projectId');
  if (!preview.ready) fail(preview.blockedReason ?? 'HOST_CONTRACT_UNVERIFIED', preview.message ?? 'Preview is blocked', 422);
  if (preview.previewHash !== expectedPreviewHash) fail('REVISION_CONFLICT', 'Materialization preview hash mismatch', 409, true);

  const allowedPrefixes = ['docs/magicarchive/agents/', '.agents/agents/'];
  const rollbackRecords = [];

  for (const f of preview.files) {
    const { fullPath } = resolveSafeProjectPath(root, f.path, { allowedPrefixes });
    const currentContent = existsSync(fullPath) ? readFileSync(fullPath, 'utf8') : null;
    const liveHash = currentContent !== null ? sha256(currentContent) : null;
    const expectedBase = expectedBaseHashes && Object.hasOwn(expectedBaseHashes, f.path)
      ? expectedBaseHashes[f.path]
      : f.baseHash;
    if (liveHash !== expectedBase) {
      fail('CAS_CONFLICT', `File changed on disk since preview: ${f.path}`, 409, true);
    }
    if (preserveCustomizations && f.customizationConflict) {
      fail('CUSTOMIZATION_CONFLICT', `Human customization detected in ${f.path}; pass preserveCustomizations=false to overwrite`, 409);
    }
    rollbackRecords.push({ path: f.path, priorContent: currentContent, priorHash: liveHash, nextHash: f.nextHash });
  }

  for (const f of preview.files) {
    if (f.action === 'unchanged') continue;
    writeAtomicSafe(root, f.path, f.content, { allowedPrefixes });
  }

  const entry = {
    materializationId: `mat-${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    projectId,
    definitionId: preview.definitionId,
    version: preview.version,
    manifestHash: preview.manifestHash,
    hostProjectionSurface: preview.hostProjectionSurface,
    hostDiscoveryStatus: 'materialized_only',
    state: 'materialized',
    files: rollbackRecords,
    materializedAt: new Date().toISOString()
  };
  const items = readJournal(dataDir, projectId);
  items.push(entry);
  writeJsonAtomic(journalPath(dataDir, projectId), items);
  return entry;
}

export function rollbackAgentMaterialization({
  root,
  dataDir,
  projectId,
  materializationId,
  confirm = false
} = {}) {
  if (confirm !== true) fail('LOCAL_CONFIRMATION_REQUIRED', 'Rollback requires explicit local confirmation');
  id(projectId, 'projectId');
  const items = readJournal(dataDir, projectId);
  const idx = items.findIndex(x => x.materializationId === materializationId);
  if (idx < 0) fail('NOT_FOUND', 'Agent materialization record not found', 404);
  const entry = items[idx];
  if (entry.state === 'rolled_back') return entry;

  const allowedPrefixes = ['docs/magicarchive/agents/', '.agents/agents/'];
  for (const f of entry.files) {
    const { fullPath } = resolveSafeProjectPath(root, f.path, { allowedPrefixes });
    const liveHash = existsSync(fullPath) ? sha256(readFileSync(fullPath, 'utf8')) : null;
    if (liveHash !== f.nextHash) {
      fail('CUSTOMIZATION_CONFLICT', `Cannot roll back ${f.path}: file modified externally since materialization`, 409);
    }
  }

  for (const f of entry.files) {
    const { fullPath } = resolveSafeProjectPath(root, f.path, { allowedPrefixes });
    if (f.priorContent === null) {
      if (existsSync(fullPath)) rmSync(fullPath, { force: true });
    } else {
      writeAtomicSafe(root, f.path, f.priorContent, { allowedPrefixes });
    }
  }

  const updated = { ...entry, state: 'rolled_back', rolledBackAt: new Date().toISOString() };
  items[idx] = updated;
  writeJsonAtomic(journalPath(dataDir, projectId), items);
  return updated;
}
