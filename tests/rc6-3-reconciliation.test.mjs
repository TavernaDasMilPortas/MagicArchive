import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.3: Fragmentos-like RC5->RC6 upgrade preserves Foundation and 6 artificers, detects 9 dimensions, and runs idempotently', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-3-reconcile-'));
  const data = join(dir, 'data');
  const unityRoot = join(dir, 'unity-proj');
  const plainRoot = join(dir, 'plain-proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(unityRoot, 'Assets', 'Scripts'), { recursive: true });
  mkdirSync(join(unityRoot, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(unityRoot, 'docs', 'magicarchive', 'dossiers'), { recursive: true });
  mkdirSync(plainRoot, { recursive: true });

  // Initialize Git repo in unityRoot
  spawnSync('git', ['init'], { cwd: unityRoot, stdio: 'ignore', windowsHide: true });

  // Unity ProjectVersion.txt
  writeFileSync(join(unityRoot, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.0.23f1\n');

  // 6 active artificers in existing guild-catalog.json (must be preserved, never rebuilt)
  const sixArtificers = Array.from({ length: 6 }, (_, i) => ({
    id: `artifice-${i + 1}`,
    title: `Artífice ${i + 1}`,
    role: 'specialist',
    state: 'active',
    paths: [`Assets/Scripts/System${i + 1}`],
    competencies: [`Comp${i + 1}`]
  }));
  const catalogBefore = { schemaVersion: 1, agents: sixArtificers };
  writeFileSync(
    join(unityRoot, 'docs', 'magicarchive', 'guild-catalog.json'),
    JSON.stringify(catalogBefore, null, 2)
  );
  writeFileSync(join(unityRoot, 'docs', 'magicarchive', 'dossiers', 'artifice-1.md'), '# Artifice 1\n');

  const port = await freePort();
  const pidUnity = 'project-' + createHash('sha256').update(unityRoot.toLowerCase()).digest('hex').slice(0, 16);
  const pidPlain = 'project-' + createHash('sha256').update(plainRoot.toLowerCase()).digest('hex').slice(0, 16);
  const tokenUnity = randomBytes(32).toString('hex');
  const tokenPlain = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${pidUnity}.json`), JSON.stringify({ projectId: pidUnity, root: unityRoot, data, port, token: tokenUnity }));
  writeFileSync(join(data, 'projects', `${pidPlain}.json`), JSON.stringify({ projectId: pidPlain, root: plainRoot, data, port, token: tokenPlain }));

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
  assert.equal(ready, true, 'Core server did not start');
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

  // 1. Inspect 9 dimensions on Fragmentos-like Unity project
  const statusRes = await fetch(`${baseUrl}/api/v1/reconciliation/status?project=${pidUnity}`, {
    headers: { Authorization: `Bearer ${tokenUnity}` }
  });
  assert.equal(statusRes.status, 200);
  const st = await statusRes.json();
  assert.equal(st.foundation.preserved, true);
  assert.equal(st.foundation.rebuildRequired, false);
  assert.equal(st.mages.projectSpecialistsCount, 6);
  assert.equal(st.mages.projectSpecialistIds.length, 6);
  assert.ok(st.mages.activeCount >= 6);
  assert.equal(st.library.portableIdentity.state, 'uninitialized');
  assert.equal(st.git.isGitRepo, true);
  assert.equal(st.git.gitLibrarySyncState, 'disabled_existing_project');
  assert.equal(st.unity.isUnityProject, true);
  assert.equal(st.unity.editorVersion, '6000.0.23f1');
  assert.equal(st.readiness.status, 'needs_consent');
  assert.ok(st.unifiedConsentPlan.sensitiveDecisions.length >= 3);
  assert.ok(st.unifiedConsentPlan.sensitiveDecisions.every(d => d.requiresLocalUser === true));

  // 2. Agent CANNOT perform sensitive identity initialization even with confirm: true
  const agentMutate = await fetch(`${baseUrl}/api/v1/reconciliation/run?project=${pidUnity}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenUnity}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ initializePortableIdentity: true, confirm: true })
  });
  assert.equal(agentMutate.status, 403);
  assert.equal(existsSync(join(unityRoot, 'docs', 'magicarchive', 'project-identity.json')), false);

  // 3. Agent prepares unified consent interaction idempotently (no duplicates on repeat)
  const rec1 = await fetch(`${baseUrl}/api/v1/reconciliation/run?project=${pidUnity}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenUnity}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prepareConsentInteraction: true })
  });
  assert.equal(rec1.status, 200);
  const body1 = await rec1.json();
  assert.equal(body1.foundationPreserved, true);
  assert.equal(body1.existingSpecialistsPreserved.length, 6);
  assert.ok(body1.consentInteraction?.interactionId);

  const rec2 = await fetch(`${baseUrl}/api/v1/reconciliation/run?project=${pidUnity}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenUnity}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prepareConsentInteraction: true })
  });
  assert.equal(rec2.status, 200);
  const body2 = await rec2.json();
  assert.equal(body2.consentInteraction.interactionId, body1.consentInteraction.interactionId);

  // 4. Local user initializes portable identity once; second call is idempotent no-op and catalog is untouched
  const userInit1 = await fetch(`${baseUrl}/api/v1/reconciliation/run?project=${pidUnity}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ initializePortableIdentity: true, confirm: true })
  });
  assert.equal(userInit1.status, 200);
  const uBody1 = await userInit1.json();
  assert.equal(uBody1.inspection.library.portableIdentity.state, 'bound');
  assert.equal(existsSync(join(unityRoot, 'docs', 'magicarchive', 'project-identity.json')), true);

  const userInit2 = await fetch(`${baseUrl}/api/v1/reconciliation/run?project=${pidUnity}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ initializePortableIdentity: true, confirm: true })
  });
  assert.equal(userInit2.status, 200);
  const uBody2 = await userInit2.json();
  assert.equal(uBody2.idempotent, true);
  assert.equal(uBody2.changesApplied.length, 0);

  // Guild catalog with 6 artificers was 100% preserved
  const catalogAfter = JSON.parse(readFileSync(join(unityRoot, 'docs', 'magicarchive', 'guild-catalog.json'), 'utf8'));
  assert.deepEqual(catalogAfter, catalogBefore);

  // 5. Non-Unity project never blocks on missing Unity
  const plainRes = await fetch(`${baseUrl}/api/v1/reconciliation/status?project=${pidPlain}`, {
    headers: { Authorization: `Bearer ${tokenPlain}` }
  });
  assert.equal(plainRes.status, 200);
  const plainStatus = await plainRes.json();
  assert.equal(plainStatus.unity.isUnityProject, false);
  assert.equal(plainStatus.unity.status, 'not_applicable');
  assert.equal(plainStatus.blockers.length, 0);
});
