import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';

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

test('M2: full mission lifecycle (create -> plan -> edit -> refresh -> check -> implemented -> user validate -> archive) and blocked null-plan recovery', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m2-lifecycle-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Tools'), { recursive: true });

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(root, 'Assets', 'Tools', 'Studio.cs'), 'public class StudioV1 {}\n');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-2222333344445555';
  const token = 'd'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert.ok(out.includes('http://'), out);
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
    const caller = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });
    const adminCall = async (path, body, key) => {
      const res = await fetch(`http://127.0.0.1:${port}${path}?project=${pid}`, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      return { status: res.status, body: await res.json() };
    };

    // Scenario A: Full end-to-end mission lifecycle with in-scope file edit & baseline refresh
    const targetContent = 'public class StudioV2 {}\n';
    const targetHash = sha256(targetContent);
    let m = await caller.call('create_mission', {
      objective: 'Implement Studio V2',
      scope: { included: ['Assets/Tools'], excluded: [] },
      idempotencyKey: 'm2-create'
    });
    // Idempotent retry
    const mRetry = await caller.call('create_mission', {
      objective: 'Implement Studio V2',
      scope: { included: ['Assets/Tools'], excluded: [] },
      idempotencyKey: 'm2-create'
    });
    assert.equal(mRetry.missionId, m.missionId);

    const plan = {
      tasks: [{
        id: 't1',
        title: 'Write StudioV2.cs',
        weight: 1,
        dependsOn: [],
        criteria: [
          { id: 'c-sha', description: 'Exact StudioV2 bytes', type: 'technical', check: { kind: 'file_sha256', path: 'Assets/Tools/Studio.cs', sha256: targetHash } },
          { id: 'c-human', description: 'Manual Editor verification', type: 'human' }
        ]
      }]
    };
    m = await caller.call('revise_mission_plan', { missionId: m.missionId, expectedRevision: m.revision, expectedVersion: 0, reason: 'Initial pre-registered plan', idempotencyKey: 'm2-plan-1', plan });
    assert.equal(m.plan.provenance.kind, 'pre_registered');
    assert.equal(m.plan.provenance.preRegistered, true);

    m = await caller.call('bind_mission_session', { missionId: m.missionId, expectedRevision: m.revision, sessionId: 'sess-a', runId: 'run-a', idempotencyKey: 'm2-bind-a' });
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'executing', reason: 'Start work', idempotencyKey: 'm2-exec-1' });

    // A live Core/MCP handoff binds the exact cooperative lease and real
    // mission plan; it must never claim that the host ran a separate agent.
    const grantResponse=await adminCall('/api/v1/policy/task-authorizations',{missionId:m.missionId,planVersion:1,planHash:m.plan.hash,taskId:'t1',reason:'Authorize cooperative review',expectedCurrentApprovalId:null});
    assert.equal(grantResponse.status,201,JSON.stringify(grantResponse.body));
    const lease=await caller.call('reserve_task',{contract:{missionId:m.missionId,planVersion:1,taskId:'t1',specialistId:'guild.artificer',goal:'Inspect studio',acceptance:'Review only',readScope:['Assets/Tools'],writeScope:[],parentRunId:'run-a'}});
    const handoffRequest={missionId:m.missionId,delegationId:lease.delegationId,leaseId:lease.leaseId,fencingEpoch:lease.fencingEpoch,expectedRevision:lease.revision,expectedMissionRevision:m.revision,expectedPlanHash:m.plan.hash,sessionId:'sess-a',runId:'run-a'};
    await assert.rejects(()=>caller.call('prepare_delegation_handoff',{...handoffRequest,runId:'unbound-run'}),{code:'SCOPE_DENIED'});
    const handoff=await caller.call('prepare_delegation_handoff',handoffRequest);
    assert.equal(handoff.executionMode,'cooperative_handoff_only');
    assert.equal(handoff.hostDispatched,false);
    assert.equal(handoff.executionAuthorized,false);
    assert.equal((await caller.call('prepare_delegation_handoff',handoffRequest)).idempotentReplay,true);
    assert.equal(lease.policyReceipt.taskAuthority.approvalId,grantResponse.body.approvalId);
    const revoked=await adminCall('/api/v1/policy/task-authorizations/revoke',{approvalId:grantResponse.body.approvalId,expectedRevision:grantResponse.body.revision,reason:'Fence this task'});
    assert.equal(revoked.status,200,JSON.stringify(revoked.body));
    const blockedResume=await caller.call('resume_mission',{missionId:m.missionId});
    assert.ok(blockedResume.authorityBlockedTaskIds.includes('t1'));
    await assert.rejects(()=>caller.call('renew_task_lease',{delegationId:lease.delegationId,leaseId:lease.leaseId,fencingEpoch:lease.fencingEpoch,expectedRevision:lease.revision}),{code:'POLICY_DENIED'});
    await assert.rejects(()=>caller.call('prepare_delegation_handoff',handoffRequest),{code:'POLICY_DENIED'});
    const advisory=await caller.call('open_council_request',{requestId:'m2-blocking-council',missionId:m.missionId,taskId:'t1',tier:'technical',blocking:true,requesterId:'guild.archmage',question:'Review before continuing'});
    assert.equal(advisory.blocking,true);
    assert.deepEqual((await caller.call('resume_mission',{missionId:m.missionId})).blockingTaskIds,['t1']);
    const fence={delegationId:lease.delegationId,leaseId:lease.leaseId,fencingEpoch:lease.fencingEpoch,expectedRevision:lease.revision};
    await assert.rejects(()=>caller.call('renew_task_lease',fence),{code:'POLICY_DENIED'});
    await assert.rejects(()=>caller.call('record_task_result',{delegationId:lease.delegationId,result:{state:'running_declared',leaseId:lease.leaseId,fencingEpoch:lease.fencingEpoch,expectedRevision:lease.revision}}),{code:'POLICY_DENIED'});
    await assert.rejects(()=>caller.call('prepare_delegation_handoff',handoffRequest),{code:'POLICY_DENIED'});
    await caller.call('release_task',{...fence,state:'cancelled',reason:'Blocked task can still release reservation'});
    await assert.rejects(()=>caller.call('prepare_delegation_handoff',handoffRequest),{code:'REVISION_CONFLICT'});

    // Edit file in scope
    writeFileSync(join(root, 'Assets', 'Tools', 'Studio.cs'), targetContent);
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'review', reason: 'Ready for review', idempotencyKey: 'm2-rev-1' });

    const resumed = await caller.call('resume_mission', { missionId: m.missionId });
    assert.equal(resumed.baselineChanged, true);
    assert.ok(resumed.diagnostics.inconsistencies.some(i => i.code === 'stale_baseline'));
    assert.ok(resumed.diagnostics.recoveryGuidance.some(g => g.tool === 'revise_mission_plan'));

    // Refresh baseline cleanly and verify criterion
    m = await caller.call('revise_mission_plan', { missionId: m.missionId, expectedRevision: m.revision, expectedVersion: 1, reason: 'Refresh baseline after in-scope edit', idempotencyKey: 'm2-plan-2', plan });
    assert.equal(m.planVersion, 2);
    const held=await adminCall('/api/v1/policy/task-authorizations',{missionId:m.missionId,planVersion:2,planHash:m.plan.hash,taskId:'t1',reason:'Attempt bypass by new plan',expectedCurrentApprovalId:null});
    assert.equal(held.status,409);
    const intentRequest={missionId:m.missionId,taskId:'t1',reason:'Explicit approval of reviewed new plan',idempotencyKey:'m2-intent-1'};
    const intent=await caller.call('request_task_authority_intent',intentRequest);
    assert.equal(intent.state,'pending');
    assert.equal(intent.preview.expectedCurrentApprovalId,grantResponse.body.approvalId);
    assert.equal(intent.receipt,null);
    assert.ok((await caller.call('resume_mission',{missionId:m.missionId})).authorityBlockedTaskIds.includes('t1'));
    assert.equal((await caller.call('request_task_authority_intent',intentRequest)).intentId,intent.intentId);
    assert.equal(intent.decisionNonce,undefined);
    const localPreview=await adminCall('/api/v1/human-intents',undefined); // query below is bound to exact project and intent
    assert.notEqual(localPreview.status,200);
    const localRes=await fetch(`http://127.0.0.1:${port}/api/v1/human-intents?project=${pid}&intentId=${intent.intentId}&decisionPreview=1`,{headers:{Authorization:`Bearer ${adminToken}`}});
    assert.equal(localRes.status,200);
    const localIntent=await localRes.json();
    const decision={intentId:intent.intentId,expectedRevision:intent.revision,previewHash:intent.previewHash,decisionNonce:localIntent.decisionNonce,decision:'approve'};
    const forged=await fetch(`http://127.0.0.1:${port}/api/v1/human-intents/decide?project=${pid}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(decision)});
    assert.equal(forged.status,403);
    const renewedGrant=await adminCall('/api/v1/human-intents/decide',decision);
    assert.equal(renewedGrant.status,200,JSON.stringify(renewedGrant.body));
    assert.equal(renewedGrant.body.state,'approved');
    assert.equal(renewedGrant.body.receipt.kind,'canonical_task_grant');
    assert.equal(renewedGrant.body.receipt.policyReceipt.targetHash,intent.preview.targetHash);
    assert.deepEqual((await adminCall('/api/v1/human-intents/decide',decision)).body.receipt,renewedGrant.body.receipt);
    assert.deepEqual((await caller.call('get_human_intent',{intentId:intent.intentId})).receipt,renewedGrant.body.receipt);
    const authorizedResume=await caller.call('resume_mission',{missionId:m.missionId});
    assert.ok(!authorizedResume.authorityBlockedTaskIds.includes('t1'));
    const councilList=await caller.call('list_council_requests',{missionId:m.missionId});
    const reissued=councilList.items.find(q=>q.planVersion===2&&q.supersedesRequestId===advisory.requestId);
    assert.ok(reissued,'Blocking consultation survives replan');
    assert.deepEqual((await caller.call('resume_mission',{missionId:m.missionId})).blockingTaskIds,['t1']);
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'executing', reason: 'Resume verification', idempotencyKey: 'm2-exec-2' });
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'review', reason: 'Check exact criterion', idempotencyKey: 'm2-rev-2' });

    const chk = await caller.call('check_mission_criterion', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      planVersion: 2,
      taskId: 't1',
      criterionId: 'c-sha',
      idempotencyKey: 'm2-chk-1'
    });
    assert.equal(chk.accepted, true);

    const refs=await adminCall('/api/v1/council/'+reissued.requestId+'/evidence');
    assert.equal(refs.status,200);assert.ok(refs.body.refs.length);
    const resolved=await adminCall('/api/v1/council/'+reissued.requestId+'/resolve',{expectedRevision:reissued.revision,decision:'Continue with current reviewed bytes',reason:'Exact file receipt reviewed',evidenceRefs:refs.body.refs});
    assert.equal(resolved.status,200,JSON.stringify(resolved.body));
    assert.equal(resolved.body.resolution.acceptanceAuthorized,false);
    assert.deepEqual((await caller.call('resume_mission',{missionId:m.missionId})).blockingTaskIds,[]);

    // Transition to implemented (pending human homologation)
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'implemented', reason: 'Implementation complete, awaiting human homologation', idempotencyKey: 'm2-impl' });
    assert.equal(m.state, 'implemented');

    // Agent cannot validate
    await assert.rejects(
      caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'validated', reason: 'Attempt self-validate', idempotencyKey: 'm2-spoof' }),
      /POLICY_DENIED/
    );

    // Local user records manual homologation evidence and validates -> archives
    const manual = await adminCall(`/api/v1/missions/${m.missionId}/manual-evidence`, {
      expectedRevision: m.revision,
      planVersion: 2,
      taskId: 't1',
      criterionId: 'c-human',
      outcome: 'passed',
      notes: 'Verified visually in Unity Editor',
      evidenceRefs: ['manual-qa:unity-screenshot']
    }, 'm2-manual-ev');
    assert.equal(manual.status, 201);
    m = manual.body.mission;

    const taskAccepted=await adminCall(`/api/v1/missions/${m.missionId}/task-acceptance`,{expectedRevision:m.revision,expectedPlanVersion:2,expectedPlanHash:m.plan.hash,taskId:'t1',reason:'Creator verified task evidence'},'m2-task-accept');
    assert.equal(taskAccepted.status,201,JSON.stringify(taskAccepted.body));m=taskAccepted.body.mission;
    assert.deepEqual((await caller.call('resume_mission',{missionId:m.missionId})).acceptedTaskIds,['t1']);
    const valRes = await adminCall(`/api/v1/missions/${m.missionId}/validate`, {
      expectedRevision: m.revision,
      reason: 'All technical & manual homologation checks verified',
      evidenceRefs: ['manual-qa:unity-screenshot']
    }, 'm2-validate');
    assert.equal(valRes.status, 200);
    assert.equal(valRes.body.state, 'validated');

    const archRes = await adminCall(`/api/v1/missions/${m.missionId}/transitions`, {
      expectedRevision: valRes.body.revision,
      targetState: 'archived',
      reason: 'Mission closed'
    }, 'm2-archive');
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.state, 'archived');

    // Scenario B: Blocked mission with planVersion: null (like pilot Mission 1)
    let b = await caller.call('create_mission', {
      objective: 'Blocked null-plan mission',
      scope: { included: ['Assets/Tools'], excluded: [] },
      idempotencyKey: 'm2-b-create'
    });
    b = await caller.call('transition_mission', { missionId: b.missionId, expectedRevision: b.revision, targetState: 'blocked', reason: 'Blocked on schema failure', idempotencyKey: 'm2-b-block' });
    assert.equal(b.state, 'blocked');
    assert.equal(b.planVersion, null);

    // Cross-session resume diagnoses missing plan and gives concrete recovery steps
    const diag = await caller.call('resume_mission', { missionId: b.missionId });
    assert.ok(diag.diagnostics.inconsistencies.some(i => i.code === 'missing_plan_version'));
    assert.ok(diag.diagnostics.inconsistencies.some(i => i.code === 'mission_blocked'));
    assert.deepEqual(diag.diagnostics.allowedTransitions, ['preparing']);
    assert.equal(diag.diagnostics.recoveryGuidance[0].tool, 'transition_mission');
    assert.equal(diag.diagnostics.recoveryGuidance[1].tool, 'revise_mission_plan');

    // Follow recovery guidance: unblock -> register retrospective plan
    b = await caller.call('transition_mission', { missionId: b.missionId, expectedRevision: b.revision, targetState: 'preparing', reason: 'Recovering in V5.5.4', idempotencyKey: 'm2-b-unblock' });
    b = await caller.call('revise_mission_plan', {
      missionId: b.missionId,
      expectedRevision: b.revision,
      expectedVersion: 0,
      reason: 'Retrospective recovery of pilot plan',
      retrospective: true,
      idempotencyKey: 'm2-b-retro',
      plan
    });
    assert.equal(b.planVersion, 1);
    assert.equal(b.plan.provenance.kind, 'retrospective_recovery');
    assert.equal(b.plan.provenance.preRegistered, false);
    assert.equal(b.plan.provenance.historicalPreRegistrationPreservedAbsent, true);

    // Cannot mark retrospective when plan already exists
    await assert.rejects(
      caller.call('revise_mission_plan', {
        missionId: b.missionId,
        expectedRevision: b.revision,
        expectedVersion: 1,
        reason: 'Invalid retrospective',
        retrospective: true,
        idempotencyKey: 'm2-b-bad-retro',
        plan
      }),
      /INVALID_INPUT/
    );
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
