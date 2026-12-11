import { DatabaseSync } from 'node:sqlite';
import {
  constants,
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
import { basename, dirname, join, resolve, relative, isAbsolute, sep } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createLibrarySnapshot } from '../../../scripts/library-snapshot.mjs';
import { sha256File } from '../../../scripts/backup.mjs';
import {IMPORT_RECOVERY_MARKER,LIBRARY_IMPORT_PATHS,writeLibraryImportJournal,clearLibraryImportJournal,verifyLibraryImportRollback} from '../../../scripts/library-import-recovery.mjs';
import { assertServiceStopped, acquireServiceLock } from '../../../scripts/service-lock.mjs';
import { inspectPortablePreferences } from './portable-preferences.mjs';
import { LATEST_SCHEMA_VERSION } from '../../../apps/local-service/migrations.mjs';
import { resolveSafeProjectPath, normalizeSafeRelPath, ensureSafeDirectory } from '../safe-path.mjs';
import {digest} from '../../domain/commands.mjs';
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
  const normalized = parts.join('/');
  try {
    if (normalized !== rel || normalizeSafeRelPath(rel) !== rel) throw Error('Noncanonical path');
  } catch {
    bundleFail('BUNDLE_PATH_UNSAFE', 'Unsafe or noncanonical bundle path');
  }
  return normalized;
}

const DATABASE_NAMES = new Set(['events.sqlite','knowledge.sqlite','demo.sqlite','demo-knowledge.sqlite']);
const PROJECT_ID_RE = /^project-[a-f0-9]{16}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_ENTRIES = 20000;
const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;

