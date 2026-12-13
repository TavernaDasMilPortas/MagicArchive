import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openStore } from '../apps/local-service/store.mjs';
import { openMissions } from '../apps/local-service/services/missions.mjs';
import { shareArchivedMission } from '../scripts/project-notes.mjs';
import { readdirSync, existsSync } from 'node:fs';

const sha256 = s => createHash('sha256').update(s).digest('hex');

function makeMissionHarness(dir) {
  const dbPath = join(dir, 'data', 'magicarchive.db');
  mkdirSync(join(dir, 'data'), { recursive: true });
  const fileBytes = 'public class StudioV2 {}\n';
  const fileHash = sha256(fileBytes);
  let baseline = { gitHead: 'a'.repeat(40), status: 'observed', commit: 'a'.repeat(40), dirtyDigest: 'b'.repeat(64) };
  const store = openStore(dbPath);
  const missions = openMissions(store.db, {
    onEvent: e=>shareArchivedMission(store.db,()=>dir,e),
    baselineFor: () => baseline,
    inspectFile: (_pid, p) => ({ path: p, sha256: fileHash })
  });
  return { dbPath, store, missions, fileHash, changeBaseline:()=>{baseline={...baseline,dirtyDigest:'c'.repeat(64)}}, restoreBaseline:()=>{baseline={...baseline,dirtyDigest:'b'.repeat(64)}} };
}

