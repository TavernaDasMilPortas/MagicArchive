import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';
import { resolveObserverDataDir } from '../plugins/antigravity/scripts/observe.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('M6: hooks resolve MAGICARCHIVE_PLUGIN_DATA & LOCALAPPDATA fallback, correlate to bound mission/run, and metrics separate unavailable vs zero and internal reads vs returned context', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m6-hooks-'));
  const data = join(dir, 'MagicArchive', 'data');
  const root = join(dir, 'workspace', 'MyProject');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive', 'dossiers'), { recursive: true });

  writeFileSync(join(root, 'Assets', 'Player.cs'), 'public class Player {}\n');
  writeFileSync(join(root, 'docs', 'magicarchive', 'dossiers', 'player.md'), '# Player Dossier\nHandles movement.\n');

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-6666777788889999';
  const token = 'b'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  // Verify resolveObserverDataDir supports MAGICARCHIVE_PLUGIN_DATA and LOCALAPPDATA fallback
  assert.equal(resolveObserverDataDir({ workspacePaths: [root] }, { MAGICARCHIVE_PLUGIN_DATA: data }), data);
  // LOCALAPPDATA is a Windows convention. On POSIX exercise the actual
  // isolated HOME fallback rather than changing production path resolution.
  if (process.platform === 'win32') {
    assert.equal(resolveObserverDataDir({ workspacePaths: [root] }, { LOCALAPPDATA: dir }), data);
    assert.equal(resolveObserverDataDir({ workspacePaths: [join(dir, 'unregistered')] }, { LOCALAPPDATA: dir }), null);
  } else {
    const home = join(dir, 'isolated-home');
    const posixData = join(home, '.local', 'share', 'magicarchive', 'data');
    mkdirSync(join(posixData, 'projects'), {recursive:true});
    writeFileSync(join(posixData, 'projects', `${pid}.json`), JSON.stringify({projectId:pid,root,token,port,data:posixData}));
    const probe = spawnSync(process.execPath, ['--input-type=module','-e',
      "import {resolveObserverDataDir} from './plugins/antigravity/scripts/observe.mjs'; console.log(JSON.stringify([resolveObserverDataDir({workspacePaths:[process.argv[1]]},{}),resolveObserverDataDir({workspacePaths:[process.argv[2]]},{})]));",
      root, join(dir,'unregistered')], {env:{...process.env,HOME:home},encoding:'utf8',timeout:5000});
    assert.equal(probe.status,0,probe.stderr);
    assert.deepEqual(JSON.parse(probe.stdout),[posixData,null]);
  }

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert.ok(out.includes('http://'), out);
    const caller = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });

    // 1. Before any runs/questions, metrics MUST report null (NEVER 0) for unobserved durations & corrections
    const emptyMetrics = await caller.call('get_metrics', {});
    assert.equal(emptyMetrics.executionDurationMs, null);
    assert.equal(emptyMetrics.executionDurationStatus, 'unavailable_no_completed_intervals');
    assert.equal(emptyMetrics.waitingDurationMs, null);
    assert.equal(emptyMetrics.waitingDurationStatus, 'unavailable_no_blocking_questions');
    assert.equal(emptyMetrics.correctionsTotal, null);
    assert.equal(emptyMetrics.correctionsStatus, 'unobserved_no_tracked_delegations_or_replans');
    assert.equal(emptyMetrics.tokens.status, 'unavailable');
    assert.equal(emptyMetrics.tokens.value, null);
    assert.equal(emptyMetrics.quota.status, 'unavailable');
    assert.equal(emptyMetrics.quota.value, null);
    assert.equal(emptyMetrics.hookDiagnostics.status, 'no_events_observed');

    // 2. Create durable mission and bind session + run
    let m = await caller.call('create_mission', {
      objective: 'M6 hooks & metrics mission',
      scope: { included: ['Assets'], excluded: [] },
      idempotencyKey: 'm6-create'
    });
    m = await caller.call('revise_mission_plan', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      expectedVersion: 0,
      reason: 'Initial plan',
      idempotencyKey: 'm6-plan',
      plan: { tasks: [{ id: 't1', title: 'Task 1', weight: 1, dependsOn: [], criteria: [{ id: 'c1', description: 'Check', type: 'human' }] }] }
    });
    m = await caller.call('bind_mission_session', {
      missionId: m.missionId,
      expectedRevision: m.revision,
      sessionId: 'conv-hook-1',
      runId: 'run-hook-1',
      idempotencyKey: 'm6-bind'
    });

    // 3. Invoke observe.mjs with MAGICARCHIVE_PLUGIN_DATA (and Windows-case path) without observer-binding.json
    const hookInput = {
      hookEventName: 'PostToolUse',
      conversationId: 'conv-hook-1',
      workspacePaths: [process.platform === 'win32' ? root.toUpperCase() : root],
      toolCall: { id: 'tc-1', name: 'edit_file' },
      stepIdx: 1
    };
    const hookProc = spawnSync(process.execPath, ['plugins/antigravity/scripts/observe.mjs'], {
      input: JSON.stringify(hookInput),
      env: { ...process.env, MAGICARCHIVE_PLUGIN_DATA: data },
      encoding: 'utf8',
      timeout: 5000
    });
    assert.equal(hookProc.status, 0, hookProc.stderr);

    // Wait for Core 750ms queue drain
    let snap = null;
    for (let i = 0; i < 20; i++) {
      await delay(200);
      snap = await caller.call('get_mission', {});
      if ((snap.correlation?.hookEvents ?? 0) >= 1) break;
    }
    assert.equal(snap.correlation.hookEvents, 1);

    // 4. Transition durable mission through executing -> review so real executionDurationMs is measured
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'executing', reason: 'Start', idempotencyKey: 'm6-exec' });
    // Live MCP temporary reference is bounded to the current mission.
    const temp=await caller.call('spawn_temporary_mage',{temporaryId:'temp-hook-fixture',missionId:m.missionId,paths:['Assets/Player.cs'],budget:{maxTasks:1,maxRuns:1},reason:'Synthetic scoped reference'});
    assert.equal(temp.hostInvocationVerified,false);
    const tempList=await caller.call('list_temporary_mages',{missionId:m.missionId});
    assert.equal(tempList.items.find(x=>x.temporaryId===temp.temporaryId).state,'active');
    const lease=await caller.call('reserve_task',{contract:{missionId:m.missionId,planVersion:m.planVersion,taskId:'t1',specialistId:temp.temporaryId,goal:'Read Player',acceptance:'Human review',paths:['Assets/Player.cs'],readScope:['Assets/Player.cs'],writeScope:[]}});
    assert.equal(lease.temporaryMage.hostInvoked,false);
    const compensationUrl=`http://127.0.0.1:${port}/api/v1/missions/${m.missionId}/compensations?project=${pid}`;
    const compensationInput={delegationId:lease.delegationId,leaseId:lease.leaseId,fencingEpoch:lease.fencingEpoch,expectedRevision:lease.revision,reason:'Fixture releases only cooperative reservation'};
    const localToken=readFileSync(join(data,'token'),'utf8').trim();
    const compensate=auth=>fetch(compensationUrl,{method:'POST',headers:{Authorization:`Bearer ${auth}`,'Content-Type':'application/json'},body:JSON.stringify(compensationInput)});
    assert.equal((await compensate(token)).status,403);
    const released=await compensate(localToken);assert.equal(released.status,200,await released.clone().text());
    const receipt=await released.json();assert.equal(receipt.status,'compensated');assert.equal(receipt.receipt.result.workspaceReverted,false);assert.equal(receipt.receipt.result.hostCancelled,false);
    const replay=await (await compensate(localToken)).json();assert.equal(replay.idempotentReplay,true);assert.equal(replay.compensationId,receipt.compensationId);
    const ledger=await (await fetch(compensationUrl,{headers:{Authorization:`Bearer ${token}`}})).json();assert.equal(ledger.items.length,1);
    const afterTemp=await caller.call('list_temporary_mages',{missionId:m.missionId});
    assert.equal(afterTemp.items[0].budget.usedRuns,1);
    await caller.call('archive_temporary_mage',{temporaryId:temp.temporaryId,expectedRevision:afterTemp.items[0].revision,reason:'Fixture release'});
    await delay(30);
    m = await caller.call('transition_mission', { missionId: m.missionId, expectedRevision: m.revision, targetState: 'review', reason: 'Finish work', idempotencyKey: 'm6-rev' });

    // 5. Run foundation discover (internal Core read) AND build_context_pack twice (agent-returned + redundant)
    await caller.call('discover_project', { inventoryOnly: false });
    await caller.call('build_context_pack', { paths: ['Assets/Player.cs'], missionId: m.missionId, maxBytes: 8000 });
    await caller.call('build_context_pack', { paths: ['Assets/Player.cs'], missionId: m.missionId, maxBytes: 8000 });
    await caller.call('record_entity_usage', {
      sessionId: 'conv-hook-1',
      runId: 'run-hook-1',
      agentDefinitionId: 'guild.archmage',
      entityId: 'artifice-player',
      entityVersion: 1,
      entityHash: 'a'.repeat(64),
      executionMode: 'skill_reference_only',
      entityKind: 'skill',
      summary: 'Used player skill'
    });

    const metrics = await caller.call('get_metrics', {});
    assert.equal(metrics.executionDurationStatus, 'observed');
    assert.ok(typeof metrics.executionDurationMs === 'number' && metrics.executionDurationMs >= 0);
    assert.ok(metrics.internalCoreBytesRead > 0, 'Expected internalCoreBytesRead from discover_project');
    assert.ok(metrics.contextBytesReturned > 0, 'Expected contextBytesReturned from build_context_pack');
    assert.ok(metrics.contextBytesReturned < metrics.contextBytesReturned + metrics.internalCoreBytesRead);
    assert.equal(metrics.contextBreakdown.redundantRetrievals, 1);
    assert.equal(metrics.contextBreakdown.knowledgeReturnedCount, 2);
    assert.equal(metrics.contextBreakdown.knowledgeConsultedCount, 1);
    assert.equal(metrics.hookDiagnostics.status, 'active');
    assert.equal(metrics.hookDiagnostics.eventsObserved, 1);
    assert.equal(metrics.hookDiagnostics.correlatedEventsCount, 1);

    // M6.4: the scoped live HTTP API actually exposes the new projection,
    // while retaining the legacy metrics contract and separate consent.
    const apiMetrics = async projectId => fetch(`http://127.0.0.1:${port}/api/metrics?project=${encodeURIComponent(projectId)}`,{headers:{Authorization:`Bearer ${token}`}});
    const live = await apiMetrics(pid);
    assert.equal(live.status,200);
    const payload = await live.json();
    const report = payload.observatoryReport;
    assert.equal(report.schemaVersion,1);
    assert.equal(report.contextEconomy.internalCoreBytesRead.value,payload.internalCoreBytesRead);
    assert.equal(report.contextEconomy.contextBytesReturned.value,payload.contextBytesReturned);
    assert.equal(report.invocations.totalObservations.status,'unavailable');
    assert.equal(report.tokens.value,null);
    assert.equal(report.quota.remaining,null);
    assert.equal(report.hostVerified,false);
    assert.equal((await apiMetrics('project-0000000000000001')).status,403);

    // M6.2: operational signals are exposed read-only with project isolation.
    const signalApi=projectId=>fetch(`http://127.0.0.1:${port}/api/v1/learning/continuous-signals?project=${encodeURIComponent(projectId)}`,{headers:{Authorization:`Bearer ${token}`}});
    const signalsResponse=await signalApi(pid);
    assert.equal(signalsResponse.status,200);
    const signals=await signalsResponse.json();
    assert.equal(signals.projectId,pid);
    assert.equal(signals.autoApplied,false);
    assert.equal(signals.requiresHumanApproval,true);
    assert.ok(Array.isArray(signals.recurrenceSignals));
    assert.ok(Array.isArray(signals.compensationSignals));
    assert.equal((await signalApi('project-0000000000000001')).status,403);


    // CLOSE-07/08: a live authenticated Core route binds Council to the
    // canonical mission, not caller-invented identities or evidence strings.
    const adminToken=readFileSync(join(data,'token'),'utf8').trim();
    const callCouncil=async (suffix='',method='GET',payload=null,auth=token,projectId=pid)=>{
      const response=await fetch(`http://127.0.0.1:${port}/api/v1/council${suffix}?project=${encodeURIComponent(projectId)}`,{
        method,headers:{Authorization:`Bearer ${auth}`,'Content-Type':'application/json'},
        ...(payload?{body:JSON.stringify(payload)}:{})
      });
      return {status:response.status,body:await response.json()};
    };
    const councilInput={requestId:'cnl-live',tier:'technical',missionId:m.missionId,taskId:'t1',requesterId:'guild.archmage',question:'Review fixture approach'};
    const created=await callCouncil('','POST',councilInput);
    assert.equal(created.status,201,JSON.stringify(created.body));
    assert.equal(created.body.planVersion,m.planVersion);
    assert.equal(created.body.planHash,m.plan.hash);
    const opinion=await callCouncil('/cnl-live/opinion','POST',{expectedRevision:created.body.revision,authorId:'pretended-reviewer',sessionId:'s-other',runId:'r-other',recommendation:'Use fixture approach',provenanceKind:'verified_execution',evidenceRefs:['invented']});
    assert.equal(opinion.status,200,JSON.stringify(opinion.body));
    assert.equal(opinion.body.opinions[0].independentEvaluation,false);
    assert.equal(opinion.body.opinions[0].effectiveProvenance,'reported_unverified');
    const resolution={expectedRevision:opinion.body.revision,actorId:'guild.archmage',decision:'fixture',reason:'fixture only',evidenceRefs:['invented']};
    assert.equal((await callCouncil('/cnl-live/resolve','POST',resolution)).status,403);
    assert.equal((await callCouncil('/cnl-live/resolve','POST',resolution,adminToken)).status,422);
    assert.equal((await callCouncil('/cnl-live','GET',null,token,'project-0000000000000001')).status,403);
    assert.equal((await callCouncil('','POST',{...councilInput,requestId:'invalid-task',taskId:'outside-plan'})).status,400);
    const evidence=await fetch(`http://127.0.0.1:${port}/api/v1/missions/${m.missionId}/manual-evidence?project=${pid}`,{method:'POST',headers:{Authorization:`Bearer ${adminToken}`,'Content-Type':'application/json','Idempotency-Key':'council-manual-fixture'},body:JSON.stringify({expectedRevision:m.revision,planVersion:m.planVersion,taskId:'t1',criterionId:'c1',outcome:'passed',notes:'Synthetic manual fixture, not a live host proof'})});
    assert.equal(evidence.status,201);
    const manual=await evidence.json();
    // Foundation discovery can change the live baseline. If stale, the
    // Council must fail closed, rather than manufacture a positive ruling.
    const current=await caller.call('resume_mission',{missionId:m.missionId});
    const ruled=await callCouncil('/cnl-live/resolve','POST',{...resolution,evidenceRefs:[manual.evidenceId]},adminToken);
    if(current.baselineChanged){assert.equal(ruled.status,422);}
    else {assert.equal(ruled.status,200,JSON.stringify(ruled.body));assert.equal(ruled.body.resolution.acceptanceAuthorized,false);assert.equal(ruled.body.resolution.independentOpinionsCount,0);}
    const listed=await callCouncil();
    assert.equal(listed.status,200);assert.equal(listed.body.items.length,1);

    // Exercise the public MCP contracts as well as the HTTP boundary.
    const requests=await caller.call('list_council_requests',{missionId:m.missionId});
    assert.equal(requests.items.length,1);
    const second=await caller.call('open_council_request',{...councilInput,requestId:'cnl-mcp'});
    assert.equal(second.planHash,m.plan.hash);
    const mcpOpinion=await caller.call('submit_council_opinion',{requestId:'cnl-mcp',expectedRevision:second.revision,authorId:'guild.archmage',recommendation:'Read-only fixture opinion',evidenceRefs:[]});
    assert.equal(mcpOpinion.opinions[0].independentEvaluation,false);
    const preview=await caller.call('plan_orchestration',{missionId:m.missionId});
    assert.equal(preview.planning.planHash,m.plan.hash);
    assert.equal(preview.planning.executionAuthorized,false);
    assert.equal(preview.planning.hostConcurrency,null);
    assert.equal(preview.planning.governor.quota.status,'unknown');
    assert.equal(preview.planning.governor.quotaManagementEnabled,false);
    assert.equal(preview.planning.adaptive.quotaManagementEnabled,false);
    assert.equal(preview.planning.governor.concurrencyPolicySource,'unverified_host_sequential_policy');
    assert.equal(preview.planning.modelRecommendations.length,m.plan.tasks.length);
    assert.ok(preview.planning.modelRecommendations.every(rec=>rec.modelId===null&&rec.selectionAuthorized===false&&['economic','balanced','strategic'].includes(rec.tier)));

    assert.deepEqual(preview.planning.team.unknownTaskIds,['t1']);
    const recorded=await caller.call('record_mission_strategy',{missionId:m.missionId,expectedRevision:current.mission.revision,reason:'Persist Core planning fixture',idempotencyKey:'m6-oracle-record'});
    assert.equal(recorded.planning.planningHash,preview.planning.planningHash);
    assert.equal(recorded.executionAuthorized,false);
    const timeline=await caller.call('list_mission_strategy',{missionId:m.missionId});
    assert.ok(timeline.items.some(x=>x.eventId===recorded.eventId&&x.payload.planning.planningHash===recorded.planning.planningHash));

    const caps = await caller.call('get_companion_capabilities', {});
    assert.equal(caps.core.hookDiagnostics.eventsObserved, 1);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
