import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import { resolveSafeProjectPath, writeAtomicSafe } from '../safe-path.mjs';

function journalDir(dataDir, projectId) {
  return join(dataDir, 'foundation-journal', id(projectId, 'projectId'));
}

function journalFile(dataDir, projectId, operationId) {
  return join(journalDir(dataDir, projectId), `${id(operationId, 'operationId')}.json`);
}

function writeJsonAtomic(targetPath, data) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmp = `${targetPath}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, targetPath);
}

export function createFoundationJournal(dataDir, projectId, projectRoot, { plannedWrites, proposalVersion, proposalHash }) {
  id(projectId, 'projectId');
  const operationId = 'fop-' + randomUUID().slice(0, 12);
  const snapDir = join(journalDir(dataDir, projectId), 'snapshots', operationId);
  mkdirSync(snapDir, { recursive: true });

  const files = [];
  for (const w of plannedWrites) {
    const allowedPrefixes = w.relativePath === 'AGENTS.md' ? ['AGENTS.md'] : ['docs/magicarchive/', '.agents/'];
    const { fullPath, normalizedRel } = resolveSafeProjectPath(projectRoot, w.relativePath, {
      allowedPrefixes
    });
    const priorExisted = existsSync(fullPath);
    let priorHash = null;
    if (priorExisted) {
      const priorBytes = readFileSync(fullPath);
      priorHash = hash(priorBytes);
      const snapFile = join(snapDir, normalizedRel);
      mkdirSync(dirname(snapFile), { recursive: true });
      writeFileSync(snapFile, priorBytes);
    }
    files.push({
      relativePath: normalizedRel,
      priorExisted,
      priorHash,
      targetHash: w.content === null || w.deactivate ? null : hash(w.content),
      applied: false
    });
  }

  const record = {
    schemaVersion: 1,
    operationId,
    projectId,
    projectRoot,
    proposalVersion,
    proposalHash,
    status: 'in_progress',
    snapDir,
    files,
    plannedAcademyOps: [],
    academyOps: [],
    conflicts: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  writeJsonAtomic(journalFile(dataDir, projectId, operationId), record);
  return record;
}

export function markJournalFileApplied(dataDir, projectId, operationId, relativePath) {
  const f = journalFile(dataDir, projectId, operationId);
  const record = JSON.parse(readFileSync(f, 'utf8'));
  const entry = record.files.find(x => x.relativePath === relativePath);
  if (entry) entry.applied = true;
  record.updatedAt = new Date().toISOString();
  writeJsonAtomic(f, record);
  return record;
}

export function recordJournalPlannedAcademyOp(dataDir, projectId, operationId, spec) {
  const f = journalFile(dataDir, projectId, operationId);
  const record = JSON.parse(readFileSync(f, 'utf8'));
  if (!Array.isArray(record.plannedAcademyOps)) record.plannedAcademyOps = [];
  record.plannedAcademyOps.push({
    candidateId: spec.candidateId,
    version: spec.version,
    packageHash: spec.packageHash,
    targetKind: spec.targetKind ?? 'skill',
    at: new Date().toISOString()
  });
  record.updatedAt = new Date().toISOString();
  writeJsonAtomic(f, record);
  return record;
}

export function recordJournalAcademyOp(dataDir, projectId, operationId, academyOp) {
  const f = journalFile(dataDir, projectId, operationId);
  const record = JSON.parse(readFileSync(f, 'utf8'));
  record.academyOps.push({
    operationId: academyOp.operationId,
    candidateId: academyOp.candidateId,
    version: academyOp.version,
    at: new Date().toISOString()
  });
  record.updatedAt = new Date().toISOString();
  writeJsonAtomic(f, record);
  return record;
}

export function finalizeFoundationJournal(dataDir, projectId, operationId, status, extra = {}) {
  const f = journalFile(dataDir, projectId, operationId);
  const record = JSON.parse(readFileSync(f, 'utf8'));
  record.status = status;
  Object.assign(record, extra);
  record.updatedAt = new Date().toISOString();
  writeJsonAtomic(f, record);
  return record;
}

export function listPendingFoundationJournals(dataDir, projectId) {
  const dir = journalDir(dataDir, projectId);
  if (!existsSync(dir)) return [];
  const pending = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json') || !name.startsWith('fop-')) continue;
    try {
      const record = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (record.status === 'in_progress') {
        pending.push(record);
      }
    } catch {
      // ignore malformed non-journal files
    }
  }
  return pending.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

export function rollbackFoundationJournal(dataDir, projectId, projectRoot, operationId, opts = {}) {
  const f = journalFile(dataDir, projectId, operationId);
  const record = JSON.parse(readFileSync(f, 'utf8'));
  const conflicts = [];
  const revertedFiles = [];
  const revertedAcademyOps = [];

  const seenAcadOps = new Set();
  const combinedAcadOps = [];
  for (const op of [...(record.academyOps ?? []), ...(typeof opts.findOrphanAcademyOps === 'function' ? opts.findOrphanAcademyOps(record) : [])]) {
    if (!op?.operationId || seenAcadOps.has(op.operationId)) continue;
    seenAcadOps.add(op.operationId);
    combinedAcadOps.push(op);
  }

  for (const aop of combinedAcadOps.reverse()) {
    try {
      if (typeof opts.rollbackAcademyOp === 'function') {
        opts.rollbackAcademyOp(aop.operationId);
        revertedAcademyOps.push(aop.operationId);
      }
    } catch (err) {
      conflicts.push({
        kind: 'academy_rollback_failed',
        operationId: aop.operationId,
        candidateId: aop.candidateId,
        reason: err.message
      });
    }
  }

  // Evaluate every planned file by base/target content hash to close the write-to-mark crash window
  for (const entry of [...(record.files ?? [])].reverse()) {
    try {
      const allowedPrefixes = entry.relativePath === 'AGENTS.md' ? ['AGENTS.md'] : ['docs/magicarchive/', '.agents/'];
      const { fullPath } = resolveSafeProjectPath(projectRoot, entry.relativePath, {
        allowedPrefixes
      });
      const currentHash = existsSync(fullPath) ? hash(readFileSync(fullPath)) : null;

      // Matches original state before materialization (missing or unchanged original) -> no revert needed
      if (currentHash === entry.priorHash && opts.force !== true) {
        continue;
      }

      // Neither original nor planned destination -> preserve external customization and report incomplete rollback
      if (currentHash !== entry.targetHash && opts.force !== true) {
        conflicts.push({
          kind: 'file_modified_externally',
          relativePath: entry.relativePath,
          priorHash: entry.priorHash ?? null,
          expectedHash: entry.targetHash,
          currentHash
        });
        continue;
      }

      if (entry.priorExisted) {
        const snapFile = join(record.snapDir, entry.relativePath);
        if (!existsSync(snapFile)) {
          conflicts.push({
            kind: 'missing_snapshot',
            relativePath: entry.relativePath
          });
          continue;
        }
        const priorBytes = readFileSync(snapFile);
        writeAtomicSafe(projectRoot, entry.relativePath, priorBytes, {
          allowedPrefixes
        });
      } else if (existsSync(fullPath)) {
        rmSync(fullPath, { force: true });
      }
      revertedFiles.push(entry.relativePath);
    } catch (err) {
      conflicts.push({
        kind: 'file_rollback_blocked',
        relativePath: entry.relativePath,
        reason: err.message
      });
    }
  }

  const completed = conflicts.length === 0;
  const finalStatus = completed ? 'rolled_back' : 'rollback_incomplete';
  finalizeFoundationJournal(dataDir, projectId, operationId, finalStatus, {
    conflicts,
    revertedFiles,
    revertedAcademyOps,
    rolledBackAt: new Date().toISOString()
  });
  return {
    operationId,
    completed,
    status: finalStatus,
    revertedFiles,
    revertedAcademyOps,
    conflicts
  };
}