test('M0.4: closure gates separate run finished, implemented, validated, archived and block stale/agent/technical bypass', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m04-closure-'));
  let { dbPath, store, missions, fileHash, changeBaseline, restoreBaseline } = makeMissionHarness(dir);
  const pid = 'project-m04closure01';
  const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

  try {
    // 1. Create -> plan (technical + 2 human criteria) -> bind open V1 run -> execute -> review -> implemented
    const created = missions.create(userCtx, {
      objective: 'M0.4 Pilot M2 closure fixture',
      scope: { included: ['Assets/Tools'], excluded: [] }
    }, 'm04-create');

    let m = missions.revise(agentCtx, created.missionId, {
      expectedRevision: created.revision,
      expectedVersion: 0,
      reason: 'Pre-registered plan',
      plan: {
        tasks: [{
          id: 't1',
          title: 'Build Studio V2',
          weight: 1,
          dependsOn: [],
          criteria: [
            { id: 'c-tech', description: 'Exact Studio.cs hash', type: 'technical', check: { kind: 'file_sha256', path: 'Assets/Tools/Studio.cs', sha256: fileHash } },
            { id: 'c-h1', description: 'EditMode verification', type: 'human' },
            { id: 'c-h2', description: 'Visual preview check', type: 'human' }
          ]
        }]
      }
    }, 'm04-plan-1');

    m = missions.bind(agentCtx, m.missionId, {
      expectedRevision: m.revision,
      sessionId: 'sess-m2',
      runId: 'run-m2'
    }, 'm04-bind');

    // Declare run.started (not finished yet)
    store.append({ projectId: pid, sessionId: 'sess-m2', runId: 'run-m2', agentDefinitionId: 'guild.archmage', source: 'agent', eventType: 'run.started', payload: { title: 'Run M2' } });

    m = missions.transition(agentCtx, m.missionId, { expectedRevision: m.revision, targetState: 'executing', reason: 'Start' }, 'm04-exec');
    m = missions.transition(agentCtx, m.missionId, { expectedRevision: m.revision, targetState: 'review', reason: 'Check' }, 'm04-rev');
    assert.equal(missions.diagnose(userCtx,m.missionId).closureGates.canValidate,false);
    assert.throws(()=>missions.validate(userCtx,m.missionId,{expectedRevision:m.revision,reason:'Missing technical result',acceptAllHumanCriteria:true},'m04-missing-tech'),e=>e.code==='INVALID_TRANSITION'&&/Missing technical evidence/.test(e.message));
    assert.equal(missions.read(userCtx,m.missionId).state,'review');
    const chk = missions.checkCriterion(agentCtx, m.missionId, { expectedRevision: m.revision, planVersion: 1, taskId: 't1', criterionId: 'c-tech' }, 'm04-chk');
    assert.equal(chk.accepted, true);
    m = missions.transition(agentCtx, m.missionId, { expectedRevision: m.revision, targetState: 'implemented', reason: 'M2 implemented' }, 'm04-impl');

    // Inspect closureGates in implemented state (while run is still open and human criteria are pending)
    const diagImpl = missions.diagnose(userCtx, m.missionId);
    assert.equal(diagImpl.closureGates.runFinished, false);
    assert.equal(diagImpl.closureGates.implemented, true);
    assert.equal(diagImpl.closureGates.validated, false);
    assert.equal(diagImpl.closureGates.archived, false);
    assert.equal(diagImpl.closureGates.pendingHumanCriteria.length, 2);
    assert.equal(diagImpl.closureGates.pendingTechnicalCriteria.length, 0);
    assert.equal(diagImpl.closureGates.canValidate, true);

    // Finish V1 run -> runFinished becomes true while mission remains implemented (NOT validated)
    store.append({ projectId: pid, sessionId: 'sess-m2', runId: 'run-m2', agentDefinitionId: 'guild.archmage', source: 'agent', eventType: 'run.finished', payload: { summary: 'Done' } });
    const diagRunDone = missions.diagnose(userCtx, m.missionId);
    assert.equal(diagRunDone.closureGates.runFinished, true);
    assert.equal(diagRunDone.closureGates.implemented, true);
    assert.equal(diagRunDone.closureGates.validated, false);

    // 2. Agent cannot validate or archive
    assert.throws(
      () => missions.validate(agentCtx, m.missionId, { expectedRevision: m.revision, reason: 'Agent self-approve' }, 'm04-agent-val'),
      err => err.code === 'POLICY_DENIED'
    );
    assert.throws(
      () => missions.transition(agentCtx, m.missionId, { expectedRevision: m.revision, targetState: 'archived', reason: 'Agent archive' }, 'm04-agent-arch'),
      err => err.code === 'POLICY_DENIED'
    );

    // 3. Stale planVersion / planHash approval rejected (409 REVISION_CONFLICT)
    assert.throws(
      () => missions.validate(userCtx, m.missionId, { expectedRevision: m.revision, expectedPlanVersion: 99, reason: 'Stale plan' }, 'm04-stale-ver'),
      err => err.code === 'REVISION_CONFLICT'
    );
    assert.throws(
      () => missions.validate(userCtx, m.missionId, { expectedRevision: m.revision, expectedPlanHash: '0'.repeat(64), reason: 'Stale hash' }, 'm04-stale-hash'),
      err => err.code === 'REVISION_CONFLICT'
    );

    // 4. Cannot pass technical criterion or missing criterion in grouped human acceptance
    assert.throws(
      () => missions.validate(userCtx, m.missionId, { expectedRevision: m.revision, acceptCriterionIds: ['c-tech'], reason: 'Try bypass tech' }, 'm04-tech-bypass'),
      err => err.code === 'POLICY_DENIED'
    );
    assert.throws(
      () => missions.validate(userCtx, m.missionId, { expectedRevision: m.revision, acceptCriterionIds: ['c-missing'], reason: 'Missing crit' }, 'm04-missing-crit'),
      err => err.code === 'NOT_FOUND'
    );

    assert.throws(()=>missions.validate(userCtx,m.missionId,{expectedRevision:m.revision,reason:'Missing human evidence'},'m04-missing-human'),e=>e.code==='INVALID_TRANSITION'&&/Pending human criteria/.test(e.message));
    changeBaseline();
    assert.equal(missions.diagnose(userCtx,m.missionId).closureGates.canValidate,false);
    assert.throws(()=>missions.validate(userCtx,m.missionId,{expectedRevision:m.revision,reason:'Stale baseline',acceptAllHumanCriteria:true},'m04-stale-baseline'),{code:'STALE_BASELINE'});
    restoreBaseline();
    const original=store.db.prepare('SELECT evidence_id,artifact_hash FROM evidence WHERE kind=\'criterion_check\'').get();
    store.db.prepare('UPDATE evidence SET artifact_hash=? WHERE evidence_id=?').run('f'.repeat(64),original.evidence_id);
    assert.throws(()=>missions.validate(userCtx,m.missionId,{expectedRevision:m.revision,reason:'Tampered receipt',acceptAllHumanCriteria:true},'m04-tampered-evidence'),{code:'INTEGRITY_FAILED'});
    store.db.prepare('UPDATE evidence SET artifact_hash=? WHERE evidence_id=?').run(original.artifact_hash,original.evidence_id);
    // 5. Grouped human criteria acceptance + validation + idempotent retry + restart persistence
    const validated = missions.validate(userCtx, m.missionId, {
      expectedRevision: m.revision,
      expectedPlanVersion: 1,
      expectedPlanHash: m.plan.hash,
      acceptAllHumanCriteria: true,
      reason: 'All human criteria homologated together',
      evidenceRefs: ['qa:m2-final']
    }, 'm04-val-grouped');
    assert.equal(validated.state, 'validated');
    assert.equal(validated.manualEvidence.length, 2);
    assert.equal(validated.humanHomologation.approved, true);
    assert.equal(validated.humanHomologation.planVersion, 1);
    assert.equal(validated.humanHomologation.groupedAcceptedCriteria.length, 2);
    assert.equal(validated.humanHomologation.closureEvidence.verified.length,3);

    // Idempotent retry returns exact same validated mission state
    const validatedRetry = missions.validate(userCtx, m.missionId, {
      expectedRevision: m.revision,
      expectedPlanVersion: 1,
      expectedPlanHash: m.plan.hash,
      acceptAllHumanCriteria: true,
      reason: 'All human criteria homologated together',
      evidenceRefs: ['qa:m2-final']
    }, 'm04-val-grouped');
    assert.equal(validatedRetry.revision, validated.revision);

    // Restart store & verify validated mission persists before official archive
    store.close();
    store = openStore(dbPath);
    missions = openMissions(store.db, {
      onEvent: e=>shareArchivedMission(store.db,()=>dir,e),
      baselineFor: () => ({ gitHead: 'a'.repeat(40), status: 'observed', commit: 'a'.repeat(40), dirtyDigest: 'b'.repeat(64) }),
      inspectFile: (_pid, p) => ({ path: p, sha256: fileHash })
    });

    const archived = missions.transition(userCtx, m.missionId, {
      expectedRevision: validated.revision,
      targetState: 'archived',
      reason: 'Official validated closure'
    }, 'm04-arch');
    assert.equal(archived.state, 'archived');
    assert.equal(archived.archive.closureKind, 'validated_archive');
    assert.equal(archived.archive.validated, true);
    assert.equal(readdirSync(join(dir,'docs/magicarchive/memoria')).length,1);

    // Replay/history preserved and post-archive mutations blocked
    const history = missions.strategyHistory(userCtx, m.missionId);
    assert.ok(history.items.some(e => e.eventType === 'mission.state_changed' && e.payload?.to === 'archived'));
    assert.throws(
      () => missions.recordManualEvidence(userCtx, m.missionId, { expectedRevision: archived.revision, planVersion: 1, taskId: 't1', criterionId: 'c-h1', outcome: 'passed', notes: 'Post-archive' }, 'm04-post-arch'),
      err => err.code === 'INVALID_TRANSITION'
    );
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('M0.4: local_user can archive unvalidated implemented/preparing mission without fabricating validation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m04-unval-'));
  const { store, missions } = makeMissionHarness(dir);
  const pid = 'project-m04unval01';
  const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

  try {
    let m = missions.create(userCtx, {
      objective: 'Superseded mission archive check',
      scope: { included: ['Assets'], excluded: [] }
    }, 'unval-create');
    m = missions.revise(agentCtx, m.missionId, {
      expectedRevision: m.revision,
      expectedVersion: 0,
      reason: 'Plan',
      plan: { tasks: [{ id: 't1', title: 'Task', weight: 1, dependsOn: [], criteria: [{ id: 'c1', description: 'Human', type: 'human' }] }] }
    }, 'unval-plan');

    // Local user archives directly from planned without validation
    const archived = missions.transition(userCtx, m.missionId, {
      expectedRevision: m.revision,
      targetState: 'archived',
      reason: 'Superseded by V6 mission'
    }, 'unval-arch');
    assert.equal(archived.state, 'archived');
    assert.equal(archived.archive.closureKind, 'unvalidated_archive');
    assert.equal(archived.archive.validated, false);
    assert.equal(existsSync(join(dir,'docs/magicarchive/memoria')),false);
    assert.equal(archived.humanHomologation, undefined);

    const diag = missions.diagnose(userCtx, m.missionId);
    assert.equal(diag.closureGates.validated, false);
    assert.equal(diag.closureGates.archived, true);
    assert.equal(diag.closureGates.nextAction, 'archived_read_only');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
