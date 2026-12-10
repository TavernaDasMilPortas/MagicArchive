import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
  // Documented Antigravity frontmatter. Core metadata remains in the
  // adjacent manifest, not undocumented host keys.
  const host=hostSyntaxVersion!=='local_definition_v1';
  const frontmatter=host?[
    '---',
    'name: '+JSON.stringify(definition.id),
    'description: '+JSON.stringify('MagicArchive specialist '+definition.id+' for '+(definition.ownershipPaths.join(', ')||'scoped consultation')),
    'tools: '+JSON.stringify(toolScope),
    'mainAgent: true',
    'subagent: true',
    'model: inherit',
    'commandExecutionPolicy: off',
    '---'
  ]:[
    '---',
    `id: ${definition.id}`,
    `version: ${JSON.stringify(definition.version)}`,
    `role: ${definition.role}`,
    `hostSyntax: ${JSON.stringify(hostSyntaxVersion??'local_definition_v1')}`,
    `tools: ${JSON.stringify(toolScope)}`,
    '---'
  ];
  const lines = [
    ...frontmatter,

    '',
    `# Custom Agent — ${definition.id}`,
    '',
    `- **Versão:** \`${definition.version}\``,
    `- **OwnershipScope:** ${definition.ownershipPaths.map(p => `\`${p}\``).join(', ') || '(somente consulta)'}`,
    `- **Escopo de ferramentas:** ${toolScope.map(t => `\`${t}\``).join(', ') || '(read-only)'}`,
    '',
    '## Instruções e limites',
    '- Trabalhe somente no escopo autorizado pelo Core. Não altere arquivos nem execute comandos nesta projeção de consulta.',
    '- Evidências e resultados devem voltar ao Arquimago; não declare aprovação, identidade independente ou execução verificada.',
    ...(definition.competencies??[]).map(x=>'- Competência: '+JSON.stringify(x)),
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
  documentedCandidate = false,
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
  const candidate=projectToHostAgentsDir&&documentedCandidate===true&&hostContract?.syntaxVersion==='antigravity-documented-v1';
  if (projectToHostAgentsDir && !hostVerified && !candidate) {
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

  // Legacy Core read-only tool aliases are metadata only; host tools are
  // restricted to the documented read_file mapping below.
  if(projectToHostAgentsDir&&(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(def.id)||cleanTools.some(x=>!['read_file','list_directory','grep_search','find_by_name','analyze_impact','buscar_conhecimento','build_context_pack'].includes(x))))fail('INVALID_INPUT','Native projection requires a bounded agent name and reviewed read-only tools');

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
    toolScope: projectToHostAgentsDir?cleanTools.filter(x=>x==='read_file'):cleanTools,
    ownershipPaths: def.ownershipPaths,
    portableRefs: cleanRefs,
    hostProjection: projectToHostAgentsDir
      ? { surface: '.agents/agents', syntaxVersion: hostContract.syntaxVersion, verified: hostVerified, documentedCandidate:candidate }
      : { surface: 'docs/magicarchive/agents', syntaxVersion: 'local_definition_v1', verified: false }
  };
  const manifestHash = digest(manifestPayload);
  const manifestJson = JSON.stringify({ ...manifestPayload, manifestHash }, null, 2) + '\n';
  const mdContent = renderCustomAgentMarkdown({
    definition: def,
    toolScope: projectToHostAgentsDir?cleanTools.filter(x=>x==='read_file'):cleanTools,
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
  preserveCustomizations = true,
  operationId = null
} = {}) {
  if (confirm !== true) fail('LOCAL_CONFIRMATION_REQUIRED', 'Custom Agent materialization requires explicit local confirmation');
  if (!root || !dataDir || !preview) fail('INVALID_INPUT', 'root, dataDir and preview required');
  id(projectId, 'projectId');
  if (!preview.ready) fail(preview.blockedReason ?? 'HOST_CONTRACT_UNVERIFIED', preview.message ?? 'Preview is blocked', 422);
  if (preview.previewHash !== expectedPreviewHash) fail('REVISION_CONFLICT', 'Materialization preview hash mismatch', 409, true);

  const {previewHash,files,...meta}=preview;
  if(!Array.isArray(files)||files.length!==2||digest({...meta,files:files.map(({content,...f})=>f)})!==previewHash)fail('INTEGRITY_FAILED','Materialization preview altered',422);
  const definitionId=id(preview.definitionId,'definitionId');
  const surface=preview.hostProjectionSurface;
  if(!['docs/magicarchive/agents','.agents/agents'].includes(surface))fail('INTEGRITY_FAILED','Unexpected projection surface',422);
  const exact=[surface+'/'+definitionId+'.md',surface+'/'+definitionId+(surface==='.agents/agents'?'.manifest.json':'.json')];
  if(new Set(files.map(f=>f.path)).size!==2||files.some(f=>!exact.includes(f.path)||typeof f.content!=='string'||sha256(f.content)!==f.nextHash||!['create','update','unchanged'].includes(f.action)))fail('INTEGRITY_FAILED','Materialization artifact bytes or paths altered',422);
  const allowedPrefixes = ['docs/magicarchive/agents/', '.agents/agents/'];
  const rollbackRecords = [];
  const existing=operationId?readJournal(dataDir,projectId).find(x=>x.materializationId===id(operationId,'operationId')):null;
  if(existing){if(existing.previewHash!==preview.previewHash)fail('REVISION_CONFLICT','Materialization operation changed',409);if(existing.state==='materialized')return existing;fail('RECOVERY_REQUIRED','Prior materialization requires explicit recovery',409);}

  for (const f of preview.files) {
    const { fullPath } = resolveSafeProjectPath(root, f.path, { allowedPrefixes });
    const currentContent = existsSync(fullPath) ? readFileSync(fullPath, 'utf8') : null;
    const liveHash = currentContent !== null ? sha256(currentContent) : null;
    if(expectedBaseHashes&&Object.hasOwn(expectedBaseHashes,f.path)&&expectedBaseHashes[f.path]!==f.baseHash)fail('CAS_CONFLICT','Explicit base differs from preview',409);
    const expectedBase=f.baseHash;
    if (liveHash !== expectedBase) {
      fail('CAS_CONFLICT', `File changed on disk since preview: ${f.path}`, 409, true);
    }
    if (preserveCustomizations && f.customizationConflict) {
      fail('CUSTOMIZATION_CONFLICT', `Human customization detected in ${f.path}; pass preserveCustomizations=false to overwrite`, 409);
    }
    rollbackRecords.push({ path: f.path, priorContent: currentContent, priorHash: liveHash, nextHash: f.nextHash });
  }

  const entry = {
    materializationId: operationId??`mat-${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    previewHash:preview.previewHash,
    rootFingerprint:digest(realpathSync.native(root)),
    projectId,
    definitionId: preview.definitionId,
    version: preview.version,
    manifestHash: preview.manifestHash,
    hostProjectionSurface: preview.hostProjectionSurface,
    hostDiscoveryStatus: 'materialized_only',
    state: 'materialization_intent',
    files: rollbackRecords,
    materializedAt: new Date().toISOString()
  };
  const items = readJournal(dataDir, projectId);
  items.push(entry);
  const journal=journalPath(dataDir,projectId);
  writeJsonAtomic(journal,items);
  try{
    for (const f of preview.files) {
      const {fullPath}=resolveSafeProjectPath(root,f.path,{allowedPrefixes});
      const live=existsSync(fullPath)?sha256(readFileSync(fullPath,'utf8')):null;
      if(live!==f.baseHash)fail('CAS_CONFLICT','Artifact changed during materialization',409);
      if(f.action!=='unchanged')writeAtomicSafe(root,f.path,f.content,{allowedPrefixes});
    }
    entry.state='materialized';
    writeJsonAtomic(journal,items);
    return entry;
  }catch(e){
    // Never replay an ambiguous write. Recovery may inspect current bytes and
    // restore only files still matching either exact side of the intent.
    entry.state='recovery_required';
    try{writeJsonAtomic(journal,items)}catch{}
    throw e;
  }
}