function checkedFile(root, rel) {
  let full;
  try { full = resolveSafeProjectPath(root, rel, {allowMissingLeaf:false}).fullPath; }
  catch (e) { bundleFail(e?.code === 'ENOENT' ? 'BUNDLE_INVALID' : 'BUNDLE_PATH_UNSAFE', 'Invalid bundle file: '+rel); }
  const stat = lstatSync(full);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) {
    bundleFail('BUNDLE_PATH_UNSAFE', 'Bundle entry is not a standalone regular file: '+rel);
  }
  return {full, stat};
}
function readManifest(root, rel) {
  const {full, stat} = checkedFile(root, rel);
  if (stat.size > MAX_MANIFEST_BYTES) bundleFail('BUNDLE_INVALID', 'Manifest too large: '+rel);
  try { return JSON.parse(readFileSync(full,'utf8')); }
  catch { bundleFail('BUNDLE_INVALID','Malformed manifest: '+rel); }
}
function validateInventory(root, bundle, library) {
  if (!bundle || !library || library.schemaVersion !== 2 ||
      !Array.isArray(library.databases) || library.databases.length > DATABASE_NAMES.size ||
      !Array.isArray(library.files) || library.files.length > MAX_ENTRIES ||
      !Array.isArray(bundle.projectBindings) || bundle.projectBindings.length > MAX_ENTRIES ||
      !Array.isArray(library.projects)) {
    bundleFail('BUNDLE_INVALID','Invalid or unsupported library inventory');
  }
  const projectIds = new Set(),uuids=new Set();
  for (const b of bundle.projectBindings) {
    if (!b || !PROJECT_ID_RE.test(b.projectId ?? '') || projectIds.has(b.projectId) ||
        (b.projectUuid != null && !UUID_RE.test(b.projectUuid)) ||
        (b.port != null && (!Number.isInteger(b.port) || b.port < 1 || b.port > 65535))) {
      bundleFail('BUNDLE_INVALID','Invalid or duplicate project binding');
    }
    if(b.projectUuid){if(uuids.has(b.projectUuid))bundleFail('PROJECT_IDENTITY_CONFLICT','Duplicate portable UUID in bundle');uuids.add(b.projectUuid);}
    if(b.legacyRootAliases!==undefined&&(!Array.isArray(b.legacyRootAliases)||b.legacyRootAliases.length>1000||b.legacyRootAliases.some(x=>typeof x!=='string'||x.length>4096)))bundleFail('BUNDLE_INVALID','Invalid root alias inventory');
    if(b.identityHash!=null&&!HASH_RE.test(b.identityHash))bundleFail('BUNDLE_INVALID','Invalid portable identity digest');
    projectIds.add(b.projectId);
  }
  const manifestProjectIds = library.projects.map(p=>p?.projectId);
  if (manifestProjectIds.length !== projectIds.size || new Set(manifestProjectIds).size !== projectIds.size ||
      manifestProjectIds.some(p=>!projectIds.has(p))) {
    bundleFail('BUNDLE_INVALID','Project inventory does not match project bindings');
  }
  // Backup metadata is recognized but never restored as executable/local config.
  const allowed = new Set(['bundle-manifest.json','library-manifest.json','sqlite/manifest.json','sqlite/projects-metadata.json']);
  const seen = new Set([...allowed].map(p=>p.toLowerCase()));
  const claim = (rel, entry) => {
    const key = rel.toLowerCase();
    if (seen.has(key)) bundleFail('BUNDLE_PATH_UNSAFE','Duplicate or case-colliding bundle path: '+rel);
    if (!HASH_RE.test(entry.sha256 ?? '') || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0) {
      bundleFail('BUNDLE_INVALID','Invalid file digest or size: '+rel);
    }
    seen.add(key); allowed.add(rel);
  };
  for (const entry of library.databases) {
    if (!entry || !DATABASE_NAMES.has(entry.name)) bundleFail('BUNDLE_PATH_UNSAFE','Unexpected database name in bundle');
    claim('sqlite/'+entry.name,entry);
  }
  for (const entry of library.files) {
    if (!entry) bundleFail('BUNDLE_INVALID','Invalid file record');
    const dest=validateRelativeSafe(entry.destination);
    const rel=validateRelativeSafe(entry.path);
    if (entry.scope === 'local_data') {
      if (!DATA_SUBDIRS.includes(rel.split('/')[0]) || dest !== 'local/'+rel) bundleFail('BUNDLE_PATH_UNSAFE','Unexpected local inventory destination');
    } else if (!projectIds.has(entry.scope) || dest !== 'projects/'+entry.scope+'/'+rel) {
      bundleFail('BUNDLE_PATH_UNSAFE','Unexpected project inventory destination');
    }
    claim(dest,entry);
  }
  if (projectIds.size && !allowed.has('sqlite/events.sqlite')) bundleFail('BUNDLE_INVALID','Project bindings require events.sqlite');
  // Reject every extra file, symlink, junction, hardlink and case collision.
  // No unmanifested payload can reach the copy stage.
  const allowedDirs=new Set();
  for(const file of allowed){
    const parts=file.split('/');
    for(let i=1;i<parts.length;i++)allowedDirs.add(parts.slice(0,i).join('/'));
  }
  let scanned=0;
  function walk(dir,prefix='') {
    for (const name of readdirSync(dir)) {
      if (++scanned > MAX_ENTRIES*3+16) bundleFail('BUNDLE_INVALID','Bundle inventory exceeds safe entry limit');
      const rel=prefix?prefix+'/'+name:name;
      validateRelativeSafe(rel);
      const full=join(dir,name),stat=lstatSync(full);
      if (stat.isSymbolicLink()) bundleFail('BUNDLE_PATH_UNSAFE','Symbolic link or junction in bundle');
      if (stat.isDirectory()) {
        if (!allowedDirs.has(rel)) bundleFail('BUNDLE_UNLISTED_FILE','Unexpected directory in bundle: '+rel);
        walk(full,rel);
      } else if (!stat.isFile() || stat.nlink !== 1 || !allowed.has(rel)) {
        bundleFail('BUNDLE_UNLISTED_FILE','Unexpected or unsafe file in bundle: '+rel);
      }
    }
  }
  walk(root);
  for (const entry of library.databases) {
    if (checkedFile(root,'sqlite/'+entry.name).stat.size !== entry.bytes) bundleFail('BUNDLE_TAMPERED','Database size mismatch: '+entry.name);
  }
  for (const entry of library.files) {
    if (checkedFile(root,entry.destination).stat.size !== entry.bytes) bundleFail('BUNDLE_TAMPERED','File size mismatch: '+entry.destination);
  }
}

