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
import { validateMcpAppBundle } from '../packages/native-interaction/ui-bundle-builder.mjs';
import {
  RC6_AUX_PANE_URI,
  handleRc6AuxPaneAction,
  handleRc6AuxPaneHydrate,
  rc6AppOnlyTools,
  rc6AuxPaneTools,
  readRc6AuxPaneResource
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

test('RC6.4: built single-file aux_pane HTML satisfies strict CSP, MCP Apps contracts, and all 9 UX/UI areas', () => {
  const res = readRc6AuxPaneResource();
  assert.equal(res.contents[0].uri, RC6_AUX_PANE_URI);
  assert.equal(res.contents[0].mimeType, 'text/html;profile=mcp-app');

  const html = res.contents[0].text;
  const validated = validateMcpAppBundle(html);
  assert.equal(validated.valid, true);
  assert.ok(validated.bytes < 10 * 1024 * 1024);

  const requiredTabs = [
    'Mesa do Arquimago',
    'Biblioteca Arcana',
    'Academia',
    'Conselho',
    'Forja',
    'Observatório',
    'Configurações',
    'Diagnóstico',
    'Recuperação'
  ];
  for (const label of requiredTabs) {
    assert.ok(html.includes(label), `Missing required UI section: ${label}`);
  }
  assert.ok(html.includes('role="tablist"') || html.includes('role=\\"tablist\\"'));
  assert.ok(html.includes('Configurações avançadas'));

  const src = readFileSync(join(repoRoot, 'apps', 'dashboard', 'src', 'rc6', 'aux-pane-app.ts'), 'utf8');
  assert.match(src, /@modelcontextprotocol\/ext-apps/);
  const connectIdx = src.indexOf('await app.connect()');
  assert.ok(connectIdx > 0);
  for (const handler of ['app.ontoolinput', 'app.ontoolresult', 'app.onhostcontextchanged']) {
    const idx = src.indexOf(handler);
    assert.ok(idx > 0 && idx < connectIdx, `${handler} must register before app.connect()`);
  }
});

test('RC6.4: MCP tool definitions enforce optional aux_pane params and visibility=["app"] app-only tools', () => {
  const pid = 'project-' + 'a'.repeat(16);
  const [panelTool] = rc6AuxPaneTools(pid);
  assert.equal(panelTool.name, 'open_magicarchive_panel');
  assert.equal(panelTool.inputSchema.required, undefined);
  assert.equal(panelTool._meta.ui.resourceUri, RC6_AUX_PANE_URI);
  assert.deepEqual(panelTool._meta['com.google.antigravity/ui'].entrypoints, [
    { type: 'aux_pane', title: 'MagicArchive · Mesa do Arquimago' }
  ]);

  const appTools = rc6AppOnlyTools(pid);
  assert.deepEqual(appTools.map(t => t.name), ['rc6_aux_pane_hydrate', 'rc6_aux_pane_action']);
  for (const t of appTools) {
    assert.deepEqual(t._meta.ui.visibility, ['app']);
  }
});

test('RC6.4: aux_pane hydrate and interactive actions operate against live Core HTTP without stubs', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-4-ui-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
  writeFileSync(
    join(root, 'docs', 'magicarchive', 'guild-catalog.json'),
    JSON.stringify({
      schemaVersion: 1,
      agents: [{ id: 'artifice-ui', title: 'Artífice de UI', role: 'builder', state: 'active', paths: ['src'] }]
    })
  );

  const port = await freePort();
  const projectId = 'project-' + createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  const token = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${projectId}.json`), JSON.stringify({ projectId, root, data, port, token }));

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
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await res.json();
    if (!res.ok) throw Error(j.error?.message || j.error || String(res.status));
    return j;
  };

  // 1. Hydrate all 9 areas from live Core
  const hydrated = await handleRc6AuxPaneHydrate(
    { expectedProjectId: projectId, tab: 'desk' },
    { projectId, projectLabel: 'DemoProj', projects: [{ projectId, label: 'DemoProj' }], callCoreApi }
  );
  const st = hydrated.structuredContent;
  assert.equal(st.projectId, projectId);
  assert.equal(st.specialists.length, 1);
  assert.equal(st.readiness.dimensions.length, 5);
  assert.equal(st.recovery.coreOnline, true);

  // 2. Run reconcile_safe action -> prepares unified consent interaction in Core
  const reconciled = await handleRc6AuxPaneAction(
    { expectedProjectId: projectId, action: 'reconcile_safe', payload: {} },
    { projectId, projectLabel: 'DemoProj', projects: [{ projectId, label: 'DemoProj' }], callCoreApi }
  );
  assert.equal(reconciled.structuredContent.ok, true);
  assert.ok(reconciled.structuredContent.state.council.pendingInteractions.length >= 1);

  // 3. Submit interaction from UI -> transitions to awaiting_local_authorization (never auto-approves R2)
  const pendingInt = reconciled.structuredContent.state.council.pendingInteractions[0];
  const submitted = await handleRc6AuxPaneAction(
    {
      expectedProjectId: projectId,
      action: 'submit_interaction',
      payload: {
        interactionId: pendingInt.interactionId,
        decision: 'approved',
        expectedRevision: pendingInt.proposalRevision,
        expectedProposalHash: pendingInt.proposalHash
      }
    },
    { projectId, projectLabel: 'DemoProj', projects: [{ projectId, label: 'DemoProj' }], callCoreApi }
  );
  assert.equal(submitted.structuredContent.tone, 'warn');
  assert.match(submitted.structuredContent.message, /confirme localmente/i);

  // 4. Request settings change from native UI -> prepares intent cleanly
  const settingsReq = await handleRc6AuxPaneAction(
    {
      expectedProjectId: projectId,
      action: 'request_settings_change',
      payload: { autonomy: 'balanced', efficiency: 'balanced', nativeParallelWorkers: 3, theme: 'arcane' }
    },
    { projectId, projectLabel: 'DemoProj', projects: [{ projectId, label: 'DemoProj' }], callCoreApi }
  );
  assert.equal(settingsReq.structuredContent.ok, true);
  assert.equal(settingsReq.structuredContent.tone, 'warn');
});
