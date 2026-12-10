import {digest,fail} from '../../../packages/domain/commands.mjs';
import {corePolicyVersion,corePolicyDigest} from './policy.mjs';
const kinds=new Set(['expedition.resume','expedition.release','expedition.reject','expedition.preserve','expedition.replan']);
export function openExpeditionControl(db,{expedition,missions,delegations,worktrees,dagCoordination,now=()=>Date.now()}){
 function preview(ctx,a){
  if(!kinds.has(a.operationKind))fail('INVALID_INPUT','Unknown expedition control operation');
  const control=expedition.controlPreview(ctx,a.operationKind,a.targetId,a.reason);
  if(control.targetRevision!==a.targetRevision)fail('REVISION_CONFLICT','Control target changed',409);
  return control;
 }
 const key=intent=>'expcontrol:'+digest(intent.intentId);
 function effect(ctx,intent){
  if(intent.projectId!==ctx.projectId||intent.state!=='approved'||intent.receipt?.kind!=='canonical_expedition_control')return null;
  const v=intent.preview.control,r=db.prepare('SELECT * FROM mission_compensations WHERE project_id=? AND mission_id=? AND idempotency_key=?').get(ctx.projectId,v.missionId,key(intent));
  if(!r)return {state:'approved_not_applied'};
  const receipt=JSON.parse(r.receipt_json??'null');
  if(r.status==='compensated'&&(receipt?.status!=='compensated'||receipt.compensationId!==r.compensation_id||digest(receipt.result)!==receipt.digest))fail('INTEGRITY_FAILED','Control effect receipt altered',422);
  return {state:r.status==='compensated'?'completed':r.status==='intent_recorded'?'recovery_required':r.status,compensationId:r.compensation_id,result:r.status==='compensated'?receipt.result:null};
 }
 function apply(ctx,intent){
  if(ctx.kind!=='local_user'||ctx.principalId!=='local-user'||intent.projectId!==ctx.projectId||intent.state!=='approved'||intent.receipt?.kind!=='canonical_expedition_control')fail('POLICY_DENIED','Approved local expedition control required',403);
  const previous=effect(ctx,intent);if(previous?.state!=='approved_not_applied')return previous;
  const a=intent.preview,control=preview(ctx,a);
  if(now()>=intent.expiresAt||a.policyVersion!==corePolicyVersion||a.policyDigest!==corePolicyDigest||digest(control)!==digest(a.control))fail('REVISION_CONFLICT','Control authorization expired or changed',409);
  dagCoordination.executeCompensation({projectId:ctx.projectId,missionId:control.missionId,taskId:control.taskId,planVersion:control.planVersion,idempotencyKey:key(intent),actionKind:a.operationKind,compensateFn:()=>{
   if(a.operationKind==='expedition.resume'){
    const m=expedition.checkpoint(ctx,control.missionId,{expectedSnapshotHash:control.snapshotHash,action:'resume',reason:a.reason},key(intent));
    return {ok:m.state===control.targetState,missionId:m.missionId,state:m.state,revision:m.revision};
   }
   if(a.operationKind==='expedition.release'){
    const r=expedition.release(ctx,control.missionId,{delegationId:control.targetId,leaseId:control.leaseId,fencingEpoch:control.fencingEpoch,expectedRevision:control.targetRevision,reason:a.reason});
    return {ok:r.status==='compensated',compensationId:r.compensationId,workspaceReverted:false};
   }
   if(a.operationKind==='expedition.reject'){
    const d=delegations.rejectReviewedTask(ctx.projectId,control.targetId,{expectedRevision:control.targetRevision,reason:a.reason});
    return {ok:d.state==='failed',delegationId:d.delegationId,state:d.state,revision:d.revision,workspaceReverted:false};
   }
   if(a.operationKind==='expedition.preserve'){
    const w=worktrees.recoverInterruptedWorktree(ctx,{resourceId:control.targetId,expectedRevision:control.targetRevision,expectedManifestHash:control.manifestHash,decision:'preserve_for_inspection',reason:a.reason});
    return {ok:w.state==='recovery_preserved',resourceId:w.resourceId,state:w.state,revision:w.revision,workspaceReverted:false};
   }
   if(a.operationKind==='expedition.replan'){
    const m=missions.revise(ctx,control.missionId,{expectedRevision:control.missionRevision,expectedVersion:control.planVersion,plan:control.plan,reason:a.reason,failedDelegationId:control.targetId},key(intent));
    return {ok:m.planVersion===control.planVersion+1,missionId:m.missionId,planVersion:m.planVersion,planHash:m.plan.hash,revision:m.revision,state:m.state};
   }
   return {ok:false,effectNotApplied:true};
  }});
  return effect(ctx,intent);
 }
 return {preview,apply,effect};
}
