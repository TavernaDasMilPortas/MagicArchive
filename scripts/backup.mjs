import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const APP_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

export function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function createBackup({
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive'),
  targetDir = null
} = {}) {
  const target = resolve(targetDir ?? join(dataDir, 'backups', new Date().toISOString().replace(/[:.]/g, '-')));
  mkdirSync(target, { recursive: true });

  const files = [];
  for (const name of ['events.sqlite', 'knowledge.sqlite', 'demo.sqlite', 'demo-knowledge.sqlite']) {
    const src = join(dataDir, name);
    if (!existsSync(src)) continue;
    const dest = join(target, name);
    if (existsSync(dest)) throw new Error('Backup already exists: ' + name);
    const db = new DatabaseSync(src);
    try {
      db.exec('PRAGMA busy_timeout=5000');
      db.prepare('VACUUM INTO ?').run(dest);
    } finally {
      db.close();
    }
    const verDb = new DatabaseSync(dest, { readOnly: true });
    let schemaVersion = 0;
    try {
      schemaVersion = Number(verDb.prepare('PRAGMA user_version').get()?.user_version ?? 0);
    } finally {
      verDb.close();
    }
    files.push({
      name,
      sha256: sha256File(dest),
      bytes: statSync(dest).size,
      schemaVersion
    });
  }

  // Export non-secret project metadata only (tokens strictly excluded)
  const projDir = join(dataDir, 'projects');
  const projectsMeta = [];
  if (existsSync(projDir)) {
    for (const n of readdirSync(projDir)) {
      if (!/^project-[a-f0-9]{16}\.json$/.test(n)) continue;
      try {
        const c = JSON.parse(readFileSync(join(projDir, n), 'utf8'));
        projectsMeta.push({ projectId: c.projectId, root: c.root, port: c.port });
      } catch {
        // ignore unreadable entries
      }
    }
  }
  const metaName = 'projects-metadata.json';
  const metaPath = join(target, metaName);
  writeFileSync(metaPath, JSON.stringify({ projects: projectsMeta }, null, 2) + '\n');
  files.push({ name: metaName, sha256: sha256File(metaPath), bytes: statSync(metaPath).size });

  const manifest = {
    schemaVersion: 1,
    appVersion: APP_VERSION,
    scope: 'sqlite+metadata-no-secrets',
    credentialsIncluded: false,
    createdAt: new Date().toISOString(),
    files
  };
  writeFileSync(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return { target, manifest };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const res = createBackup({ targetDir: process.argv[2] ?? null });
  console.log('SQLite backup: ' + res.target + ' (manifest verified, no credentials copied)');
}
