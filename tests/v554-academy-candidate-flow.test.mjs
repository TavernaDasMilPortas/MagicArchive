import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

const delay = ms => new Promise(r => setTimeout(r, ms));
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('Academy candidate flow: hash, reproposal, review, approval and transactional install (Core on all platforms; browser where available)', { timeout: 90000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-cand-flow-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  const chromeProfile = join(dir, 'chrome-prof');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio'), { recursive: true });
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Core.cs'), 'public class Core {}\n');

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-9988776655443322';
  const agentToken = 'd'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token: agentToken, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  let chrome;
  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert.ok(out.includes('http://'), out);
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
    const baseUrl = `http://127.0.0.1:${port}`;
    const api = async (path, { token = adminToken, method = 'GET', body } = {}) => {
      const sep = path.includes('?') ? '&' : '?';
      const res = await fetch(`${baseUrl}${path}${sep}project=${pid}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      return { status: res.status, json: await res.json() };
    };

    // 1. Prepare staged candidate artifice-pixel-art-studio
    const prep = await api('/api/academy/prepare', {
      token: agentToken,
      method: 'POST',
      body: {
        candidateId: 'artifice-pixel-art-studio',
        role: 'builder',
        targetKind: 'skill',
        title: 'Artifice · Pixel Art Studio',
        description: 'Skill dedicada para Pixel Art Studio.',
        competencies: ['pixel-art', 'unity-editor-tooling'],
        paths: ['Assets/Fragmentos/Tools/PixelArtStudio'],
        acceptance: ['9/9 testes EditMode aprovados']
      }
    });
    assert.equal(prep.status, 200);
    const stagedHash = prep.json.manifest.packageHash;
    assert.match(stagedHash, /^[a-f0-9]{64}$/);

    // 2. Invalid SHA-256 format rejected (400)
    const badFormat = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.proposed',
        source: 'agent',
        sessionId: 's1',
        runId: 'r1',
        agentDefinitionId: 'guild.archmage',
        payload: {
          candidateId: 'artifice-pixel-art-studio',
          title: 'Artifice · Pixel Art Studio',
          reason: 'Teste formato inválido',
          alternatives: 'N/A',
          packageHash: 'not-a-sha256'
        }
      }
    });
    assert.equal(badFormat.status, 400);
    assert.match(badFormat.json.error, /SHA-256/i);

    // 3. Mismatched SHA-256 against staging rejected (409)
    const badMatch = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.proposed',
        source: 'agent',
        sessionId: 's1',
        runId: 'r1',
        agentDefinitionId: 'guild.archmage',
        payload: {
          candidateId: 'artifice-pixel-art-studio',
          title: 'Artifice · Pixel Art Studio',
          reason: 'Teste hash divergente',
          alternatives: 'N/A',
          packageHash: '0'.repeat(64)
        }
      }
    });
    assert.equal(badMatch.status, 409);
    assert.ok(badMatch.json.error.includes(stagedHash));

    // 4. Auto-recover hash from staging when omitted
    const autoProp = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.proposed',
        source: 'agent',
        sessionId: 's1',
        runId: 'r1',
        agentDefinitionId: 'guild.archmage',
        payload: {
          candidateId: 'artifice-pixel-art-studio',
          title: 'Artifice · Pixel Art Studio',
          reason: 'Proposta rev 1 com auto-hash',
          alternatives: 'Avaliado artifice-editor-visual-tooling'
        }
      }
    });
    assert.equal(autoProp.status, 200);
    assert.equal(autoProp.json.event.payload.packageHash, stagedHash);

    // 5. Reject rev 1 via local_user
    const rej = await api('/api/decision', {
      token: adminToken,
      method: 'POST',
      body: {
        eventType: 'candidate.rejected',
        payload: { candidateId: 'artifice-pixel-art-studio', reason: 'Rejeitado para teste de reapresentação' },
        evidenceRefs: []
      }
    });
    assert.equal(rej.status, 200);

    // 6. Re-propose under same candidateId (rev 2), preserving history & invalidating prior decisions
    const reprop = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.proposed',
        source: 'agent',
        sessionId: 's1',
        runId: 'r2',
        agentDefinitionId: 'guild.archmage',
        payload: {
          candidateId: 'artifice-pixel-art-studio',
          title: 'Artifice · Pixel Art Studio',
          reason: 'Reapresentação rev 2 com integridade verificada',
          alternatives: 'Avaliado artifice-editor-visual-tooling'
        }
      }
    });
    assert.equal(reprop.status, 200);

    const trial = await api('/api/events', {
      token: agentToken,
      method: 'POST',
      body: {
        eventId: randomUUID(),
        projectId: pid,
        eventType: 'candidate.trialed',
        source: 'agent',
        sessionId: 's1',
        runId: 'r2',
        agentDefinitionId: 'guild.archmage',
        payload: { candidateId: 'artifice-pixel-art-studio', summary: 'Staging íntegro' },
        evidenceRefs: ['staging:' + stagedHash]
      }
    });
    assert.equal(trial.status, 200);

    const snapBefore = await api('/api/snapshot');
    const candBefore = snapBefore.json.candidates.find(c => c.candidateId === 'artifice-pixel-art-studio');
    assert.equal(candBefore.revision, 2);
    assert.equal(candBefore.state, 'trialed');
    assert.equal(candBefore.decision, null);
    assert.equal(candBefore.approvedHash, null);
    assert.equal(candBefore.history.length, 4);
    assert.equal(candBefore.stagingIntegrity.integrityOk, true);
    assert.equal(candBefore.stagingIntegrity.matchesProposed, true);

    // 7. Real browser E2E: human review -> approve -> transactional install
    if (existsSync(CHROME_PATH)) {
      let browserOutput = '';
      chrome = spawn(CHROME_PATH, [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${chromeProfile}`,
        '--no-first-run',
        '--disable-gpu', '--no-default-browser-check', '--disable-background-timer-throttling',
        'about:blank'
      ], { stdio: ['ignore','pipe','pipe'], windowsHide:true });
      chrome.stderr.on('data',d=>{browserOutput=(browserOutput+d.toString()).slice(-16000)});
      chrome.stdout.on('data',d=>{browserOutput=(browserOutput+d.toString()).slice(-16000)});

      // DevToolsActivePort is written by this isolated Chrome instance.
      // Do not assume its launch URL was opened or parse credentials from logs.
      let endpoint = null;
      for (let i = 0; i < 250; i++) {
        if(chrome.exitCode!==null)break;
        try{
          const port=Number(readFileSync(join(chromeProfile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);
          if(Number.isInteger(port)&&port>0&&port<=65535){
            const candidate='http://127.0.0.1:'+port;
            const r=await fetch(candidate+'/json/version',{signal:AbortSignal.timeout(1500)});
            if(r.ok&&(await r.json()).webSocketDebuggerUrl){endpoint=candidate;break;}
          }
        }catch{}
        await delay(100);
      }
      assert.ok(endpoint,'Chrome CDP endpoint not ready; exit='+chrome.exitCode);
      const targetResponse=await fetch(endpoint+'/json/new?about:blank',{method:'PUT',signal:AbortSignal.timeout(5000)});
      assert.equal(targetResponse.ok,true,'Chrome failed to create isolated page target');
      const pageTarget=await targetResponse.json();
      assert.ok(pageTarget.type==='page'&&pageTarget.webSocketDebuggerUrl,'Chrome CDP did not create the intended target');
      const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
      await once(ws, 'open');
      let msgId = 0;
      const pageErrors = [];
      const pending = new Map();
      ws.addEventListener('message', ev => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && pending.has(msg.id)) {
          const { resolve: res, reject: rejFn } = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) rejFn(new Error(msg.error.message));
          else res(msg.result);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          pageErrors.push(msg.params?.exceptionDetails?.text || 'exception');
        }
      });
      const cdp = (method, params = {}) => new Promise((res, rejFn) => {
        const id = ++msgId;
        pending.set(id, { resolve: res, reject: rejFn });
        ws.send(JSON.stringify({ id, method, params }));
      });
      const evalJs = async expr => {
        const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + (r.exceptionDetails.exception?.description ?? ''));
        return r.result?.value;
      };

      await cdp('Runtime.enable');
      await cdp('Page.enable');
      const navigation=await cdp('Page.navigate',{url:`${baseUrl}/#${adminToken}`});
      assert.equal(navigation.errorText,undefined,'Dashboard navigation failed');
      let academyReady=false;
      for(let i=0;i<150;i++){
        academyReady=await evalJs(`location.origin === ${JSON.stringify(baseUrl)} && Array.from(document.querySelectorAll('nav button')).some(b=>b.textContent.includes('Academia')&&!b.disabled)`);
        if(academyReady)break;
        await delay(100);
      }
      assert.equal(academyReady,true,'Dashboard Academy navigation did not become ready');

      // Stub window.prompt / window.confirm for deterministic UI clicks
      await evalJs(`(() => {
        const answers = ['Revisão humana aprovada', 'TestResults.xml', 'Aprovação humana', 'staging:${stagedHash}'];
        window.prompt = () => answers.shift() || 'ok';
        window.confirm = () => true;
      })()`);

      await evalJs(`Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.includes('Academia')).click()`);
      for (let i = 0; i < 30; i++) {
        const txt = await evalJs(`document.querySelector('[role="dialog"]')?.textContent || ''`);
        if (txt.includes('Revisar (Recomendar Aprovação)')) break;
        await delay(100);
      }

      // Click Review (Recommend Approve)
      await evalJs(`Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => b.textContent.trim() === 'Revisar (Recomendar Aprovação)').click()`);
      for (let i = 0; i < 30; i++) {
        const hasApprove = await evalJs(`Boolean(Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => b.textContent.trim() === 'Aprovar'))`);
        if (hasApprove) break;
        await delay(100);
      }

      // Click Approve
      await evalJs(`Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => b.textContent.trim() === 'Aprovar').click()`);
      for (let i = 0; i < 30; i++) {
        const hasInstall = await evalJs(`Boolean(Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => b.textContent.trim() === 'Instalar Transacional'))`);
        if (hasInstall) break;
        await delay(100);
      }

      // Click Transactional Install
      await evalJs(`Array.from(document.querySelectorAll('[role="dialog"] button')).find(b => b.textContent.trim() === 'Instalar Transacional').click()`);
      for (let i = 0; i < 40; i++) {
        const txt = await evalJs(`document.querySelector('[role="dialog"]')?.textContent || ''`);
        if (txt.includes('Confirmar Ativação')) break;
        await delay(100);
      }

      assert.equal(pageErrors.length, 0, 'Unexpected page errors: ' + pageErrors.join('; '));
      ws.close();
      t.diagnostic('Browser click-through executed via Chromium CDP.');
    } else {
      // Chrome is not installed at the Windows fixture path on Linux.
      // Exercise the same real Core decisions and install gates via HTTP,
      // without pretending that a browser click-through ran.
      t.diagnostic('Browser click-through not executed (Chrome unavailable); exercising the full Core HTTP lifecycle.');
      const reviewed = await api('/api/decision', {method:'POST',body:{
        eventType:'candidate.reviewed',
        payload:{candidateId:'artifice-pixel-art-studio',reviewer:'local-user',decision:'recommend_approve',reason:'Synthetic fixture: review exact staged package'},
        evidenceRefs:['staging:'+stagedHash]
      }});
      assert.equal(reviewed.status,200,JSON.stringify(reviewed.json));
      const approved = await api('/api/decision',{method:'POST',body:{
        eventType:'candidate.approved',
        payload:{candidateId:'artifice-pixel-art-studio',packageHash:stagedHash,reason:'Synthetic fixture: approve exact reviewed package'},
        evidenceRefs:['staging:'+stagedHash]
      }});
      assert.equal(approved.status,200,JSON.stringify(approved.json));
      const installed=await api('/api/academy/install',{method:'POST',body:{candidateId:'artifice-pixel-art-studio',expectedHash:stagedHash}});
      assert.equal(installed.status,200,JSON.stringify(installed.json));
    }

    // Verify file materialized on disk in temp project
    const installedSkill = join(root, '.agents', 'skills', 'artifice-pixel-art-studio', 'SKILL.md');
    assert.equal(existsSync(installedSkill), true, 'SKILL.md must be materialized on disk');

    const snapAfter = await api('/api/snapshot');
    const candAfter = snapAfter.json.candidates.find(c => c.candidateId === 'artifice-pixel-art-studio');
    assert.equal(candAfter.state, 'installed');
    assert.equal(candAfter.revision, 2);
    // CLOSE-14: real staging and replay on a disposable project. A reported
    // activation is deliberately not a native host proof.
    const v1Bytes=readFileSync(installedSkill,'utf8');
    const activated=await api('/api/decision',{method:'POST',body:{eventType:'candidate.activated',payload:{candidateId:candAfter.candidateId,hostDefinitionId:'fixture-skill',reason:'Synthetic local activation report'},evidenceRefs:['fixture:manual-report']}});
    assert.equal(activated.status,200,JSON.stringify(activated.json));
    const prep2=await api('/api/academy/prepare',{token:agentToken,method:'POST',body:{candidateId:candAfter.candidateId,role:'builder',targetKind:'skill',title:'Artifice · Pixel Art Studio v2',description:'Synthetic successor',competencies:['pixel-art'],paths:['Assets/Fragmentos/Tools/PixelArtStudio'],acceptance:['Fixture only'],version:2}});
    assert.equal(prep2.status,200,JSON.stringify(prep2.json));
    const newHash=prep2.json.manifest.packageHash;
    assert.notEqual(newHash,stagedHash);
    const successor=await api('/api/events',{token:agentToken,method:'POST',body:{eventId:randomUUID(),projectId:pid,eventType:'candidate.proposed',source:'agent',sessionId:'s2',runId:'r3',agentDefinitionId:'guild.archmage',payload:{candidateId:candAfter.candidateId,title:'Synthetic v2',reason:'Versioned successor fixture',alternatives:'Keep v1',version:2}}});
    assert.equal(successor.status,200,JSON.stringify(successor.json));
    const next=(await api('/api/snapshot')).json.candidates.find(c=>c.candidateId===candAfter.candidateId);
    assert.equal(next.version,2);
    assert.equal(next.revision,3);
    assert.equal(next.successorOf.version,1);
    assert.equal(next.installedRecord.version,1);
    assert.equal(next.lastActivation.provenance,'local_user_report_not_native_proof');
    assert.equal(next.approvedHash,null);
    assert.equal(readFileSync(installedSkill,'utf8'),v1Bytes);
    const binding={candidateId:next.candidateId,version:2,packageHash:newHash,expectedCandidateRevision:next.revision};
    const trial2=await api('/api/events',{token:agentToken,method:'POST',body:{eventId:randomUUID(),projectId:pid,eventType:'candidate.trialed',source:'agent',sessionId:'s2',runId:'r3',agentDefinitionId:'guild.archmage',payload:{...binding,summary:'Synthetic trial report'},evidenceRefs:['fixture:trial']}});
    assert.equal(trial2.status,200,JSON.stringify(trial2.json));
    const review2={eventType:'candidate.reviewed',payload:{...binding,reviewer:'local-user',decision:'recommend_approve',reason:'Synthetic review'},evidenceRefs:['fixture:review']};
    assert.equal((await api('/api/decision',{method:'POST',body:{...review2,payload:{...review2.payload,expectedCandidateRevision:2}}})).status,409);
    assert.equal((await api('/api/decision',{method:'POST',body:review2})).status,200);
    const approved2=await api('/api/decision',{method:'POST',body:{eventType:'candidate.approved',payload:{...binding,reason:'Approve staging only'},evidenceRefs:['fixture:approval']}});
    assert.equal(approved2.status,200,JSON.stringify(approved2.json));
    const denied=await api('/api/academy/install',{method:'POST',body:{candidateId:next.candidateId,version:2,expectedCandidateRevision:next.revision,expectedHash:newHash}});
    assert.equal(denied.status,403,JSON.stringify(denied.json));
    assert.equal(readFileSync(installedSkill,'utf8'),v1Bytes,'missing behavioral gate must preserve v1');

  } finally {
    const waitExit = (proc) => proc && proc.exitCode === null && proc.signalCode === null
      ? Promise.race([once(proc, 'exit').catch(() => {}), delay(2000)])
      : Promise.resolve();
    if (chrome) chrome.kill('SIGKILL');
    if (srv) srv.kill('SIGTERM');
    await Promise.all([waitExit(chrome), waitExit(srv)]);
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
    } catch (err) {
      if (err?.code !== 'EPERM' && err?.code !== 'EBUSY') throw err;
    }
  }
});
