import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, rmSync, lstatSync, realpathSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import { renderTemplate } from './templates.mjs';

function resolveTarget(projectRoot, relPath) {
  if (typeof relPath !== 'string' || relPath.includes('..') || relPath.startsWith('/') || /^[a-zA-Z]:/.test(relPath)) {
    throw new Error('Invalid target relative path');
  }
  const rootReal = realpathSync(projectRoot);
  const full = resolve(rootReal, relPath);
  if (full !== rootReal && !full.startsWith(rootReal + sep)) {
    throw new Error('Target path escapes project root');
  }
  // Check existing intermediate components for symlinks
  const parts = relative(rootReal, full).split(sep).filter(Boolean);
  let cur = rootReal;
  for (const part of parts) {
    cur = join(cur, part);
    if (existsSync(cur)) {
      const st = lstatSync(cur);
      if (st.isSymbolicLink()) throw new Error('Symlink detected in target path');
    }
  }
  return full;
}

function writeAtomic(targetPath, content) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmp = targetPath + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, content, 'utf8');
  renameSync(tmp, targetPath);
}

function stagingRoot(dataDir, projectId, candidateId) {
  return join(dataDir, 'staging', id(projectId, 'projectId'), id(candidateId, 'candidateId'));
}

function journalFile(dataDir, projectId) {
  return join(dataDir, 'academy-journal', id(projectId, 'projectId'), 'journal.json');
}

function readJournal(dataDir, projectId) {
  const f = journalFile(dataDir, projectId);
  if (!existsSync(f)) return [];
  return JSON.parse(readFileSync(f, 'utf8'));
}

function appendJournal(dataDir, projectId, entry) {
  const f = journalFile(dataDir, projectId);
  const items = readJournal(dataDir, projectId);
  items.push(entry);
  writeAtomic(f, JSON.stringify(items, null, 2) + '\n');
  return entry;
}

export function findSimilarSpecialists(catalog, candidate) {
  const agents = Array.isArray(catalog?.agents) ? catalog.agents : Array.isArray(catalog) ? catalog : [];
  const tags = new Set([
    ...(candidate.competencies ?? []),
    ...(candidate.triggers ?? []),
    ...(candidate.tags ?? []),
    ...String(candidate.title ?? '').toLowerCase().split(/\W+/).filter(w => w.length > 2)
  ].map(x => String(x).toLowerCase()));
  const paths = new Set((candidate.paths ?? []).map(p => String(p).toLowerCase()));

  const matches = [];
  for (const a of agents) {
    const reasons = [];
    let score = 0;
    if (candidate.role && a.role === candidate.role) {
      score += 2;
      reasons.push('same role (' + a.role + ')');
    }
    const aTokens = new Set([
      ...(a.competencies ?? []),
      ...(a.triggers ?? []),
      ...String(a.title ?? '').toLowerCase().split(/\W+/).filter(w => w.length > 2),
      ...String(a.description ?? '').toLowerCase().split(/\W+/).filter(w => w.length > 3)
    ].map(x => String(x).toLowerCase()));

    const sharedTags = [...tags].filter(t => aTokens.has(t));
    if (sharedTags.length) {
      score += sharedTags.length * 2;
      reasons.push('overlapping terms: ' + sharedTags.slice(0, 5).join(', '));
    }

    const aPaths = (a.paths ?? []).map(p => String(p).toLowerCase());
    const sharedPaths = [...paths].filter(p => aPaths.some(ap => ap === p || p.startsWith(ap) || ap.startsWith(p)));
    if (sharedPaths.length) {
      score += sharedPaths.length * 4;
      reasons.push('overlapping paths: ' + sharedPaths.slice(0, 3).join(', '));
    }

    if (score >= 3) {
      matches.push({
        id: a.id,
        title: a.title,
        role: a.role,
        scope: a.scope,
        score,
        reasons,
        suggestion: 'Consider reusing or updating existing specialist instead of creating a duplicate.'
      });
    }
  }
  return matches.sort((a, b) => b.score - a.score);
}

