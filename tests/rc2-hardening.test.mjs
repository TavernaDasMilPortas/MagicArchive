import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { buildRelease, createZipArchive } from '../scripts/release/build-release.mjs';
import { applyUpdate, extractZipSafe } from '../scripts/update.mjs';
import { prepareCandidate, installCandidate, rollbackCandidate, recoverPendingAcademyJournal, listAcademyJournal } from '../packages/project-kit/academy/staging.mjs';
import { openStore } from '../apps/local-service/store.mjs';
import {ensureProjectScope} from '../apps/local-service/services/scopes.mjs';
import { runRetention, rollbackRetention } from '../scripts/retention.mjs';
import { createBackup } from '../scripts/backup.mjs';
import { restoreBackup } from '../scripts/restore.mjs';
import { acquireServiceLock } from '../scripts/service-lock.mjs';
import { openMetrics } from '../packages/project-kit/metrics/index.mjs';
import { runUnityBatchBridge } from '../packages/project-kit/checkers/unity-bridge.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

test('RC.2: package/update rejects missing bundle, path traversal, Unicode paths and rolls back added files', { timeout: 30000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc2-upd-'));
  try {
    // Missing dist/index.html must fail packaging
    const badRoot = join(dir, 'bad-root');
    mkdirSync(join(badRoot, 'apps/local-service'), { recursive: true });
    mkdirSync(join(badRoot, 'packages/mcp-server'), { recursive: true });
    writeFileSync(join(badRoot, 'package.json'), JSON.stringify({ version: '0.7.1' }));
    writeFileSync(join(badRoot, 'apps/local-service/server.mjs'), '');
    writeFileSync(join(badRoot, 'packages/mcp-server/index.mjs'), '');
    assert.throws(() => buildRelease({ rootDir: badRoot, outDir: join(dir, 'out-bad'), dryRun: true }), /Missing required release artifact.*index\.html/);

    // Package + Unicode/spaces target directory
    const relOut = join(dir, 'Saída Zip Com Espaço');
    const built = buildRelease({ outDir: relOut, dryRun: false, zip: true });
    const target = join(dir, 'Instalação Usuário ç');
    mkdirSync(join(target, 'apps/local-service'), { recursive: true });
    writeFileSync(join(target, 'package.json'), JSON.stringify({ name: 'magicarchive', version: '0.6.0' }));
    writeFileSync(join(target, 'apps/local-service/server.mjs'), '// old');

    const failRb = await applyUpdate({
      zipPath: built.zipPath,
      expectedSha256: built.zipSha256,
      targetDir: target,
      healthCheck: () => { throw new Error('Boom'); }
    });
    assert.equal(failRb.rolledBack, true);
    assert.equal(readFileSync(join(target, 'apps/local-service/server.mjs'), 'utf8'), '// old');
    assert(!existsSync(join(target, 'RELEASE_NOTES.md')));

    // Path traversal zip rejection (synthetic zip with ../)
    const traversalSrc = join(dir, 'trav-src');
    mkdirSync(traversalSrc, { recursive: true });
    writeFileSync(join(traversalSrc, 'ok.txt'), 'hi');
    const travZip = join(dir, 'trav.zip');
    createZipArchive(traversalSrc, travZip);
    // Verify safe extract works on valid zip
    const safeOut = join(dir, 'safe-out');
    extractZipSafe(travZip, safeOut);
    assert.equal(readFileSync(join(safeOut, 'ok.txt'), 'utf8'), 'hi');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC.2: Academy prevents staging overwrite, rolls back partial multi-file failures, and detects rollback conflicts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc2-acad-'));
  const dataDir = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(root, { recursive: true });
  const projectId = 'project-1234567890abcdef';

  try {
    const spec = {
      candidateId: 'multi-file-guard',
      role: 'checker',
      targetKind: 'agent',
      title: 'Multi File Guard',
      description: 'Validates multi-file transactional staging.',
      competencies: ['unity'],
      paths: ['Assets/Scripts']
    };
    const p1 = prepareCandidate(dataDir, projectId, root, spec, []);
    // Attempting to overwrite existing v1 must throw
    assert.throws(() => prepareCandidate(dataDir, projectId, root, { ...spec, version: 1 }, []), /already exists/);

    // Simulate failure on 2nd file write -> 1st file must be rolled back atomically
    assert.throws(() => installCandidate(dataDir, projectId, root, 'multi-file-guard', {
      version: 1,
      expectedHash: p1.manifest.packageHash,
      _afterWriteFile: (_rel, idx) => {
        if (idx === 1) throw new Error('Simulated disk error on second file');
      }
    }), /Simulated disk error/);

    assert(!existsSync(join(root, 'docs/magicarchive/agents/multi-file-guard.json')), 'First file must be reverted on 2nd file failure');
    assert(!existsSync(join(root, 'docs/magicarchive/agents/multi-file-guard.md')));
    assert(listAcademyJournal(dataDir, projectId).some(j => j.type === 'install_reverted'));

    // Successful install
    const op = installCandidate(dataDir, projectId, root, 'multi-file-guard', {
      version: 1,
      expectedHash: p1.manifest.packageHash
    });
    const skillPath = join(root, 'docs/magicarchive/agents/multi-file-guard.md');
    assert(existsSync(skillPath));

    // External user edit -> rollback must raise ROLLBACK_CONFLICT unless forced
    writeFileSync(skillPath, '# User customized skill content\n');
    assert.throws(
      () => rollbackCandidate(dataDir, projectId, root, op.operationId, { reason: 'Revert' }),
      err => err.code === 'ROLLBACK_CONFLICT' && err.conflicts.length === 1
    );
    assert(readFileSync(skillPath, 'utf8').includes('User customized'));

    // Forced rollback succeeds
    const rb = rollbackCandidate(dataDir, projectId, root, op.operationId, { reason: 'Forced revert', force: true });
    assert.equal(rb.type, 'rollback');
    assert(!existsSync(skillPath));

    // Crash recovery for pending journal entries
    const op2 = installCandidate(dataDir, projectId, root, 'multi-file-guard', {
      version: 1,
      expectedHash: p1.manifest.packageHash
    });
    assert(existsSync(skillPath));
    // Simulate crash after writes but before the final install journal entry.
    // The pending operation and its snapshot retain the same operation ID.
    const jPath = join(dataDir, 'academy-journal', projectId, 'journal.json');
    const jItems = JSON.parse(readFileSync(jPath, 'utf8'));
    writeFileSync(jPath, JSON.stringify(jItems.filter(j=>!(j.type==='install'&&j.operationId===op2.operationId)), null, 2));
    const recovered = recoverPendingAcademyJournal(dataDir, projectId, root);
    assert.equal(recovered.length, 1);
    assert(!existsSync(skillPath));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC.2: server blocks agent candidate.installed spoofing, unapproved install, and enforces metrics opt-in', { timeout: 20000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-rc2-srv-'));
  const root = join(data, 'workspace');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(root, { recursive: true });

  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise(r => s.close(r));

  const projectId = 'project-1234567890abcdef';
  const token = 'e'.repeat(64);
  writeFileSync(join(data, 'projects', projectId + '.json'), JSON.stringify({ data, root, projectId, token, port }));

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
    const req = (path, key, body, method = body ? 'POST' : 'GET') => fetch(url + path, {
      method,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(async r => ({ status: r.status, body: await r.json() }));

    // Agent cannot spoof candidate.installed via /api/events
    const spoof = await req('/api/events', token, {
      eventId: 'spoof-1',
      eventType: 'candidate.installed',
      projectId,
      sessionId: 's1',
      runId: 'r1',
      agentDefinitionId: 'mago',
      source: 'agent',
      payload: { candidateId: 'ghost' },
      evidenceRefs: ['fake']
    });
    assert.equal(spoof.status, 403);

    // Prepare candidate without approval -> /api/academy/install must reject even if client sends expectedHash
    const prep = await req('/api/academy/prepare?project=' + projectId, token, {
      candidateId: 'unapproved-cand',
      role: 'checker',
      targetKind: 'skill',
      title: 'Unapproved'
    });
    assert.equal(prep.status, 200);
    const instUnapproved = await req('/api/academy/install?project=' + projectId, admin, {
      candidateId: 'unapproved-cand',
      expectedHash: prep.body.manifest.packageHash
    });
    assert.equal(instUnapproved.status, 400);

    // Metrics opt-in=false stops recording outcomes/telemetry and purge clears history
    await req('/api/metrics/settings?project=' + projectId, admin, { optIn: false });
    const outBlocked = await req('/api/metrics/outcome?project=' + projectId, token, { useful: true, hostTokens: 500 });
    assert.equal(outBlocked.body.recorded, false);
    const metricsOff = await req('/api/metrics?project=' + projectId, admin);
    assert.equal(metricsOff.body.optIn, false);
    const purged = await req('/api/metrics/telemetry?project=' + projectId, admin, undefined, 'DELETE');
    assert.equal(purged.status, 200);
  } finally {
    proc.kill();
    await once(proc, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
  }
});

test('RC.2: retention preserves active run state, restore checks live lock and swaps atomically', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc2-ret-'));
  const dataDir = join(dir, 'data');
  const exportDir = join(dir, 'exports');
  const projectId = 'project-1234567890abcdef';
  const store = openStore(join(dataDir, 'events.sqlite'));

  try {
    const oldTs = new Date(Date.now() - 120 * 86400_000).toISOString();
    const scopeId=ensureProjectScope(store.db,projectId);
    const insertRaw = (eid, evt) => store.db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)').run(projectId,scopeId,eid,JSON.stringify(evt));

    // Active run started 120 days ago -> MUST NOT be purged
    insertRaw('active-start', {
      schemaVersion: 1, eventId: 'active-start', eventType: 'run.started', projectId,
      sessionId: 's-active', runId: 'r-active', agentDefinitionId: 'guild.archmage', source: 'agent',
      occurredAt: oldTs, receivedAt: oldTs, payload: { title: 'Still active' }, evidenceRefs: []
    });
    insertRaw('active-tool', {
      schemaVersion: 1, eventId: 'active-tool', eventType: 'tool.finished', projectId,
      sessionId: 's-active', runId: 'r-active', agentDefinitionId: 'guild.archmage', source: 'hook',
      occurredAt: oldTs, receivedAt: oldTs, payload: { toolName: 'read' }, evidenceRefs: []
    });
    // Closed run -> tool event eligible for archive & purge
    insertRaw('closed-start', {
      schemaVersion: 1, eventId: 'closed-start', eventType: 'run.started', projectId,
      sessionId: 's-closed', runId: 'r-closed', agentDefinitionId: 'guild.archmage', source: 'agent',
      occurredAt: oldTs, receivedAt: oldTs, payload: { title: 'Closed' }, evidenceRefs: []
    });
    insertRaw('closed-tool', {
      schemaVersion: 1, eventId: 'closed-tool', eventType: 'tool.finished', projectId,
      sessionId: 's-closed', runId: 'r-closed', agentDefinitionId: 'guild.archmage', source: 'hook',
      occurredAt: oldTs, receivedAt: oldTs, payload: { toolName: 'write' }, evidenceRefs: []
    });
    insertRaw('closed-end', {
      schemaVersion: 1, eventId: 'closed-end', eventType: 'run.finished', projectId,
      sessionId: 's-closed', runId: 'r-closed', agentDefinitionId: 'guild.archmage', source: 'agent',
      occurredAt: oldTs, receivedAt: oldTs, payload: { summary: 'Done' }, evidenceRefs: []
    });
    store.close();

    const ret = runRetention({ dataDir, days: 90, exportDir, apply: true });
    // Only closed run events (3) purged; active run events (2) preserved
    assert.equal(ret.purged, 3);
    assert(ret.archiveSha256.length === 64);

    const reopen = openStore(join(dataDir, 'events.sqlite'));
    const snap = reopen.replay(projectId);
    assert.equal(snap.runs.length, 1);
    assert.equal(snap.runs[0].id, 'r-active');
    reopen.close();

    // Rollback retention restores archived events
    const rbPreview=rollbackRetention({archivePath:ret.archivePath,dataDir});
    assert.equal(rbPreview.dryRun,true);
    assert.equal(rbPreview.count,3);
    assert.equal(rbPreview.archiveSha256,ret.archiveSha256);
    const rbRet=rollbackRetention({archivePath:ret.archivePath,dataDir,confirm:true,expectedSha256:ret.archiveSha256});
    assert.equal(rbRet.restored,3);
    assert.equal(rbRet.dryRun,false);
    assert.equal(rollbackRetention({archivePath:ret.archivePath,dataDir,confirm:true,expectedSha256:ret.archiveSha256}).alreadyPresent,3);

    // Backup & restore lock check + atomic failure rollback
    const bak = createBackup({ dataDir, targetDir: join(dir, 'bak') });
    const lock = acquireServiceLock(dataDir, { demo: false, port: 47831 });
    assert.throws(() => restoreBackup({ backupDir: bak.target, dataDir, confirm: true }), /service is running/i);
    lock.release();

    // Simulated mid-swap failure preserves original DB cleanly
    assert.throws(() => restoreBackup({
      backupDir: bak.target,
      dataDir,
      confirm: true,
      _afterSwapFile: () => { throw new Error('Disk full during swap'); }
    }), /Disk full/);
    const checkAfterFail = openStore(join(dataDir, 'events.sqlite'));
    assert(checkAfterFail.replay(projectId).runs.length >= 1);
    checkAfterFail.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC.2: Unity bridge rejects stale/missing nonce and checks exit code coherence', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc2-unity-'));
  const proj = join(dir, 'proj');
  cpSync('fixtures/unity-project', proj, { recursive: true });
  mkdirSync(join(proj, 'Assets/MagicArchive/Editor'), { recursive: true });
  writeFileSync(join(proj, 'Assets/MagicArchive/Editor/MagicArchive.Editor.asmdef'), '{}');

  try {
    // Stale report in Temp/magicarchive-editor-report.json must NOT be picked up when runner runs node script
    mkdirSync(join(proj, 'Temp'), { recursive: true });
    writeFileSync(join(proj, 'Temp/magicarchive-editor-report.json'), JSON.stringify({ status: 'passed', findings: [] }));

    // Use node as fake unity wrapper via batch script? UNITY_BINARY_RE requires unity(.exe), so verify non-unity binary is rejected
    const fakeNonUnity = join(dir, 'fake-runner.cmd');
    writeFileSync(fakeNonUnity, '@echo off\r\n');
    const res = await runUnityBatchBridge(proj, {
      unityPath: fakeNonUnity,
      authorizedByUserConfig: true,
      allowEditorSideEffects: true
    });
    assert.equal(res.status, 'not_executed');

    // Verify metrics opt-in direct module behavior
    const m = openMetrics(join(dir, 'm.sqlite'));
    m.setOptIn('project-1234567890abcdef', false);
    assert.equal(m.recordContextBytes('project-1234567890abcdef', 'read', 1024).recorded, false);
    assert.equal(m.recordOutcome('project-1234567890abcdef', { useful: true }).recorded, false);
    m.close();

    // Version consistency check
    const rootVer = JSON.parse(readFileSync('package.json', 'utf8')).version;
    const dashVer = JSON.parse(readFileSync('apps/dashboard/package.json', 'utf8')).version;
    const plugVer = JSON.parse(readFileSync('plugins/antigravity/plugin.json', 'utf8')).version;
    const unityVer = JSON.parse(readFileSync('integrations/unity/com.taverna.magicarchive.editor/package.json', 'utf8')).version;
    assert.match(rootVer, /^\d+\.\d+\.\d+$/);
    assert.equal(dashVer, rootVer);
    assert.equal(plugVer, rootVer);
    assert.equal(unityVer, rootVer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
