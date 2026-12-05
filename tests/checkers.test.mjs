import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { listCheckers, suggestCheckersWithReasons } from '../packages/project-kit/checkers/registry.mjs';
import { runChecker } from '../packages/project-kit/checkers/runner.mjs';

test('checker registry covers matrix and suggests checks with reasons', () => {
  const all = listCheckers();
  assert(all.length >= 7);
  const suggestions = suggestCheckersWithReasons(['Assets/Scripts/Inventory.cs'], { closing: true });
  assert(suggestions.some(s => s.checkerId === 'unity-duplicate-guid'));
  assert(suggestions.some(s => s.checkerId === 'unity-serialization-signals'));
  assert(suggestions.some(s => s.checkerId === 'regression-incidents'));
});

test('checkers handle good fixture, bad fixture, false-positive exclusions, missing assets, scope boundary and timeout', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-chk-'));
  const good = join(dir, 'good');
  const bad = join(dir, 'bad');
  const empty = join(dir, 'empty');

  mkdirSync(join(good, 'Assets/Scripts'), { recursive: true });
  mkdirSync(join(good, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(good, '.agents'), { recursive: true });
  mkdirSync(join(bad, 'Assets/Scripts'), { recursive: true });
  mkdirSync(join(bad, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(bad, 'docs/magicarchive/incidents'), { recursive: true });
  mkdirSync(empty, { recursive: true });

  // Good fixture: unique GUIDs + built-in Unity GUIDs (must NOT trigger false positive)
  writeFileSync(join(good, 'Assets/Scripts/A.cs.meta'), 'fileFormatVersion: 2\nguid: 11111111111111111111111111111111\n');
  writeFileSync(join(good, 'Assets/Scripts/B.cs.meta'), 'fileFormatVersion: 2\nguid: 22222222222222222222222222222222\n');
  writeFileSync(join(good, 'Assets/Scripts/BuiltinA.meta'), 'fileFormatVersion: 2\nguid: 0000000000000000f000000000000000\n');
  writeFileSync(join(good, 'Assets/Scripts/BuiltinB.meta'), 'fileFormatVersion: 2\nguid: 0000000000000000f000000000000000\n');
  writeFileSync(join(good, 'Assets/Scripts/Game.asmdef'), JSON.stringify({ name: 'Game.Core', references: ['UnityEngine.UI'] }));
  writeFileSync(join(good, 'ProjectSettings/ColmeiaRequiredReferences.json'), JSON.stringify({ contracts: [{ component: 'InventoryUI', assetPath: 'Assets/Prefabs/Inv.prefab' }] }));
  writeFileSync(join(good, '.agents/note.json'), '{"ok":true}');

  // Bad fixture: duplicate GUID, asmdef cycle, bad contract, lifecycle leak signal, incident without regression test
  writeFileSync(join(bad, 'Assets/Scripts/X.cs.meta'), 'fileFormatVersion: 2\nguid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n');
  writeFileSync(join(bad, 'Assets/Scripts/Y.cs.meta'), 'fileFormatVersion: 2\nguid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n');
  writeFileSync(join(bad, 'Assets/Scripts/ModA.asmdef'), JSON.stringify({ name: 'ModA', references: ['ModB'] }));
  writeFileSync(join(bad, 'Assets/Scripts/ModB.asmdef'), JSON.stringify({ name: 'ModB', references: ['ModA'] }));
  writeFileSync(join(bad, 'ProjectSettings/ColmeiaRequiredReferences.json'), '{bad');
  writeFileSync(join(bad, 'Assets/Scripts/Leak.cs'), 'void OnEnable() { Bus.OnHit += Handle; }');
  writeFileSync(join(bad, 'docs/magicarchive/incidents/inc1.json'), JSON.stringify({ id: 'inc1', status: 'closed', evidence: ['e1'] }));

  try {
    assert.equal((await runChecker(good, 'unity-duplicate-guid')).status, 'passed');
    assert.equal((await runChecker(good, 'unity-asmdef-dependencies')).status, 'passed');
    assert.equal((await runChecker(good, 'unity-contract-json')).status, 'passed');
    assert.equal((await runChecker(good, 'knowledge-integrity')).status, 'passed');

    const dup = await runChecker(bad, 'unity-duplicate-guid');
    assert.equal(dup.status, 'failed');
    assert.equal(dup.findings[0].code, 'DUPLICATE_GUID');

    const cyc = await runChecker(bad, 'unity-asmdef-dependencies');
    assert.equal(cyc.status, 'failed');
    assert(cyc.findings.some(f => f.code === 'ASMDEF_CYCLE'));

    assert.equal((await runChecker(bad, 'unity-contract-json')).status, 'failed');

    const life = await runChecker(bad, 'unity-lifecycle-signals');
    assert.equal(life.status, 'passed'); // advisory only
    assert(life.findings.some(f => f.code === 'EVENT_SUBSCRIBE_WITHOUT_UNSUBSCRIBE'));

    const reg = await runChecker(bad, 'regression-incidents');
    assert.equal(reg.status, 'failed');

    // Missing Assets -> not_executed (never passed!)
    assert.equal((await runChecker(empty, 'unity-duplicate-guid')).status, 'not_executed');

    // Scope outside allowedRoots -> infrastructure_error
    assert.equal((await runChecker(good, 'unity-duplicate-guid', { scope: ['../outside'] })).status, 'infrastructure_error');

    // Cancelled execution -> cancelled
    const ac = new AbortController();
    ac.abort();
    assert.equal((await runChecker(good, 'knowledge-integrity', { signal: ac.signal })).status, 'cancelled');

    // Unknown checker rejected
    await assert.rejects(() => runChecker(good, 'shell:rm-rf'), /Unknown checker/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const delay = ms => new Promise(r => setTimeout(r, ms));

test('server checker run binds checkpoint ONLY when passed and fingerprint matches', { timeout: 15000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-chk-srv-'));
  const root = join(data, 'proj');
  mkdirSync(join(root, '.agents'), { recursive: true });
  mkdirSync(join(data, 'projects'), { recursive: true });
  writeFileSync(join(root, '.agents', 'ok.json'), '{"ok":true}');

  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise(r => s.close(r));

  const projectId = 'project-1234567890abcdef';
  const token = 'c'.repeat(64);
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
    const url = 'http://127.0.0.1:' + port;
    const post = (p, body) => fetch(url + p, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(async r => ({ status: r.status, body: await r.json() }));

    await post('/api/events', { eventId: 'e1', eventType: 'run.started', projectId, sessionId: 's1', runId: 'r1', agentDefinitionId: 'guild.archmage', source: 'agent', payload: { title: 'Test' } });
    await post('/api/events', { eventId: 'e2', eventType: 'plan.registered', projectId, sessionId: 's1', runId: 'r1', agentDefinitionId: 'guild.archmage', source: 'agent', payload: { version: 1, tasks: [{ id: 't1', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }] } });

    // Stale expectedFingerprint -> does NOT validate checkpoint
    const staleRun = await post('/api/checkers/run?project=' + projectId, {
      id: 'knowledge-integrity',
      bindCheckpoint: { sessionId: 's1', runId: 'r1', taskId: 't1', planVersion: 1, milestoneId: 'm1', expectedFingerprint: 'stale-fp' }
    });
    assert.equal(staleRun.body.status, 'passed');
    assert.equal(staleRun.body.checkpointValidated, false);

    // Matching fingerprint -> validates checkpoint with source='checker'
    const validRun = await post('/api/checkers/run?project=' + projectId, {
      id: 'knowledge-integrity',
      bindCheckpoint: { sessionId: 's1', runId: 'r1', taskId: 't1', planVersion: 1, milestoneId: 'm1', expectedFingerprint: staleRun.body.fingerprint }
    });
    assert.equal(validRun.body.checkpointValidated, true);

    const snap = await fetch(url + '/api/snapshot?project=' + projectId, { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json());
    assert.equal(snap.runs[0].progress.percent, 100);
  } finally {
    proc.kill();
    await once(proc, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
  }
});
