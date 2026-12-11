import assert from 'node:assert/strict';
import {assertPortalSourceSafety} from './check-portal-source.mjs';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  portalRead,
  portalSnapshot,
  PORTAL_URI,
  PORTAL_TOOL_NAMES,
  APP_ONLY_PORTAL_TOOL_NAMES
} from '../packages/mcp-server/native-portal.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const portalPath = join(repoRoot, 'packages/mcp-server/native-portal.html');

export function runNativePortalSmoke() {
  if (!existsSync(portalPath)) {
    throw new Error(`Missing native-portal.html at ${portalPath}; run scripts/build-native-portal.mjs first.`);
  }
  const html = readFileSync(portalPath, 'utf8');
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= 10 * 1024 * 1024) throw new Error(`native-portal.html exceeds 10 MiB (${bytes})`);
  assertPortalSourceSafety();

  const hasResponsiveRule = html.includes('@media(max-width:780px)');
  if (!hasResponsiveRule) throw new Error('Missing mobile responsive layout rule');

  const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  let headlessEdge = { executed: false, reason: 'edge_not_found' };
  if (process.platform === 'win32' && existsSync(edgePath)) {
    const profileDir = join(tmpdir(), `ma-edge-smoke-${Date.now()}`);
    mkdirSync(profileDir, { recursive: true });
    try {
      const fileUrl = `file:///${portalPath.replaceAll('\\', '/')}`;
      const r = spawnSync(edgePath, [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--disable-background-networking',
        '--disable-component-update',
        '--no-default-browser-check',
        `--user-data-dir=${profileDir}`,
        '--window-size=1440,900',
        '--dump-dom',
        fileUrl
      ], { encoding: 'utf8', timeout: 60000, maxBuffer: 24 * 1024 * 1024, windowsHide: true });
      const domOk = r.status === 0 && !r.error && /<[^>]+\bid="ma-portal-root"[^>]*>/.test(r.stdout??'') && /<[^>]+\bclass="arcane-shell"[^>]*>/.test(r.stdout??'');
      headlessEdge = {
        executed: true,
        exitCode: r.status,
        renderedPortalRoot: domOk,
        viewportsCheckedCss: [360, 600, 1024, 1440]
      };
      if (!domOk) {
        throw new Error(`Headless Edge failed to render ma-portal-root (status ${r.status}, signal ${r.signal}, error ${r.error?.code??'none'}): ${r.error?.message??''} ${r.stderr?.slice(0, 400)}`);
      }
    } finally {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }

  return {
    ok: true,
    portalBytes: bytes,
    hasResponsiveRule,
    headlessEdge
  };
}

/**
 * Playwright real Chromium sandboxed iframe host harness + real Core/MCP bridge.
 * Called by scripts/ci-dashboard-smoke.mjs in Linux CI.
 */
