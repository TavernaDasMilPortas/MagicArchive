import { ensureV6SchemaGroup } from '../../apps/local-service/migration-v41.mjs';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fail } from '../domain/commands.mjs';
import { id } from '../domain/index.mjs';
import { normalizeSafeRelPath, resolveSafeProjectPath } from '../project-kit/safe-path.mjs';
import { expandCompoundAssetPaths } from '../project-kit/delegation/index.mjs';

export const UNITY_SERIALIZED_EXTS = Object.freeze([
  '.unity',
  '.prefab',
  '.asset',
  '.mat',
  '.controller',
  '.anim',
  '.asmdef',
  '.asmref',
  '.cs',
  '.shader'
]);

export function ensureUnityCoordinationTables(db) {
  ensureV6SchemaGroup(db, 'unityCoordination');
}

function pathsConflict(a, b) {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  return la === lb || la.startsWith(lb + '/') || lb.startsWith(la + '/');
}

export function createUnityCoordinationGuard({ db, projectRoot, now = () => Date.now(), nowIso = () => new Date().toISOString() } = {}) {
  if (!db) throw new Error('SQLite db required');
  if (!projectRoot) throw new Error('projectRoot required');
  ensureUnityCoordinationTables(db);

  function purgeExpired(projectId, ts) {
    db.prepare('DELETE FROM unity_asset_locks WHERE project_id=? AND expires_at <= ?').run(projectId, ts);
  }

  function acquireUnityWriteLock({
    projectId,
    missionId,
    runId,
    specialistId,
    assetPath,
    ttlMs = 300_000,
    editorState = null
  } = {}) {
    const p = id(projectId, 'projectId');
    const m = id(missionId, 'missionId');
    const r = id(runId, 'runId');
    const s = id(specialistId, 'specialistId');

    if (editorState?.isPlaying === true) {
      fail('UNITY_EDITOR_PLAYMODE_ACTIVE', 'Cannot acquire Unity write lock while Editor is in PlayMode', 409);
    }
    if (editorState?.isCompiling === true || editorState?.isDomainReloading === true) {
      fail('UNITY_EDITOR_BUSY', 'Cannot acquire Unity write lock during compilation or domain reload', 409);
    }

    const norm = normalizeSafeRelPath(assetPath);
    resolveSafeProjectPath(projectRoot, norm, { allowedPrefixes: ['Assets', 'Packages', 'ProjectSettings'], allowMissingLeaf: true });

    const expanded = expandCompoundAssetPaths(norm.toLowerCase());
    const pairedMeta = expanded.find(x => x.endsWith('.meta')) ?? null;
    const ts = now();
    const boundedTtl = Math.min(3600_000, Math.max(5_000, Number(ttlMs) || 300_000));

    db.exec('BEGIN IMMEDIATE');
    try {
      purgeExpired(p, ts);
      const active = db.prepare('SELECT * FROM unity_asset_locks WHERE project_id=?').all(p);
      for (const existing of active) {
        if (existing.owner_run_id === r && existing.owner_specialist === s) continue;
        const existingScopes = [existing.normalized_path, existing.paired_meta_path].filter(Boolean);
        for (const reqPath of expanded) {
          if (existingScopes.some(ex => pathsConflict(reqPath, ex))) {
            fail(
              'UNITY_WRITE_CONFLICT',
              `Unity asset/meta lock held by run=${existing.owner_run_id} (${existing.owner_specialist}) on ${existing.normalized_path}`,
              409
            );
          }
        }
      }

      db.prepare(`
        INSERT INTO unity_asset_locks(
          project_id, normalized_path, paired_meta_path, owner_run_id, owner_specialist,
          mission_id, lock_mode, acquired_at, expires_at
        ) VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(project_id, normalized_path) DO UPDATE SET
          paired_meta_path = excluded.paired_meta_path,
          owner_run_id = excluded.owner_run_id,
          owner_specialist = excluded.owner_specialist,
          mission_id = excluded.mission_id,
          acquired_at = excluded.acquired_at,
          expires_at = excluded.expires_at
      `).run(p, norm.toLowerCase(), pairedMeta, r, s, m, 'single_writer', nowIso(), ts + boundedTtl);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      locked: true,
      projectId: p,
      normalizedPath: norm.toLowerCase(),
      pairedMetaPath: pairedMeta,
      ownerRunId: r,
      ownerSpecialist: s,
      expiresAt: ts + boundedTtl
    };
  }

  function releaseUnityWriteLock({ projectId, assetPath, runId } = {}) {
    const p = id(projectId, 'projectId');
    const r = id(runId, 'runId');
    const norm = normalizeSafeRelPath(assetPath).toLowerCase();
    const res = db.prepare('DELETE FROM unity_asset_locks WHERE project_id=? AND normalized_path=? AND owner_run_id=?').run(p, norm, r);
    return { released: res.changes > 0, normalizedPath: norm };
  }

  function listActiveLocks(projectId) {
    const p = id(projectId, 'projectId');
    purgeExpired(p, now());
    return db.prepare('SELECT * FROM unity_asset_locks WHERE project_id=? ORDER BY normalized_path').all(p);
  }

  return {
    acquireUnityWriteLock,
    releaseUnityWriteLock,
    listActiveLocks
  };
}

