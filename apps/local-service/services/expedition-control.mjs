import {digest,fail} from '../../../packages/domain/commands.mjs';
import {corePolicyVersion,corePolicyDigest} from './policy.mjs';
const kinds=new Set(['expedition.resume','expedition.release','expedition.reject','expedition.preserve','expedition.replan','expedition.unity.editmode','expedition.unity.playmode','expedition.unity.compile','expedition.accept','expedition.human.pass','expedition.human.fail','expedition.validate','expedition.archive','expedition.reconcile','expedition.publish','expedition.unity.probe']);
export function openExpeditionControl(db,{expedition,missions,delegations,worktrees,dagCoordination,portalCapabilities=null,now=()=>Date.now()}){
 function preview(ctx,a){
  if(!kinds.has(a.operationKind))fail('INVALID_INPUT','Unknown expedition control operation');
  const reviewKinds=new Set(['expedition.accept','expedition.human.pass','expedition.human.fail','expedition.validate','expedition.archive']);
  const control=a.operationKind==='expedition.unity.probe'?(()=>{if(!portalCapabilities)fail('CAPABILITY_UNAVAILABLE','Unity discovery unavailable',503);const m=missions.read(ctx,a.targetId);if(['archived','validated'].includes(m.state))fail('INVALID_TRANSITION','Open mission required',422);const r=portalCapabilities.readiness(ctx);return {operation:a.operationKind,targetId:m.missionId,targetRevision:m.revision,missionId:m.missionId,planVersion:m.planVersion??1,capabilityRevision:r.revision,projectFingerprint:r.projectFingerprint};})():a.operationKind==='expedition.publish'?worktrees.previewExpeditionPublication(ctx,a.targetId):a.operationKind==='expedition.reconcile'?dagCoordination.previewRecovery(ctx,a.targetId):reviewKinds.has(a.operationKind)?{...missions.previewExpeditionDecision(ctx,a.targetId,a.operationKind,a.taskId??a.control?.taskId??null,a.criterionId??a.control?.criterionId??null),targetId:a.targetId,targetRevision:a.targetRevision,operation:a.operationKind}:a.operationKind.startsWith('expedition.unity.')?(()=>{const u=worktrees.unityPreview(ctx,a.targetId,a.operationKind.endsWith('compile')?'Compile':a.operationKind.endsWith('editmode')?'EditMode':'PlayMode');return {...u,targetRevision:u.revision,targetId:u.resourceId,operation:a.operationKind};})():expedition.controlPreview(ctx,a.operationKind,a.targetId,a.reason);
  if(control.targetRevision!==a.targetRevision||reviewKinds.has(a.operationKind)&&control.missionRevision!==a.targetRevision)fail('REVISION_CONFLICT','Control target changed',409);
  return control;
 }
 const key=intent=>'expcontrol:'+digest(intent.intentId);
 function effect(ctx,intent){
  if(intent.projectId!==ctx.projectId||intent.state!=='approved'||intent.receipt?.kind!=='canonical_expedition_control')return null;
  const v=intent.preview.control;
  if(v.operation==='expedition.reconcile')return dagCoordination.recoveryEffect(ctx,v.targetId,intent.intentId);
  if(v.operation.startsWith('expedition.unity.')&&v.operation!=='expedition.unity.probe'){
   const row=db.prepare('SELECT body,body_hash FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1').get(ctx.projectId,v.resourceId);
   if(!row)return {state:'approved_not_applied'};const b=JSON.parse(row.body);if(digest(b)!==row.body_hash)fail('INTEGRITY_FAILED','Unity worktree manifest altered',422);
   const requestHash=digest({resourceId:v.resourceId,expectedRevision:v.revision,expectedManifestHash:v.manifestHash,mode:v.mode,timeoutSeconds:v.timeoutSeconds,confirmTrustedCommittedCode:true});
   const result=(b.testHistory??[]).find(x=>x.requestHash===requestHash)?.result;
   if(result)return {state:result.uncertain?'recovery_required':result.status,resourceId:v.resourceId,report:result.report??null,reason:result.reason??null};
   return {state:b.testRequestHash===requestHash?(b.state==='testing'?(worktrees.isUnityTesting(ctx.projectId,v.resourceId)?'testing':'recovery_required'):b.state==='recovery_required'?'recovery_required':b.testResult?.status??b.state):'approved_not_applied',resourceId:v.resourceId};
  }
  const r=db.prepare('SELECT * FROM mission_compensations WHERE project_id=? AND mission_id=? AND idempotency_key=?').get(ctx.projectId,v.missionId,key(intent));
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
  if(a.operationKind==='expedition.reconcile')return dagCoordination.reconcileRecovery(ctx,{compensationId:control.targetId,recordHash:control.recordHash,intentId:intent.intentId,reason:a.reason});
  if(a.operationKind.startsWith('expedition.unity.')&&a.operationKind!=='expedition.unity.probe'){
   // The test service writes its durable testing intent before its first await.
   const job=worktrees.testUnity(ctx,{resourceId:control.resourceId,expectedRevision:control.revision,expectedManifestHash:control.manifestHash,mode:control.mode,timeoutSeconds:control.timeoutSeconds,confirmTrustedCommittedCode:true});
   // The durable intent precedes the child process; a restarted Core never retries it.
   // Return the observed testing state so the native confirmation window need not wait.
   let failure=null;const settled=job.catch(e=>{failure=e});
   const current=effect(ctx,intent);
   if(current?.state==='testing')return current;
   return settled.then(()=>{if(failure)throw failure;return effect(ctx,intent)});
  }
  dagCoordination.executeCompensation({projectId:ctx.projectId,missionId:control.missionId,taskId:control.taskId??'mission-control',planVersion:control.planVersion,idempotencyKey:key(intent),actionKind:a.operationKind,compensateFn:()=>{
   if(a.operationKind==='expedition.unity.probe'){
    const r=portalCapabilities.capture(ctx,{expectedRevision:control.capabilityRevision});
    return {ok:r.revision===control.capabilityRevision+1,capabilityRevision:r.revision,reportHash:r.report.reportHash,executionAuthorized:false};
   }
   if(a.operationKind==='expedition.publish'){
    const w=worktrees.publishExpeditionReview(ctx,control);
    return {ok:w.state==='created'&&w.publishedReviewRef===control.reviewRef,resourceId:w.resourceId,commit:w.commit,reviewRef:w.publishedReviewRef??null,sourceMerged:false};
   }
   if(a.operationKind==='expedition.accept'){
    const r=missions.acceptTask(ctx,control.missionId,{expectedRevision:control.missionRevision,expectedPlanVersion:control.planVersion,expectedPlanHash:control.planHash,taskId:control.taskId,reason:a.reason},key(intent));
    return {ok:!!r.receipt,missionId:control.missionId,taskId:control.taskId,receiptHash:r.receipt.receiptHash,revision:r.mission.revision};
   }
   if(['expedition.human.pass','expedition.human.fail'].includes(a.operationKind)){
    const r=missions.recordManualEvidence(ctx,control.missionId,{expectedRevision:control.missionRevision,planVersion:control.planVersion,taskId:control.taskId,criterionId:control.criterionId,outcome:control.outcome,notes:a.reason},key(intent));
    return {ok:r.recorded===true,evidenceId:r.evidenceId,missionId:control.missionId,revision:r.mission.revision};
   }
   if(a.operationKind==='expedition.validate'){
    const m=missions.validate(ctx,control.missionId,{expectedRevision:control.missionRevision,expectedPlanVersion:control.planVersion,expectedPlanHash:control.planHash,reason:a.reason},key(intent));
    return {ok:m.state==='validated',missionId:m.missionId,state:m.state,revision:m.revision,sourceMerged:false};
   }
   if(a.operationKind==='expedition.archive'){
    const m=missions.transition(ctx,control.missionId,{expectedRevision:control.missionRevision,targetState:'archived',reason:a.reason},key(intent));
    return {ok:m.state==='archived',missionId:m.missionId,state:m.state,revision:m.revision,closureKind:m.archive?.closureKind??null};
   }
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
