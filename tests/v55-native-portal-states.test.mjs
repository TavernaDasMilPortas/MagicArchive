import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { once } from 'node:events';
import { Script } from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import { findChromiumBinary } from '../scripts/chromium-portal-benchmark.mjs';
import { portalRead, PORTAL_URI } from '../packages/mcp-server/native-portal.mjs';
import { bridgeCallAsync } from '../packages/mcp-server/pilot-app-bridge.mjs';
import { computeProjectId, confirmActivationFromTrustedLocalUi } from '../scripts/project-bootstrap.mjs';

async function freePort() {
  const s = createNetServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

class MiniCdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const out = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.text || JSON.stringify(out.exceptionDetails));
    }
    return out.result?.value;
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

test('MCP portal bridge supports menu launch ({}), onboarding check, non-leaking consent request, and auto-transition after local consent', async () => {
  const prevNoGui = process.env.MAGICARCHIVE_NO_GUI_SPAWN;
  process.env.MAGICARCHIVE_NO_GUI_SPAWN = '1';
  const tmp = mkdtempSync(join(tmpdir(), 'v55-portal-states-'));
  const dataDir = join(tmp, 'data');
  const workspace = join(tmp, 'sample-unity-game');
  let srvProc = null;

  try {
    mkdirSync(join(workspace, '.agents/skills/legacy-ui'), { recursive: true });
    writeFileSync(join(workspace, 'catalogo.json'), JSON.stringify({ version: 1, rainha: { id: 'q' }, abelhas: [] }));
    writeFileSync(join(workspace, '.agents/skills/legacy-ui/SKILL.md'), '# Legacy UI\n');

    const port = await freePort();
    mkdirSync(dataDir, { recursive: true });
    const adminToken = randomBytes(32).toString('hex');
    writeFileSync(join(dataDir, 'token'), adminToken, { mode: 0o600 });

    // 1. Menu launch without args returns unlinked onboarding state cleanly (never crashes!)
    const menuLaunch = await bridgeCallAsync('open_arcane_library', {}, { bootstrapDataDir: dataDir });
    assert.equal(menuLaunch.structuredContent.activation.status, 'unlinked');
    assert.equal(menuLaunch.structuredContent.projectId, null);

    // 2. portal_check_activation returns unregistered + legacy detection
    const expectedId = computeProjectId(workspace);
    const checkPre = await bridgeCallAsync('portal_check_activation', { workspaceRoot: workspace }, { bootstrapDataDir: dataDir });
    assert.equal(checkPre.structuredContent.activation.status, 'unregistered');
    assert.equal(checkPre.structuredContent.projectId, expectedId);
    assert.equal(checkPre.structuredContent.activation.legacyDetected.colmeiaPresent, true);

    // 3. portal_request_local_consent with activate_project persists awaiting_local_consent without returning consentNonce
    const consentReq = await bridgeCallAsync('portal_request_local_consent', {
      workspaceRoot: workspace,
      action: 'activate_project'
    }, { bootstrapDataDir: dataDir });
    const reqJson = consentReq.structuredContent;
    assert.equal(reqJson.accepted, false);
    assert.equal(reqJson.consentRequired, true);
    assert.equal(reqJson.status, 'awaiting_local_consent');
    assert.equal(reqJson.projectId, expectedId);
    assert.equal('consentNonce' in reqJson, false);

    // open_arcane_library while awaiting_local_consent stays in onboarding instead of crashing
    const openAwaiting = await bridgeCallAsync('open_arcane_library', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir });
    assert.equal(openAwaiting.structuredContent.activation.status, 'awaiting_local_consent');

    // Core privileged reads remain blocked until real local interactive confirmation
    await assert.rejects(
      bridgeCallAsync('get_foundation_status', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir }),
      /PROJECT_ACTIVATION_REQUIRED/
    );

    // 4. Local user confirms consent through Core local admin endpoint
    srvProc = spawn(process.execPath, ['apps/local-service/server.mjs'], {
      env: { ...process.env, MAGICARCHIVE_DATA: dataDir, MAGICARCHIVE_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let out = '';
    srvProc.stdout.on('data', x => { out += x; });
    srvProc.stderr.on('data', x => { out += x; });
    for (let i = 0; i < 200 && !out.includes('http://'); i++) {
      if (srvProc.exitCode !== null) throw Error('Core exited early: ' + out);
      await new Promise(r => setTimeout(r, 40));
    }
    const adminReq = await fetch(`http://127.0.0.1:${port}/api/activation/request?project=${expectedId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceRoot: workspace, action: 'activate_project' })
    });
    const adminPayload = await adminReq.json();
    const confirmRes = await fetch(`http://127.0.0.1:${port}/api/activation/confirm?project=${expectedId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceRoot: workspace, consentNonce: adminPayload.consentNonce })
    });
    assert.equal(confirmRes.status, 200);

    // 5. portal_check_activation now transitions automatically into live operational Library snapshot!
    const checkPost = await bridgeCallAsync('portal_check_activation', { workspaceRoot: workspace }, { bootstrapDataDir: dataDir });
    assert.equal(checkPost.structuredContent.projectId, expectedId);
    assert.equal(checkPost.structuredContent.activation.status, 'consented_active');
    assert.equal(checkPost.structuredContent.scope, 'read_only');

    // 6. Calling portal_request_local_consent on an already-active project for approve_foundation never revokes active status
    const approveReq = await bridgeCallAsync('portal_request_local_consent', {
      expectedProjectId: expectedId,
      action: 'approve_foundation'
    }, { bootstrapDataDir: dataDir });
    assert.equal(approveReq.structuredContent.status, 'consented_active');
    const stillActive = await bridgeCallAsync('get_foundation_status', { expectedProjectId: expectedId }, { bootstrapDataDir: dataDir });
    assert.equal(JSON.parse(stillActive.content[0].text).projectId, expectedId);
  } finally {
    if (srvProc && srvProc.exitCode === null) srvProc.kill('SIGTERM');
    if (prevNoGui === undefined) delete process.env.MAGICARCHIVE_NO_GUI_SPAWN;
    else process.env.MAGICARCHIVE_NO_GUI_SPAWN = prevNoGui;
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});

test('MCP portal_check_activation degrades cleanly when Core offline (no fetch failed) and auto-recovers from dead-PID orphan lock', async () => {
  const prevNoGui = process.env.MAGICARCHIVE_NO_GUI_SPAWN;
  const prevNoAutostart = process.env.MAGICARCHIVE_NO_AUTOSTART_CORE;
  process.env.MAGICARCHIVE_NO_GUI_SPAWN = '1';
  const tmp = mkdtempSync(join(tmpdir(), 'v55-core-autostart-'));
  const dataDir = join(tmp, 'data');
  const workspace = join(tmp, 'fragmentos-autostart');
  let spawnedPid = null;

  try {
    mkdirSync(workspace, { recursive: true });
    mkdirSync(dataDir, { recursive: true });
    const adminToken = randomBytes(32).toString('hex');
    writeFileSync(join(dataDir, 'token'), adminToken, { mode: 0o600 });
    const port = await freePort();
    const projectId = computeProjectId(workspace);

    const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    const act = openProjectActivations(db, { dataDir });
    const req = act.beginConsentRequest(projectId, workspace, { action: 'activate_project', corePort: port });
    db.close();
    confirmActivationFromTrustedLocalUi({
      dataDir,
      projectId,
      workspaceRoot: workspace,
      consentNonce: req.consentNonce,
      adminSecret: adminToken,
      port
    });

    // Write a dead-PID orphan service.lock matching real post-restart state
    writeFileSync(join(dataDir, 'service.lock'), JSON.stringify({
      pid: 999999,
      port,
      demo: false,
      bootId: 'orphan-boot',
      startedAt: new Date(Date.now() - 60000).toISOString()
    }));

    // 1. With autostart disabled, portal_check_activation returns structured coreOnline=false (never raw fetch failed)
    process.env.MAGICARCHIVE_NO_AUTOSTART_CORE = '1';
    const offline = await bridgeCallAsync('portal_check_activation', { workspaceRoot: workspace }, { bootstrapDataDir: dataDir });
    assert.equal(offline.structuredContent.projectId, projectId);
    assert.equal(offline.structuredContent.activation.status, 'consented_active');
    assert.equal(offline.structuredContent.activation.coreOnline, false);
    assert.match(offline.structuredContent.activation.coreError, /CORE_OFFLINE/);

    // 2. With autostart allowed, portal_check_activation archives orphan lock, boots Core on free port, and loads snapshot!
    delete process.env.MAGICARCHIVE_NO_AUTOSTART_CORE;
    const recovered = await bridgeCallAsync('portal_check_activation', { workspaceRoot: workspace }, { bootstrapDataDir: dataDir });
    assert.equal(recovered.structuredContent.projectId, projectId);
    assert.equal(recovered.structuredContent.activation.status, 'consented_active');
    assert.equal(recovered.structuredContent.activation.coreOnline, true);
    assert.equal(recovered.structuredContent.scope, 'read_only');

    try {
      const lock = JSON.parse(readFileSync(join(dataDir, 'service.lock'), 'utf8'));
      if (Number.isInteger(lock.pid) && lock.pid > 0 && lock.pid !== 999999) spawnedPid = lock.pid;
    } catch {}
  } finally {
    if (spawnedPid) {
      try {
        if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(spawnedPid), '/T', '/F'], { windowsHide: true });
        else process.kill(spawnedPid, 'SIGTERM');
      } catch {}
    }
    if (prevNoAutostart === undefined) delete process.env.MAGICARCHIVE_NO_AUTOSTART_CORE;
    else process.env.MAGICARCHIVE_NO_AUTOSTART_CORE = prevNoAutostart;
    if (prevNoGui === undefined) delete process.env.MAGICARCHIVE_NO_GUI_SPAWN;
    else process.env.MAGICARCHIVE_NO_GUI_SPAWN = prevNoGui;
    try { rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
});

const chromiumBin = findChromiumBinary();

test('Chromium E2E: Native portal transitions cleanly across no_project -> unregistered -> awaiting_local_consent -> project_active_not_started -> active library across all viewports', {
  skip: !chromiumBin ? 'No real Chromium/Edge browser binary on host' : false
}, async () => {
  const html = portalRead(PORTAL_URI).contents[0].text;
  const projectId = 'project-0123456789abcdef';
  const fixtureHost = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;overflow:hidden"><iframe id="native" title="Arcane Portal" style="width:100%;height:100vh;border:0"></iframe><script>
  const f = document.getElementById('native');
  const send = m => f.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*');
  window.__phase = 'unlinked';
  window.__consentCompleted = false;
  window.__calls = [];
  window.__portalInitialized = false;
  function activePayload(surface, stage, hasWorld) {
    return {
      scope: 'read_only',
      projectId: '${projectId}',
      surface: surface || 'open_arcane_library',
      stage: stage || 'not_started',
      proposalVersion: hasWorld ? 2 : null,
      activation: { status: 'consented_active', projectId: '${projectId}', rootPath: 'C:\\\\Fragmentos' },
      world: hasWorld ? {
        available: true, exists: true, revision: 1,
        tiles: [{ x: 0, y: 0, kind: 'floor', roomId: 'r1' }, { x: 1, y: 0, kind: 'floor', roomId: 'r1' }],
        rooms: [{ id: 'r1', title: 'Conselho Arcano', x: 0, y: 0, width: 2, height: 2 }],
        objects: [{ x: 1, y: 0, sprite: 'decor.desk', label: 'Mesa' }],
        avatars: [{ x: 0, y: 0, sprite: 'mage.archmage.v1.idle.01', label: 'Arquimago', agentId: 'guild.archmage', state: 'working', progress: 80 }]
      } : { available: true, exists: false },
      foundation: hasWorld ? { reviewed: 2, required: 2, limited: 0, blocking: 0, proposalHash: '${'a'.repeat(64)}' } : {},
      investigation: hasWorld ? { files: 18, bytes: 8192 } : {},
      agents: hasWorld ? [{ id: 'guild.archmage', title: 'Arquimago', role: 'coordinator', availability: 'active' }] : [],
      proposed: hasWorld ? [{ id: 'art-combat', title: 'Artífice · Combat', role: 'builder', paths: ['Assets/Combat'] }] : [],
      localDashboard: { url: 'http://127.0.0.1:47831/' }
    };
  }
  addEventListener('message', e => {
    if (e.source !== f.contentWindow || e.data?.jsonrpc !== '2.0') return;
    const m = e.data;
    if (m.method === 'ui/initialize') {
      return send({ id: m.id, result: { hostInfo: { name: 'AntigravityHostMock' }, styles: { variables: { gold: '#dcb56b' } } } });
    }
    if (m.method === 'ui/open-link') {
      window.__openedUrl = m.params.url;
      return send({ id: m.id, result: {} });
    }
    if (m.method === 'ui/notifications/initialized') {
      window.__portalInitialized = true;
      // Simulate host launching open_arcane_library({}) with empty/unlinked state!
      return send({
        method: 'ui/notifications/tool-result',
        params: {
          structuredContent: {
            scope: 'read_only',
            projectId: null,
            surface: 'open_arcane_library',
            stage: 'not_started',
            activation: { status: 'unlinked', projectId: null, rootPath: null, localDashboardUrl: 'http://127.0.0.1:47831/' },
            world: { available: false, exists: false },
            localDashboard: { url: 'http://127.0.0.1:47831/' }
          }
        }
      });
    }
    if (m.method === 'tools/call') {
      window.__calls.push({ name: m.params.name, args: m.params.arguments });
      if (m.params.name === 'portal_check_activation') {
        const ws = (m.params.arguments && m.params.arguments.workspaceRoot) || 'C:\\\\Fragmentos';
        if (ws.includes('invalid')) {
          return send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: 'WORKSPACE_ROOT_NOT_FOUND' }] } });
        }
        if (window.__consentCompleted) {
          return send({ id: m.id, result: { structuredContent: activePayload('open_arcane_library', 'not_started', false) } });
        }
        if (window.__phase === 'awaiting_local_consent') {
          return send({
            id: m.id,
            result: {
              structuredContent: {
                scope: 'read_only', projectId: '${projectId}', surface: 'open_arcane_library', stage: 'not_started',
                activation: { status: 'awaiting_local_consent', projectId: '${projectId}', rootPath: ws, localDashboardUrl: 'http://127.0.0.1:47831/' },
                world: { available: false, exists: false }, localDashboard: { url: 'http://127.0.0.1:47831/' }
              }
            }
          });
        }
        window.__phase = 'unregistered';
        return send({
          id: m.id,
          result: {
            structuredContent: {
              scope: 'read_only', projectId: '${projectId}', surface: 'open_arcane_library', stage: 'not_started',
              activation: {
                status: 'unregistered', projectId: '${projectId}', rootPath: ws,
                legacyDetected: { colmeiaPresent: true, existingSkillsCount: 2 },
                localDashboardUrl: 'http://127.0.0.1:47831/'
              },
              world: { available: false, exists: false }, localDashboard: { url: 'http://127.0.0.1:47831/' }
            }
          }
        });
      }
      if (m.params.name === 'portal_request_local_consent') {
        window.__phase = 'awaiting_local_consent';
        return send({
          id: m.id,
          result: {
            structuredContent: {
              accepted: false, consentRequired: true, status: 'awaiting_local_consent',
              action: m.params.arguments?.action || 'activate_project',
              projectId: '${projectId}', rootPath: 'C:\\\\Fragmentos', launchedConsentUi: true,
              localLauncherUrl: 'http://127.0.0.1:47831/',
              instruction: 'Janela local de confirmação aberta no Windows.'
            }
          }
        });
      }
      if(m.params.name==='portal_expedition_action')return send({id:m.id,result:{structuredContent:{missionId:'mission-fixture'}}});
      if(m.params.name==='portal_get_expedition')return send({id:m.id,result:{structuredContent:{
        projectId:'${projectId}',missionId:'mission-fixture',state:'preparing',objective:'Revisar o cenário',
        scope:{included:['Assets'],excluded:[]},revision:1,planVersion:null,tasks:[],resources:[],proposals:[],acceptedWeight:0
      }}});
      if (m.params.name === 'portal_get_desk') {
        const section={available:true,items:[],truncated:false};
        return send({id:m.id,result:{structuredContent:{contractVersion:1,projectId:'${projectId}',scope:'read_only',availability:'available',generatedAt:new Date().toISOString(),missions:section,guild:section,council:section,learning:section,tools:section,guardians:section,attention:{...section,partial:false,scope:'fixture'},foundation:{available:true,stage:'completed'},unity:{available:true,status:'not_tested'},limitations:[]}}});
      }
      if(m.params.name==='portal_get_operational_settings')return send({id:m.id,result:{structuredContent:{projectId:'${projectId}',settings:{theme:'arcane'}}}});
      if(m.params.name==='portal_foundation_action')return send({id:m.id,result:{structuredContent:{projectId:'${projectId}',stage:'completed',guidance:{},jobs:{items:[]}}}});
      if(m.params.name==='portal_library_action')return send({id:m.id,result:{structuredContent:{projectId:'${projectId}',counts:{},sources:[],items:[],catalogHash:'fixture-catalog'}}});
      if (m.params.name.startsWith('open_arcane_')) {
        return send({ id: m.id, result: { structuredContent: activePayload(m.params.name, window.__foundationCompleted ? 'completed' : 'composition', true) } });
      }
    }
  });
  window.pushActiveWorld = () => {
    window.__foundationCompleted = true;
    return send({ method: 'ui/notifications/tool-result', params: { structuredContent: activePayload('open_arcane_library', 'completed', true) } });
  };
  f.src = '/portal';
  </script></body></html>`;

  // Fail on malformed fixture JavaScript before launching a real browser.
  for(const match of fixtureHost.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(match[1]);
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/portal' ? html : fixtureHost);
  });
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const httpPort = srv.address().port;

  const profileDir = join(tmpdir(), `ma-states-cdp-${Date.now()}`);
  mkdirSync(profileDir, { recursive: true });
  let browserProc;
  let cdp;

  try {
    let stderrBuf = '';
    browserProc = spawn(chromiumBin, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--no-sandbox',
      ...(process.platform === 'linux' ? ['--disable-setuid-sandbox', '--disable-dev-shm-usage'] : []),
      `--user-data-dir=${profileDir}`,
      '--window-size=1440,900',
      '--remote-debugging-port=0',
      `http://127.0.0.1:${httpPort}/host`
    ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    browserProc.stderr.on('data', d => { stderrBuf += d.toString(); });
    browserProc.stdout.on('data', d => { stderrBuf += d.toString(); });

    let wsEndpoint = null;
    for (let i = 0; i < 300; i++) {
      if (browserProc.exitCode !== null) break;
      try {
        const port=Number(readFileSync(join(profileDir,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);
        if(Number.isInteger(port)&&port>0&&port<=65535){
          const list=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)}).then(r=>r.json());
          const target=list.find(t=>t.type==='page'&&t.url===`http://127.0.0.1:${httpPort}/host`&&t.webSocketDebuggerUrl);
          if(target){wsEndpoint=target.webSocketDebuggerUrl;break;}
        }
      }catch{}
      await new Promise(r => setTimeout(r, 100));
    }
    assert.ok(wsEndpoint, 'Chromium DevTools did not start: ' + stderrBuf.slice(0, 300));
    cdp = new MiniCdp(wsEndpoint);
    await cdp.send('Runtime.enable');

    // Wait for initial unlinked state in iframe
    let ready = false;
    for (let i = 0; i < 300 && !ready; i++) {
      try {
        ready = Boolean(await cdp.eval(`(() => {
          const doc = document.getElementById('native')?.contentDocument;
          return window.__portalInitialized && doc?.getElementById('ma-portal-root')?.getAttribute('data-ui-state') === 'no_project' && !doc.getElementById('bind-workspace-btn')?.disabled;
        })()`));
      } catch { ready = false; }
      if (!ready) await new Promise(r => setTimeout(r, 50));
    }
    const readyDiagnostic=ready?null:await cdp.eval(`({initialized:window.__portalInitialized,state:document.getElementById('native')?.contentDocument?.getElementById('ma-portal-root')?.getAttribute('data-ui-state'),bindDisabled:document.getElementById('native')?.contentDocument?.getElementById('bind-workspace-btn')?.disabled})`).catch(()=>null);
    assert.equal(ready, true, 'Portal did not enter no_project onboarding state cleanly: '+JSON.stringify(readyDiagnostic));

    const flow = await cdp.eval(`(async () => {
      const doc = document.getElementById('native').contentDocument;
      const win = document.getElementById('native').contentWindow;
      const root = doc.getElementById('ma-portal-root');
      const waitFor = async (fn, ms = 15000) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          if (fn()) return true;
          await new Promise(r => setTimeout(r, 40));
        }
        return false;
      };

      // State 1: no_project hides operational workspace & room tabs
      const state1 = {
        uiState: root.getAttribute('data-ui-state'),
        onboardingHidden: doc.getElementById('onboarding-stage').hidden,
        roomsHidden: doc.getElementById('rooms').hidden,
        workspaceHidden: doc.getElementById('workspace-grid').hidden
      };

      // Invalid path gives actionable error without leaving onboarding
      doc.getElementById('workspace-root-input').value = 'C:\\\\invalid-path';
      doc.getElementById('bind-workspace-btn').click();
      await waitFor(() => window.__calls.some(c=>c.name==='portal_check_activation'&&c.args?.workspaceRoot?.includes('invalid')) && doc.getElementById('onboarding-error').textContent.includes('WORKSPACE_ROOT_NOT_FOUND'));
      const invalidErr = doc.getElementById('onboarding-error').textContent;

      // Valid path -> unregistered with legacy badge & consent CTA
      doc.getElementById('workspace-root-input').value = 'C:\\\\Fragmentos';
      doc.getElementById('bind-workspace-btn').click();
      await waitFor(() => root.getAttribute('data-ui-state') === 'unregistered');
      const state2 = {
        uiState: root.getAttribute('data-ui-state'),
        metaText: doc.getElementById('onboarding-meta').textContent,
        consentBtnHidden: doc.getElementById('onboarding-consent-btn').hidden,
        roomsHidden: doc.getElementById('rooms').hidden
      };

      // Click consent button -> portal_request_local_consent(activate_project) -> awaiting_local_consent
      doc.getElementById('onboarding-consent-btn').click();
      await waitFor(() => root.getAttribute('data-ui-state') === 'awaiting_local_consent');
      const consentCall = window.__calls.find(c => c.name === 'portal_request_local_consent');
      const state3 = {
        uiState: root.getAttribute('data-ui-state'),
        consentAction: consentCall?.args?.action,
        verifyBtnHidden: doc.getElementById('onboarding-verify-btn').hidden
      };

      // Local consent completes externally -> polling or button transitions directly into project_active_not_started!
      window.__consentCompleted = true;
      const autoTransitioned = await waitFor(() => root.getAttribute('data-ui-state') === 'project_active_not_started', 5500);
      const canvas = doc.getElementById('map');
      const ctx = canvas.getContext('2d');
      const sampleCenter = Array.from(ctx.getImageData(320, 128, 1, 1).data);
      const sampleEdge = Array.from(ctx.getImageData(4, 4, 1, 1).data);
      const state4 = {
        uiState: root.getAttribute('data-ui-state'),
        autoTransitioned,
        onboardingHidden: doc.getElementById('onboarding-stage').hidden,
        roomsHidden: doc.getElementById('rooms').hidden,
        zoomDisabled: doc.getElementById('zoom-in').disabled,
        ctaCardHidden: doc.getElementById('foundation-cta-card').hidden,
        inspectHidden: doc.getElementById('inspect-panel').hidden,
        canvasHasBlueprintArt: sampleCenter.join(',') !== sampleEdge.join(',') || doc.getElementById('room-status').textContent.includes('Planta baixa')
      };

      // State 5: library_ready with real world layout -> map controls active, room tabs switch cleanly
      window.pushActiveWorld();
      await waitFor(() => root.getAttribute('data-ui-state') === 'library_ready');
      doc.querySelector('[data-page-target="foundation"]').click();
      const visible=el=>Boolean(el&&el.getClientRects().length&&win.getComputedStyle(el).visibility!=='hidden');
      const title=text=>Array.from(doc.querySelectorAll('.aa-content h1,.aa-content h2')).find(h=>h.textContent===text&&visible(h));
      const foundationVisible=await waitFor(()=>title('Preparar a biblioteca do projeto'));
      const state5 = {
        uiState:root.getAttribute('data-ui-state'),
        foundationVisible,
        foundationSelected:doc.querySelector('[data-page-target="foundation"]').getAttribute('aria-current')==='page',
        libraryVisible:false,atlasVisible:false,
        legacyRoomHidden:!visible(doc.getElementById('map-stage'))
      };
      doc.querySelector('[data-page-target="library"]').click();
      state5.libraryVisible=await waitFor(()=>title('Acervo arcano'));
      // The map must be the first view, without requesting a secondary mode.
      state5.atlasVisible=await waitFor(()=>title('Atlas da Biblioteca'));
      state5.librarySelected=doc.querySelector('[data-page-target="library"]').getAttribute('aria-current')==='page';

      return { state1, invalidErr, state2, state3, state4, state5 };
    })()`);

    assert.equal(flow.state1.uiState, 'no_project');
    assert.equal(flow.state1.onboardingHidden, false);
    assert.equal(flow.state1.roomsHidden, true);
    assert.equal(flow.state1.workspaceHidden, true);
    assert.ok(flow.invalidErr.includes('WORKSPACE_ROOT_NOT_FOUND'));

    assert.equal(flow.state2.uiState, 'unregistered');
    assert.ok(flow.state2.metaText.includes(projectId));
    assert.ok(flow.state2.metaText.includes('Colmeia'));
    assert.equal(flow.state2.consentBtnHidden, false);
    assert.equal(flow.state2.roomsHidden, true);

    assert.equal(flow.state3.uiState, 'awaiting_local_consent');
    assert.equal(flow.state3.consentAction, 'activate_project');
    assert.equal(flow.state3.verifyBtnHidden, false);

    assert.equal(flow.state4.autoTransitioned, true);
    assert.equal(flow.state4.uiState, 'project_active_not_started');
    assert.equal(flow.state4.onboardingHidden, true);
    assert.equal(flow.state4.roomsHidden, false);
    assert.equal(flow.state4.zoomDisabled, true);
    assert.equal(flow.state4.ctaCardHidden, false);
    assert.equal(flow.state4.inspectHidden, true);
    assert.equal(flow.state4.canvasHasBlueprintArt, true);

    assert.equal(flow.state5.uiState, 'library_ready');
    assert.equal(flow.state5.foundationVisible,true,JSON.stringify(flow.state5));
    assert.equal(flow.state5.foundationSelected,true);
    assert.equal(flow.state5.legacyRoomHidden,true);
    assert.equal(flow.state5.libraryVisible,true);
    assert.equal(flow.state5.librarySelected,true);
    assert.equal(flow.state5.atlasVisible,true);

    // Responsive check in library_ready (zero horizontal overflow across viewports)
    for (const [w, h] of [[1440, 900], [1024, 768], [600, 800], [390, 844]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
      await new Promise(r => setTimeout(r, 80));
      const ov = await cdp.eval(`(() => {
        const doc = document.getElementById('native').contentDocument;
        return { sw: doc.documentElement.scrollWidth, iw: doc.documentElement.clientWidth };
      })()`);
      assert.ok(ov.iw<=w, "Viewport must match the requested width");
      assert.ok(ov.sw <= ov.iw + 1, `Horizontal overflow at ${w}x${h}: scrollWidth=${ov.sw} > clientWidth=${ov.iw}`);
    }
    const plan=await cdp.eval(`(async()=>{
      const doc=document.getElementById('native').contentDocument;
      const wait=async fn=>{for(let i=0;i<80;i++){const x=fn();if(x)return x;await new Promise(r=>setTimeout(r,40))}throw Error('Missing planning control '+fn)};
      function fill(node,text){
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node),'value').set.call(node,text);
        node.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));
      }
      const button=label=>Array.from(doc.querySelectorAll('button')).find(b=>b.textContent===label&&!b.disabled);
      doc.querySelector('[data-page-target="missions"]').click();
      const form=await wait(()=>Array.from(doc.querySelectorAll('summary')).find(x=>x.textContent==='Nova missão'));
      fill(form.parentElement.querySelector('textarea'),'Revisar o cenário');
      (await wait(()=>button('Criar missão'))).click();
      const task=await wait(()=>doc.querySelector('.aa-plan'));
      fill(task.querySelector('input'),'Revisar cenário');
      fill(task.querySelectorAll('textarea')[1],'A leitura da sala está clara');
      (await wait(()=>button('Salvar plano'))).click();
      const call=await wait(()=>window.__calls.find(c=>c.name==='portal_expedition_action'&&c.args.action==='plan'));
      return call.args.payload.plan;
    })()`);
    assert.equal(plan.tasks.length,1);
    assert.deepEqual(plan.tasks[0].work,{specialistId:'guild.archmage',mode:'direct',readScope:['Assets'],writeScope:[]});
    assert.equal(plan.tasks[0].criteria[0].type,'human');
    assert.equal(plan.tasks[0].weight,1);
  } finally {
    cdp?.close();
    if (browserProc && browserProc.exitCode === null) {
      if (process.platform === 'win32' && browserProc.pid) {
        try { spawnSync('taskkill', ['/PID', String(browserProc.pid), '/T', '/F'], { windowsHide: true }); } catch {}
      } else {
        browserProc.kill('SIGKILL');
      }
    }
    try { srv.closeAllConnections?.(); } catch {}
    await new Promise(r => srv.close(r));
    try { rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }
});
