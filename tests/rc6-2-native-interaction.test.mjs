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
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import {
  buildSingleFileHtml,
  createHostCapabilityRegistry,
  openNativeInteractionSystem,
  validateMcpAppBundle
} from '../packages/native-interaction/index.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

function makeDb(t) {
  const db = new DatabaseSync(':memory:');
  applyMigrations(db);
  t.after(() => db.close());
  return db;
}

test('RC6.2: HostCapabilityRegistry & SurfaceRouter enforce aux_pane, NIC-01 inline, experimental global, and reject elicitation', t => {
  const registry = createHostCapabilityRegistry();
  registry.recordInitialize(
    { name: 'antigravity-client', version: '1.0.0' },
    {
      elicitation: { form: {}, url: {} },
      extensions: {
        'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] },
        'com.google.antigravity/ui': {}
      }
    }
  );
  const snap = registry.snapshot();
  // Even when announced by host, elicitation remains disabled/failed and global remains experimental
  assert.equal(snap.surfaces.elicitation.announced, true);
  assert.equal(snap.surfaces.elicitation.disabled, true);
  assert.equal(snap.surfaces.elicitation.status, 'failed_unreliable');
  assert.equal(registry.isSurfaceAvailable('elicitation'), false);
  assert.equal(registry.isSurfaceAvailable('global'), false);
  assert.equal(registry.isSurfaceAvailable('aux_pane'), true);
  assert.equal(registry.isSurfaceAvailable('inline'), true);

  const db = makeDb(t);
  const sys = openNativeInteractionSystem(db, { capabilityRegistry: registry });

  const deskRoute = sys.routeSurface({ kind: 'desk', continuous: true });
  assert.equal(deskRoute.surface, 'aux_pane');
  assert.equal(deskRoute.nic01, null);

  const inlineRoute = sys.routeSurface({ kind: 'mission_approval' });
  assert.equal(inlineRoute.surface, 'inline');
  assert.equal(inlineRoute.nic01.mustBeLastToolCall, true);
  assert.equal(inlineRoute.nic01.persistBeforePresent, true);
  assert.equal(inlineRoute.nic01.endTurnAfterPresent, true);

  const globalFallback = sys.routeSurface({ kind: 'library', requestedSurface: 'global' });
  assert.equal(globalFallback.surface, 'aux_pane');
  assert.equal(globalFallback.experimentalIgnored, true);

  assert.throws(
    () => sys.routeSurface({ kind: 'project_consent', requestedSurface: 'elicitation' }),
    /MCP Elicitation is disabled/
  );

  const fb = sys.resolveFallback({
    requestedSurface: 'inline',
    riskTier: 'R3',
    requiresLocalHumanProof: true,
    baseUrl: 'http://127.0.0.1:47831',
    projectId: 'project-' + 'a'.repeat(16)
  });
  assert.equal(fb.surface, 'local_authenticated_ui');
  assert.equal(fb.tokenInUrl, false);
});

test('RC6.2: UIBundleBuilder produces strict-CSP single-file HTML and rejects external assets', () => {
  const built = buildSingleFileHtml({
    title: 'MagicArchive Test',
    css: 'body { color: #fff; }',
    bodyHtml: '<main id="app">Ok</main>',
    scriptCode: 'console.log("ready");'
  });
  assert.equal(built.mimeType, 'text/html;profile=mcp-app');
  assert.ok(built.bytes < 10 * 1024 * 1024);
  assert.match(built.html, /default-src 'none'/);

  assert.throws(
    () => validateMcpAppBundle('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><script src="https://evil.test/x.js"></script>'),
    err => err.code === 'CSP_VIOLATION'
  );
  assert.throws(
    () => validateMcpAppBundle('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><link rel="stylesheet" href="https://evil.test/x.css">'),
    err => err.code === 'CSP_VIOLATION'
  );
});

