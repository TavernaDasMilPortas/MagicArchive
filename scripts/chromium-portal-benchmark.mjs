import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, rmSync, readFileSync, mkdtempSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { portalRead, PORTAL_URI } from '../packages/mcp-server/native-portal.mjs';

export function findChromiumBinary() {
  const pinned=process.env.MA_PORTAL_CHROMIUM;
  if(pinned){if(!existsSync(pinned))throw Error('Configured Chromium binary missing');return pinned;}
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
      ]
    : [
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/google-chrome'
      ];
  return candidates.find(p => existsSync(p)) ?? null;
}

class CdpClient {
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
        const { resolve: res, reject: rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
        else res(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const out = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.text || JSON.stringify(out.exceptionDetails));
    }
    return out.result?.value;
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

export async function runChromiumPortalBenchmark({ projectId = 'project-0123456789abcdef' } = {}) {
  const binary = findChromiumBinary();
  if (!binary) {
    return { skipped: true, reason: 'No Chromium/Edge binary available' };
  }

  const html = portalRead(PORTAL_URI).contents[0].text;
  const fixtureShell = `<!doctype html><html><body style="margin:0"><iframe id="native" title="Arcane Portal" style="width:100%;height:100vh;border:0"></iframe><script>
  const f=document.getElementById('native');
  const send=m=>f.contentWindow.postMessage({jsonrpc:'2.0',...m},'*');
  window.__calls=[]; window.__inFlight=0; window.__peakInFlight=0; window.__delayMs=0;
  function makePayload(name,args){
    const pid='${projectId}';
    if(name==='portal_request_local_consent') return {accepted:false,consentRequired:true,action:args?.action||'approve_foundation',projectId:pid};
    if(name==='portal_get_room_data'&&args?.section==='specialists') return {items:[{id:'artifice-combat',title:'Artífice · Combat',summary:'Assets/Combat'}],nextCursor:null};
    if(name==='get_foundation_preview') return {proposalHash:'${'a'.repeat(64)}',previewHash:'${'b'.repeat(64)}',files:[{relativePath:'.agents/skills/artifice-combat/SKILL.md'}]};
    if(name==='read_foundation_preview_artifact') return {path:'.agents/skills/artifice-combat/SKILL.md',content:'# Combat Skill\\n## Quando utilizar\\nCombatController',offset:0,totalCharacters:50,nextOffset:null};
    return {
      scope:'read_only', projectId:pid, surface:name, stage:'composition', proposalVersion:2,
      world:{available:true,exists:true,revision:3,
        tiles:[{x:0,y:0,kind:'floor',roomId:'r1'},{x:1,y:0,kind:'floor',roomId:'r1'},{x:2,y:0,kind:'floor',roomId:'r2'}],
        rooms:[{id:'r1',title:'Conselho Arcano',x:0,y:0,width:2,height:2},{id:'r2',title:'Oficina',x:2,y:0,width:2,height:2}],
        objects:[{x:1,y:0,sprite:'decor.desk',label:'Mesa'}],
        avatars:[{x:0,y:0,sprite:'mage.sage',label:'Arquimago',agentId:'guild.archmage',state:'working',progress:65}]},
      foundation:{reviewed:2,required:2,limited:0,blocking:0,proposalHash:'${'a'.repeat(64)}'},
      investigation:{files:14,bytes:4096},
      agents:[{id:'guild.archmage',title:'Arquimago',role:'coordinator',availability:'active'}],
      proposed:[{id:'artifice-combat',title:'Artífice · Combat',role:'builder',paths:['Assets/Combat']}],
      missions:{available:true,items:[{id:'m1',title:'Chromium smoke mission',state:'planned',planVersion:1}]},
      selectedMission: args?.missionId ? {available:true,title:'Chromium smoke mission',state:'planned',planVersion:1,tasks:[{id:'t1',criteria:[{id:'c1',description:'Exact baseline bytes'}]}]} : undefined,
      curation:{available:true,items:[{id:'cur-1',title:'Combat Pattern',state:'pending'}]},
      tools:{available:true,items:[{id:'tool-1',title:'Combat Checker',state:'approved'}]},
      localDashboard:{url:'http://127.0.0.1:47831/'}
    };
  }
  window.pushForeign=()=>send({method:'ui/notifications/tool-result',params:{structuredContent:{projectId:'project-ffffffffffffffff',scope:'read_only',stage:'completed'}}});
  window.pushCancel=()=>send({method:'ui/notifications/tool-cancelled',params:{}});
  addEventListener('message',async e=>{
    if(e.source!==f.contentWindow||e.data?.jsonrpc!=='2.0')return;
    const m=e.data;
    if(m.method==='ui/initialize') return send({id:m.id,result:{hostInfo:{name:'ChromiumCDP'},styles:{variables:{gold:'#d4af37'}}}});
    if(m.method==='ui/open-link'){window.__openedDashboard=m.params.url; return send({id:m.id,result:{}});}
    if(m.method==='ui/notifications/initialized') return send({method:'ui/notifications/tool-result',params:{structuredContent:makePayload('open_arcane_library',{})}});
    if(m.method==='tools/call'){
      window.__calls.push(m.params.name);
      window.__inFlight++; window.__peakInFlight=Math.max(window.__peakInFlight,window.__inFlight);
      if(window.__delayMs>0) await new Promise(r=>setTimeout(r,window.__delayMs));
      window.__inFlight--;
      return send({id:m.id,result:{structuredContent:makePayload(m.params.name,m.params.arguments)}});
    }
  });
  f.src='/portal';
  </script></body></html>`;

  const srv = createServer((req, res) => {
    if (req.url === '/portal') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fixtureShell);
    }
  });
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const httpPort = srv.address().port;

  const profileDir = mkdtempSync(join(tmpdir(), 'ma-cdp-'));
  const hostUrl=`http://127.0.0.1:${httpPort}/host`;
  let browserProc;
  let cdp;
  try {
    let stderrBuf = '';
    browserProc = spawn(binary, [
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
      hostUrl
    ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    browserProc.stderr.on('data', d => { stderrBuf += d.toString(); });
    browserProc.stdout.on('data', d => { stderrBuf += d.toString(); });

    let wsEndpoint = null;
    for (let i = 0; i < 200; i++) {
      if (browserProc.exitCode !== null) break;
      // Edge on Windows may expose a welcome tab before the intended page.
      // DevToolsActivePort is authoritative for this isolated profile.
      try {
        const port=Number(readFileSync(join(profileDir,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);
        if(Number.isInteger(port)&&port>0&&port<=65535){
          const list=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)}).then(r=>r.json());
          const target=list.find(t=>t.type==='page'&&t.url===hostUrl&&t.webSocketDebuggerUrl);
          if(target){wsEndpoint=target.webSocketDebuggerUrl;break;}
        }
      }catch{}
      await new Promise(r => setTimeout(r, 100));
    }
    assert.ok(wsEndpoint, 'Chromium DevTools endpoint did not start: ' + stderrBuf.slice(0, 400));

    cdp = new CdpClient(wsEndpoint);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    // Wait for portal inside iframe to initialize (tolerating early navigation context swaps)
    let ready = false;
    const readinessDeadline=Date.now()+15000;
    while (Date.now()<readinessDeadline && !ready) {
      try {
        ready = Boolean(await cdp.eval(`(() => {
          const doc = document.getElementById('native')?.contentDocument;
          return Boolean(doc && doc.getElementById('project')?.textContent?.includes('${projectId}'));
        })()`));
      } catch {
        ready = false;
      }
      if (!ready) await new Promise(r => setTimeout(r, 60));
    }
    const diagnostic=ready?null:await cdp.eval(`({url:location.href,iframe:document.getElementById('native')?.contentDocument?.readyState,project:document.getElementById('native')?.contentDocument?.getElementById('project')?.textContent,connection:document.getElementById('native')?.contentDocument?.getElementById('connection')?.textContent})`).catch(()=>null);
    assert.equal(ready, true, 'Portal did not bind projectId inside iframe: '+JSON.stringify(diagnostic));

    // Measure FPS & interactive button click latency + zoom + pan + selection + rooms + reconnection + delay
    const perf = await cdp.eval(`(async () => {
      const doc = document.getElementById('native').contentDocument;
      const win = document.getElementById('native').contentWindow;
      const clickLatencies = [];
      const clickEl = id => {
        const t0 = performance.now();
        doc.getElementById(id).click();
        clickLatencies.push(performance.now() - t0);
      };
      const waitFor = async (fn, ms = 4000) => {
        const deadline = Date.now() + ms;
        while (Date.now() < deadline) {
          if (fn()) return true;
          await new Promise(r => setTimeout(r, 25));
        }
        return false;
      };

      // Measure real animation FPS over 450ms while world renders using iframe's own RAF clock origin
      let fStart = null;
      let frames = 0;
      let prev = null;
      let maxDelta = 0;
      await new Promise(r => {
        const step = now => {
          if (fStart === null) {
            fStart = now;
            prev = now;
            win.requestAnimationFrame(step);
            return;
          }
          frames++;
          maxDelta = Math.max(maxDelta, now - prev);
          prev = now;
          if (now - fStart >= 450) r();
          else win.requestAnimationFrame(step);
        };
        win.requestAnimationFrame(step);
      });
      const elapsed = Math.max(1, (prev ?? 0) - (fStart ?? 0));

      // Zoom / pan / entity inspect / theme
      clickEl('zoom-in');
      const zoomAfterIn = doc.getElementById('zoom-level').textContent;
      clickEl('zoom-reset');
      const zoomAfterReset = doc.getElementById('zoom-level').textContent;
      clickEl('pan-right');
      const statusAfterPan = doc.getElementById('room-status').textContent;
      clickEl('map-inspect');
      clickEl('toggle-theme');
      const themeOff = doc.getElementById('ma-portal-root').getAttribute('data-theme');
      clickEl('toggle-theme');
      const themeOn = doc.getElementById('ma-portal-root').getAttribute('data-theme');

      // Cross-project rejection check
      window.pushForeign();
      await waitFor(() => doc.getElementById('error').textContent.includes('Projeto divergente'));
      const foreignErr = doc.getElementById('error').textContent;

      // Reconnection check
      window.pushCancel();
      await waitFor(() => doc.getElementById('error').textContent.includes('cancelada'));
      const cancelErr = doc.getElementById('error').textContent;
      clickEl('refresh');
      await waitFor(() => doc.getElementById('connection').textContent.includes('Conectado'));
      const postRefreshConn = doc.getElementById('connection').textContent;

      // Navigation & delayed job responsiveness
      window.__delayMs = 120;
      doc.querySelector('[data-page-target="foundation"]').click();
      await waitFor(() => doc.getElementById('room-title').textContent.includes('Fundação'));
      clickEl('load-preview');
      await waitFor(() => doc.querySelector('#artifact-select option'));
      clickEl('read-artifact');
      await waitFor(() => doc.getElementById('artifact-body').textContent.includes('# Combat Skill'));
      const artifactText = doc.getElementById('artifact-body').textContent;
      window.__delayMs = 0;

      // Check UI click remains fast even under concurrency
      window.__delayMs = 150;
      for (let i = 0; i < 6; i++) doc.getElementById('refresh').click();
      clickEl('toggle-drawer');
      clickEl('toggle-drawer');
      await waitFor(() => window.__inFlight === 0 && window.__peakInFlight >= 1);

      return {
        fps: Number(((frames / Math.max(1, elapsed)) * 1000).toFixed(1)),
        maxFrameDeltaMs: Number(maxDelta.toFixed(1)),
        maxClickLatencyMs: Number(Math.max(...clickLatencies).toFixed(2)),
        zoomAfterIn,
        zoomAfterReset,
        statusAfterPan,
        themeOff,
        themeOn,
        foreignErr,
        cancelErr,
        postRefreshConn,
        artifactText,
        peakInFlight: window.__peakInFlight
      };
    })()`);

    assert.equal(perf.zoomAfterIn, '150%');
    assert.equal(perf.zoomAfterReset, '100%');
    assert.ok(perf.statusAfterPan.includes('Câmera movida'));
    assert.equal(perf.themeOff, 'host');
    assert.equal(perf.themeOn, 'arcane');
    assert.ok(perf.foreignErr.includes('Projeto divergente'));
    assert.ok(perf.cancelErr.includes('cancelada'));
    assert.ok(perf.postRefreshConn.includes('Conectado'));
    assert.ok(perf.artifactText.includes('# Combat Skill'));
    assert.ok(perf.peakInFlight <= 4 && perf.peakInFlight >= 1, `Unexpected peakInFlight: ${perf.peakInFlight}`);
    assert.ok(perf.maxClickLatencyMs < 250, `Click latency spike: ${perf.maxClickLatencyMs}ms`);

    // Resize matrix across 1440x900, 1024x768, 600x800, 390x844
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 600, height: 800 },
      { width: 390, height: 844 }
    ];
    let scrollOverflows = 0;
    for (const vp of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 700
      });
      await new Promise(r => setTimeout(r, 40));
      const overflow = await cdp.eval(`(() => {
        const el = document.getElementById('native').contentDocument.getElementById('ma-portal-root');
        return el.scrollWidth > el.clientWidth + 4;
      })()`);
      if (overflow) scrollOverflows++;
    }
    assert.equal(scrollOverflows, 0);

    return {
      ok: true,
      browser: binary,
      fps: perf.fps,
      maxFrameDeltaMs: perf.maxFrameDeltaMs,
      maxClickLatencyMs: perf.maxClickLatencyMs,
      peakInFlight: perf.peakInFlight,
      viewportsChecked: viewports.map(v => `${v.width}x${v.height}`),
      scrollOverflows
    };
  } finally {
    cdp?.close();
    if (browserProc && browserProc.exitCode === null) {
      if (process.platform === 'win32' && browserProc.pid) {
        spawnSync('taskkill', ['/PID', String(browserProc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      } else {
        browserProc.kill();
      }
      await Promise.race([once(browserProc, 'close'), new Promise(r => setTimeout(r, 1500))]);
    }
    srv?.close();
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 120 });
    } catch {
      // Best-effort cleanup if OS antivirus holds temp profile handle briefly
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  console.log(JSON.stringify(await runChromiumPortalBenchmark(), null, 2));
}
