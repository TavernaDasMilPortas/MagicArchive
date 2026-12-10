import { DatabaseSync } from 'node:sqlite';
import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createLibrarySnapshot } from '../../../scripts/library-snapshot.mjs';
import { sha256File } from '../../../scripts/backup.mjs';
import { assertServiceStopped, acquireServiceLock } from '../../../scripts/service-lock.mjs';
import { LATEST_SCHEMA_VERSION } from '../../../apps/local-service/migrations.mjs';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import { readPortableProjectIdentity, rebindProjectRoot } from '../project-identity.mjs';

const BUNDLE_FORMAT_VERSION = 1;
const FORBIDDEN_NAME_RE = /(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|secret|token|password)[^/]*|mcp[_-]?config[^/]*|service\.lock|demo-service\.lock)(?:\/|$)|\.(?:pem|key|pfx|p12)$/i;
const DATA_SUBDIRS = ['staging', 'academy-journal', 'foundation-journal', 'artifacts', 'evaluation-suites', 'telemetry-consent', 'queue'];

function bundleFail(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}

function validateRelativeSafe(rel) {
  if (typeof rel !== 'string' || !rel || rel.startsWith('/') || rel.startsWith('\\') || /^[A-Za-z]:/.test(rel) || rel.includes('\0')) {
    bundleFail('BUNDLE_PATH_UNSAFE', `Unsafe relative path in bundle: ${String(rel)}`);
  }
  const parts = rel.split(/[\\/]/);
  if (parts.some(p => !p || p === '.' || p === '..')) {
    bundleFail('BUNDLE_PATH_UNSAFE', `Path traversal rejected in bundle: ${rel}`);
  }
  if (FORBIDDEN_NAME_RE.test(rel.replace(/\\/g, '/'))) {
    bundleFail('BUNDLE_SECRET_FORBIDDEN', `Forbidden credential or lock entry in bundle: ${rel}`);
  }
  return parts.join('/');
}

function countPendingQueue(dirPath) {
  const qDir = join(dirPath, 'queue');
  if (!existsSync(qDir)) return 0;
  let count = 0;
  const walk = cur => {
    for (const ent of readdirSync(cur, { withFileTypes: true })) {
      if (ent.isSymbolicLink()) continue;
      const full = join(cur, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile() && ent.name.endsWith('.json')) count++;
    }
  };
  walk(qDir);
  return count;
}