test('RC6.2: eager persistence, idempotency, expiration hydration, audit chain, and notification scrubbing', t => {
  let fakeNow = 1_700_000_000_000;
  const db = makeDb(t);
  assert.equal(LATEST_SCHEMA_VERSION, 45);
  const registry = createHostCapabilityRegistry();
  registry.recordInitialize({}, { extensions: { 'io.modelcontextprotocol/ui': {} } });
  const sys = openNativeInteractionSystem(db, { capabilityRegistry: registry, now: () => fakeNow });

  const projectId = 'project-' + '1'.repeat(16);
  const agentCtx = { projectId, kind: 'project_agent', principalId: `agent:${projectId}` };

  const created1 = sys.createInteraction(agentCtx, {
    idempotencyKey: 'idem-001',
    missionId: 'mission-1',
    kind: 'mission_approval',
    riskTier: 'R3',
    proposalRevision: 1,
    title: 'Aprovar missão',
    message: 'Autorizar plano v1',
    payload: { step: 1, secretToken: 'Bearer super_secret_token_1234567890' },
    ttlMs: 5000
  });
  assert.equal(created1.created, true);
  assert.equal(created1.interaction.surface, 'inline');

  // Idempotent retry returns same interaction
  const retry = sys.createInteraction(agentCtx, {
    idempotencyKey: 'idem-001',
    missionId: 'mission-1',
    kind: 'mission_approval',
    riskTier: 'R3',
    proposalRevision: 1,
    title: 'Aprovar missão',
    message: 'Autorizar plano v1',
    payload: { step: 1, secretToken: 'Bearer super_secret_token_1234567890' },
    ttlMs: 5000
  });
  assert.equal(retry.created, false);
  assert.equal(retry.interaction.interactionId, created1.interaction.interactionId);

  // Conflicting payload with same idempotencyKey fails with IDEMPOTENCY_CONFLICT
  assert.throws(
    () =>
      sys.createInteraction(agentCtx, {
        idempotencyKey: 'idem-001',
        missionId: 'mission-1',
        kind: 'mission_approval',
        riskTier: 'R3',
        proposalRevision: 2,
        title: 'Outro plano',
        message: 'Mudou',
        payload: { step: 2 }
      }),
    err => err.code === 'IDEMPOTENCY_CONFLICT'
  );

  // Blocked while pending
  assert.throws(
    () => sys.assertCanAdvance(agentCtx, 'mission-1'),
    err => err.code === 'BLOCKED_PENDING_HUMAN_DECISION'
  );

  // Advance clock past TTL -> authorize must fail with INTERACTION_EXPIRED, and hydration marks expired
  fakeNow += 10_000;
  const localCtx = { projectId, kind: 'local_user', principalId: 'local-user' };
  assert.throws(
    () => sys.authorizeInteraction(localCtx, created1.interaction.interactionId, { decision: 'approved', expectedRevision: 1 }),
    err => err.code === 'INTERACTION_EXPIRED'
  );
  const hydrated = sys.hydrateSession(agentCtx, { missionId: 'mission-1' });
  assert.equal(hydrated.expiredCount, 1);
  assert.equal(hydrated.active.length, 0);
  assert.equal(hydrated.recentDecided[0].state, 'expired');

  // Audit chain is valid and redacts secret-like fields
  const audit = sys.getAuditTrail(agentCtx, created1.interaction.interactionId);
  assert.equal(audit.chainValid, true);
  assert.equal(audit.items.length, 2);

  // Notification bridge is explicitly advisory-only and scrubs tokens
  const msg = sys.formatAdvisoryMessage({
    interactionId: created1.interaction.interactionId,
    kind: 'mission_approval',
    decision: 'approved',
    summary: 'Bearer abcdefghijklmnopqrstuvwx123456'
  });
  assert.equal(msg.advisoryOnly, true);
  assert.equal(msg.authoritative, false);
  assert.equal(msg.content[0].text.includes('abcdefghijklmnopqrstuvwx'), false);
});

