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
import { INLINE_DECISION_KINDS } from '../packages/native-interaction/surface-router.mjs';
import { validateMcpAppBundle } from '../packages/native-interaction/ui-bundle-builder.mjs';
import {
  RC6_INLINE_CARD_URI,
  handlePresentInlineDecision,
  handleRc6InlineGetStatus,
  handleRc6InlineSubmitDecision,
  rc6InlineAppOnlyTools,
  rc6InlineCardResource,
  rc6InlineCardTools,
  readRc6InlineCardResource
} from '../packages/mcp-server/rc6-apps.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.5: single-file Inline Chat HTML satisfies CSP, handler-before-connect contract, and all 10 scenarios', () => {
  const res = readRc6InlineCardResource();
  assert.equal(res.contents[0].uri, RC6_INLINE_CARD_URI);
  assert.equal(res.contents[0].mimeType, 'text/html;profile=mcp-app');

  const html = res.contents[0].text;
  const validated = validateMcpAppBundle(html);
  assert.equal(validated.valid, true);
  assert.ok(validated.bytes < 10 * 1024 * 1024);
  assert.ok(html.includes('<div id="ma-root"></div>'));
  assert.ok(html.includes('Solicitar Ajustes'));

  const src = readFileSync(join(repoRoot, 'apps', 'dashboard', 'src', 'rc6', 'inline-card-app.ts'), 'utf8');
  assert.match(src, /@modelcontextprotocol\/ext-apps/);
  assert.ok(src.includes('isError === true'), 'inline-card-app.ts must reject MCP isError responses explicitly');
  const connectIdx = src.indexOf('await app.connect()');
  assert.ok(connectIdx > 0);
  for (const handler of ['app.ontoolinput', 'app.ontoolresult', 'app.onhostcontextchanged']) {
    const idx = src.indexOf(handler);
    assert.ok(idx > 0 && idx < connectIdx, `${handler} must register before app.connect()`);
  }
  for (const kind of INLINE_DECISION_KINDS) {
    assert.ok(src.includes(`${kind}:`), `Inline app missing scenario metadata for ${kind}`);
  }
});

test('RC6.5: Inline Chat MCP tools enforce NIC-01 metadata, inline-only UI, and visibility=["app"]', () => {
  const pid = 'project-' + 'b'.repeat(16);
  const [presentTool] = rc6InlineCardTools(pid);
  assert.equal(presentTool.name, 'present_inline_decision');
  assert.equal(presentTool._meta.ui.resourceUri, RC6_INLINE_CARD_URI);
  assert.equal(presentTool._meta['com.google.antigravity/ui'], undefined);
  assert.equal(presentTool._meta.nic01.mustBeLastToolCall, true);
  assert.equal(presentTool._meta.nic01.persistBeforePresent, true);
  assert.equal(presentTool._meta.nic01.endTurnAfterPresent, true);
  assert.deepEqual(presentTool.inputSchema.properties.kind.enum.sort(), [...INLINE_DECISION_KINDS].sort());

  const appTools = rc6InlineAppOnlyTools(pid);
  assert.deepEqual(appTools.map(t => t.name), ['rc6_inline_submit_decision', 'rc6_inline_get_status']);
  for (const tool of appTools) {
    assert.deepEqual(tool._meta.ui.visibility, ['app']);
  }

  const resMeta = rc6InlineCardResource();
  assert.equal(resMeta.uri, RC6_INLINE_CARD_URI);
  assert.equal(resMeta.mimeType, 'text/html;profile=mcp-app');
});