/**
 * Bounded static pairing audit checking orphan .meta files, missing .meta siblings, and duplicate GUIDs.
 */
export function auditUnityMetaPairing(projectRoot, { maxFiles = 4000, requireAllAssets = false } = {}) {
  const root = realpathSync(projectRoot);
  const assetsRoot = resolveSafeProjectPath(root, 'Assets', { allowedPrefixes: ['Assets'], allowMissingLeaf: true }).fullPath;
  if (!existsSync(assetsRoot)) {
    return { scanned: false, reason: 'assets_dir_absent', orphanMetas: [], missingMetas: [], duplicateGuids: [] };
  }

  const allEntries = new Set();
  const metaFiles = [];
  let incomplete=false; const invalidMetas=[];
  const guidMap = new Map();
  const stack = ['Assets'];
  let visited = 0;

  while (stack.length && visited < maxFiles) {
    const rel = stack.pop();
    const full = resolveSafeProjectPath(root, rel, { allowedPrefixes: ['Assets'], allowMissingLeaf: false }).fullPath;
    for (const entry of readdirSync(full, { withFileTypes: true })) {
      if (++visited > maxFiles) {incomplete=true;break;}
      if (entry.isSymbolicLink()) {incomplete=true;continue;}
      // Unity ignores hidden names, temporary backup files and directories ending in ~.
      if(requireAllAssets&&(entry.name.startsWith('.')||entry.name.endsWith('~')||entry.name.toLowerCase().endsWith('.tmp')))continue;
      const childRel = `${rel}/${entry.name}`;
      allEntries.add(childRel);
      if (entry.isDirectory()) {
        stack.push(childRel);
      } else if (entry.isFile() && entry.name.endsWith('.meta')) {
        metaFiles.push(childRel);
        try {
          const file=resolveSafeProjectPath(root,childRel,{allowMissingLeaf:false}).fullPath;
          const st=lstatSync(file);if(!st.isFile()||st.nlink!==1||st.size>1024*1024){incomplete=true;continue;}
          const text = readFileSync(file, 'utf8');
          const guid = text.match(/^guid:\s*([a-f0-9]{32})\s*$/mi)?.[1]?.toLowerCase();
          if(!guid)invalidMetas.push(childRel);
          if (guid) {
            const list = guidMap.get(guid) ?? [];
            list.push(childRel);
            guidMap.set(guid, list);
          }
        } catch {
          incomplete=true; // unreadable data is not a passing audit
        }
      }
    }
  }

  const orphanMetas = [];
  for (const m of metaFiles) {
    const target = m.slice(0, -5);
    if (!allEntries.has(target)) {
      orphanMetas.push(m);
    }
  }

  const missingMetas = [];
  for (const rel of allEntries) {
    if (rel === 'Assets' || rel.endsWith('.meta')) continue;
    if (requireAllAssets || UNITY_SERIALIZED_EXTS.some(ext => rel.toLowerCase().endsWith(ext))) {
      if (!allEntries.has(`${rel}.meta`)) {
        missingMetas.push(rel);
      }
    }
  }

  const duplicateGuids = [...guidMap.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([guid, paths]) => ({ guid, paths: paths.sort() }));

  return {
    scanned: true,
    visited,
    complete:!incomplete&&stack.length===0,
    invalidMetas:invalidMetas.sort(),
    orphanMetas: orphanMetas.sort(),
    missingMetas: missingMetas.sort(),
    duplicateGuids,
    healthy: !incomplete&&stack.length===0&&invalidMetas.length===0&&orphanMetas.length === 0 && missingMetas.length === 0 && duplicateGuids.length === 0,
    editorVerified: false
  };
}

/**
 * BL04 honest Unity Editor verification evaluator.
 * Never claims Editor compile/reload/playmode succeeded when Editor is offline.
 */
export function evaluateUnityVerificationState({
  editorConnected = false,
  compileSucceeded = null,
  domainReloadSettled = null,
  staticAudit = null
} = {}) {
  if (!editorConnected) {
    return {
      editorConnected: false,
      editorVerified: false,
      verificationStatus: 'editor_offline_static_only',
      acceptanceAuthorized: false,
      staticHealthy: staticAudit ? Boolean(staticAudit.healthy) : null,
      fallbackNotice: 'Unity Editor offline; static YAML/.meta check only — compilation and PlayMode remain unverified (BL04).'
    };
  }
  const verified = compileSucceeded === true && domainReloadSettled === true;
  return {
    editorConnected: true,
    editorVerified: verified,
    verificationStatus: verified ? 'editor_compile_and_reload_verified' : 'editor_verification_pending_or_failed',
    acceptanceAuthorized: false,
    staticHealthy: staticAudit ? Boolean(staticAudit.healthy) : null
  };
}