function pathPresent(path){try{lstatSync(path);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
function canonicalCandidate(path) {
  let current=resolve(path),tail=[];
  while (!existsSync(current)) {
    const parent=dirname(current);
    if (parent===current) bundleFail('BUNDLE_PATH_UNSAFE','Unable to resolve target parent');
    tail.unshift(basename(current));current=parent;
  }
  return resolve(realpathSync(current),...tail);
}
function overlaps(a,b) {
  const inside=(x,y)=>{const d=relative(x,y);return d===''||(!isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+sep));};
  return inside(a,b)||inside(b,a);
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
  if(existsSync(join(absData,IMPORT_RECOVERY_MARKER)))bundleFail('RECOVERY_REQUIRED','Recover interrupted library import before exporting');
  const absTarget = resolve(targetDir);
  if(overlaps(absData,canonicalCandidate(absTarget)))bundleFail('BUNDLE_PATH_UNSAFE','Export destination overlaps source library');
  if(pathPresent(absTarget))bundleFail('TARGET_LIBRARY_OCCUPIED','Export destination already exists');
  const pending=absTarget+'.partial-'+randomUUID();let staged=false;
  try{
  const snap = createLibrarySnapshot({ dataDir: absData, targetDir: pending, installRoot });staged=true;

  // Read non-secret project bindings + portable UUIDs from the clean SQLite snapshot
  let maxSchema = Math.max(0,...snap.manifest.databases.map(d=>Number(d.schema??0)));
  const operationalSettings={};
  for(const entry of snap.manifest.databases.filter(d=>['events.sqlite','demo.sqlite'].includes(d.name))){
    const db=new DatabaseSync(join(pending,'sqlite',entry.name),{readOnly:true});
    try{operationalSettings[entry.name]=inspectPortablePreferences(db)}finally{db.close()}
  }
  const projectBindings=snap.manifest.projects.map(project=>project.portableBinding);
  if(projectBindings.some(b=>!b))bundleFail('BUNDLE_INVALID','Locked project binding inventory missing');

  const libraryManifestPath = join(pending, 'library-manifest.json');
  const bundleManifest = {
    bundleFormatVersion: BUNDLE_FORMAT_VERSION,
    appVersion: snap.manifest.versions?.core ?? null,
    schemaVersion: maxSchema,
    operationalSettings,
    credentialsExcluded: true,
    contentSecretScan: false,
    createdAt: new Date().toISOString(),
    libraryManifestSha256: sha256File(libraryManifestPath),
    pendingQueueCount: countPendingQueue(join(pending, 'local')),
    projectBindings
  };
  writeFileSync(join(pending, 'bundle-manifest.json'), JSON.stringify(bundleManifest, null, 2) + '\n', { flag: 'wx', mode: 0o600,flush:true });
  validateInventory(pending,bundleManifest,snap.manifest);
  if(pathPresent(absTarget))bundleFail('TARGET_LIBRARY_OCCUPIED','Export destination appeared during snapshot');
  renameSync(pending,absTarget);staged=false;
  return { target: absTarget, bundleManifest, libraryManifest: snap.manifest };
  }finally{if(staged)rmSync(pending,{recursive:true,force:true});}
}

export function importLibraryBundle({
  bundleDir,
  dataDir,
  rootOverrides = {},
  confirm = false,
  allowOverwrite = false,
  rotateTokens = true,
  requireEmptyDestination = false,
  expectedManifestHash = null,
  _failAfterDbCopy = false
} = {}) {
  if (!bundleDir || !dataDir) bundleFail('INVALID_INPUT', 'bundleDir and dataDir are required');
  if(existsSync(join(resolve(dataDir),IMPORT_RECOVERY_MARKER)))bundleFail('IMPORT_RECOVERY_REQUIRED','Interrupted library import requires recovery before preview or import');
  const srcDir = resolve(bundleDir);
  if (!existsSync(srcDir)) bundleFail('BUNDLE_NOT_FOUND', 'Bundle directory does not exist');
  if (lstatSync(srcDir).isSymbolicLink()) bundleFail('BUNDLE_PATH_UNSAFE', 'Bundle directory cannot be a symlink');

  const bundleManifestPath = join(srcDir, 'bundle-manifest.json');
  const libManifestPath = join(srcDir, 'library-manifest.json');
  if (!existsSync(bundleManifestPath) || !existsSync(libManifestPath)) {
    bundleFail('BUNDLE_INVALID', 'Bundle missing bundle-manifest.json or library-manifest.json');
  }

  const bundleManifestHash=sha256File(bundleManifestPath);
  if(expectedManifestHash!==null&&expectedManifestHash!==bundleManifestHash)bundleFail('BUNDLE_TAMPERED','Bundle manifest changed after preview');
  const bundleManifest = readManifest(srcDir, 'bundle-manifest.json');
  const libManifest = readManifest(srcDir, 'library-manifest.json');
  if (!bundleManifest || bundleManifest.bundleFormatVersion !== BUNDLE_FORMAT_VERSION) {
    bundleFail('BUNDLE_UNSUPPORTED', `Unsupported bundleFormatVersion: ${bundleManifest?.bundleFormatVersion}`);
  }
  if (sha256File(libManifestPath) !== bundleManifest.libraryManifestSha256) {
    bundleFail('BUNDLE_TAMPERED', 'library-manifest.json checksum mismatch');
  }

  validateInventory(srcDir, bundleManifest, libManifest);
  if (overlaps(realpathSync(srcDir), canonicalCandidate(dataDir))) {
    bundleFail('BUNDLE_PATH_UNSAFE','Source bundle and destination data directory overlap');
  }

  // Validate all SQLite files and hashes
  const conflicts = [];
  const warnings = [];
  const operationalSettings={};
  let actualMaxSchema=0;
  let bundleMaxSchema = Number(bundleManifest.schemaVersion ?? 0);
  if (!Number.isSafeInteger(bundleMaxSchema) || bundleMaxSchema < 0 || bundleMaxSchema > LATEST_SCHEMA_VERSION) bundleFail('SCHEMA_UNSUPPORTED','Unsupported declared bundle schema');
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
      actualMaxSchema=Math.max(actualMaxSchema,ver);
      if(dbEntry.schema!==undefined&&dbEntry.schema!==ver)bundleFail('BUNDLE_TAMPERED','SQLite schema differs from inventory: '+dbEntry.name);
      if(['events.sqlite','demo.sqlite'].includes(dbEntry.name))operationalSettings[dbEntry.name]=inspectPortablePreferences(db);
      if(dbEntry.name==='events.sqlite'&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='portable_project_identities'").get()){
        for(const binding of bundleManifest.projectBindings){
          const row=db.prepare('SELECT project_uuid,identity_hash FROM portable_project_identities WHERE project_id=?').get(binding.projectId);
          if(row&&(row.project_uuid!==binding.projectUuid||row.identity_hash!==binding.identityHash))bundleFail('PROJECT_IDENTITY_CONFLICT','Bundle binding conflicts with database identity');
          if(binding.projectUuid){const other=db.prepare('SELECT project_id FROM portable_project_identities WHERE project_uuid=?').get(binding.projectUuid);if(other&&other.project_id!==binding.projectId)bundleFail('PROJECT_IDENTITY_CONFLICT','Portable UUID belongs to another database project');}
        }
      }
      if (ver > bundleMaxSchema) bundleMaxSchema = ver;
    } finally {
      db.close();
    }
  }

  if(bundleManifest.operationalSettings!==undefined){
    const declared=bundleManifest.operationalSettings;
    if(!declared||typeof declared!=='object'||Array.isArray(declared)||Object.keys(declared).sort().join(',')!==Object.keys(operationalSettings).sort().join(',')||Object.entries(operationalSettings).some(([name,value])=>JSON.stringify(declared[name])!==JSON.stringify(value))||bundleManifest.schemaVersion!==actualMaxSchema)bundleFail('BUNDLE_TAMPERED','Portable preference receipt or schema mismatch');
  }else if(actualMaxSchema>=44)warnings.push('Legacy bundle has no preferences receipt; history was verified directly from SQLite.');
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
  if (existsSync(absData) && lstatSync(absData).isSymbolicLink()) bundleFail('BUNDLE_PATH_UNSAFE','Destination data directory cannot be a symlink');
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
  const claimedRoots = new Set(),claimedUuids=new Set();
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
      if(overlaps(realRoot,realpathSync(srcDir)) || overlaps(realRoot,canonicalCandidate(dataDir))){
        conflicts.push({code:'ROOT_COLLISION',projectId:binding.projectId,message:'Project root overlaps bundle or destination data directory'});
        continue;
      }
      const normKey = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
      if ([...claimedRoots].some(root=>overlaps(root,normKey))) {
        conflicts.push({ code: 'ROOT_COLLISION', projectId: binding.projectId, message: `Multiple projects map to the same root: ${realRoot}` });
        continue;
      }
      claimedRoots.add(normKey);
      const diskId = readPortableProjectIdentity(realRoot);
      if (diskId && (!binding.projectUuid || diskId.projectUuid !== binding.projectUuid || (binding.identityHash&&diskId.identityHash!==binding.identityHash))) {
        conflicts.push({ code: 'PROJECT_IDENTITY_CONFLICT', projectId: binding.projectId, message: `Target root UUID (${diskId.projectUuid}) conflicts with bundle projectUuid (${binding.projectUuid})` });
        continue;
      }
      const uuid=binding.projectUuid??null;
      if(uuid&&claimedUuids.has(uuid)){conflicts.push({code:'PROJECT_IDENTITY_CONFLICT',projectId:binding.projectId,message:'Duplicate UUID in target mappings'});continue;}
      if(uuid)claimedUuids.add(uuid);
      if (!diskId && binding.projectUuid) warnings.push('Project '+binding.projectId+' has no portable identity file in the clone; the DB/config binding will be restored, but review/adopt the project identity separately.');
      rebinds.push({ projectId: binding.projectId, newRoot: realRoot, projectUuid: binding.projectUuid ?? diskId?.projectUuid ?? null, legacyRootAliases: binding.legacyRootAliases ?? [] });
    } else {
      warnings.push(`Project ${binding.projectId} has no rootOverride; rebind required before opening locally if source root differs.`);
    }
  }

  if(bundleManifest.projectBindings.some(b=>b.allowUnityBatchmode===true))warnings.push('Unity execution permission is machine-local and must be authorized again; the import does not grant batchmode.');
  const projectFilesCount=libManifest.files.filter(e=>e.scope!=='local_data').length;
  if(projectFilesCount) warnings.push('Project artifacts remain in the bundle for explicit reconciliation with the Git checkout; import does not overwrite project files.');
  const preview = {
    projectFilesCount,
    projectFilesRestored:false,
    bundleManifestHash,
    libraryManifestHash:bundleManifest.libraryManifestSha256,
    imported: false,
    dryRun: true,
    ready: conflicts.length === 0,
    occupied,
    schemaVersion: bundleMaxSchema,
    operationalSettings,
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
  const rollbackDir = join(dirname(absData), `.ma-import-rollback-${randomUUID()}`);
  let rollbackCreated=false, mutationStarted=false, retainRollback=false,journalHash=null;
  const snapshotNames = LIBRARY_IMPORT_PATHS;
  function safeExistingTree(path){
    const st=lstatSync(path);
    if(st.isSymbolicLink() || (st.isFile() && st.nlink!==1)) bundleFail('BUNDLE_PATH_UNSAFE','Unsafe destination link: '+basename(path));
    if(st.isDirectory()) for(const child of readdirSync(path)) safeExistingTree(join(path,child));
    else if(!st.isFile()) bundleFail('BUNDLE_PATH_UNSAFE','Unsupported destination file type');
  }

  try {
    demoLock = acquireServiceLock(absData, { demo: true, port: null });
    if(requireEmptyDestination&&readdirSync(absData).some(n=>!['service.lock','demo-service.lock'].includes(n)))bundleFail('TARGET_LIBRARY_OCCUPIED','Destination must remain empty until commit');
    // Snapshot every touched path before the first write. A failure during
    // snapshot creation must NOT enter the destructive restore path.
    if (!allowOverwrite && (existsSync(targetEvents) || (existsSync(targetProjectsDir)&&readdirSync(targetProjectsDir).some(n=>PROJECT_ID_RE.test(n.slice(0,-5)))))) bundleFail('TARGET_LIBRARY_OCCUPIED','Destination changed since preview');
    mkdirSync(rollbackDir, { mode:0o700 });
    rollbackCreated=true;
    for (const name of snapshotNames) {
      const p=join(absData,name);
      // lstat also detects dangling symlinks, unlike existsSync.
      let present=true;try{lstatSync(p)}catch(e){if(e?.code==='ENOENT')present=false;else throw e;}
      if(present){safeExistingTree(p);cpSync(p,join(rollbackDir,name),{recursive:true,errorOnExist:true,force:false});}
    }
    journalHash=writeLibraryImportJournal(absData,rollbackDir);
    mutationStarted=true;

    // 1. Copy SQLite DBs cleanly
    for (const dbEntry of libManifest.databases ?? []) {
      const {full:srcDb,stat}=checkedFile(srcDir,'sqlite/'+dbEntry.name);
      if(stat.size!==dbEntry.bytes || sha256File(srcDb)!==dbEntry.sha256) bundleFail('BUNDLE_TAMPERED','Database changed since validation');
      const destDb=resolveSafeProjectPath(absData,dbEntry.name).fullPath;
      for (const sidecar of ['-wal', '-shm']) {
        if (existsSync(destDb + sidecar)) rmSync(destDb + sidecar, { force: true });
      }
      copyFileSync(srcDb, destDb);
      if (sha256File(destDb) !== dbEntry.sha256) bundleFail('IMPORT_VERIFY_FAILED', `Post-copy verification failed for ${dbEntry.name}`);
    }

    if (_failAfterDbCopy) {
      bundleFail('SIMULATED_MID_IMPORT_FAILURE', 'Simulated crash after DB copy');
    }

    // 2. Restore only individually inventoried local files. Recheck every
    // source and copied digest at the write boundary; never recurse-copy an
    // untrusted source subtree.
    if (existsSync(join(srcDir, 'local'))) {
      for (const sub of DATA_SUBDIRS) {
        const subDest=resolveSafeProjectPath(absData,sub).fullPath;
        if (existsSync(subDest)) rmSync(subDest,{recursive:true,force:true});
      }
      for (const entry of libManifest.files.filter(e=>e.scope==='local_data')) {
        const {full,stat}=checkedFile(srcDir,entry.destination);
        if (stat.size!==entry.bytes || sha256File(full)!==entry.sha256) bundleFail('BUNDLE_TAMPERED','Source changed during transfer');
        const rel=validateRelativeSafe(entry.path);
        const parent=rel.includes('/')?rel.slice(0,rel.lastIndexOf('/')):null;
        if(parent) ensureSafeDirectory(absData,parent);
        const dest=resolveSafeProjectPath(absData,rel).fullPath;
        copyFileSync(full,dest);
        if (sha256File(dest)!==entry.sha256) bundleFail('IMPORT_VERIFY_FAILED','Local file checksum mismatch: '+rel);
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
              legacyRootAliases: binding.legacyRootAliases ?? [],
              rotateToken: true,
              // Keep workspace files outside the import transaction. The
              // portable identity manifest is reviewed/adopted separately.
              materializeManifest: false,
              port: binding.port
            });
            appliedRebinds.push(res);
          }
        }
      } finally {
        db.close();
      }
    }

    for(const [name,expected] of Object.entries(operationalSettings)){
      const db=new DatabaseSync(join(absData,name),{readOnly:true});
      try{if(JSON.stringify(inspectPortablePreferences(db))!==JSON.stringify(expected))bundleFail('IMPORT_VERIFY_FAILED','Preference revisions changed during rebind: '+name)}finally{db.close()}
    }
    if(sha256File(bundleManifestPath)!==bundleManifestHash||sha256File(libManifestPath)!==bundleManifest.libraryManifestSha256)bundleFail('BUNDLE_TAMPERED','Manifest changed during import');
    // 5. Record non-secret transfer receipt
    const transferReceipt = {
      transferId: randomUUID(),
      direction: 'import',
      bundleManifestHash,
      libraryManifestHash:bundleManifest.libraryManifestSha256,
      importedAt: new Date().toISOString(),
      schemaVersion: bundleMaxSchema,
      operationalSettings,
      databasesCount: preview.databasesCount,
      filesCount: preview.filesCount,
      rebinds: appliedRebinds.map(r => ({ projectId: r.projectId, projectUuid: r.projectUuid, root: r.root, legacyRootAliases: r.legacyRootAliases }))
    };
    writeFileSync(join(absData, 'last-library-import.json'), JSON.stringify(transferReceipt, null, 2) + '\n', { mode: 0o600 });

    clearLibraryImportJournal(absData,journalHash);journalHash=null;
    return {
      imported: true,
      dryRun: false,
      schemaVersion: bundleMaxSchema,
      databasesCount: preview.databasesCount,
      filesCount: preview.filesCount,
      pendingQueueCount: preview.pendingQueueCount,
      projectFilesCount,
      projectFilesRestored:false,
      warnings,
      rebinds: appliedRebinds,
      transferReceipt
    };
  } catch (err) {
    if(mutationStarted){
      try{
        for(const name of snapshotNames){
          const targetP=join(absData,name),savedP=join(rollbackDir,name);
          if(existsSync(targetP))rmSync(targetP,{recursive:true,force:true});
          if(existsSync(savedP))cpSync(savedP,targetP,{recursive:true,errorOnExist:true,force:false});
        }
        if(journalHash){verifyLibraryImportRollback(absData,journalHash);clearLibraryImportJournal(absData,journalHash);journalHash=null;}
      }catch(rollbackError){
        retainRollback=true;
        const failure=new Error('Transfer failed and rollback is incomplete; preserve the private recovery copy at '+rollbackDir,{cause:rollbackError});
        failure.code='ROLLBACK_INCOMPLETE';
        throw failure;
      }
    }
    throw err;
  } finally {
    demoLock?.release();
    realLock.release();
    if(rollbackCreated&&!retainRollback&&!journalHash&&!existsSync(join(absData,IMPORT_RECOVERY_MARKER)))rmSync(rollbackDir,{recursive:true,force:true,maxRetries:10,retryDelay:50});
  }
}