export function listAgentMaterializations({dataDir,projectId}){
 return readJournal(dataDir,projectId).map(e=>({...e,files:e.files.map(({priorContent,...f})=>f)}));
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
  if(entry.rootFingerprint&&entry.rootFingerprint!==digest(realpathSync.native(root)))fail('SCOPE_DENIED','Projection belongs to a different workspace root',403);
  if (entry.state === 'rolled_back') return entry;
  if(items.slice(idx+1).some(x=>x.definitionId===entry.definitionId&&x.hostProjectionSurface===entry.hostProjectionSurface&&x.state!=='rolled_back'))fail('REVISION_CONFLICT','Reconcile the latest projection first',409);

  const allowedPrefixes = ['docs/magicarchive/agents/', '.agents/agents/'];
  const expected=[entry.hostProjectionSurface+'/'+entry.definitionId+'.md',entry.hostProjectionSurface+'/'+entry.definitionId+(entry.hostProjectionSurface==='.agents/agents'?'.manifest.json':'.json')];
  if(!['docs/magicarchive/agents','.agents/agents'].includes(entry.hostProjectionSurface)||!Array.isArray(entry.files)||entry.files.length!==2||new Set(entry.files.map(f=>f.path)).size!==2||entry.files.some(f=>!expected.includes(f.path)||(f.priorContent===null?f.priorHash!==null:typeof f.priorContent!=='string'||sha256(f.priorContent)!==f.priorHash)))fail('INTEGRITY_FAILED','Invalid rollback journal artifact',422);
  for (const f of entry.files) {
    const { fullPath } = resolveSafeProjectPath(root, f.path, { allowedPrefixes });
    const liveHash = existsSync(fullPath) ? sha256(readFileSync(fullPath, 'utf8')) : null;
    if (liveHash !== f.nextHash && !(['materialization_intent','recovery_required','rollback_intent'].includes(entry.state)&&liveHash===f.priorHash)) {
      fail('CUSTOMIZATION_CONFLICT', `Cannot roll back ${f.path}: file modified externally since materialization`, 409);
    }
  }

  entry.state='rollback_intent';
  writeJsonAtomic(journalPath(dataDir,projectId),items);
  for (const f of entry.files) {
    const { fullPath } = resolveSafeProjectPath(root, f.path, { allowedPrefixes });
    const live=existsSync(fullPath)?sha256(readFileSync(fullPath,'utf8')):null;
    if(live===f.priorHash)continue;
    if(live!==f.nextHash)fail('CUSTOMIZATION_CONFLICT','Artifact changed during rollback',409);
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
