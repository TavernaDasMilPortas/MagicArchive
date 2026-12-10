import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { openLearning } from '../apps/local-service/services/learning.mjs';
import { openDagCoordination } from '../apps/local-service/services/dag-coordination.mjs';
import { openContinuousImprovement } from '../apps/local-service/services/continuous-improvement.mjs';
import { applyIncrementalEvolution } from '../packages/project-kit/foundation/incremental-evolution.mjs';

test('M6.2 / E01-E12 / B01-B12 / R-V6-03: collects operational compensation/learning signals and proposes Foundation evolution without auto-applying', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m6-2-'));
  const root = join(dir, 'unity-proj');
  mkdirSync(join(root, 'Assets', 'Game', 'Combat'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
  writeFileSync(join(root, 'Assets', 'Game', 'Combat', 'SwordAttack.cs'), 'public class SwordAttack {}\n');
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({ schemaVersion: 1, agents: [] }));

  const store = openStore(join(dir, 'core.sqlite'));
  try {
    const projectId = 'proj_m62';
    const user = { kind: 'local_user', principalId: 'local-user', projectId };
    const agent = { kind: 'project_agent', principalId: `agent:${projectId}`, projectId };

    // Record real operational DAG failover compensation
    const dagCoord = openDagCoordination(store.db);
    const comp = dagCoord.executeCompensation({
      projectId,
      missionId: 'mis_m62',
      taskId: 'combat_task',
      planVersion: 1,
      idempotencyKey: 'k-comp-1',
      actionKind: 'release_lease',
      compensateFn: () => ({ok:true,released:true})
    });
    const missing=dagCoord.executeCompensation({
      projectId,missionId:'mis_m62',taskId:'combat_task',planVersion:1,
      idempotencyKey:'missing-handler',actionKind:'release_lease'
    });
    assert.equal(missing.status,'not_executed');
    const ambiguous=dagCoord.executeCompensation({projectId,missionId:'mis_m62',taskId:'combat_task',planVersion:1,idempotencyKey:'ambiguous-handler',actionKind:'release_lease',compensateFn:()=>({released:true})});
    assert.equal(ambiguous.status,'recovery_required');
    assert.equal(missing.receipt.result.ok,false);

    const learning = openLearning(store.db);
    const svc = openContinuousImprovement(store.db, {
      learning,
      rootFor: () => root
    });

    // 1. Signals come strictly from observed operational tables/receipts
    const signals = svc.collectSignals(agent);
    assert.equal(signals.autoApplied, false);
    assert.equal(signals.requiresHumanApproval, true);
    assert.equal(signals.compensationSignals.length, 1);
    assert.equal(signals.compensationSignals[0].evidenceRefs[0], comp.compensationId);
    assert.equal(signals.unverifiedCompensations,2);
    assert.throws(()=>svc.proposeFoundationFromSignals(agent,{targetPaths:['Assets/Game/Combat'],evidenceRefs:[ambiguous.compensationId],reason:'Ambiguous effect'}),{code:'INSUFFICIENT_EVIDENCE'});
    assert.throws(()=>svc.proposeFoundationFromSignals(agent,{targetPaths:['Assets/Game/Combat'],evidenceRefs:[missing.compensationId],reason:'Unverified receipt'}),{code:'INSUFFICIENT_EVIDENCE'});
    assert.throws(()=>svc.proposeFoundationFromSignals(agent,{targetPaths:['Assets/Game/Combat'],evidenceRefs:['invented-receipt'],reason:'Unknown receipt'}),{code:'INSUFFICIENT_EVIDENCE'});
    const other=svc.collectSignals({kind:'project_agent',projectId:'other',principalId:'agent:other'});
    assert.equal(other.totalSignals,0);

    // 2. Empty evidenceRefs rejected
    assert.throws(() => svc.proposeFoundationFromSignals(agent, {
      targetPaths: ['Assets/Game/Combat'],
      evidenceRefs: [],
      reason: 'Missing proof'
    }), { code: 'INVALID_INPUT' });

    // 3. Valid operational evidenceRefs produce a 'proposed' incremental Foundation evolution (autoApplied: false)
    const prop = svc.proposeFoundationFromSignals(agent, {
      targetPaths: ['Assets/Game/Combat'],
      evidenceRefs: signals.compensationSignals[0].evidenceRefs,
      reason: 'Recurring failover compensation on combat subsystem'
    });
    assert.equal(prop.state, 'proposed');
    assert.equal(prop.autoApplied, false);
    assert.equal(prop.requiresHumanApproval, true);
    assert.ok(prop.evolutionId);
    assert.ok(prop.proposalHash);

    // 4. Non-local-user agent cannot apply the Foundation evolution proposal
    assert.throws(() => applyIncrementalEvolution(store.db, dir, projectId, root, {
      evolutionId: prop.evolutionId,
      expectedHash: prop.proposalHash,
      actor: 'agent'
    }), { code: 'POLICY_DENIED' });

    // Exact CAS is mandatory, including for the local user.
    for(const expectedHash of [undefined,null,'a'.repeat(63),'x'.repeat(64)]){
      assert.throws(()=>applyIncrementalEvolution(store.db,dir,projectId,root,{
        evolutionId:prop.evolutionId,expectedHash,actor:'local-user'
      }),{code:'INVALID_INPUT'});
    }
    assert.throws(()=>applyIncrementalEvolution(store.db,dir,projectId,root,{
      evolutionId:prop.evolutionId,expectedHash:'f'.repeat(64),actor:'local-user'
    }),{code:'REVISION_CONFLICT'});

    // A stored body cannot authorize writes just because the column hash
    // still matches the creator's reviewed hash.
    const getRow=()=>store.db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? AND evolution_id=?').get(projectId,prop.evolutionId);
    const original=getRow();
    const body=JSON.parse(original.body);
    store.db.prepare('UPDATE foundation_incremental_proposals SET body=? WHERE project_id=? AND evolution_id=?')
      .run(JSON.stringify({...body,reason:'Tampered proposal'}),projectId,prop.evolutionId);
    assert.throws(()=>applyIncrementalEvolution(store.db,dir,projectId,root,{
      evolutionId:prop.evolutionId,expectedHash:prop.proposalHash,actor:'local-user'
    }),{code:'INTEGRITY_FAILED'});
    assert.equal(getRow().state,'proposed');
    store.db.prepare('UPDATE foundation_incremental_proposals SET body=? WHERE project_id=? AND evolution_id=?')
      .run(original.body,projectId,prop.evolutionId);

    // 5. Local user CAN apply with expectedHash CAS
    const applied = applyIncrementalEvolution(store.db, dir, projectId, root, {
      evolutionId: prop.evolutionId,
      expectedHash: prop.proposalHash,
      actor: 'local-user'
    });
    assert.equal(applied.state, 'applied');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
