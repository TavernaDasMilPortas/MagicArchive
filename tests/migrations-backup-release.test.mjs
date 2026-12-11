import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { applyMigrations, getSchemaVersion, listAppliedMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { openStore } from '../apps/local-service/store.mjs';
import {ensureProjectScope} from '../apps/local-service/services/scopes.mjs';
import { createBackup } from '../scripts/backup.mjs';
import { restoreBackup } from '../scripts/restore.mjs';
import { runRetention,rollbackRetention } from '../scripts/retention.mjs';
import { buildRelease } from '../scripts/release/build-release.mjs';
import { applyUpdate } from '../scripts/update.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

test('SQLite migrations upgrade v0.2 database transactionally while preserving existing events', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-mig-'));
  const dbPath = join(dir, 'events.sqlite');
  try {
    // Create a legacy v0.2 DB (user_version=1, events table only)
    const legacy = new DatabaseSync(dbPath);
    legacy.exec('PRAGMA journal_mode=WAL; CREATE TABLE events(cursor INTEGER PRIMARY KEY AUTOINCREMENT, project TEXT NOT NULL, event_id TEXT NOT NULL UNIQUE, body TEXT NOT NULL); PRAGMA user_version=1;');
    legacy.prepare('INSERT INTO events(project, event_id, body) VALUES(?, ?, ?)').run(
      'project-1234567890abcdef',
      'legacy-evt-1',
      JSON.stringify({
        schemaVersion: 1,
        eventId: 'legacy-evt-1',
        eventType: 'run.started',
        projectId: 'project-1234567890abcdef',
        sessionId: 's0',
        runId: 'r0',
        agentDefinitionId: 'guild.archmage',
        source: 'agent',
        occurredAt: '2026-01-01T00:00:00.000Z',
        receivedAt: '2026-01-01T00:00:00.000Z',
        payload: { title: 'Legacy Run' },
        evidenceRefs: []
      })
    );
    legacy.close();

    const store = openStore(dbPath);
    try {
      assert.equal(store.schemaVersion(), LATEST_SCHEMA_VERSION);
      assert.equal(getSchemaVersion(store.db), LATEST_SCHEMA_VERSION);
      const migrations = listAppliedMigrations(store.db);
      assert(migrations.some(m => m.version === 2));
      assert(migrations.some(m => m.version === 3));
      const snap = store.replay('project-1234567890abcdef');
      assert.equal(snap.runs.length, 1);
      assert.equal(snap.runs[0].id, 'r0');
    } finally {
      store.close();
    }

    // Refuse opening database from a newer unsupported future version
    const future = new DatabaseSync(dbPath);
    future.exec('PRAGMA user_version=99;');
    assert.throws(() => applyMigrations(future), /newer than supported/);
    future.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('backup manifest excludes credentials, restore verifies SHA-256 and rejects tampered backups', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-bak-'));
  const dataDir = join(dir, 'data');
  const backupDir = join(dir, 'backup-out');
  mkdirSync(join(dataDir, 'projects'), { recursive: true });
  writeFileSync(join(dataDir, 'projects', 'project-1234567890abcdef.json'), JSON.stringify({
    projectId: 'project-1234567890abcdef',
    root: dir,
    port: 47831,
    token: 'super-secret-token-should-not-copy'
  }));

  let store = openStore(join(dataDir, 'events.sqlite'));
  store.append({
    eventId: 'bak-evt-1',
    eventType: 'run.started',
    projectId: 'project-1234567890abcdef',
    sessionId: 's1',
    runId: 'r1',
    agentDefinitionId: 'guild.archmage',
    source: 'agent',
    payload: { title: 'Before Backup' }
  });
  store.close();

  try {
    const res = createBackup({ dataDir, targetDir: backupDir });
    assert.equal(res.manifest.credentialsIncluded, false);
    assert.equal(res.manifest.consistency,'individual_sqlite_snapshots');
    assert.throws(()=>createBackup({dataDir,targetDir:backupDir}),/Backup destination already occupied/);
    const manifestText = readFileSync(join(backupDir, 'manifest.json'), 'utf8');
    const metaText = readFileSync(join(backupDir, 'projects-metadata.json'), 'utf8');
    assert(!manifestText.includes('super-secret-token'));
    assert(!metaText.includes('super-secret-token'));

    // Metadata-only or partial destinations cannot be silently reused.
    const occupied=join(dir,'occupied-backup');mkdirSync(occupied);writeFileSync(join(occupied,'manifest.json'),'previous manifest');
    assert.throws(()=>createBackup({dataDir,targetDir:occupied}),/Backup destination already occupied/);
    assert.equal(readFileSync(join(occupied,'manifest.json'),'utf8'),'previous manifest');
    const manifestPath=join(backupDir,'manifest.json');
    const changed=JSON.parse(manifestText);changed.files.find(f=>f.name==='events.sqlite').schemaVersion+=1;
    writeFileSync(manifestPath,JSON.stringify(changed));
    assert.throws(()=>restoreBackup({backupDir,dataDir,confirm:false}),/Backup schema metadata mismatch/);
    writeFileSync(manifestPath,manifestText);
    // Dry-run preview works without modifying DB
    const dry = restoreBackup({ backupDir, dataDir, confirm: false });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.restored, false);

    // Mutate DB after backup, then restore with --confirm
    store = openStore(join(dataDir, 'events.sqlite'));
    store.append({
      eventId: 'bak-evt-2',
      eventType: 'run.started',
      projectId: 'project-1234567890abcdef',
      sessionId: 's1',
      runId: 'r2',
      agentDefinitionId: 'guild.archmage',
      source: 'agent',
      payload: { title: 'After Backup' }
    });
    store.close();

    const restored = restoreBackup({ backupDir, dataDir, confirm: true });
    assert.equal(restored.restored, true);
    store = openStore(join(dataDir, 'events.sqlite'));
    const runs = store.replay('project-1234567890abcdef').runs;
    assert.equal(runs.length, 1);
    assert.equal(runs[0].id, 'r1');
    store.close();

    // Tampered backup must be rejected
    writeFileSync(join(backupDir, 'events.sqlite'), 'corrupted-bytes');
    assert.throws(() => restoreBackup({ backupDir, dataDir, confirm: true }), /Checksum mismatch|integrity/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('retention requires verified export archive before purging old events', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-ret-'));
  const dataDir = join(dir, 'data');
  const exportDir = join(dir, 'exports');
  const store = openStore(join(dataDir, 'events.sqlite'));
  try {
    const oldTs = new Date(Date.now() - 120 * 86400_000).toISOString();
    store.db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)').run(
      'project-1234567890abcdef',ensureProjectScope(store.db,'project-1234567890abcdef'),
      'old-tool-evt',
      JSON.stringify({
        schemaVersion: 1,
        eventId: 'old-tool-evt',
        eventType: 'tool.finished',
        projectId: 'project-1234567890abcdef',
        sessionId: 's1',
        runId: 'r1',
        agentDefinitionId: 'guild.archmage',
        source: 'hook',
        occurredAt: oldTs,
        receivedAt: oldTs,
        payload: { toolName: 'read_file' },
        evidenceRefs: []
      })
    );
    store.close();

    assert.throws(() => runRetention({ dataDir, days: 90, apply: true }), /Refusing to purge/);
    const res = runRetention({ dataDir, days: 90, exportDir, apply: true });
    assert.equal(res.purged, 1);
    assert(existsSync(res.archivePath));
    const archiveBytes=readFileSync(res.archivePath,'utf8');
    const preview=rollbackRetention({archivePath:res.archivePath,dataDir});
    assert.equal(preview.dryRun,true);
    assert.equal(preview.archiveSha256,res.archiveSha256);
    assert.throws(()=>rollbackRetention({archivePath:res.archivePath,dataDir,confirm:true,expectedSha256:'0'.repeat(64)}),/Exact retention archive/);
    const original=JSON.parse(archiveBytes).events[0];
    assert.equal(rollbackRetention({archivePath:res.archivePath,dataDir,confirm:true,expectedSha256:res.archiveSha256}).restored,1);
    assert.equal(rollbackRetention({archivePath:res.archivePath,dataDir,confirm:true,expectedSha256:res.archiveSha256}).alreadyPresent,1);
    const reopened=openStore(join(dataDir,'events.sqlite'));
    try{
      assert.equal(reopened.db.prepare('SELECT body FROM events WHERE event_id=?').get(original.eventId).body,original.body);
      reopened.db.prepare('UPDATE events SET body=? WHERE event_id=?').run(JSON.stringify({...JSON.parse(original.body),payload:{toolName:'human correction'}}),original.eventId);
    }finally{reopened.close()}
    assert.throws(()=>rollbackRetention({archivePath:res.archivePath,dataDir,confirm:true,expectedSha256:res.archiveSha256}),/Retention restore conflict/);
    assert.equal(readFileSync(res.archivePath,'utf8'),archiveBytes);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('release packager and updater verify SHA-256 and roll back on failed health check', { timeout: 90000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rel-'));
  const relOut = join(dir, 'rel');
  const targetDir = join(dir, 'installed');
  mkdirSync(join(targetDir, 'apps/local-service'), { recursive: true });
  writeFileSync(join(targetDir, 'package.json'), JSON.stringify({ name: 'magicarchive', version: '0.2.0' }));
  writeFileSync(join(targetDir, 'apps/local-service/server.mjs'), '// v0.2.0 sentinel');

  try {
    const built = buildRelease({ outDir: relOut, dryRun: false, zip: true });
    assert(existsSync(built.zipPath));
    assert(built.zipSha256.length === 64);

    // Wrong hash rejected before touching target
    await assert.rejects(() => applyUpdate({ zipPath: built.zipPath, expectedSha256: '0'.repeat(64), targetDir }), /SHA-256 mismatch/);
    assert.equal(readFileSync(join(targetDir, 'apps/local-service/server.mjs'), 'utf8'), '// v0.2.0 sentinel');

    // Failed health check triggers automatic rollback to v0.2.0 sentinel AND removes newly added files
    const rb = await applyUpdate({
      zipPath: built.zipPath,
      expectedSha256: built.zipSha256,
      targetDir,
      healthCheck: () => { throw new Error('Simulated startup failure'); }
    });
    assert.equal(rb.updated, false);
    assert.equal(rb.rolledBack, true);
    assert.equal(readFileSync(join(targetDir, 'apps/local-service/server.mjs'), 'utf8'), '// v0.2.0 sentinel');
    assert(!existsSync(join(targetDir, 'apps/dashboard/dist/index.html')), 'Rollback must delete newly introduced files');

    // A divergent file created/edited during health check must survive a failed update.
    const divergent=join(dir,'divergent-install');
    mkdirSync(join(divergent,'apps/local-service'),{recursive:true});
    writeFileSync(join(divergent,'package.json'),JSON.stringify({name:'magicarchive',version:'0.2.0'}));
    writeFileSync(join(divergent,'apps/local-service/server.mjs'),'// original');
    const humanFile=join(divergent,'apps/local-service/server.mjs');
    const extra=join(divergent,'human-notes.txt');
    await assert.rejects(()=>applyUpdate({
      zipPath:built.zipPath,expectedSha256:built.zipSha256,targetDir:divergent,
      healthCheck:()=>{writeFileSync(humanFile,'// concurrent human edit');writeFileSync(extra,'human notes');throw Error('Failed boot')}
    }),/Rollback incomplete; keep recovery/);
    assert.equal(readFileSync(humanFile,'utf8'),'// concurrent human edit');
    assert.equal(readFileSync(extra,'utf8'),'human notes');
    const {readdirSync}=await import('node:fs');
    const journalName=readdirSync(dir).find(name=>name.startsWith('.ma-update-journal-'));
    assert.ok(journalName);
    const journal=JSON.parse(readFileSync(join(dir,journalName),'utf8'));
    assert.equal(journal.schemaVersion,2);
    assert.equal(journal.targetDir,divergent);
    assert.equal(readFileSync(join(journal.previousBackup,'apps/local-service/server.mjs'),'utf8'),'// original');
    // Passing update upgrades cleanly and passes real live HTTP healthCheck
    const ok = await applyUpdate({ zipPath: built.zipPath, expectedSha256: built.zipSha256, targetDir });
    assert.equal(ok.updated, true);
    assert.equal(ok.rolledBack, false);
    assert(existsSync(join(targetDir, 'apps/dashboard/dist/index.html')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('export endpoint redacts secret keys in payloads', { timeout: 15000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-exp-'));
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise(r => s.close(r));

  const projectId = 'project-1234567890abcdef';
  const token = 'd'.repeat(64);
  mkdirSync(join(data, 'projects'));
  writeFileSync(join(data, 'projects', projectId + '.json'), JSON.stringify({ data, root: data, projectId, token, port }));

  const proc = spawn(process.execPath, ['apps/local-service/server.mjs'], {
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  proc.stdout.on('data', d => { out += d; });
  proc.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    const admin = readFileSync(join(data, 'token'), 'utf8').trim();
    const url = 'http://127.0.0.1:' + port;
    await fetch(url + '/api/events', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'red-1',
        eventType: 'run.started',
        projectId,
        sessionId: 's1',
        runId: 'r1',
        agentDefinitionId: 'guild.archmage',
        source: 'agent',
        payload: { title: 'Safe', apiKey: 'leak-1234', nested: { authorization: 'Bearer abcdef1234567890abcd' } }
      })
    });

    const exp = await fetch(url + '/api/export?project=' + projectId, {
      headers: { Authorization: 'Bearer ' + admin }
    }).then(r => r.json());
    assert.equal(exp.redacted, true);
    const text = JSON.stringify(exp);
    assert(!text.includes('leak-1234'));
    assert(!text.includes('abcdef1234567890abcd'));
  } finally {
    proc.kill();
    await once(proc, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
  }
});
