import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync, lstatSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const APP_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

export function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function createBackup({
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive'),
  targetDir = null
} = {}) {
  const target = resolve(targetDir ?? join(dataDir, 'backups', new Date().toISOString().replace(/[:.]/g, '-')+'-'+randomUUID().slice(0,8)));
  mkdirSync(target, { recursive: true,mode:0o700 });
  if(!lstatSync(target).isDirectory()||readdirSync(target).length)throw Error('Backup destination already occupied');
  const marker=join(target,'.backup-in-progress');
  writeFileSync(marker,'in progress\n',{flag:'wx',mode:0o600});
  try{
  const files = [];
  for (const name of ['events.sqlite', 'knowledge.sqlite', 'demo.sqlite', 'demo-knowledge.sqlite']) {
    const src = join(dataDir, name);
    if (!existsSync(src)) continue;
    if(!lstatSync(src).isFile())throw Error('Backup source must be a regular database file: '+name);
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
      if(!verDb.prepare('PRAGMA integrity_check').all().every(row=>row.integrity_check==='ok'))throw Error('Backup database integrity check failed: '+name);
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
  const projectsMeta = [],metadataOmissions=[];
  if (existsSync(projDir)) {
    for (const n of readdirSync(projDir)) {
      if (!/^project-[a-f0-9]{16}\.json$/.test(n)) continue;
      try {
        const configPath=join(projDir,n);
        if(!lstatSync(configPath).isFile())throw Error('Non-regular project config');
        const c = JSON.parse(readFileSync(configPath, 'utf8'));
        if(c.projectId!==n.slice(0,-5)||typeof c.root!=='string'||!Number.isInteger(c.port)||c.port<1||c.port>65535)throw Error('Invalid metadata');
        projectsMeta.push({ projectId: c.projectId, root: c.root, port: c.port });
      } catch {
        metadataOmissions.push(n);
      }
    }
  }
  const metaName = 'projects-metadata.json';
  const metaPath = join(target, metaName);
  writeFileSync(metaPath, JSON.stringify({ projects: projectsMeta }, null, 2) + '\n',{flag:'wx',mode:0o600});
  files.push({ name: metaName, sha256: sha256File(metaPath), bytes: statSync(metaPath).size });

  const manifest = {
    schemaVersion: 1,
    appVersion: APP_VERSION,
    scope: 'sqlite+metadata-no-secrets',
    credentialsIncluded: false,
    consistency: 'individual_sqlite_snapshots',
    metadataOmissions,
    limitations:['Configuration credentials are excluded; database contents are not secret-scanned.','Individual database snapshots are not a coordinated whole-library backup; use createLibrarySnapshot for offline coordinated capture.'],
    createdAt: new Date().toISOString(),
    files
  };
  writeFileSync(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n',{flag:'wx',mode:0o600});
  return { target, manifest };
  }finally{rmSync(marker,{force:true})}
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const res = createBackup({ targetDir: process.argv[2] ?? null });
  console.log('SQLite backup: ' + res.target + ' (manifest verified, no credentials copied)');
}
