import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { validateDagTopology, replanDagOnFailure } from '../packages/project-kit/delegation/dag-replan.mjs';
import { openDagCoordination } from '../apps/local-service/services/dag-coordination.mjs';

test('M4.1 / O01-O08 / R-V6-04: validates DAG topology, rejects cycles/missing deps, executes specialist failover and idempotent compensation ledger', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m4-1-'));
  const store = openStore(join(dir, 'core.sqlite'));

  try {
    // 1. Valid topological waves + cycle/missing dep rejection
    const baseTasks = [
      { id: 'scan', title: 'Scan workspace', dependsOn: [], specialistId: 'mage_scout' },
      { id: 'build', title: 'Build core', dependsOn: ['scan'], specialistId: 'mage_forge' },
      { id: 'test', title: 'Run verification', dependsOn: ['build'], specialistId: 'mage_sentinel' }
    ];
    const topo = validateDagTopology(baseTasks);
    assert.deepEqual(topo.waves, [['scan'], ['build'], ['test']]);

    assert.throws(() => validateDagTopology([
      { id: 'a', dependsOn: ['b'] },
      { id: 'b', dependsOn: ['a'] }
    ]), /Cycle detected/i);

    assert.throws(() => validateDagTopology([
      { id: 'a', dependsOn: ['missing'] }
    ]), /Missing DAG dependency/i);

    // 2. Failover preserves completed tasks, blocks downstream, requires distinct specialist
    const coord = openDagCoordination(store.db);
    let releaseCount = 0;
    let fenceCount = 0;

    const failover = coord.applyFailoverAndCompensate({
      projectId: 'proj_m41',
      missionId: 'mis_m41',
      currentPlan: { version: 1, tasks: baseTasks },
      failedTaskId: 'build',
      failureReason: 'compiler_timeout',
      correctionCount: 1,
      completedTaskIds: ['scan'],
      backupSpecialistId: 'mage_archivist',
      compensateHandlers: {
        release_lease: () => {
          releaseCount += 1;
          return { ok:true,released: true };
        },
        fence_partial_artifacts: () => {
          fenceCount += 1;
          return { ok:true,fenced: true };
        }
      }
    });

    assert.equal(failover.compensationReady,true);
    assert.equal(failover.executionAuthorized,false);
    assert.equal(failover.action, 'failover_specialist');
    assert.equal(failover.nextVersion, 2);
    assert.deepEqual(failover.preservedValidatedTasks, ['scan']);
    assert.deepEqual(failover.blockedDownstreamTasks, ['test']);
    assert.equal(failover.nextPlan.tasks.find(t => t.id === 'build').specialistId, 'mage_archivist');
    assert.equal(releaseCount, 1);
    assert.equal(fenceCount, 1);

    // 3. Replaying same failover compensation does NOT double-execute compensation side effects
    const replay = coord.applyFailoverAndCompensate({
      projectId: 'proj_m41',
      missionId: 'mis_m41',
      currentPlan: { version: 1, tasks: baseTasks },
      failedTaskId: 'build',
      failureReason: 'compiler_timeout',
      correctionCount: 1,
      completedTaskIds: ['scan'],
      backupSpecialistId: 'mage_archivist',
      compensateHandlers: {
        release_lease: () => {
          releaseCount += 1;
          return { ok:true,released: true };
        },
        fence_partial_artifacts: () => {
          fenceCount += 1;
          return { ok:true,fenced: true };
        }
      }
    });
    assert.equal(releaseCount, 1);
    assert.equal(fenceCount, 1);
    assert.ok(replay.compensationReceipts.every(r => r.idempotentReplay === true));

    const key='recovery-fixture';
    const first=coord.executeCompensation({projectId:'proj_m41',missionId:'mis_m41',taskId:'build',planVersion:1,idempotencyKey:key,actionKind:'release_lease',compensateFn:()=>{
      assert.equal(store.db.prepare('SELECT status FROM mission_compensations WHERE idempotency_key=?').get(key).status,'intent_recorded');
      return {ok:true,released:true};
    }});
    assert.equal(first.status,'compensated');
    assert.throws(()=>coord.executeCompensation({projectId:'proj_m41',missionId:'mis_m41',taskId:'test',idempotencyKey:key,actionKind:'release_lease'}),e=>e.code==='REVISION_CONFLICT');
    store.db.prepare("UPDATE mission_compensations SET status='intent_recorded' WHERE idempotency_key=?").run(key);
    const interrupted=coord.executeCompensation({projectId:'proj_m41',missionId:'mis_m41',taskId:'build',planVersion:1,idempotencyKey:key,actionKind:'release_lease',compensateFn:()=>{throw Error('must not run')}});
    assert.equal(interrupted.status,'recovery_required');
    assert.equal(interrupted.idempotentReplay,true);

    const args={projectId:'proj_m41',missionId:'mis_m41',taskId:'build',planVersion:1,actionKind:'release_lease'};
    const ambiguous=coord.executeCompensation({...args,idempotencyKey:'ambiguous',compensateFn:()=>({released:true})});
    assert.equal(ambiguous.status,'recovery_required');
    const thrown=coord.executeCompensation({...args,idempotencyKey:'throw',compensateFn:()=>{throw Error('uncertain effect')}});
    assert.equal(thrown.status,'recovery_required');
    assert.equal(coord.executeCompensation({...args,idempotencyKey:'throw',compensateFn:()=>{assert.fail('unsafe repeat')}}).status,'recovery_required');

    // 4. Max 2 correction rounds escalates to council unless structural replacementTasks provided
    const escalate = replanDagOnFailure({
      currentPlan: { version: 2, tasks: baseTasks },
      failedTaskId: 'build',
      failureReason: 'repeated_failure',
      correctionCount: 2,
      completedTaskIds: ['scan']
    });
    assert.equal(escalate.action, 'escalate_council');
    assert.equal(escalate.reason, 'max_correction_rounds_reached');
    assert.equal(escalate.nextPlan, null);

    // 5. Structural DAG replacement splits failed task cleanly without touching completed scan
    const structural = replanDagOnFailure({
      currentPlan: { version: 2, tasks: baseTasks },
      failedTaskId: 'build',
      failureReason: 'split_monolith',
      correctionCount: 2,
      completedTaskIds: ['scan'],
      replacementTasks: [
        { id: 'build_part1', title: 'Build part 1', dependsOn: ['scan'], specialistId: 'mage_a' },
        { id: 'build', title: 'Build part 2', dependsOn: ['build_part1'], specialistId: 'mage_b' }
      ]
    });
    assert.equal(structural.action, 'replan_dag');
    assert.deepEqual(structural.nextPlan.waves, [['scan'], ['build_part1'], ['build'], ['test']]);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