export function exportLibraryBundle({
  dataDir,
  targetDir,
  installRoot = fileURLToPath(new URL('../../..', import.meta.url))
} = {}) {
  if (!dataDir || !targetDir) bundleFail('INVALID_INPUT', 'dataDir and targetDir are required');
  const absData = realpathSync(resolve(dataDir));
  const absTarget = resolve(targetDir);
  const snap = createLibrarySnapshot({ dataDir: absData, targetDir: absTarget, installRoot });

  // Read non-secret project bindings + portable UUIDs from the clean SQLite snapshot
  const eventsPath = join(absTarget, 'sqlite', 'events.sqlite');
  let maxSchema = 0;
  const dbIdentities = new Map();
  if (existsSync(eventsPath)) {
    const db = new DatabaseSync(eventsPath, { readOnly: true });
    try {
      maxSchema = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
      const hasIdent = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='portable_project_identities'").get());
      if (hasIdent) {
        for (const row of db.prepare('SELECT project_id, project_uuid, identity_hash FROM portable_project_identities').all()) {
          dbIdentities.set(row.project_id, { projectUuid: row.project_uuid, identityHash: row.identity_hash });
        }
      }
    } finally {
      db.close();
    }
  }

  const projectsDir = join(absData, 'projects');
  const projectBindings = [];
  for (const proj of snap.manifest.projects ?? []) {
    let cfg = null;
    const cfgPath = join(projectsDir, `${proj.projectId}.json`);
    if (existsSync(cfgPath)) {
      try { cfg = JSON.parse(readFileSync(cfgPath, 'utf8')); } catch {}
    }
    const dbId = dbIdentities.get(proj.projectId);
    const diskId = cfg?.root && existsSync(cfg.root) ? readPortableProjectIdentity(cfg.root) : null;
    const aliases = new Set(Array.isArray(cfg?.legacyRootAliases) ? cfg.legacyRootAliases : []);
    if (typeof cfg?.root === 'string') aliases.add(cfg.root);
    projectBindings.push({
      projectId: proj.projectId,
      projectUuid: dbId?.projectUuid ?? diskId?.projectUuid ?? cfg?.projectUuid ?? null,
      identityHash: dbId?.identityHash ?? diskId?.identityHash ?? null,
      legacyRootAliases: [...aliases],
      rootBasename: typeof cfg?.root === 'string' ? basename(cfg.root) : null,
      port: Number.isInteger(cfg?.port) ? cfg.port : 47831,
      allowUnityBatchmode: cfg?.allowUnityBatchmode === true,
      inventoryDigest: proj.inventoryDigest ?? null
    });
  }

  const libraryManifestPath = join(absTarget, 'library-manifest.json');
  const bundleManifest = {
    bundleFormatVersion: BUNDLE_FORMAT_VERSION,
    appVersion: snap.manifest.versions?.core ?? null,
    schemaVersion: maxSchema,
    credentialsExcluded: true,
    createdAt: new Date().toISOString(),
    libraryManifestSha256: sha256File(libraryManifestPath),
    pendingQueueCount: countPendingQueue(join(absTarget, 'local')),
    projectBindings
  };
  writeFileSync(join(absTarget, 'bundle-manifest.json'), JSON.stringify(bundleManifest, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return { target: absTarget, bundleManifest, libraryManifest: snap.manifest };
}

export function importLibraryBundle({
  bundleDir,
  dataDir,
  rootOverrides = {},
  confirm = false,
  allowOverwrite = false,
  rotateTokens = true,
  _failAfterDbCopy = false
} = {}) {
  if (!bundleDir || !dataDir) bundleFail('INVALID_INPUT', 'bundleDir and dataDir are required');
  const srcDir = resolve(bundleDir);
  if (!existsSync(srcDir)) bundleFail('BUNDLE_NOT_FOUND', 'Bundle directory does not exist');
  if (lstatSync(srcDir).isSymbolicLink()) bundleFail('BUNDLE_PATH_UNSAFE', 'Bundle directory cannot be a symlink');

  const bundleManifestPath = join(srcDir, 'bundle-manifest.json');
  const libManifestPath = join(srcDir, 'library-manifest.json');
  if (!existsSync(bundleManifestPath) || !existsSync(libManifestPath)) {
    bundleFail('BUNDLE_INVALID', 'Bundle missing bundle-manifest.json or library-manifest.json');
  }

  const bundleManifest = JSON.parse(readFileSync(bundleManifestPath, 'utf8'));
  const libManifest = JSON.parse(readFileSync(libManifestPath, 'utf8'));
  if (bundleManifest.bundleFormatVersion !== BUNDLE_FORMAT_VERSION) {
    bundleFail('BUNDLE_UNSUPPORTED', `Unsupported bundleFormatVersion: ${bundleManifest.bundleFormatVersion}`);
  }
  if (sha256File(libManifestPath) !== bundleManifest.libraryManifestSha256) {
    bundleFail('BUNDLE_TAMPERED', 'library-manifest.json checksum mismatch');
  }

  // Validate all SQLite files and hashes
  const conflicts = [];
  const warnings = [];
  let bundleMaxSchema = Number(bundleManifest.schemaVersion ?? 0);
  for (const dbEntry of libManifest.databases ?? []) {
    const safeName = validateRelativeSafe(`sqlite/${dbEntry.name}`);
    const { fullPath: srcDb } = resolveSafeProjectPath(srcDir, safeName, { allowMissingLeaf: false });
    if (lstatSync(srcDb).isSymbolicLink()) bundleFail('BUNDLE_PATH_UNSAFE', `Symlink rejected: ${safeName}`);
    if (sha256File(srcDb) !== dbEntry.sha256) {
      bundleFail('BUNDLE_TAMPERED', `SQLite checksum mismatch for ${dbEntry.name}`);
    }
    const db = new DatabaseSync(srcDb, { readOnly: true });
    try {
      const ok = db.prepare('PRAGMA integrity_check').all().every(r => r.integrity_check === 'ok');
      if (!ok) bundleFail('BUNDLE_CORRUPT', `SQLite integrity_check failed for ${dbEntry.name}`);
      const ver = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
      if (ver > LATEST_SCHEMA_VERSION) {
        bundleFail('SCHEMA_UNSUPPORTED', `Bundle database ${dbEntry.name} schema v${ver} exceeds supported v${LATEST_SCHEMA_VERSION}`);
      }
      if (ver > bundleMaxSchema) bundleMaxSchema = ver;
    } finally {
      db.close();
    }
  }

  // Validate all exported data/project files (traversal, symlink, secret, sha256)
  for (const fileEntry of libManifest.files ?? []) {
    const safeDest = validateRelativeSafe(fileEntry.destination);
    const { fullPath: srcFile } = resolveSafeProjectPath(srcDir, safeDest, { allowMissingLeaf: false });
    const st = lstatSync(srcFile);
    if (st.isSymbolicLink() || !st.isFile()) bundleFail('BUNDLE_PATH_UNSAFE', `Unsafe bundle file: ${safeDest}`);
    if (sha256File(srcFile) !== fileEntry.sha256) {
      bundleFail('BUNDLE_TAMPERED', `File checksum mismatch for ${safeDest}`);
    }
  }

  // Check target dataDir occupation & downgrade protection
  const absData = resolve(dataDir);
  const targetEvents = join(absData, 'events.sqlite');
  const targetProjectsDir = join(absData, 'projects');
  const hasExistingProjects = existsSync(targetProjectsDir) && readdirSync(targetProjectsDir).some(n => /^project-[a-f0-9]{16}\.json$/.test(n));
  const occupied = existsSync(targetEvents) || hasExistingProjects;

  if (existsSync(targetEvents)) {
    const tdb = new DatabaseSync(targetEvents, { readOnly: true });
    try {
      const targetSchema = Number(tdb.prepare('PRAGMA user_version').get()?.user_version ?? 0);
      if (targetSchema > bundleMaxSchema) {
        conflicts.push({ code: 'DOWNGRADE_REJECTED', message: `Target schema v${targetSchema} is newer than bundle schema v${bundleMaxSchema}; downgrade rejected.` });
      }
    } finally {
      tdb.close();
    }
  }
  if (occupied && !allowOverwrite) {
    conflicts.push({ code: 'TARGET_LIBRARY_OCCUPIED', message: 'Target dataDir already contains an existing library; preview and pass allowOverwrite=true to replace (merging divergent DBs is forbidden).' });
  }

  // Validate project rebind targets and root collisions
  const rebinds = [];
  const claimedRoots = new Set();
  for (const binding of bundleManifest.projectBindings ?? []) {
    const requestedRoot = rootOverrides[binding.projectId] ?? null;
    if (requestedRoot) {
      const resolvedRoot = resolve(requestedRoot);
      if (!existsSync(resolvedRoot)) {
        conflicts.push({ code: 'ROOT_NOT_FOUND', projectId: binding.projectId, message: `Override root does not exist: ${resolvedRoot}` });
        continue;
      }
      const st = lstatSync(resolvedRoot);
      if (st.isSymbolicLink() || !st.isDirectory()) {
        conflicts.push({ code: 'PROJECT_ROOT_UNSAFE', projectId: binding.projectId, message: `Override root must be a real directory: ${resolvedRoot}` });
        continue;
      }
      const realRoot = realpathSync(resolvedRoot);
      const normKey = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
      if (claimedRoots.has(normKey)) {
        conflicts.push({ code: 'ROOT_COLLISION', projectId: binding.projectId, message: `Multiple projects map to the same root: ${realRoot}` });
        continue;
      }
      claimedRoots.add(normKey);
      const diskId = readPortableProjectIdentity(realRoot);
      if (diskId && binding.projectUuid && diskId.projectUuid !== binding.projectUuid) {
        conflicts.push({ code: 'PROJECT_IDENTITY_CONFLICT', projectId: binding.projectId, message: `Target root UUID (${diskId.projectUuid}) conflicts with bundle projectUuid (${binding.projectUuid})` });
        continue;
      }
      rebinds.push({ projectId: binding.projectId, newRoot: realRoot, projectUuid: binding.projectUuid ?? diskId?.projectUuid ?? null, legacyRootAliases: binding.legacyRootAliases ?? [] });
    } else {
      warnings.push(`Project ${binding.projectId} has no rootOverride; rebind required before opening locally if source root differs.`);
    }
  }

  const preview = {
    imported: false,
    dryRun: true,
    ready: conflicts.length === 0,
    occupied,
    schemaVersion: bundleMaxSchema,
    databasesCount: (libManifest.databases ?? []).length,
    filesCount: (libManifest.files ?? []).length,
    pendingQueueCount: bundleManifest.pendingQueueCount ?? 0,
    projectBindings: bundleManifest.projectBindings ?? [],
    rebinds,
    conflicts,
    warnings
  };

  if (!confirm) return preview;
  if (conflicts.length > 0) {
    bundleFail(conflicts[0].code, conflicts[0].message);
  }

  // Commit phase under service lock + rollback safety
  mkdirSync(dirname(absData), { recursive: true });
  const dataExisted = existsSync(absData);
  if (dataExisted) assertServiceStopped(absData, 'importing library bundle');
  mkdirSync(absData, { recursive: true });
  const realLock = acquireServiceLock(absData, { port: null });
  let demoLock = null;
  const rollbackDir = join(dirname(absData), `.ma-import-rollback-${randomUUID().slice(0, 8)}`);

  try {
    demoLock = acquireServiceLock(absData, { demo: true, port: null });
    // Snapshot existing files for atomic rollback if overwrite was authorized
    mkdirSync(rollbackDir, { recursive: true });
    const snapshotNames = ['events.sqlite', 'knowledge.sqlite', 'demo.sqlite', 'demo-knowledge.sqlite', 'token', 'demo-token', 'projects', ...DATA_SUBDIRS];
    for (const name of snapshotNames) {
      const p = join(absData, name);
      if (existsSync(p)) cpSync(p, join(rollbackDir, name), { recursive: true });
    }

    // 1. Copy SQLite DBs cleanly
    for (const dbEntry of libManifest.databases ?? []) {
      const srcDb = join(srcDir, 'sqlite', dbEntry.name);
      const destDb = join(absData, dbEntry.name);
      for (const sidecar of ['-wal', '-shm']) {
        if (existsSync(destDb + sidecar)) rmSync(destDb + sidecar, { force: true });
      }
      copyFileSync(srcDb, destDb);
      if (sha256File(destDb) !== dbEntry.sha256) bundleFail('IMPORT_VERIFY_FAILED', `Post-copy verification failed for ${dbEntry.name}`);
    }

    if (_failAfterDbCopy) {
      bundleFail('SIMULATED_MID_IMPORT_FAILURE', 'Simulated crash after DB copy');
    }

    // 2. Copy local data subtrees (staging, journals, artifacts, queue, etc.)
    const localSrc = join(srcDir, 'local');
    if (existsSync(localSrc)) {
      for (const sub of DATA_SUBDIRS) {
        const subSrc = join(localSrc, sub);
        const subDest = join(absData, sub);
        if (existsSync(subDest)) rmSync(subDest, { recursive: true, force: true });
        if (existsSync(subSrc)) cpSync(subSrc, subDest, { recursive: true });
      }
    }

    // 3. Ensure fresh local admin token exists (never copied from source)
    const tokenPath = join(absData, 'token');
    if (!existsSync(tokenPath) || rotateTokens) {
      writeFileSync(tokenPath, randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
    }

    // 4. Apply official project rebinds (or write unbound configs awaiting local rebind)
    const appliedRebinds = [];
    if (existsSync(join(absData, 'events.sqlite'))) {
      const db = new DatabaseSync(join(absData, 'events.sqlite'));
      try {
        for (const binding of bundleManifest.projectBindings ?? []) {
          const override = rebinds.find(r => r.projectId === binding.projectId);
          if (override) {
            const res = rebindProjectRoot(db, {
              dataDir: absData,
              projectId: override.projectId,
              newRoot: override.newRoot,
              confirm: true,
              expectedProjectUuid: binding.projectUuid,
              legacyRootAlias: binding.legacyRootAliases?.[0] ?? null,
              rotateToken: true,
              port: binding.port
            });
            appliedRebinds.push(res);
          }
        }
      } finally {
        db.close();
      }
    }

    // 5. Record non-secret transfer receipt
    const transferReceipt = {
      transferId: randomUUID(),
      direction: 'import',
      importedAt: new Date().toISOString(),
      schemaVersion: bundleMaxSchema,
      databasesCount: preview.databasesCount,
      filesCount: preview.filesCount,
      rebinds: appliedRebinds.map(r => ({ projectId: r.projectId, projectUuid: r.projectUuid, root: r.root, legacyRootAliases: r.legacyRootAliases }))
    };
    writeFileSync(join(absData, 'last-library-import.json'), JSON.stringify(transferReceipt, null, 2) + '\n', { mode: 0o600 });

    return {
      imported: true,
      dryRun: false,
      schemaVersion: bundleMaxSchema,
      databasesCount: preview.databasesCount,
      filesCount: preview.filesCount,
      pendingQueueCount: preview.pendingQueueCount,
      rebinds: appliedRebinds,
      transferReceipt
    };
  } catch (err) {
    // Rollback to exact pre-import state
    const restoreNames = ['events.sqlite', 'knowledge.sqlite', 'demo.sqlite', 'demo-knowledge.sqlite', 'token', 'demo-token', 'projects', 'last-library-import.json', ...DATA_SUBDIRS];
    for (const name of restoreNames) {
      const targetP = join(absData, name);
      if (existsSync(targetP)) rmSync(targetP, { recursive: true, force: true });
      for (const sidecar of ['-wal', '-shm']) {
        if (name.endsWith('.sqlite') && existsSync(targetP + sidecar)) rmSync(targetP + sidecar, { force: true });
      }
      const savedP = join(rollbackDir, name);
      if (existsSync(savedP)) cpSync(savedP, targetP, { recursive: true });
    }
    throw err;
  } finally {
    demoLock?.release();
    realLock.release();
    rmSync(rollbackDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
}