function buildDiff(projectRoot, fileEntries, baseHashes = {}) {
  return fileEntries.map(f => {
    const target = resolveTarget(projectRoot, f.relativePath);
    const exists = existsSync(target);
    const currentContent = exists ? readFileSync(target, 'utf8') : null;
    const currentHash = currentContent !== null ? hash(currentContent) : null;
    const expectedBase = baseHashes[f.relativePath] ?? null;
    const conflict = expectedBase !== undefined && expectedBase !== currentHash && currentHash !== f.sha256;
    return {
      relativePath: f.relativePath,
      action: !exists ? 'create' : currentHash === f.sha256 ? 'unchanged' : 'modify',
      currentHash,
      stagedHash: f.sha256,
      conflict,
      preview: f.content.slice(0, 1200)
    };
  });
}

export function prepareCandidate(dataDir, projectId, projectRoot, spec, catalog = []) {
  const rendered = renderTemplate(spec);
  const baseDir = stagingRoot(dataDir, projectId, rendered.candidateId);
  mkdirSync(baseDir, { recursive: true });

  const existingVersions = readdirSync(baseDir)
    .map(n => n.match(/^v(\d+)$/)?.[1])
    .filter(Boolean)
    .map(Number);
  const version = spec.version ?? ((existingVersions.length ? Math.max(...existingVersions) : 0) + 1);
  const verDir = join(baseDir, 'v' + version);
  mkdirSync(verDir, { recursive: true });

  const baseHashes = {};
  for (const f of rendered.files) {
    const target = resolveTarget(projectRoot, f.relativePath);
    baseHashes[f.relativePath] = existsSync(target) ? hash(readFileSync(target, 'utf8')) : null;
    const stagedPath = join(verDir, 'files', f.relativePath);
    writeAtomic(stagedPath, f.content);
  }

  const packageHash = hash(JSON.stringify({
    candidateId: rendered.candidateId,
    version,
    role: rendered.role,
    targetKind: rendered.targetKind,
    files: rendered.files.map(f => ({ relativePath: f.relativePath, sha256: f.sha256 }))
  }));

  const similarSpecialists = findSimilarSpecialists(catalog, {
    ...spec,
    role: rendered.role,
    title: rendered.title
  });

  const manifest = {
    schemaVersion: 1,
    projectId,
    candidateId: rendered.candidateId,
    version,
    role: rendered.role,
    targetKind: rendered.targetKind,
    title: rendered.title,
    scope: rendered.scope,
    portableNote: rendered.portableNote,
    packageHash,
    baseHashes,
    files: rendered.files.map(({ content, ...meta }) => meta),
    similarSpecialists,
    createdAt: new Date().toISOString()
  };

  writeAtomic(join(verDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  const diff = buildDiff(projectRoot, rendered.files, baseHashes);
  return { manifest, diff };
}

function loadStaged(dataDir, projectId, candidateId, version) {
  const baseDir = stagingRoot(dataDir, projectId, candidateId);
  if (!existsSync(baseDir)) throw new Error('No staged package for candidate ' + candidateId);
  const versions = readdirSync(baseDir)
    .map(n => n.match(/^v(\d+)$/)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);
  if (!versions.length) throw new Error('No staged versions for candidate ' + candidateId);
  const targetVer = version ?? versions.at(-1);
  const verDir = join(baseDir, 'v' + targetVer);
  const manifestPath = join(verDir, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error('Staged version not found: v' + targetVer);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const files = manifest.files.map(meta => ({
    ...meta,
    content: readFileSync(join(verDir, 'files', meta.relativePath), 'utf8')
  }));
  const computedHash = hash(JSON.stringify({
    candidateId: manifest.candidateId,
    version: manifest.version,
    role: manifest.role,
    targetKind: manifest.targetKind,
    files: files.map(f => ({ relativePath: f.relativePath, sha256: hash(f.content) }))
  }));
  return { manifest, files, integrityOk: computedHash === manifest.packageHash, computedHash };
}

export function getCandidateDiff(dataDir, projectId, projectRoot, candidateId, version) {
  const { manifest, files, integrityOk, computedHash } = loadStaged(dataDir, projectId, candidateId, version);
  const diff = buildDiff(projectRoot, files, manifest.baseHashes);
  return { manifest, integrityOk, computedHash, diff };
}

export function installCandidate(dataDir, projectId, projectRoot, candidateId, opts = {}) {
  const { manifest, files, integrityOk } = loadStaged(dataDir, projectId, candidateId, opts.version);
  if (!integrityOk) throw new Error('Staged package integrity check failed; package tampered');
  if (opts.expectedHash && opts.expectedHash !== manifest.packageHash) {
    throw new Error('Approval hash mismatch; package changed after approval');
  }

  const diff = buildDiff(projectRoot, files, manifest.baseHashes);
  const conflicts = diff.filter(d => d.conflict);
  if (conflicts.length && !opts.overwriteConflicts) {
    throw new Error('Target modified externally since staging: ' + conflicts.map(c => c.relativePath).join(', '));
  }

  const operationId = 'op-' + randomUUID().slice(0, 12);
  const snapshotDir = join(dataDir, 'academy-journal', id(projectId, 'projectId'), 'snapshots', operationId);
  mkdirSync(snapshotDir, { recursive: true });

  const snapshotManifest = [];
  for (const f of files) {
    const target = resolveTarget(projectRoot, f.relativePath);
    const existed = existsSync(target);
    let priorHash = null;
    if (existed) {
      const priorContent = readFileSync(target);
      priorHash = hash(priorContent);
      const snapFile = join(snapshotDir, f.relativePath);
      mkdirSync(dirname(snapFile), { recursive: true });
      writeFileSync(snapFile, priorContent);
    }
    snapshotManifest.push({ relativePath: f.relativePath, existed, priorHash });
  }
  writeAtomic(join(snapshotDir, '_snapshot.json'), JSON.stringify(snapshotManifest, null, 2) + '\n');

  for (const f of files) {
    const target = resolveTarget(projectRoot, f.relativePath);
    writeAtomic(target, f.content);
  }

  return appendJournal(dataDir, projectId, {
    operationId,
    type: 'install',
    candidateId: manifest.candidateId,
    version: manifest.version,
    packageHash: manifest.packageHash,
    actor: opts.actor ?? 'local-user',
    files: files.map(f => ({ relativePath: f.relativePath, sha256: f.sha256 })),
    snapshotDir,
    at: new Date().toISOString()
  });
}

export function rollbackCandidate(dataDir, projectId, projectRoot, operationId, opts = {}) {
  const journal = readJournal(dataDir, projectId);
  const op = journal.find(x => x.operationId === operationId && x.type === 'install');
  if (!op) throw new Error('Unknown install operation: ' + operationId);
  if (journal.some(x => x.type === 'rollback' && x.targetOperationId === operationId)) {
    throw new Error('Operation already rolled back: ' + operationId);
  }

  const snapManifestPath = join(op.snapshotDir, '_snapshot.json');
  if (!existsSync(snapManifestPath)) throw new Error('Missing rollback snapshot for ' + operationId);
  const snapshotManifest = JSON.parse(readFileSync(snapManifestPath, 'utf8'));

  for (const item of snapshotManifest) {
    const target = resolveTarget(projectRoot, item.relativePath);
    if (item.existed) {
      const backupFile = join(op.snapshotDir, item.relativePath);
      const content = readFileSync(backupFile);
      mkdirSync(dirname(target), { recursive: true });
      const tmp = target + '.' + randomUUID() + '.tmp';
      writeFileSync(tmp, content);
      renameSync(tmp, target);
    } else if (existsSync(target)) {
      rmSync(target, { force: true });
    }
  }

  return appendJournal(dataDir, projectId, {
    operationId: 'rb-' + randomUUID().slice(0, 12),
    type: 'rollback',
    targetOperationId: operationId,
    candidateId: op.candidateId,
    version: op.version,
    reason: String(opts.reason ?? 'User requested rollback'),
    actor: opts.actor ?? 'local-user',
    at: new Date().toISOString()
  });
}

export function listAcademyJournal(dataDir, projectId) {
  return readJournal(dataDir, projectId);
}
