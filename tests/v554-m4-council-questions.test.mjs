import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';
import {inspectOrphanLock,archiveOrphanLock} from '../scripts/service-lock.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('M4: Council tracks single-agent vs distinct-agent provenance, preserves divergences after resolution, and resumes blocking mission questions across sessions', { timeout: 120000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m4-council-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets'), { recursive: true });

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  writeFileSync(join(root, 'Assets', 'Pixel.cs'), 'public class Pixel {}\n');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-4444555566667777';
  const token = 'f'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  let srv=null,caller=null,adminToken=null;
  async function boot(){
    const proc=spawn(process.execPath,['apps/local-service/server.mjs'],{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
    srv=proc;let out='',spawnError=null;
    proc.on('error',e=>{spawnError=e});
    for(const stream of [proc.stdout,proc.stderr])stream.on('data',d=>{out=(out+d).slice(-12000)});
    const deadline=Date.now()+20000;
    while(Date.now()<deadline){
      if(spawnError||proc.exitCode!==null||proc.signalCode!==null)throw Error('Core exited before readiness: '+(spawnError?.message??out));
      try{
        const t=readFileSync(join(data,'token'),'utf8').trim();
        const response=await fetch('http://127.0.0.1:'+port+'/api/health/fast',{headers:{Authorization:'Bearer '+t},signal:AbortSignal.timeout(1000)});
        if(response.ok&&(await response.json()).identityVerified===true){
          adminToken=t;
          caller=createCoreToolCaller({projectId:pid,root,token,port,data},{configPath,skipCwdDiagnosticCheck:true});
          return;
        }
      }catch{}
      await delay(100);
    }
    throw Error('Core readiness failed: '+out);
  }
  async function stop(){
    if(!srv)return;
    const proc=srv;srv=null;
    if(proc.exitCode!==null||proc.signalCode!==null)return;
    const closed=once(proc,'close');
    proc.kill();
    await closed;
    // Windows child.kill is termination, not a cooperative POSIX signal.
    // Recover only an authenticated, provably dead owner's exact lock.
    const orphan=inspectOrphanLock(data);
    if(orphan.present){
      assert.equal(orphan.pid,proc.pid);
      assert.equal(orphan.canArchive,true,JSON.stringify(orphan));
      assert.throws(()=>archiveOrphanLock(data,{expectedHash:orphan.hash,confirm:false}),/Explicit recovery confirmation/);
      assert.throws(()=>archiveOrphanLock(data,{expectedHash:'0'.repeat(64),confirm:true}),/Lock changed or owner not provably dead/);
      const archived=archiveOrphanLock(data,{expectedHash:orphan.hash,confirm:true});
      assert.equal(archived.archived,true);
      assert.equal(archived.hash,orphan.hash);
      assert.equal(JSON.parse(readFileSync(archived.archivePath,'utf8')).pid,proc.pid);
      assert.equal(inspectOrphanLock(data).present,false);
    }
  }
  try {
    await boot();

    // Create mission & plan
    let m = await caller.call('create_mission', {
      objective: 'Council + persistent question test',
      scope: { included: ['Assets'], excluded: [] },
      idempotencyKey: 'm4-create'
    });
    m = await caller.call('revise_mission_plan', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'm4-plan',
      plan: {
        tasks: [{ id: 't1', title: 'Implement studio', weight: 1, dependsOn: [], criteria: [{ id: 'c1', description: 'Manual review', type: 'human' }] }]
      }
    });
    m = await caller.call('bind_mission_session', { missionId: m.missionId, expectedRevision: m.revision, sessionId: 'sess-1', runId: 'run-1', idempotencyKey: 'm4-bind-1' });

    // 1. Council help request
    await caller.call('request_help', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      help: { helpId: 'help-m4', problem: 'Should PixelArtStudio get a dedicated specialist?', requestType: 'opinion', missionId: m.missionId }
    });

    // Same agent tries to claim distinct_agent_opinion -> downgraded to simulated_by_primary_agent
    await caller.call('record_opinion', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      opinion: {
        helpId: 'help-m4',
        recommendation: 'Keep inside existing editor specialist',
        alternatives: ['Create dedicated specialist'],
        provenanceKind: 'distinct_agent_opinion',
        missionId: m.missionId
      },
      evidenceRefs: ['Assets/Pixel.cs']
    });

    // Distinct agent & session records divergent opinion with evidence
    await caller.call('record_opinion', {
      sessionId: 'sess-2',
      runId: 'run-2',
      agentDefinitionId: 'guardiao-contratos',
      opinion: {
        helpId: 'help-m4',
        recommendation: 'Create dedicated specialist after verifying Runtime/Editor asmdef split',
        divergence: 'Existing editor specialist would exceed cohesive OwnershipScope',
        alternatives: ['Dedicated specialist', 'Expand with nested scope'],
        provenanceKind: 'distinct_agent_opinion',
        missionId: m.missionId
      },
      evidenceRefs: ['Assets/Pixel.cs']
    });

    // Non-coordinator resolution fails with actionable coordinator requirement
    await assert.rejects(
      caller.call('record_resolution', {
        sessionId: 'sess-2',
        runId: 'run-2',
        agentDefinitionId: 'guardiao-contratos',
        resolution: { helpId: 'help-m4', decision: 'accept', reason: 'Try resolve' },
        evidenceRefs: ['help-m4']
      }),
      /guild\.archmage.*abelha-rainha/
    );

    // Coordinator resolves, preserving both opinions and divergences
    await caller.call('record_resolution', {
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      resolution: { helpId: 'help-m4', decision: 'propose_incremental_evolution', reason: 'Evaluate both alternatives via M7 incremental evolution', missionId: m.missionId },
      evidenceRefs: ['help-m4', 'Assets/Pixel.cs']
    });

    const helpList = await caller.call('list_help_requests', { state: 'resolved' });
    assert.equal(helpList.length, 1);
    const hr = helpList[0];
    assert.equal(hr.opinions.length, 2);
    assert.equal(hr.opinions[0].independentEvaluation, false);
    assert.equal(hr.opinions[0].effectiveProvenanceKind, 'simulated_by_primary_agent');
    assert.ok(hr.opinions[0].provenanceWarning);
    assert.equal(hr.opinions[1].independentEvaluation, false);
    assert.equal(hr.opinions[1].effectiveProvenanceKind, 'reported_unverified');
    assert.equal(hr.divergences.length, 1);
    assert.equal(hr.resolution.preservedDivergencesCount, 1);
    assert.equal(hr.resolution.independentOpinionsCount, 0);
    assert.equal(hr.resolution.unverifiedOpinionsCount, 1);
    assert.equal(hr.resolution.acceptanceAuthorized,false);
    assert.equal(hr.resolution.simulatedOpinionsCount, 1);

    // 2. Blocking question across session interruption & resume
    let q = await caller.call('open_mission_question', {
      idempotencyKey: 'm4-q1',
      question: {
        missionId: m.missionId,
        planVersion: 1,
        taskId: 't1',
        context: 'Approve dedicated specialist creation or expand existing?',
        options: [
          { id: 'dedicated', label: 'Dedicated specialist', impact: 'Clean Runtime+Editor OwnershipScope' },
          { id: 'expand', label: 'Expand existing', impact: 'Fewer files' }
        ],
        recommendation: 'dedicated',
        blocking: true
      }
    });

    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'executing', reason: 'Exec', idempotencyKey: 'm4-exec' });
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'review', reason: 'Review', idempotencyKey: 'm4-rev' });

    // Cannot mark implemented while blocking question is unacknowledged
    await assert.rejects(
      caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'implemented', reason: 'Try close', idempotencyKey: 'm4-impl-early' }),
      /INVALID_TRANSITION/
    );

    // Restart a real Core process while a blocking question is outstanding.
    const beforeRestart=await caller.call('resume_mission',{missionId:m.missionId});
    await stop();await boot();
    const afterRestart=await caller.call('resume_mission',{missionId:m.missionId});
    assert.equal(afterRestart.mission.revision,beforeRestart.mission.revision);
    assert.equal(afterRestart.mission.plan.hash,beforeRestart.mission.plan.hash);
    assert.deepEqual(afterRestart.blockingTaskIds,['t1']);
    assert.equal(afterRestart.questions.items.find(x=>x.questionId===q.questionId).revision,q.revision);
    const retainedHelp=await caller.call('list_help_requests',{state:'resolved'});
    assert.deepEqual(retainedHelp,helpList);
    // Local user answers the question, and agent credentials cannot submit it.
    const answerInput={expectedRevision:q.revision,planVersion:1,action:'choose',choiceId:'dedicated',notes:'Approved dedicated scope'};
    const answerUrl=`http://127.0.0.1:${port}/api/v1/questions/${q.questionId}/answers?project=${pid}`;
    const denied=await fetch(answerUrl,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':'agent-answer'},body:JSON.stringify(answerInput)});
    assert.equal(denied.status,403);
    const ansRes = await fetch(`http://127.0.0.1:${port}/api/v1/questions/${q.questionId}/answers?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'm4-ans' },
      body: JSON.stringify({ expectedRevision: q.revision, planVersion: 1, action: 'choose', choiceId: 'dedicated', notes: 'Approved dedicated scope' })
    });
    assert.equal(ansRes.status, 200);
    q = await ansRes.json();

    // Restart again after the decision but before its acknowledgment.
    const answered=q;
    await stop();await boot();
    const repeated=await fetch(answerUrl,{method:'POST',headers:{Authorization:'Bearer '+adminToken,'Content-Type':'application/json','Idempotency-Key':'m4-ans'},body:JSON.stringify(answerInput)});
    assert.equal(repeated.status,200);
    assert.deepEqual(await repeated.json(),answered);
    const conflict=await fetch(answerUrl,{method:'POST',headers:{Authorization:'Bearer '+adminToken,'Content-Type':'application/json','Idempotency-Key':'m4-ans'},body:JSON.stringify({...answerInput,choiceId:'expand'})});
    assert.equal(conflict.status,409);
    // New session resumes mission, binds primary session, lists & acknowledges answer, and marks implemented
    const resumed = await caller.call('resume_mission', { missionId: m.missionId });
    assert.deepEqual(resumed.blockingTaskIds, ['t1']);
    m = await caller.call('bind_mission_session', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      sessionId: 'sess-resumed',
      runId: 'run-resumed',
      replacePrimary: true,
      expectedPrimaryVersion: 1,
      idempotencyKey: 'm4-rebind'
    });
    const answers = await caller.call('list_mission_answers', { missionId: m.missionId });
    assert.equal(answers.items.length, 1);
    const ackInput={questionId:q.questionId,answerId:q.answer.answerId,sessionId:'sess-resumed',planVersion:1,expectedRevision:q.revision,idempotencyKey:'m4-ack'};
    // Primary bindings are per session, not globally per mission.
    // A different active session may legitimately belong to this mission;
    // an unbound session must never acknowledge it.
    await assert.rejects(caller.call('acknowledge_mission_answer',{...ackInput,sessionId:'sess-unbound',idempotencyKey:'m4-unbound-session'}),/SCOPE_DENIED/);
    const other=await caller.call('create_mission',{objective:'Separate fixture mission',scope:{included:['Assets'],excluded:[]},idempotencyKey:'m4-other'});
    await caller.call('bind_mission_session',{missionId:other.missionId,expectedRevision:other.revision,sessionId:'sess-1',replacePrimary:true,expectedPrimaryVersion:1,idempotencyKey:'m4-switch-old-session'});
    await assert.rejects(caller.call('acknowledge_mission_answer',{...ackInput,sessionId:'sess-1',idempotencyKey:'m4-superseded-session'}),/SCOPE_DENIED/);
    await caller.call('acknowledge_mission_answer', {
      questionId: q.questionId,
      answerId: q.answer.answerId,
      sessionId: 'sess-resumed',
      planVersion: 1,
      expectedRevision: q.revision,
      idempotencyKey: 'm4-ack'
    });
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'implemented', reason: 'Decision acknowledged and implementation complete', idempotencyKey: 'm4-impl-ok' });
    assert.equal(m.state, 'implemented');
    await stop();await boot();
    const completed=await caller.call('resume_mission',{missionId:m.missionId});
    assert.equal(completed.mission.state,'implemented');
    assert.deepEqual(completed.blockingTaskIds,[]);
    const ack=await caller.call('acknowledge_mission_answer',ackInput);
    assert.equal(ack.state,'acknowledged');
    assert.equal((await caller.call('resume_mission',{missionId:m.missionId})).mission.revision,completed.mission.revision);
  } finally {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
