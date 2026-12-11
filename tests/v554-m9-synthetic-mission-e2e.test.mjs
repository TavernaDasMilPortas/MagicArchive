import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';

const delay = ms => new Promise(r => setTimeout(r, ms));
const sha256 = s => createHash('sha256').update(s).digest('hex');

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

function createMcpClient(proc) {
  const pending = new Map();
  let nextId = 1;
  const rl = createInterface({ input: proc.stdout, crlfDelay: Infinity });
  rl.on('line', line => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    const waiter = pending.get(msg.id);
    if (waiter) {
      pending.delete(msg.id);
      waiter(msg);
    }
  });
  const request = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, msg => {
      if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const callTool = async (name, args = {}) => {
    const res = await request('tools/call', { name, arguments: args });
    if (res.isError) throw new Error(res.content?.[0]?.text ?? 'MCP tool error');
    return JSON.parse(res.content[0].text);
  };
  return { request, callTool, close: () => { rl.close(); proc.stdin.end(); } };
}

test('M9: full synthetic pilot mission over live MCP stdio + Core HTTP succeeds end-to-end using public contracts', { timeout: 90000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m9-e2e-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Runtime'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Editor'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive', 'dossiers'), { recursive: true });
  mkdirSync(join(root, '.agents', 'skills', 'artifice-editor-tooling'), { recursive: true });

  writeFileSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Runtime', 'SynthBuffer.cs'), 'public class SynthBuffer {}\n');
  writeFileSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Runtime', 'Synth.Runtime.asmdef'), '{"name":"Synth.Runtime"}');
  writeFileSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Editor', 'SynthWindow.cs'), 'public class SynthWindow {}\n');
  writeFileSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Editor', 'SynthWindow.cs.meta'), 'fileFormatVersion: 2\nguid: aabbccddeeff00112233445566778899\n');
  writeFileSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Editor', 'Synth.Editor.asmdef'), '{"name":"Synth.Editor"}');
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
    schemaVersion: 1,
    agents: [{ id: 'artifice-editor-tooling', title: 'Editor Tooling', role: 'builder', family: 'artifice', paths: ['Assets/Tools/ExistingEditor'], skillPath: '.agents/skills/artifice-editor-tooling/SKILL.md', lifecycleState: 'active' }]
  }, null, 2) + '\n');
  writeFileSync(join(root, '.agents', 'skills', 'artifice-editor-tooling', 'SKILL.md'), '# Editor Tooling\n');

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
  const pid = 'project-9999000011112222';
  const token = 'f'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  let mcpProc = null;
  let mcp = null;
  try {
    const deadline=Date.now()+20000;
    let ready=false,lastError='';
    while(Date.now()<deadline){
      if(srv.exitCode!==null||srv.signalCode!==null)throw Error('Core exited before readiness: '+out);
      try{
        const t=readFileSync(join(data,'token'),'utf8').trim();
        const response=await fetch('http://127.0.0.1:'+port+'/api/health/fast',{headers:{Authorization:'Bearer '+t},signal:AbortSignal.timeout(1000)});
        if(response.ok&&(await response.json()).identityVerified===true){ready=true;break}
        lastError='HTTP '+response.status;
      }catch(e){lastError=e.code??e.name}
      await delay(100);
    }
    assert.ok(ready,'Core readiness failed: '+lastError+'\n'+out);
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

    mcpProc = spawn(process.execPath, [resolve('packages/mcp-server/index.mjs')], { env, cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    let mcpErr = '';
    mcpProc.stderr.on('data', d => { mcpErr += d; });
    mcpProc.on('exit', code => {
      if (code && code !== 0) console.error('MCP exited with', code, mcpErr);
    });
    mcp = createMcpClient(mcpProc);

    const init = await mcp.request('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(init.serverInfo.version, '0.9.1');
    const toolsList = await mcp.request('tools/list');
    assert.equal(new Set(toolsList.tools.map(t => t.name)).size, toolsList.tools.length);

    // 1. Create mission + bind session + start run + plan
    let m = await mcp.callTool('create_mission', {
      objective: 'Synthetic E2E SynthTool Mission',
      scope: { included: ['Assets/Tools/SynthTool'], excluded: [] },
      idempotencyKey: 'e2e-create'
    });
    m = await mcp.callTool('bind_mission_session', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      sessionId: 'sess-e2e',
      runId: 'run-e2e',
      idempotencyKey: 'e2e-bind'
    });
    await mcp.callTool('start_run', { sessionId: 'sess-e2e', runId: 'run-e2e', agentDefinitionId: 'guild.archmage', title: 'Synthetic Pilot' });

    const finalWindow = 'public class SynthWindow { public int Zoom = 4; }\n';
    const plan = {
      tasks: [{
        id: 'synth-m1',
        title: 'Build SynthTool Runtime & Editor',
        weight: 1,
        dependsOn: [],
        criteria: [
          { id: 'c-file', description: 'Verify SynthWindow.cs SHA-256', type: 'technical', check: { kind: 'file_sha256', path: 'Assets/Tools/SynthTool/Editor/SynthWindow.cs', sha256: sha256(finalWindow) } },
          { id: 'c-human', description: 'Human review', type: 'human' }
        ]
      }]
    };
    m = await mcp.callTool('revise_mission_plan', { missionId: m.missionId, expectedRevision: m.revision, expectedVersion: 0, reason: 'Pre-register synthetic plan', idempotencyKey: 'e2e-plan-1', plan });
    m = await mcp.callTool('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'executing', reason: 'Implement SynthTool', idempotencyKey: 'e2e-exec-1' });

    // Persist a strategy without granting execution. Exact retries do not add journal events.
    const strategyInput={missionId:m.missionId,expectedRevision:m.revision,reason:'Fixture orchestration strategy',idempotencyKey:'e2e-strategy'};
    const strategy=await mcp.callTool('record_mission_strategy',strategyInput);
    assert.equal(strategy.executionAuthorized,false);
    assert.deepEqual(await mcp.callTool('record_mission_strategy',strategyInput),strategy);
    const strategies=await mcp.callTool('list_mission_strategy',{missionId:m.missionId});
    assert.equal(strategies.items.filter(x=>x.eventId===strategy.eventId).length,1);
    // Handoff is a real project-bound HTTP receipt, not a native agent dispatch.
    const handoffUrl=`http://127.0.0.1:${port}/api/v1/missions/${m.missionId}/handoff?project=${pid}`;
    const readHandoff=async()=>{const r=await fetch(handoffUrl,{headers:{Authorization:'Bearer '+token}});assert.equal(r.status,200);return r.json()};
    const postHandoff=(credential,input,key)=>fetch(handoffUrl,{method:'POST',headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(input)});
    const prepared=await readHandoff();
    assert.equal(prepared.state,'prepared');
    assert.equal(prepared.projectId,pid);
    assert.equal(prepared.missionId,m.missionId);
    assert.equal(prepared.planHash,m.plan.hash);
    const copyInput={expectedRevision:m.revision,expectedHandoffId:prepared.handoffId,action:'copied'};
    assert.equal((await postHandoff(token,copyInput,'agent-copy')).status,403);
    assert.equal((await postHandoff(adminToken,{...copyInput,action:'dispatched'},'fake-dispatch')).status,403);
    const copiedResponse=await postHandoff(adminToken,copyInput,'e2e-copy');
    assert.equal(copiedResponse.status,201);
    const copied=await copiedResponse.json();
    assert.equal(copied.state,'copied');
    assert.equal(copied.hostDispatched,false);
    assert.equal(copied.hostAcknowledged,false);
    assert.equal(copied.executionAuthorized,false);
    const copyRetry=await postHandoff(adminToken,copyInput,'e2e-copy');
    assert.equal(copyRetry.status,201);
    assert.deepEqual(await copyRetry.json(),copied);
    assert.equal((await mcp.callTool('resume_mission',{missionId:m.missionId})).mission.revision,m.revision);
    // Edit file in scope + verify with sugerir_verificadores + executar_verificador using recommendedScope
    writeFileSync(join(root, 'Assets', 'Tools', 'SynthTool', 'Editor', 'SynthWindow.cs'), finalWindow);
    const checks = await mcp.callTool('sugerir_verificadores', { paths: ['Assets/Tools/SynthTool/Editor/SynthWindow.cs'], detailed: true, closing: true });
    for (const c of checks) {
      const r = await mcp.callTool('executar_verificador', { id: c.checkerId, scope: c.recommendedScope });
      assert.equal(r.findings?.some(f => f.code === 'SCOPE_OUTSIDE_ALLOWED_ROOTS'), false);
    }

    // 2. Council: help request -> opinion -> resolution
    await mcp.callTool('request_help', {
      sessionId: 'sess-e2e',
      runId: 'run-e2e',
      agentDefinitionId: 'artifice-editor-tooling',
      help: { helpId: 'help-e2e', problem: 'Boundary check for SynthTool', requestType: 'opinion', missionId: m.missionId }
    });
    await mcp.callTool('record_opinion', {
      sessionId: 'sess-e2e-reviewer',
      runId: 'run-e2e-reviewer',
      agentDefinitionId: 'guardiao-contratos',
      opinion: { helpId: 'help-e2e', recommendation: 'Keep Runtime and Editor asmdefs isolated', provenanceKind: 'distinct_agent_opinion', missionId: m.missionId },
      evidenceRefs: ['Assets/Tools/SynthTool/Editor/Synth.Editor.asmdef']
    });
    await mcp.callTool('record_resolution', {
      sessionId: 'sess-e2e',
      runId: 'run-e2e',
      agentDefinitionId: 'guild.archmage',
      resolution: { helpId: 'help-e2e', decision: 'approve_isolated_asmdefs', reason: 'Maintains pure Runtime boundary', missionId: m.missionId },
      evidenceRefs: ['help-e2e']
    });

    // 3. Blocking mission question -> local user answers -> agent acknowledges
    let q = await mcp.callTool('open_mission_question', {
      idempotencyKey: 'e2e-q',
      question: {
        missionId: m.missionId,
        planVersion: 1,
        taskId: 'synth-m1',
        context: 'Confirm SynthWindow default zoom',
        options: [{ id: 'z4', label: '4x', impact: 'Clear pixel grid' }, { id: 'z1', label: '1x', impact: 'Native scale' }],
        recommendation: 'z4',
        blocking: true
      }
    });
    const ansRes = await fetch(`http://127.0.0.1:${port}/api/v1/questions/${q.questionId}/answers?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'e2e-ans' },
      body: JSON.stringify({ expectedRevision: q.revision, planVersion: 1, action: 'choose', choiceId: 'z4', notes: 'Approved 4x' })
    });
    assert.equal(ansRes.status, 200);
    q = await ansRes.json();
    await mcp.callTool('acknowledge_mission_answer', {
      questionId: q.questionId,
      answerId: q.answer.answerId,
      sessionId: 'sess-e2e',
      planVersion: 1,
      expectedRevision: q.revision,
      idempotencyKey: 'e2e-ack'
    });

    // 4. Refresh baseline -> review -> check exact file criterion -> implemented
    m = await mcp.callTool('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'review', reason: 'Review edits', idempotencyKey: 'e2e-rev-1' });
    m = await mcp.callTool('revise_mission_plan', { missionId: m.missionId, expectedRevision: m.revision, expectedVersion: 1, reason: 'Refresh baseline after SynthWindow edit', idempotencyKey: 'e2e-plan-2', plan });
    assert.equal((await postHandoff(adminToken,copyInput,'e2e-stale-copy')).status,409);
    assert.notEqual((await readHandoff()).handoffId,prepared.handoffId);
    m = await mcp.callTool('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'executing', reason: 'Re-enter execution for check', idempotencyKey: 'e2e-exec-2' });
    m = await mcp.callTool('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'review', reason: 'Check exact criterion', idempotencyKey: 'e2e-rev-2' });
    const chk = await mcp.callTool('check_mission_criterion', { missionId: m.missionId, expectedRevision: m.revision, planVersion: 2, taskId: 'synth-m1', criterionId: 'c-file', idempotencyKey: 'e2e-chk' });
    assert.equal(chk.accepted, true);
    m = await mcp.callTool('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'implemented', reason: 'Ready for homologation', idempotencyKey: 'e2e-impl' });

    // 5. Capture learning + incremental evolution + finish_run + honest metrics
    await mcp.callTool('capture_learning_proposal', {
      missionId: m.missionId,
      runId: 'run-e2e',
      sessionId: 'sess-e2e',
      targetKind: 'skill',
      epistemicStatus: 'fact',
      title: 'SynthTool Runtime/Editor separation',
      summary: 'Confirmed clean asmdef split.',
      evidenceRefs: ['Assets/Tools/SynthTool/Editor/Synth.Editor.asmdef'],
      idempotencyKey: 'e2e-learn'
    });
    const cur = await mcp.callTool('list_learning_curation', { missionId: m.missionId });
    assert.equal(cur.items.length, 1);

    const evo = await mcp.callTool('propose_incremental_evolution', {
      targetPaths: ['Assets/Tools/SynthTool'],
      missionId: m.missionId,
      reason: 'E2E incremental check'
    });
    assert.equal(evo.recommendedStrategy, 'create_dedicated_specialist');

    await mcp.callTool('finish_run', { sessionId: 'sess-e2e', runId: 'run-e2e', agentDefinitionId: 'guild.archmage', status: 'finished', summary: 'E2E complete' });
    const metrics = await mcp.callTool('get_metrics', {});
    assert.equal(metrics.executionDurationStatus, 'observed');
    assert.equal(metrics.waitingDurationStatus, 'observed');
    assert.equal(metrics.tokens.status, 'unavailable');

    // 6. Local user validates -> archives
    const valRes = await fetch(`http://127.0.0.1:${port}/api/v1/missions/${m.missionId}/validate?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'e2e-val' },
      body: JSON.stringify({ expectedRevision: m.revision, reason: 'E2E homologated (synthetic fixture)', acceptAllHumanCriteria:true, evidenceRefs: ['e2e-test'] })
    });
    assert.equal(valRes.status, 200);
    const valBody = await valRes.json();
    const archRes = await fetch(`http://127.0.0.1:${port}/api/v1/missions/${m.missionId}/transitions?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'e2e-arch' },
      body: JSON.stringify({ expectedRevision: valBody.revision, targetState: 'archived', reason: 'E2E closed' })
    });
    assert.equal(archRes.status, 200);
    const archived=await archRes.json();
    assert.equal(archived.state,'archived');
    const retained=await mcp.callTool('resume_mission',{missionId:m.missionId});
    assert.equal(retained.mission.state,'archived');
    assert.equal((await fetch(handoffUrl,{headers:{Authorization:'Bearer '+token}})).status,422);
    assert.equal(retained.mission.plan.hash,archived.plan.hash);
    const history=await mcp.callTool('list_mission_strategy',{missionId:m.missionId});
    assert.equal(history.items.filter(x=>x.eventId===strategy.eventId).length,1);
    assert.ok(history.items.some(x=>x.eventType==='mission.state_changed'&&x.payload.to==='archived'));
    const chronicle=await mcp.callTool('list_arcane_chronicle',{missionId:m.missionId,limit:50});
    assert.ok(chronicle.items.some(x=>x.eventType==='mission.state_changed'));
    // A distinct next mission may start without reusing the archived mission or manufacturing execution.
    const next=await mcp.callTool('create_mission',{objective:'Next independent fixture mission',scope:{included:['Assets/Tools/SynthTool'],excluded:[]},idempotencyKey:'e2e-next'});
    assert.notEqual(next.missionId,m.missionId);
    assert.equal((await mcp.callTool('resume_mission',{missionId:m.missionId})).mission.state,'archived');
    assert.equal((await mcp.callTool('list_learning_curation',{missionId:m.missionId})).items.length,1);
  } finally {
    mcp?.close();
    mcpProc?.kill();
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
