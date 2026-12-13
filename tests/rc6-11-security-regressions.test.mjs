import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBuildIdentity } from '../packages/diagnostics/build-identity.mjs';
import { REQUIRED_RELEASE_FILES } from '../scripts/release/build-release.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.11: build identity unequivocally identifies RC6 and tracked release artifacts exist', () => {
  const identity = readBuildIdentity(repoRoot);
  assert.equal(identity.edition, 'RC6');
  assert.equal(identity.channel, 'rc6');
  assert.equal(identity.series, 'v6-rc6');
  assert.ok(identity.buildId && identity.buildId.includes('-rc6-'));

  for (const rel of REQUIRED_RELEASE_FILES) {
    if (rel === 'apps/dashboard/dist/index.html') continue; // Built during release/CI step
    assert.equal(existsSync(join(repoRoot, rel)), true, `Missing required release artifact: ${rel}`);
  }
});

test('RC6.11: negative security tests — cross-project spoofing, local_user bypass, replay, drift, expiry, and CSRF', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-11-sec-'));
  const data = join(dir, 'data');
  const rootA = join(dir, 'projA');
  const rootB = join(dir, 'projB');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(rootA, 'docs', 'magicarchive'), { recursive: true });
  mkdirSync(join(rootB, 'docs', 'magicarchive'), { recursive: true });
  mkdirSync(join(rootA, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(rootA, 'Assets'), { recursive: true });
  writeFileSync(join(rootA, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.0.23f1\n');

  const port = await freePort();
  const pidA = 'project-' + createHash('sha256').update(rootA.toLowerCase()).digest('hex').slice(0, 16);
  const pidB = 'project-' + createHash('sha256').update(rootB.toLowerCase()).digest('hex').slice(0, 16);
  const tokenA = randomBytes(32).toString('hex');
  const tokenB = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${pidA}.json`), JSON.stringify({ projectId: pidA, root: rootA, data, port, token: tokenA }));
  writeFileSync(join(data, 'projects', `${pidB}.json`), JSON.stringify({ projectId: pidB, root: rootB, data, port, token: tokenB }));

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
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

  // Seed interaction in Project A
  const seedRes = await fetch(`${baseUrl}/api/v1/interactions?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: 'sec-neg-1',
      kind: 'critical_operation',
      riskTier: 'R3',
      proposalRevision: 1,
      title: 'Protected action',
      message: 'Verify security gates'
    })
  });
  assert.equal(seedRes.status, 201);
  const { interaction } = await seedRes.json();
  const iid = interaction.interactionId;

  // 1. Cross-project token B accessing Project A endpoints -> ALL 403
  const crossGets = [
    `/api/v1/reconciliation/status?project=${pidA}`,
    `/api/v1/agents/status?project=${pidA}`,
    `/api/v1/orchestration/capacity?project=${pidA}`,
    `/api/v1/library/git-sync/status?project=${pidA}`,
    `/api/v1/unity/status?project=${pidA}`,
    `/api/v1/forge/status?project=${pidA}`,
    `/api/v1/interactions/${iid}?project=${pidA}`
  ];
  for (const path of crossGets) {
    const res = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${tokenB}` } });
    assert.equal(res.status, 403, `Expected 403 cross-project GET on ${path}`);
  }
  const crossStart = await fetch(`${baseUrl}/api/v1/rc6/missions/natural-start?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ idempotencyKey: 'cross-start', objective: 'Hijack' })
  });
  assert.equal(crossStart.status, 403);

  // 2. Direct agent bypass on every local_user-only endpoint -> ALL 403
  const agentBypassPosts = [
    [`/api/v1/interactions/${iid}/authorize?project=${pidA}`, { decision: 'approved', expectedRevision: 1 }],
    [`/api/v1/agents/reconcile?project=${pidA}`, { confirm: true }],
    [`/api/v1/library/git-sync/export?project=${pidA}`, { isNewProject: true }],
    [`/api/v1/library/git-sync/reconcile?project=${pidA}`, { localData: {} }],
    [`/api/v1/unity/authorize-operation?project=${pidA}`, { operation: 'playmode', confirm: true }],
    [`/api/v1/rc6/missions/archive?project=${pidA}`, { missionId: 'm-none', interactionId: iid }],
    ['/api/auth/launch-ticket', { projectId: pidA }]
  ];
  for (const [path, body] of agentBypassPosts) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    assert.equal(res.status, 403, `Expected 403 agent bypass block on ${path}`);
  }

  // 3. Revision & hash drift rejected (409), duplicate approval rejected (409), consumed reuse rejected (409)
  const driftRes = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 9, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(driftRes.status, 409);

  const authRes = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(authRes.status, 200);

  const dupRes = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(dupRes.status, 409);

  const consume1 = await fetch(`${baseUrl}/api/v1/interactions/${iid}/consume?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(consume1.status, 200);

  const consume2 = await fetch(`${baseUrl}/api/v1/interactions/${iid}/consume?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(consume2.status, 409);

  // Expired interaction blocked (409)
  const expSeed = await fetch(`${baseUrl}/api/v1/interactions?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: 'sec-neg-exp',
      kind: 'mission_approval',
      riskTier: 'R2',
      proposalRevision: 1,
      title: 'Short TTL',
      message: 'Expires quickly',
      ttlMs: 1000
    })
  });
  assert.equal(expSeed.status, 201);
  const expId = (await expSeed.json()).interaction.interactionId;
  await new Promise(r => setTimeout(r, 1150));
  const expAuth = await fetch(`${baseUrl}/api/v1/interactions/${expId}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 1 })
  });
  assert.equal(expAuth.status, 409);

  // 4. Multi-account cookie session, ticket non-replay (401), CSRF block (403), and project switching
  const tktRes = await fetch(`${baseUrl}/api/auth/launch-ticket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: pidA, accountId: 'acct-primary' })
  });
  assert.equal(tktRes.status, 201);
  const { exchangePath } = await tktRes.json();

  const exRes = await fetch(`${baseUrl}${exchangePath}`, { redirect: 'manual' });
  assert.equal(exRes.status, 303);
  const cookie = exRes.headers.get('set-cookie').split(';')[0];

  const replayTkt = await fetch(`${baseUrl}${exchangePath}`, { redirect: 'manual' });
  assert.equal(replayTkt.status, 401);

  const csrfBlock = await fetch(`${baseUrl}/api/auth/select-project`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify({ projectId: pidB })
  });
  assert.equal(csrfBlock.status, 403);

  const switchProj = await fetch(`${baseUrl}/api/auth/select-project`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: pidB })
  });
  assert.equal(switchProj.status, 200);
  const switched = await switchProj.json();
  assert.equal(switched.activeProjectId, pidB);
});
