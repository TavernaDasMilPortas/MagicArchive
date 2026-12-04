import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, copyFileSync, rmSync, readFileSync, mkdtempSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createBackup, sha256File } from './backup.mjs';
import { LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';

export function restoreBackup({
  backupDir,
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive'),
  confirm = false
}) {
  if (!backupDir) throw new Error('Backup directory required');
  const srcDir = resolve(backupDir);
  const manifestPath = join(srcDir, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error('Missing manifest.json in backup directory');

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.files) || !manifest.files.length) {
    throw new Error('Invalid backup manifest');
  }

  const staging = mkdtempSync(join(tmpdir(), 'ma-restore-'));
  try {
    const preview = [];
    for (const entry of manifest.files) {
      if (entry.name.includes('..') || entry.name.includes('/') || entry.name.includes('\\')) {
        throw new Error('Invalid filename in manifest: ' + entry.name);
      }
      const srcFile = join(srcDir, entry.name);
      if (!existsSync(srcFile)) throw new Error('Missing backup file: ' + entry.name);
      const stagedFile = join(staging, entry.name);
      copyFileSync(srcFile, stagedFile);
      const actualHash = sha256File(stagedFile);
      if (actualHash !== entry.sha256) {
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

    mkdirSync(dataDir, { recursive: true });
    let preRestoreBackup = null;
    if (existsSync(join(dataDir, 'events.sqlite'))) {
      preRestoreBackup = createBackup({ dataDir }).target;
    }

    for (const entry of manifest.files) {
      if (!entry.name.endsWith('.sqlite')) continue;
      const dest = join(dataDir, entry.name);
      for (const sidecar of [dest + '-wal', dest + '-shm']) {
        if (existsSync(sidecar)) rmSync(sidecar, { force: true });
      }
      const stagedFile = join(staging, entry.name);
      const tempDest = dest + '.restoring';
      copyFileSync(stagedFile, tempDest);
      renameSync(tempDest, dest);
    }

    return { restored: true, dryRun: false, preRestoreBackup, preview };
  } finally {
    rmSync(staging, { recursive: true, force: true });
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