// Compare the exact imported inventory against the currently bound clones.
// Only read source/clone; reconciliation writes exclusively to a new review folder.
function reconciliationState({bundleDir,dataDir}){
 const src=realpathSync(resolve(bundleDir)),data=realpathSync(resolve(dataDir));
 if(overlaps(src,data)||existsSync(join(data,IMPORT_RECOVERY_MARKER)))bundleFail('RECONCILIATION_BLOCKED','Complete offline recovery before reconciling');
 const receipt=readManifest(data,'last-library-import.json');
 const manifest=readManifest(src,'bundle-manifest.json'),library=readManifest(src,'library-manifest.json');
 const bundleHash=sha256File(join(src,'bundle-manifest.json')),libraryHash=sha256File(join(src,'library-manifest.json'));
 if(receipt.direction!=='import'||!HASH_RE.test(receipt.bundleManifestHash??'')||receipt.bundleManifestHash!==bundleHash||receipt.libraryManifestHash!==libraryHash||manifest.libraryManifestSha256!==libraryHash)bundleFail('RECONCILIATION_RECEIPT_MISMATCH','Select the exact bundle of the completed import (older receipts must be reconciled manually)');
 validateInventory(src,manifest,library);
 if(!Array.isArray(receipt.rebinds))bundleFail('RECONCILIATION_RECEIPT_MISMATCH','Missing imported project bindings');
 const roots=new Map();
 for(const b of manifest.projectBindings){
  const match=receipt.rebinds.filter(x=>x.projectId===b.projectId);
  if(match.length!==1||typeof match[0].root!=='string')bundleFail('RECONCILIATION_RECEIPT_MISMATCH','Missing exact imported project root');
  const binding=match[0],root=resolve(binding.root),config=readManifest(data,'projects/'+b.projectId+'.json');
  if(config.projectId!==b.projectId||typeof config.root!=='string'||resolve(config.root)!==root||config.projectUuid!==binding.projectUuid||binding.projectUuid!==b.projectUuid)bundleFail('RECONCILIATION_BINDING_CHANGED','Project binding changed since transfer: '+b.projectId);
  if(!existsSync(root)||lstatSync(root).isSymbolicLink()||!lstatSync(root).isDirectory()||realpathSync(root)!==root||overlaps(root,src)||overlaps(root,data)||[...roots.values()].some(other=>overlaps(other,root)))bundleFail('RECONCILIATION_ROOT_UNSAFE','Clone missing, unsafe or overlapping: '+b.projectId);
  const identity=readPortableProjectIdentity(root);
  if(identity&&(identity.projectUuid!==b.projectUuid||(b.identityHash&&identity.identityHash!==b.identityHash)))bundleFail('PROJECT_IDENTITY_CONFLICT','Clone identity changed: '+b.projectId);
  roots.set(b.projectId,root);
 }
 const files=[];
 for(const entry of library.files.filter(e=>e.scope!=='local_data')){
  const {full}=checkedFile(src,entry.destination);
  if(sha256File(full)!==entry.sha256)bundleFail('BUNDLE_TAMPERED','Project artifact digest differs: '+entry.destination);
  let status='missing',cloneHash=null;
  try{
   const path=resolveSafeProjectPath(roots.get(entry.scope),entry.path).fullPath;
   if(existsSync(path)){
    const st=lstatSync(path);
    if(!st.isFile()||st.nlink!==1||st.size>32*1024*1024)status='unsafe_or_oversize';
    else{cloneHash=sha256File(path);status=cloneHash===entry.sha256?'identical':'different';}
   }
  }catch{status='unsafe_or_oversize';}
  files.push({id:entry.destination,projectId:entry.scope,path:entry.path,bundleHash:entry.sha256,cloneHash,status});
 }
 const counts={identical:0,missing:0,different:0,unsafe_or_oversize:0};
 for(const file of files)counts[file.status]++;
 const previewHash=digest({src,data,receiptHash:sha256File(join(data,'last-library-import.json')),bundleHash,libraryHash,roots:[...roots],files});
 return {src,data,roots,files,counts,previewHash,transferId:receipt.transferId};
}
export function inspectLibraryReconciliation(input){
 assertServiceStopped(input.dataDir,'library reconciliation');
 const s=reconciliationState(input);
 return {action:'reconcile-preview',transferId:s.transferId,previewHash:s.previewHash,files:s.files,counts:s.counts,cloneFilesModified:false};
}
export function stageLibraryReconciliation(input){
 if(input.confirm!==true||!HASH_RE.test(input.expectedPreviewHash??'')||!Array.isArray(input.selection)||input.selection.length<1||input.selection.length>200||new Set(input.selection).size!==input.selection.length||typeof input.reviewDir!=='string'||!isAbsolute(input.reviewDir))bundleFail('INVALID_INPUT','Explicit selection, fresh review path and exact preview required');
 assertServiceStopped(input.dataDir,'library reconciliation');
 const lock=acquireServiceLock(input.dataDir,{port:null});let demo,staging=null,published=false;
 try{
  demo=acquireServiceLock(input.dataDir,{demo:true,port:null});
  const s=reconciliationState(input);
  if(s.previewHash!==input.expectedPreviewHash)bundleFail('RECONCILIATION_STALE','Bundle, receipt, bindings or clone files changed; review again');
  const target=canonicalCandidate(input.reviewDir);
  if(pathPresent(target)||[s.src,s.data,...s.roots.values()].some(root=>overlaps(root,target)))bundleFail('RECONCILIATION_TARGET_UNSAFE','Review directory must be new and outside source, data and clones');
  const chosen=input.selection.map(id=>s.files.find(x=>x.id===id));
  if(chosen.some(x=>!x||!['different','missing'].includes(x.status)))bundleFail('INVALID_INPUT','Select only safe missing or different files');
  mkdirSync(dirname(target),{recursive:true});staging=target+'.partial-'+randomUUID();mkdirSync(staging,{mode:0o700});
  const copy=(source,rel,expected)=>{
   if(sha256File(source)!==expected)bundleFail('RECONCILIATION_STALE','Selected bytes changed');
   ensureSafeDirectory(staging,dirname(rel).split(sep).join('/'));
   const dest=resolveSafeProjectPath(staging,rel).fullPath;
   copyFileSync(source,dest,constants.COPYFILE_EXCL);
   if(sha256File(dest)!==expected)bundleFail('RECONCILIATION_VERIFY_FAILED','Review copy digest differs');
  };
  for(const f of chosen){
   copy(checkedFile(s.src,f.id).full,'from-bundle/'+f.projectId+'/'+f.path,f.bundleHash);
   if(f.status==='different')copy(resolveSafeProjectPath(s.roots.get(f.projectId),f.path,{allowMissingLeaf:false}).fullPath,'from-clone/'+f.projectId+'/'+f.path,f.cloneHash);
  }
  if(reconciliationState(input).previewHash!==s.previewHash)bundleFail('RECONCILIATION_STALE','Source changed during staging');
  const receipt={reviewId:randomUUID(),transferId:s.transferId,previewHash:s.previewHash,createdAt:new Date().toISOString(),files:chosen,cloneFilesModified:false};
  const raw=JSON.stringify(receipt,null,2)+'\n';
  writeFileSync(join(staging,'reconciliation-receipt.json'),raw,{flag:'wx',mode:0o600,flush:true});
  if(pathPresent(target))bundleFail('RECONCILIATION_TARGET_UNSAFE','Review destination appeared during staging');
  renameSync(staging,target);published=true;
  return {action:'reconcile-stage',staged:true,target,receipt,receiptPath:join(target,'reconciliation-receipt.json'),receiptHash:sha256File(join(target,'reconciliation-receipt.json')),cloneFilesModified:false};
 }finally{if(staging&&!published)rmSync(staging,{recursive:true,force:true});demo?.release();lock.release();}
}
