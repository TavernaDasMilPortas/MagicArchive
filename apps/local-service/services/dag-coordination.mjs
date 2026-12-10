import { ensureV6SchemaGroup } from '../migration-v41.mjs';
import { randomUUID } from 'node:crypto';
import { digest, fail } from '../../../packages/domain/commands.mjs';
import { id } from '../../../packages/domain/index.mjs';
import { replanDagOnFailure } from '../../../packages/project-kit/delegation/dag-replan.mjs';

export function ensureDagCoordinationTables(db) {
  ensureV6SchemaGroup(db, 'dag');
}

export function openDagCoordination(db, { now = () => new Date().toISOString() } = {}) {
  if (!db) throw new Error('SQLite db required for DAG coordination');
  ensureDagCoordinationTables(db);

  function executeCompensation({
    projectId,
    missionId,
    taskId,
    planVersion = 1,
    idempotencyKey,
    actionKind,
    compensateFn
  }) {
    const p = id(projectId, 'projectId');
    const m = id(missionId, 'missionId');
    const t = id(taskId, 'taskId');
    if (!Number.isInteger(planVersion) || planVersion < 1) fail('INVALID_INPUT', 'Invalid planVersion');
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) fail('INVALID_INPUT', 'idempotencyKey required');
    if (typeof actionKind !== 'string' || !actionKind.trim()) fail('INVALID_INPUT', 'actionKind required');

    const existing = db.prepare(
      'SELECT * FROM mission_compensations WHERE project_id=? AND mission_id=? AND idempotency_key=?'
    ).get(p, m, idempotencyKey);
    if (existing) {
      if(existing.task_id!==t||existing.plan_version!==planVersion||existing.action_kind!==actionKind)fail('REVISION_CONFLICT','Compensation key already binds a different action',409);
      return {compensationId:existing.compensation_id,idempotentReplay:true,status:existing.status==='intent_recorded'?'recovery_required':existing.status,receipt:JSON.parse(existing.receipt_json||'null')};
    }
    const compensationId = `cmp-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const at = now();
    // Durable intent precedes the effect. Interrupted effects require
    // reconciliation instead of an automatic second invocation.
    const intent={compensationId,actionKind,projectId:p,missionId:m,taskId:t,planVersion,status:'intent_recorded',at};
    db.prepare(`INSERT INTO mission_compensations(
      project_id, compensation_id, mission_id, task_id, plan_version,
      idempotency_key, action_kind, status, receipt_json, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(p,compensationId,m,t,planVersion,idempotencyKey,actionKind,'intent_recorded',JSON.stringify(intent),at,at);
    let resultPayload;
    let status = 'compensated';
    try {
      if (typeof compensateFn !== 'function') {
        status = 'not_executed';
        resultPayload = {ok:false, reason:'missing_compensation_handler'};
      } else {
        resultPayload = compensateFn({projectId:p,missionId:m,taskId:t});
        if (!resultPayload || typeof resultPayload !== 'object' || typeof resultPayload.then === 'function') {
          // A missing or asynchronous receipt is not proof of a completed
          // side effect. Production handlers must supply a synchronous receipt.
          status = 'compensation_unverified';
          resultPayload = {ok:false,reason:'missing_synchronous_receipt'};
        } else if (resultPayload.ok === false) {
          status = 'compensation_failed';
        }
      }
    } catch (err) {
      status = 'compensation_failed';
      resultPayload = {ok:false,error:err instanceof Error?err.message:String(err)};
    }

    const receipt = {
      compensationId,
      actionKind,
      status,
      digest: digest(resultPayload ?? {}),
      result: resultPayload ?? {},
      at
    };

    const updated=db.prepare("UPDATE mission_compensations SET status=?,receipt_json=?,updated_at=? WHERE compensation_id=? AND project_id=? AND status='intent_recorded'").run(status,JSON.stringify(receipt),now(),compensationId,p);
    if(updated.changes!==1)fail('REVISION_CONFLICT','Compensation intent changed; reconcile before retry',409);

    return {
      compensationId,
      idempotentReplay: false,
      status,
      receipt
    };
  }

  function applyFailoverAndCompensate({
    projectId,
    missionId,
    currentPlan,
    failedTaskId,
    failureReason,
    correctionCount = 0,
    completedTaskIds = [],
    backupSpecialistId = null,
    replacementTasks = null,
    compensateHandlers = {}
  }) {
    const p = id(projectId, 'projectId');
    const m = id(missionId, 'missionId');

    const replan = replanDagOnFailure({
      currentPlan,
      failedTaskId,
      failureReason,
      correctionCount,
      completedTaskIds,
      backupSpecialistId,
      replacementTasks
    });

    const compensationReceipts = replan.compensationActions.map(act =>
      executeCompensation({
        projectId: p,
        missionId: m,
        taskId: act.targetTaskId || failedTaskId,
        planVersion: currentPlan.version ?? 1,
        idempotencyKey: `${m}:${currentPlan.version ?? 1}:${failedTaskId}:${act.kind}:${act.targetTaskId || failedTaskId}`,
        actionKind: act.kind,
        compensateFn: compensateHandlers[act.kind]
      })
    );

    return {
      ...replan,
      compensationReceipts
    };
  }

  return {
    executeCompensation,
    applyFailoverAndCompensate
  };
}