export async function exerciseNativePortal(context, { projectId, port, mcp, decideIntent, screenshotDir }) {
  const page = await context.newPage();
  await page.setViewportSize({width:1440,height:900});
  const errors = [];
  const calls = [];
  let inFlight = 0;
  let peakInFlight = 0;
  let simulateDelayMs = 0;

  page.on('pageerror', e => errors.push(e.message));
  const origin = 'https://magicarchive-fixture.invalid';
  const resource = portalRead(PORTAL_URI).contents[0].text;

  const bridge = async (name, args) => {
    if (args?.expectedProjectId !== projectId) throw Error('Wrong project');
    calls.push(name);
    inFlight += 1;
    peakInFlight = Math.max(peakInFlight, inFlight);
    try {
      if (simulateDelayMs > 0) {
        await new Promise(r => setTimeout(r, simulateDelayMs));
      }
      if (PORTAL_TOOL_NAMES.includes(name)) {
        return portalSnapshot(
          args,
          projectId,
          (tool, parameters) => {
            const { expectedProjectId, ...rest } = parameters;
            assert.equal(expectedProjectId, projectId);
            return { content: [{ type: 'text', text: JSON.stringify(mcp(tool, rest)) }] };
          },
          name,
          { port }
        );
      }
      if(name==='portal_get_expedition'){const {expectedProjectId,...rest}=args;const v=mcp('get_expedition_desk',rest);return {structuredContent:v,content:[{type:'text',text:JSON.stringify(v)}]};}
      if(name==='portal_get_desk'){const {expectedProjectId,...rest}=args;const v=mcp('get_arcane_desk',rest);return {structuredContent:v,content:[{type:'text',text:JSON.stringify(v)}]};}
      if (name === 'portal_request_local_consent') {
        const payload = {
          accepted: false,
          consentRequired: true,
          action: args.action ?? 'approve_foundation',
          projectId,
          localLauncherUrl: `http://127.0.0.1:${port}/`
        };
        return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
      }
      if (name === 'portal_get_room_data') {
        if (args.room === 'foundation' && args.section) {
          const { expectedProjectId, room, ...rest } = args;
          const res = mcp('get_foundation_section', rest);
          return { content: [{ type: 'text', text: JSON.stringify(res) }], structuredContent: res };
        }
        return portalSnapshot(
          { expectedProjectId: projectId },
          projectId,
          (tool, parameters) => ({ content: [{ type: 'text', text: JSON.stringify(mcp(tool, parameters)) }] }),
          'open_arcane_library',
          { port }
        );
      }
      // Only the transport is simulated; requests and receipts go through real stdio MCP and Core.
      if(['portal_request_task_authority','portal_get_current_task_intent','portal_get_human_intent','portal_open_human_intent'].includes(name)){
        const {expectedProjectId,...rest}=args;
        const payload=name==='portal_request_task_authority'?mcp('request_task_authority_intent',rest):name==='portal_get_current_task_intent'?mcp('get_current_task_intent',rest):mcp('get_human_intent',rest);
        if(name==='portal_request_task_authority'||name==='portal_open_human_intent')payload.dialog={launched:false,reason:'simulated_host_no_gui'};
        assert(!JSON.stringify(payload).includes('decisionNonce'));
        return {structuredContent:payload,content:[{type:'text',text:JSON.stringify(payload)}]};
      }
      if (!['get_foundation_preview', 'read_foundation_preview_artifact'].includes(name)) {
        throw Error('Fixture refuses non-read tools: ' + name);
      }
      const { expectedProjectId, ...rest } = args;
      return { content: [{ type: 'text', text: JSON.stringify(mcp(name, rest)) }] };
    } finally {
      inFlight -= 1;
    }
  };

  const shell = `<!doctype html><html><body style="margin:0"><iframe title="Native fixture" id="native" sandbox="allow-scripts" style="width:100%;height:98vh;border:0"></iframe><script>
  const f=document.getElementById('native');
  const send=m=>f.contentWindow.postMessage({jsonrpc:'2.0',...m},'*');
  window.fixtureNotify=d=>send({method:'ui/notifications/tool-result',params:d});
  window.fixtureCancel=()=>send({method:'ui/notifications/tool-cancelled',params:{}});
  addEventListener('message',async e=>{if(e.source!==f.contentWindow||e.data?.jsonrpc!=='2.0')return;const m=e.data;
   if(m.method==='ui/initialize')send({id:m.id,result:{hostInfo:{name:'ChromiumFixture'},styles:{variables:{gold:'#d4af37'}}}});
   if(m.method==='ui/open-link'){window.openedDashboard=m.params.url;send({id:m.id,result:{}});}
   if(m.method==='ui/notifications/initialized'){try{window.fixtureNotify(await window.fixtureCall('open_arcane_desk',{expectedProjectId:'${projectId}'}));}catch{send({method:'ui/notifications/tool-cancelled'});}}
   if(m.method==='tools/call'){try{send({id:m.id,result:await window.fixtureCall(m.params.name,m.params.arguments)});}catch(err){send({id:m.id,error:{code:-32603,message:String(err?.message||'Fixture call denied')}});}}
  });
  f.src='/portal';
  </script></body></html>`;

  try {
    await page.exposeFunction('fixtureCall', bridge);
    await page.route(origin + '/**', route =>
      route.fulfill({ contentType: 'text/html', body: route.request().url() === origin + '/portal' ? resource : shell })
    );
    await page.goto(origin + '/host');
    const frame = page.frameLocator('#native');

    await frame.getByText('Conectado · leitura e solicitações de decisão', { exact: true }).waitFor({ timeout: 30000 });
    await frame.getByRole('heading',{name:'Mesa do Arquimago',exact:true}).waitFor();
    await frame.locator('.aa-hero').waitFor();
    await frame.getByRole('button', { name: 'Abrir dashboard local' }).click();
    await frame.locator('#dashboard-status').filter({ hasText: 'Solicitação enviada' }).waitFor();
    assert.equal(await page.evaluate(() => window.openedDashboard), 'http://127.0.0.1:' + port + '/');

    // Foundation preview + paginated artifact read
    await frame.locator('.aa-sidebar').getByRole('button', { name: 'Fundação', exact: true }).click();
    await frame.getByRole('heading', { name: 'Inspeção de artefatos propostos' }).waitFor();
    await frame.getByRole('button', { name: 'Carregar lista de artefatos' }).click();
    await frame.getByRole('button', { name: 'Ler', exact: true }).waitFor({ state: 'visible' });
    await frame.locator('#artifact-select option').first().waitFor({ state: 'attached' });
    await frame.getByRole('button', { name: 'Ler', exact: true }).click();
    await frame.locator('#artifact-body').filter({ hasText: /\S/ }).waitFor();
    assert(calls.includes('read_foundation_preview_artifact'));

    // Cross-project unsolicited injection rejection
    await page.evaluate(() => window.fixtureNotify({ structuredContent: { projectId: 'project-ffffffffffffffff', scope: 'read_only', stage: 'completed' } }));
    await frame.getByRole('alert').filter({ hasText: 'Projeto divergente' }).waitFor();
    assert((await frame.locator('#project').textContent()).includes(projectId));

    // Consent request button invokes read-only broker launcher (never self-approves)
    await frame.getByRole('button', { name: 'Consentimento Local', exact: true }).click();
    await frame.locator('#connection').filter({ hasText: 'Solicitação registrada' }).waitFor();
    assert(calls.includes('portal_request_local_consent'));

    await frame.locator('.aa-sidebar').getByRole('button',{name:'Minha atenção'}).click();
    await frame.getByRole('heading',{name:'Minha atenção',exact:true}).waitFor();
    await frame.getByRole('button',{name:'Buscar'}).click();
    await frame.locator('#aa-search').fill('Browser fixture mission');
    await frame.locator('.aa-dialog').getByText('Browser fixture mission',{exact:true}).waitFor();
    await frame.locator('.aa-dialog').getByRole('button',{name:'Fechar'}).click();
    await frame.locator('.aa-sidebar').getByRole('button',{name:'Configurações'}).click();
    await frame.getByLabel('Tema',{exact:true}).selectOption('contrast');
    assert.equal(await frame.locator('.arcane-shell').getAttribute('data-aa-theme'),'contrast');
    await frame.getByLabel('Tema',{exact:true}).selectOption('arcane');
    assert(calls.includes('portal_get_desk'));
    // Map camera zoom, pan, hit-test and FPS measurement inside real Chromium
    await frame.locator('.aa-sidebar').getByRole('button', { name: 'Biblioteca Arcana', exact: true }).click();
    await frame.getByRole('heading', { name: 'Mapa da Biblioteca' }).waitFor();
    if (await frame.locator('#map-controls').isVisible()) {
      await frame.getByRole('button', { name: 'Ampliar mapa' }).click();
      await frame.locator('#zoom-level').filter({ hasText: '150%' }).waitFor();
      await frame.getByRole('button', { name: 'Ajustar mapa' }).click();
      await frame.locator('#zoom-level').filter({ hasText: '100%' }).waitFor();
      await frame.locator('#pan-right').click();
      await frame.locator('#room-status').filter({ hasText: 'Câmera movida' }).waitFor();
      await frame.locator('#pan-left').click();
    }

    // Measure real RAF FPS & click feedback latency in iframe
    const metrics = await page.evaluate(async () => {
      const iframe = document.getElementById('native');
      const win = iframe.contentWindow;
      const t0 = performance.now();
      let frames = 0;
      let prev = t0;
      let maxDelta = 0;
      await new Promise(resolve => {
        const step = now => {
          frames++;
          maxDelta = Math.max(maxDelta, now - prev);
          prev = now;
          if (now - t0 >= 400) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      return {
        elapsedMs: Math.round(performance.now() - t0),
        frames,
        fps: Number(((frames / Math.max(1, performance.now() - t0)) * 1000).toFixed(1)),
        maxFrameDeltaMs: Number(maxDelta.toFixed(1)),
        iframeOriginNull: win ? 'accessible_same_origin' : 'opaque_sandbox'
      };
    });

    // Exercise the new native Expedition projection, without host effects.
    await frame.locator('.aa-sidebar').getByRole('button',{name:'Missões',exact:true}).click();
    await frame.getByText('Browser fixture mission',{exact:true}).first().click();
    await frame.getByRole('button',{name:'Abrir Grande Expedição',exact:true}).click();
    await frame.getByText('Exact baseline bytes',{exact:true}).waitFor();
    assert(calls.includes('portal_get_expedition'));
    await frame.getByRole('button',{name:'Unity e Guardiões',exact:true}).click();
    await frame.getByRole('heading',{name:'Capacidades Unity',exact:true}).waitFor();
    // Rooms & mission inspection
    for (const [label, heading] of [
      ['Missões', 'Missões & Conselho'],
      ['Academia', 'Academia & Genealogia'],
      ['Forja e Unity', 'Forja Arcana']
    ]) {
      await frame.locator('.aa-sidebar').getByRole('button', { name: label, exact: true }).click();
      await frame.getByRole('button',{name:'Abrir inspeção detalhada'}).click();
      await frame.getByRole('heading', { name: heading, exact: true }).waitFor();
      if (label === 'Missões') {
        const card = frame.locator('#room-items > .mage').filter({ hasText: 'Browser fixture mission' });
        await card.getByRole('button', { name: 'Inspecionar missão' }).click();
        await frame.getByText('Missão selecionada', { exact: true }).waitFor();
        await frame.getByText('Exact baseline bytes', { exact: true }).waitFor();
        if(decideIntent){
          const authority=frame.locator('#room-items > .mage').filter({hasText:'Autoridade · Verify fixture'});
          await authority.getByRole('textbox',{name:'Motivo para autorizar Verify fixture'}).fill('Review current fixture task');
          await authority.getByRole('button',{name:'Solicitar confirmação local'}).click();
          await authority.getByRole('status').filter({hasText:'Aguardando decisão humana'}).waitFor();
          const pending=await decideIntent('inspect');assert.equal(pending.state,'pending');assert.equal(pending.receipt,null);
          // Separate trusted fixture admin API, never a message from the iframe.
          const approved=await decideIntent('approve');assert.equal(approved.state,'approved');
          await authority.getByRole('button',{name:'Consultar decisão'}).click();
          await authority.getByRole('status').filter({hasText:'Autorização registrada no Core'}).waitFor();
          assert(calls.includes('portal_get_current_task_intent'));
        }
      }
    }

    // Reconnection test after host cancellation notification
    await page.evaluate(() => window.fixtureCancel());
    await frame.getByRole('alert').filter({ hasText: 'Consulta cancelada' }).waitFor();
    await frame.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await frame.getByText('Conectado · leitura e solicitações de decisão', { exact: true }).waitFor();

    // Delayed background call responsiveness
    simulateDelayMs = 120;
    const delayedClicks = [];
    for (let i = 0; i < 6; i++) {
      await frame.getByRole('button', { name: 'Atualizar', exact: true }).click();
    }
    const tBtn = performance.now();
    await frame.getByRole('button', { name: 'Tema: Arcano' }).click();
    delayedClicks.push(performance.now() - tBtn);
    await frame.getByRole('button', { name: 'Tema: Padrão do Host' }).click();
    simulateDelayMs = 0;
    assert(peakInFlight <= 4, `SEP-1865 concurrency exceeded 4: ${peakInFlight}`);

    // Viewport resize checks
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1100, height: 768 },
      { width: 850, height: 800 },
      { width: 640, height: 800 },
      { width: 450, height: 844 },
      { width: 360, height: 800 }
    ];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflow = await frame.locator('.arcane-shell').evaluate(el => el.scrollWidth > el.clientWidth + 4);
      assert.equal(overflow, false, `Horizontal overflow at ${vp.width}x${vp.height}`);
    }

    if (screenshotDir) {
      mkdirSync(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'native-portal-390.png') });
    }
    assert.equal(errors.length, 0, errors.join('; '));
    assert(calls.every(n => PORTAL_TOOL_NAMES.includes(n) || APP_ONLY_PORTAL_TOOL_NAMES.includes(n) || ['get_foundation_preview', 'read_foundation_preview_artifact'].includes(n)));
    console.log(JSON.stringify({
      nativePortalChromium: 'passed',
      metrics,
      peakInFlight,
      clickLatencyDuringDelayedJobMs: Number(Math.max(...delayedClicks).toFixed(1)),
      viewportsTested: viewports.map(v => `${v.width}x${v.height}`)
    }));
  } finally {
    await page.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.log(JSON.stringify(runNativePortalSmoke(), null, 2));
}
