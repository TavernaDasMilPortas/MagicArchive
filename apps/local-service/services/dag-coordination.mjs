import { ensureV6SchemaGroup } from '../migration-v41.mjs';
import { randomUUID } from 'node:crypto';
import { digest, fail } from '../../../packages/domain/commands.mjs';
import { id } from '../../../packages/domain/index.mjs';
import { assertShape, assertRevision } from '../../../packages/domain/commands.mjs';
import { shortText } from '../../../packages/domain/missions.mjs';
import { replanDagOnFailure } from '../../../packages/project-kit/delegation/dag-replan.mjs';

export function ensureDagCoordinationTables(db) {
  ensureV6SchemaGroup(db, 'dag');
}

export function openDagCoordination(db, { now = () => new Date().toISOString() } = {}) {
  if (!db) throw new Error('SQLite db required for DAG coordination');
  ensureDagCoordinationTables(db);

  function effectiveStatus(row,receipt){
    if(['intent_recorded','compensation_unverified','recovery_required'].includes(row.status))return 'recovery_required';
    if(row.status==='compensated'&&(receipt?.status!=='compensated'||receipt?.compensationId!==row.compensation_id||receipt?.actionKind!==row.action_kind||receipt?.result?.ok!==true||digest(receipt.result)!==receipt.digest))return 'recovery_required';
    return row.status;
  }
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
      const receipt=JSON.parse(existing.receipt_json||'null');
      return {compensationId:existing.compensation_id,idempotentReplay:true,status:effectiveStatus(existing,receipt),receipt};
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
    let status = 'recovery_required';
    try {
      if (typeof compensateFn !== 'function') {
        status = 'not_executed';
        resultPayload = {ok:false, reason:'missing_compensation_handler'};
      } else {
        resultPayload = compensateFn({projectId:p,missionId:m,taskId:t});
        if (!resultPayload || typeof resultPayload !== 'object' || typeof resultPayload.then === 'function') {
          // A missing or asynchronous receipt is not proof of a completed
          // side effect. Production handlers must supply a synchronous receipt.
          status = 'recovery_required';
          resultPayload = {ok:false,reason:'missing_synchronous_receipt'};
        } else if (resultPayload.ok === true) {
          status = 'compensated';
        } else if (resultPayload.ok === false && resultPayload.effectNotApplied === true) {
          status = 'compensation_failed';
        }
      }
    } catch (err) {
      // A throw may happen after a side effect. Never infer non-execution.
      status = 'recovery_required';
      resultPayload = {ok:false,reason:'handler_effect_uncertain'};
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
      compensationReady:compensationReceipts.every(r=>r.status==='compensated'),
      executionAuthorized:false,
      compensationReceipts
    };
  }

  // Local human reconciliation of an actual cooperative reservation. No
  // arbitrary callback/path from the caller, no OS process termination, and
  // no claim that cancellation has reverted workspace edits.
  function releaseReservation(ctx,mid,input,{missions,delegations}){
    if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Compensation release requires local user',403);
    const p=id(ctx.projectId,'projectId'),m=id(mid,'missionId');
    assertShape(input,['delegationId','leaseId','fencingEpoch','expectedRevision','reason']);
    assertRevision(input.expectedRevision);
    const delegationId=id(input.delegationId,'delegationId'),leaseId=id(input.leaseId,'leaseId');
    if(!Number.isSafeInteger(input.fencingEpoch)||input.fencingEpoch<1)fail('INVALID_INPUT','Fencing epoch required');
    const reason=shortText(input.reason,500);
    const mission=missions.read(ctx,m);
    const row=db.prepare("SELECT body FROM delegations WHERE project_id=? AND delegation_id=? AND mission_id=?").get(p,delegationId,m);
    if(!row)fail('NOT_FOUND','Mission reservation not found',404);
    const d=JSON.parse(row.body);
    if(d.projectId!==p||d.missionId!==m||d.delegationId!==delegationId)fail('INTEGRITY_FAILED','Reservation binding changed',422);
    const key='release:'+digest({p,m,delegationId,leaseId,fencingEpoch:input.fencingEpoch,expectedRevision:input.expectedRevision,reason});
    const existing=db.prepare('SELECT 1 FROM mission_compensations WHERE project_id=? AND mission_id=? AND idempotency_key=?').get(p,m,key);
    if(!existing&&(d.leaseId!==leaseId||d.fencingEpoch!==input.fencingEpoch||d.revision!==input.expectedRevision||!['reserved','running_declared','waiting'].includes(d.state)))fail('REVISION_CONFLICT','Reservation changed; refresh before reconciliation',409);
    if(!existing&&(!mission.plan||d.planVersion!==mission.plan.version||['archived','validated'].includes(mission.state)))fail('REVISION_CONFLICT','Mission no longer has this live plan',409);
    return executeCompensation({projectId:p,missionId:m,taskId:d.taskId,planVersion:d.planVersion,idempotencyKey:key,actionKind:'release_lease',compensateFn:()=>{
      const released=delegations.releaseTask(p,delegationId,leaseId,{state:'cancelled',reason,fencingEpoch:input.fencingEpoch,expectedRevision:input.expectedRevision});
      return {ok:released.state==='cancelled'&&released.leaseExpiresAt===null,delegationId,taskId:released.taskId,state:released.state,revision:released.revision,cooperativeReservationReleased:true,workspaceReverted:false,hostCancelled:false};
    }});
  }
  function listCompensations(ctx,mid,{missions}){
    const p=id(ctx.projectId,'projectId'),m=id(mid,'missionId');missions.read(ctx,m);
    return db.prepare('SELECT compensation_id,task_id,plan_version,action_kind,status,receipt_json,created_at,updated_at FROM mission_compensations WHERE project_id=? AND mission_id=? ORDER BY created_at DESC LIMIT 200').all(p,m).map(row=>({
      compensationId:row.compensation_id,taskId:row.task_id,planVersion:row.plan_version,actionKind:row.action_kind,status:effectiveStatus(row,JSON.parse(row.receipt_json)),receipt:JSON.parse(row.receipt_json),createdAt:row.created_at,updatedAt:row.updated_at
    }));
  }
  return {
    executeCompensation,
    applyFailoverAndCompensate,
    releaseReservation,
    listCompensations
  };
}