test('RC6.5: NIC-01 eager persistence, idempotency, R3 local confirmation gate, and adjustment rejection against live Core', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-5-nic01-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });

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

  const callCoreApi = async (path, body) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await res.json();
    if (!res.ok) {
      const err = new Error(j.error?.message || j.error || String(res.status));
      err.code = j.error?.code;
      err.status = res.status;
      throw err;
    }
    return j;
  };

  // 1. Present R3 critical_operation: persists BEFORE returning endTurnNow
  const presented1 = await handlePresentInlineDecision(
    {
      expectedProjectId: projectId,
      idempotencyKey: 'nic01-crit-1',
      kind: 'critical_operation',
      riskTier: 'R3',
      title: 'Alterar configuração protegida',
      message: 'Confirme alteração de pipeline.',
      payload: { step: 'build' }
    },
    { projectId, callCoreApi }
  );
  assert.equal(presented1.structuredContent.created, true);
  assert.equal(presented1.structuredContent.nic01.mustBeLastToolCall, true);
  assert.equal(presented1.structuredContent.nic01.persistedBeforePresent, true);
  assert.equal(presented1.structuredContent.nic01.endTurnNow, true);

  // Replay with same idempotencyKey returns existing persisted interaction without duplicate
  const presentedReplay = await handlePresentInlineDecision(
    {
      expectedProjectId: projectId,
      idempotencyKey: 'nic01-crit-1',
      kind: 'critical_operation',
      riskTier: 'R3',
      title: 'Alterar configuração protegida',
      message: 'Confirme alteração de pipeline.',
      payload: { step: 'build' }
    },
    { projectId, callCoreApi }
  );
  assert.equal(presentedReplay.structuredContent.created, false);
  const iid = presented1.structuredContent.interaction.interactionId;
  assert.equal(presentedReplay.structuredContent.interaction.interactionId, iid);

  // 2. Submitting 'approved' via visibility:["app"] tool with EMPTY note ('') succeeds and never self-authorizes R3
  const uiSub = await handleRc6InlineSubmitDecision(
    {
      expectedProjectId: projectId,
      interactionId: iid,
      decision: 'approved',
      note: '',
      expectedRevision: presented1.structuredContent.interaction.proposalRevision,
      expectedProposalHash: presented1.structuredContent.interaction.proposalHash
    },
    { projectId, callCoreApi }
  );
  assert.equal(uiSub.structuredContent.authorized, false);
  assert.equal(uiSub.structuredContent.requiresLocalConfirmation, true);
  assert.equal(uiSub.structuredContent.interaction.state, 'awaiting_local_authorization');

  // Protected consume must remain blocked before local_user confirmation
  await assert.rejects(
    () => callCoreApi(`/api/v1/interactions/${encodeURIComponent(iid)}/consume?project=${encodeURIComponent(projectId)}`, {}),
    err => err.status === 409
  );

  // 3. Project agent cannot bypass /authorize directly (403)
  await assert.rejects(
    () => callCoreApi(`/api/v1/interactions/${encodeURIComponent(iid)}/authorize?project=${encodeURIComponent(projectId)}`, {
      decision: 'approved',
      expectedRevision: 1
    }),
    err => err.status === 403
  );

  // 4. Local creator authenticates via confirm-interaction launch ticket, views /confirm-interaction & authorizes R3
  const creatorToken = readFileSync(join(data, 'token'), 'utf8').trim();
  const ticketRes = await fetch(`${baseUrl}/api/auth/launch-ticket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${creatorToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, surface: 'confirm-interaction', interactionId: iid })
  });
  assert.equal(ticketRes.status, 201);
  const { exchangePath } = await ticketRes.json();
  assert.ok(exchangePath.startsWith('/auth/exchange?ticket='));

  const exchangeRes = await fetch(`${baseUrl}${exchangePath}`, { redirect: 'manual' });
  assert.equal(exchangeRes.status, 303);
  const location = exchangeRes.headers.get('location') || '';
  assert.ok(location.startsWith(`/confirm-interaction?project=${encodeURIComponent(projectId)}&interactionId=${encodeURIComponent(iid)}`));
  const cookie = exchangeRes.headers.get('set-cookie').split(';')[0];

  const confirmPageRes = await fetch(`${baseUrl}${location}`, { headers: { Cookie: cookie } });
  assert.equal(confirmPageRes.status, 200);
  const confirmHtml = await confirmPageRes.text();
  assert.ok(confirmHtml.includes(`data-interaction="${iid}"`));

  const confirmJsRes = await fetch(`${baseUrl}/confirm-interaction.js`, { headers: { Cookie: cookie } });
  assert.equal(confirmJsRes.status, 200);

  const authRes = await fetch(`${baseUrl}/api/v1/interactions/${encodeURIComponent(iid)}/authorize?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      decision: 'approved',
      expectedRevision: presented1.structuredContent.interaction.proposalRevision,
      expectedProposalHash: presented1.structuredContent.interaction.proposalHash
    })
  });
  assert.equal(authRes.status, 200);
  const authBody = await authRes.json();
  assert.equal(authBody.interaction.state, 'approved');

  // Rehydrate from Core and consume once
  const rehydrated = await handleRc6InlineGetStatus({ expectedProjectId: projectId, interactionId: iid }, { projectId, callCoreApi });
  assert.equal(rehydrated.structuredContent.interaction.state, 'approved');

  const consumed = await callCoreApi(`/api/v1/interactions/${encodeURIComponent(iid)}/consume?project=${encodeURIComponent(projectId)}`, {});
  assert.equal(consumed.state, 'consumed');

  // 5. Adjustment request / rejection flow persists note and rejects cleanly
  const homo = await handlePresentInlineDecision(
    {
      expectedProjectId: projectId,
      idempotencyKey: 'nic01-homo-1',
      kind: 'human_homologation',
      riskTier: 'R2',
      title: 'Homologar missão final',
      message: 'Verifique critérios antes de arquivar.'
    },
    { projectId, callCoreApi }
  );
  const hid = homo.structuredContent.interaction.interactionId;
  const adjusted = await handleRc6InlineSubmitDecision(
    {
      expectedProjectId: projectId,
      interactionId: hid,
      decision: 'rejected',
      note: '[Ajustes solicitados] Corrigir espaçamento na aba Conselho',
      expectedRevision: 1
    },
    { projectId, callCoreApi }
  );
  assert.equal(adjusted.structuredContent.interaction.state, 'rejected');
  assert.match(adjusted.structuredContent.interaction.note, /Ajustes solicitados/);
});
