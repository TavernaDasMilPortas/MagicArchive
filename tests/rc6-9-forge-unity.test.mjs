import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  authorizeUnityOperation,
  inspectUnityEnvironment
} from '../packages/portal-unity/rc6-unity-coordinator.mjs';
import { inspectForgeOperationalStatus } from '../packages/tool-forge/rc6-forge-status.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.9: non-Unity workspace returns non-blocking non_unity_workspace status', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-9-nonunity-'));
  try {
    const out = inspectUnityEnvironment({ root: dir });
    assert.equal(out.isUnityProject, false);
    assert.equal(out.blockingMissions, false);
    assert.equal(out.status, 'non_unity_workspace');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC6.9: detects real Unity version, flags doc drift read-only, binds exact Editor instance, and enters degraded mode when closed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-9-unity-'));
  try {
    const projA = join(dir, 'FragmentosSim');
    const projB = join(dir, 'OtherGame');
    mkdirSync(join(projA, 'ProjectSettings'), { recursive: true });
    mkdirSync(join(projA, 'Assets'), { recursive: true });
    mkdirSync(join(projA, 'Packages'), { recursive: true });
    mkdirSync(projB, { recursive: true });

    writeFileSync(join(projA, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.0.23f1\nm_EditorVersionWithRevision: 6000.0.23f1 (abc)\n');
    writeFileSync(join(projA, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: {} }));
    const readmeText = '# Fragmentos\nDesenvolvido com Unity 2022.3.10f1.\n';
    writeFileSync(join(projA, 'README.md'), readmeText);

    // Closed editor -> clear degraded mode without blocking missions
    const closed = inspectUnityEnvironment({ root: projA, runningInstances: [] });
    assert.equal(closed.isUnityProject, true);
    assert.equal(closed.blockingMissions, false);
    assert.equal(closed.editorVersion, '6000.0.23f1');
    assert.equal(closed.mode, 'degraded_editor_closed');
    assert.equal(closed.docVersionDivergences.length, 1);
    assert.equal(closed.docVersionDivergences[0].documentedVersion, '2022.3.10f1');
    assert.equal(closed.docVersionDivergences[0].actualVersion, '6000.0.23f1');
    // Must NEVER silently rewrite user docs
    assert.equal(readFileSync(join(projA, 'README.md'), 'utf8'), readmeText);

    // Multiple open Editor instances -> binds only exact matching workspace
    const bound = inspectUnityEnvironment({
      root: projA,
      runningInstances: [
        { pid: 1001, projectPath: projB, version: '2022.3.10f1' },
        { pid: 2002, projectPath: projA, version: '6000.0.23f1' }
      ]
    });
    assert.equal(bound.mode, 'editor_connected');
    assert.equal(bound.binding.matched, true);
    assert.equal(bound.binding.boundInstance.pid, 2002);
    assert.equal(bound.binding.foreignInstances.length, 1);

    // Authorization guards against wrong target & missing confirmation
    assert.throws(
      () => authorizeUnityOperation({ root: projA, operation: 'editmode', targetProjectPath: projA, confirm: false }),
      err => err.code === 'LOCAL_CONFIRMATION_REQUIRED'
    );
    assert.throws(
      () => authorizeUnityOperation({ root: projA, operation: 'compile', targetProjectPath: projB, confirm: true }),
      err => err.code === 'UNITY_WRONG_PROJECT_BLOCKED'
    );

    const authOk = authorizeUnityOperation({
      root: projA,
      operation: 'editmode',
      targetProjectPath: projA,
      runningInstances: [{ pid: 2002, projectPath: projA, version: '6000.0.23f1' }],
      confirm: true
    });
    assert.equal(authOk.authorized, true);
    assert.equal(authOk.operation, 'editmode');
    assert.equal(authOk.editorVersion, '6000.0.23f1');
    assert.equal(authOk.boundInstance.pid, 2002);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC6.9: Forge operational status & live Core HTTP routes for Unity and Forge', { timeout: 45000 }, async t => {
  const forgeUnit = inspectForgeOperationalStatus({
    root: repoRoot,
    stagedTools: [
      { toolId: 't1', state: 'staged_review_only' },
      { toolId: 't2', state: 'quarantined' }
    ]
  });
  assert.equal(forgeUnit.available, true);
  assert.equal(forgeUnit.counts.total, 2);
  assert.equal(forgeUnit.counts.staged, 1);
  assert.equal(forgeUnit.counts.quarantined, 1);

  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-9-http-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(root, 'Assets'), { recursive: true });
  writeFileSync(join(root, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.0.23f1\n');

  const port = await freePort();
  const projectId = 'project-' + createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  const projectToken = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${projectId}.json`), JSON.stringify({ projectId, root, data, port, token: projectToken }));

  const core = spawn(process.execPath, [join(repoRoot, 'apps', 'local-service', 'server.mjs')], {
    cwd: repoRoot,
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (core.exitCode === null) {
      core.kill();
      await once(core, 'exit').catch(() => {});
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health/fast`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  assert.equal(ready, true);

  const uRes = await fetch(`${baseUrl}/api/v1/unity/status?project=${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${projectToken}` }
  });
  assert.equal(uRes.status, 200);
  const uBody = await uRes.json();
  assert.equal(uBody.isUnityProject, true);
  assert.equal(uBody.editorVersion, '6000.0.23f1');

  const fRes = await fetch(`${baseUrl}/api/v1/forge/status?project=${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${projectToken}` }
  });
  assert.equal(fRes.status, 200);
  const fBody = await fRes.json();
  assert.equal(fBody.available, true);

  // Native diagnostics must report forge source available=true (no SQL column error)
  const diagRes = await fetch(`${baseUrl}/api/v1/diagnostics/report?project=${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${projectToken}` }
  });
  assert.equal(diagRes.status, 200);
  const diagBody = await diagRes.json();
  const forgeSource = diagBody.sources.find(s => s.id === 'forge');
  assert.ok(forgeSource && forgeSource.available === true, `Expected forge diagnostic source available=true, got ${JSON.stringify(forgeSource)}`);

  // project_agent blocked from authorizing Unity operations (403)
  const agentAuth = await fetch(`${baseUrl}/api/v1/unity/authorize-operation?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'playmode', confirm: true })
  });
  assert.equal(agentAuth.status, 403);

  // local_user authorizes playmode cleanly
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
  const localAuth = await fetch(`${baseUrl}/api/v1/unity/authorize-operation?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'playmode', confirm: true })
  });
  assert.equal(localAuth.status, 200);
  const authBody = await localAuth.json();
  assert.equal(authBody.authorized, true);
  assert.equal(authBody.operation, 'playmode');
});
