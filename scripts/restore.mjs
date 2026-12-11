import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, copyFileSync, rmSync, readFileSync, renameSync,writeFileSync,lstatSync,statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createBackup, sha256File } from './backup.mjs';
import { LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { assertServiceStopped,acquireServiceLock } from './service-lock.mjs';
import {rotateDeviceEpoch} from '../packages/adapter-antigravity/shared-epoch.mjs';
import {reconcileRestoreUnderLock} from './restore-recovery.mjs';

const ALLOWED_BACKUP_FILES = new Set([
  'events.sqlite',
  'knowledge.sqlite',
  'demo.sqlite',
  'demo-knowledge.sqlite',
  'projects-metadata.json'
]);

export function restoreBackup({
  backupDir,
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive'),
  confirm = false,
  _afterSwapFile = null
}) {
  if (!backupDir) throw new Error('Backup directory required');
  const srcDir = resolve(backupDir);
  const manifestPath = join(srcDir, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error('Missing manifest.json in backup directory');
  if(existsSync(join(srcDir,'.backup-in-progress'))||!lstatSync(manifestPath).isFile())throw Error('Backup is incomplete or manifest is not a regular file');

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.files) || !manifest.files.length || new Set(manifest.files.map(e=>e?.name)).size!==manifest.files.length) {
    throw new Error('Invalid backup manifest');
  }

  const absData = resolve(dataDir);
  mkdirSync(dirname(absData), { recursive: true });
  const staging = join(dirname(absData), `.ma-restore-stage-${randomUUID().slice(0, 8)}`);
  const preSwap = join(dirname(absData), `.ma-restore-preswap-${randomUUID().slice(0, 8)}`);
  mkdirSync(staging, { recursive: true });
  let maintenanceLock=null,demoLock=null,preserveRecovery=false;

  try {
    const preview = [];
    for (const entry of manifest.files) {
      if (typeof entry.name !== 'string' || !ALLOWED_BACKUP_FILES.has(entry.name)) {
        throw new Error('Disallowed filename in backup manifest: ' + entry.name);
      }
      const srcFile = join(srcDir, entry.name);
      if (!existsSync(srcFile)) throw new Error('Missing backup file: ' + entry.name);
      if(!lstatSync(srcFile).isFile())throw Error('Backup entry is not a regular file: '+entry.name);
      const stagedFile = join(staging, entry.name);
      copyFileSync(srcFile, stagedFile);
      const actualHash = sha256File(stagedFile);
      if (actualHash !== entry.sha256||(entry.bytes!==undefined&&entry.bytes!==statSync(stagedFile).size)) {
        throw new Error(`Checksum mismatch for ${entry.name}: backup is corrupted or tampered`);
      }

      if (entry.name.endsWith('.sqlite')) {
        const db = new DatabaseSync(stagedFile, { readOnly: true });
        try {
          const ic = db.prepare('PRAGMA integrity_check').get();
          if (ic?.integrity_check !== 'ok') {
            throw new Error(`SQLite integrity check failed for ${entry.name}`);
          }
          const ver = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
          if(entry.schemaVersion!==undefined&&entry.schemaVersion!==ver)throw Error('Backup schema metadata mismatch for '+entry.name);
          if (ver > LATEST_SCHEMA_VERSION) {
            throw new Error(`Backup schema v${ver} exceeds supported v${LATEST_SCHEMA_VERSION}`);
          }
          preview.push({ file: entry.name, integrity: 'ok', schemaVersion: ver });
        } finally {
          db.close();
        }
      } else {
        preview.push({ file: entry.name, integrity: 'sha256-ok' });
      }
    }

    if (!confirm) {
      return { restored: false, dryRun: true, manifest, preview };
    }

    // Require service stopped before mutating active SQLite databases or WAL/SHM sidecars
    assertServiceStopped(absData, 'restoring backup');
    if(existsSync(join(absData,'restore-recovery.json')))throw Error('Previous restore requires recovery');
    maintenanceLock=acquireServiceLock(absData,{port:null});
    demoLock=acquireServiceLock(absData,{demo:true,port:null});

    mkdirSync(absData, { recursive: true });
    // A historical database must never resurrect an old device credential.
    // Fence all grants before the swap, and preserve the fence even if restore fails.
    if(manifest.files.some(e=>e.name==='events.sqlite'))rotateDeviceEpoch(absData);
    let preRestoreBackup = null;
    if (existsSync(join(absData, 'events.sqlite'))) {
      preRestoreBackup = createBackup({ dataDir: absData }).target;
    }

    // Save exact pre-swap DB files + WAL/SHM sidecars so failed swaps roll back atomically
    mkdirSync(preSwap, { recursive: true });
    const sqliteEntries = manifest.files.filter(e => e.name.endsWith('.sqlite'));
    const savedOriginals = [];
    for (const entry of sqliteEntries) {
      for (const suffix of ['', '-wal', '-shm']) {
        const fileName = entry.name + suffix;
        const origPath = join(absData, fileName);
        if (existsSync(origPath)) {
          const savedPath = join(preSwap, fileName);
          copyFileSync(origPath, savedPath);
          savedOriginals.push({ fileName, origPath, savedPath });
        }
      }
    }

    const recoveryMarker=join(absData,'restore-recovery.json');
    writeFileSync(recoveryMarker,JSON.stringify({schemaVersion:2,preSwap,staging,incoming:sqliteEntries.map(e=>({name:e.name,sha256:e.sha256})),files:savedOriginals.map(x=>({name:x.fileName,sha256:sha256File(x.savedPath)})),createdAt:new Date().toISOString()}),{flag:'wx',mode:0o600});
    const markerHash=sha256File(recoveryMarker);
    preserveRecovery=true;
    try {
      for (let i = 0; i < sqliteEntries.length; i++) {
        const entry = sqliteEntries[i];
        const dest = join(absData, entry.name);
        for (const sidecar of [dest + '-wal', dest + '-shm']) {
          if (existsSync(sidecar)) rmSync(sidecar, { force: true });
        }
        const stagedFile = join(staging, entry.name);
        const tempDest = dest + '.restoring';
        copyFileSync(stagedFile, tempDest);
        renameSync(tempDest, dest);
        if (typeof _afterSwapFile === 'function') {
          _afterSwapFile(entry.name, i);
        }
      }
    } catch (err) {
      // Reconcile by before/after hashes, never overwrite an unknown human edit.
      try { reconcileRestoreUnderLock(absData,markerHash); }
      catch (recoveryError) { throw Error('Restore incomplete; manual recovery required: '+recoveryError.message); }
      preserveRecovery=false;
      throw err;
    }
    for(const entry of sqliteEntries)if(sha256File(join(absData,entry.name))!==entry.sha256)throw Error('Restore target changed before commit');
    if(sha256File(recoveryMarker)!==markerHash)throw Error('Restore journal changed before commit');
    rmSync(recoveryMarker);
    preserveRecovery=false;

    return { restored: true, dryRun: false, preRestoreBackup, preview };
  } finally {
    demoLock?.release();maintenanceLock?.release();
    if(!preserveRecovery){rmSync(staging, { recursive: true, force: true });rmSync(preSwap, { recursive: true, force: true });}
    else console.error('Restore incomplete; retain recovery snapshots: '+preSwap+' and '+staging);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const confirm = args.includes('--confirm');
  const dataIdx = args.indexOf('--data');
  const dataDir = dataIdx >= 0 ? args[dataIdx + 1] : undefined;
  const backupDir = args.find(a => !a.startsWith('--') && (dataIdx < 0 || a !== args[dataIdx + 1]));
  const res = restoreBackup({ backupDir, dataDir, confirm });
  console.log(JSON.stringify(res, null, 2));
}