test('RC6.2: live Core HTTP enforces local_user authority, blocks agent/UI bypass, cross-project access, replay, and revision drift', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-2-http-'));
  const data = join(dir, 'data');
  const projARoot = join(dir, 'proj-a');
  const projBRoot = join(dir, 'proj-b');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(projARoot, { recursive: true });
  mkdirSync(projBRoot, { recursive: true });

  const port = await freePort();
  const pidA = 'project-' + createHash('sha256').update(projARoot.toLowerCase()).digest('hex').slice(0, 16);
  const pidB = 'project-' + createHash('sha256').update(projBRoot.toLowerCase()).digest('hex').slice(0, 16);
  const tokenA = randomBytes(32).toString('hex');
  const tokenB = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${pidA}.json`), JSON.stringify({ projectId: pidA, root: projARoot, data, port, token: tokenA }));
  writeFileSync(join(data, 'projects', `${pidB}.json`), JSON.stringify({ projectId: pidB, root: projBRoot, data, port, token: tokenB }));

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
  assert.equal(ready, true, 'Core server did not become ready');
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

  // 1. Project A agent creates an R3 interaction
  const createRes = await fetch(`${baseUrl}/api/v1/interactions?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: 'http-int-01',
      missionId: 'mission-rc62',
      kind: 'critical_operation',
      riskTier: 'R3',
      proposalRevision: 1,
      title: 'Executar operação crítica',
      message: 'Confirmar alteração R3',
      payload: { target: 'UnityEditor' }
    })
  });
  assert.equal(createRes.status, 201);
  const { interaction } = await createRes.json();
  const iid = interaction.interactionId;

  // 2. Direct agent self-approval attempt via /authorize is rejected (403)
  const selfAuth = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(selfAuth.status, 403);

  // 3. Direct agent approval via /submit with source='agent_direct' is rejected (403)
  const directSubmit = await fetch(`${baseUrl}/api/v1/interactions/${iid}/submit?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', source: 'agent_direct', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(directSubmit.status, 403);

  // 4. UI submission (visibility: ["app"]) on R3 does NOT approve; transitions to awaiting_local_authorization
  const uiSubmit = await fetch(`${baseUrl}/api/v1/interactions/${iid}/submit?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', source: 'mcp_app_ui', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(uiSubmit.status, 200);
  const uiBody = await uiSubmit.json();
  assert.equal(uiBody.authorized, false);
  assert.equal(uiBody.requiresLocalConfirmation, true);
  assert.equal(uiBody.interaction.state, 'awaiting_local_authorization');

  // 5. Cross-project spoofing by Project B is blocked (403)
  const crossProj = await fetch(`${baseUrl}/api/v1/interactions/${iid}?project=${pidA}`, {
    headers: { Authorization: `Bearer ${tokenB}` }
  });
  assert.equal(crossProj.status, 403);

  // 6. Revision / hash mismatch by local_user is rejected (409)
  const badRev = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 99, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(badRev.status, 409);

  // 7. Local user canonical authorization succeeds -> approved
  const authOk = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(authOk.status, 200);
  const authBody = await authOk.json();
  assert.equal(authBody.authorized, true);
  assert.equal(authBody.interaction.state, 'approved');

  // 8. Duplicate authorization is blocked (409)
  const dupAuth = await fetch(`${baseUrl}/api/v1/interactions/${iid}/authorize?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision: 'approved', expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(dupAuth.status, 409);

  // 9. Single-use consumption succeeds once, replay blocked (409)
  const consume1 = await fetch(`${baseUrl}/api/v1/interactions/${iid}/consume?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(consume1.status, 200);
  const consumed = await consume1.json();
  assert.equal(consumed.state, 'consumed');

  const consume2 = await fetch(`${baseUrl}/api/v1/interactions/${iid}/consume?project=${pidA}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 1, expectedProposalHash: interaction.proposalHash })
  });
  assert.equal(consume2.status, 409);

  // 10. Audit trail hash chain verifies intact
  const auditRes = await fetch(`${baseUrl}/api/v1/interactions/${iid}/audit?project=${pidA}`, {
    headers: { Authorization: `Bearer ${tokenA}` }
  });
  assert.equal(auditRes.status, 200);
  const auditData = await auditRes.json();
  assert.equal(auditData.chainValid, true);
  assert.ok(auditData.items.length >= 4);
});
