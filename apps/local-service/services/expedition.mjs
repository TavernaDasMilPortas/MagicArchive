import {available,capacity} from '../../../packages/project-kit/delegation/capacity.mjs';
import {CommandError,assertShape,assertRevision,assertKey,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,scopeAllows} from '../../../packages/domain/missions.mjs';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
import {expandCompoundAssetPaths} from '../../../packages/project-kit/delegation/index.mjs';
import {validateDagTopology} from '../../../packages/project-kit/delegation/dag-replan.mjs';
import {computeRiskLevel,requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
const active=new Set(['reserved','running_declared','waiting']);
const uncertain=new Set(['dispatch_intent','running','cancel_intent','recovery_required']);
const uncertainWorktree=new Set(['creating','writing_contribution','integrating','publishing','removing','testing','recovery_required']);
const fold=p=>String(p).toLowerCase();
const within=(p,r)=>fold(p)===fold(r)||fold(p).startsWith(fold(r)+'/');
const overlap=(a,b)=>within(a,b)||within(b,a);
const conflicts=(a,b)=>a.flatMap(expandCompoundAssetPaths).some(p=>b.flatMap(expandCompoundAssetPaths).some(q=>overlap(p,q)));
const same=(a,b)=>digest(a)===digest(b);
const isProtected=p=>/(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|secret|token|password)[^/]*)(?:\/|$)/i.test(p)||/(?:^|\/)(?:\.git|\.agents|\.agent|\.gemini|\.mcp|node_modules|Library|Temp|Logs|obj|\.github)(?:\/|$)|(?:^|\/)(?:AGENTS\.md|GEMINI\.md|mcp_config\.json|\.gitmodules|\.gitattributes)$/i.test(p);
export function openExpedition(db,{missions,delegations,policyApprovals,rootFor,catalogFor,temporaryMages,council,dagCoordination,dependencyBaseFor=null,dependencyRootFor=null,now=()=>Date.now()}){
 function actor(ctx,admin=false){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||admin&&ctx.kind!=='local_user')fail('POLICY_DENIED','Authenticated project authority required',403);
  return identifier(ctx.projectId);
 }
 function records(p,mid=null){
  const sql='SELECT * FROM delegations WHERE project_id=?'+(mid?' AND mission_id=?':'')+' ORDER BY updated_at,delegation_id LIMIT 1001';
  const rows=mid?db.prepare(sql).all(p,mid):db.prepare(sql).all(p);
  if(rows.length>1000)fail('CAPACITY_EXCEEDED','Review delegation history before further scheduling',409);
  return rows.map(r=>{const d=JSON.parse(r.body);if(d.projectId!==r.project_id||d.missionId!==r.mission_id||d.delegationId!==r.delegation_id||d.taskId!==r.task_id||d.specialistId!==r.specialist_id||d.state!==r.state||d.planVersion!==r.plan_version)fail('INTEGRITY_FAILED','Reservation record altered',422);return d;});
 }
 function runs(p,mid){
  const rows=db.prepare("SELECT dispatch_id,task_id,status,acceptance_receipt_json,completion_receipt_json FROM adapter_dispatches WHERE project_id=? AND mission_id=? AND execution_mode='native_cli_observed' ORDER BY updated_at,dispatch_id LIMIT 501").all(p,mid);
  if(rows.length>500)fail('CAPACITY_EXCEEDED','Review execution archive before scheduling',409);
  return rows.map(r=>{const a=JSON.parse(r.acceptance_receipt_json),receipt=JSON.parse(r.completion_receipt_json??'null');if(a.projectId!==p||a.dispatchId!==r.dispatch_id||digest(a.binding)!==a.bindingHash||receipt&&receipt.bindingHash!==a.bindingHash)fail('INTEGRITY_FAILED','Execution binding altered',422);return {dispatchId:r.dispatch_id,taskId:r.task_id,delegationId:a.binding.delegationId,planHash:a.binding.planHash,state:r.status,externalRunRef:r.status==='completed'&&receipt?.hostExecutionVerified===true?receipt.externalRunRef??null:null,hostObserved:r.status==='completed'&&receipt?.hostExecutionVerified===true};});
 }
 function managed(p,mid){
  const rows=db.prepare("SELECT a.body,a.body_hash FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.missionId')=? ORDER BY a.resource_id LIMIT 101").all(p,mid);if(rows.length>100)fail('CAPACITY_EXCEEDED','Review worktree archive before scheduling',409);return rows.map(r=>{const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==p||b.missionId!==mid)fail('INTEGRITY_FAILED','Worktree manifest altered',422);return {resourceId:b.resourceId,taskId:b.taskId??null,delegationId:b.delegationId??null,planHash:b.planHash,state:b.state,commit:b.commit,manifestHash:r.body_hash,revision:b.revision,kind:b.contribution?'contribution':'managed_worktree',sourceMerged:false};});
 }
 function workContract(ctx,m,t){
  if(!t.work)return null;
  if(!t.work.readScope.length)fail('INVALID_INPUT','A read scope is required',422);
  const w=t.work,p=actor(ctx),archmage=w.specialistId==='guild.archmage';
  let entry;
  if(w.specialistId.startsWith('temp-')){const e=temporaryMages.read(ctx,w.specialistId);if(e.effectiveState!=='active'||e.missionId!==m.missionId)fail('POLICY_DENIED','Temporary mage not available for this mission',403);entry={id:e.temporaryId,paths:e.paths,role:e.role,state:'active'};}
  else entry=catalogFor(p).find(e=>e.id===w.specialistId||e.aliases?.includes(w.specialistId));
  if(!entry||(entry.state??'active')!=='active'||['retired','superseded','historical','quarantined','disabled'].includes(entry.lifecycleState)||entry.routingEligible===false)fail('POLICY_DENIED','Active canonical specialist required',403);
  const coordinator=entry.role==='coordinator'||entry.id==='guild.archmage'||entry.aliases?.includes('guild.archmage');
  if(w.mode==='direct'&&!coordinator||w.mode!=='direct'&&coordinator||!coordinator&&entry.definition?.artifactKind&&entry.definition.artifactKind!=='agent_definition')fail('POLICY_DENIED','Work mode and specialist artifact do not match',403);
  const r=rootFor(p),paths=[...w.readScope,...w.writeScope];
  for(const path of paths){
   if(isProtected(path))fail('POLICY_DENIED','Host controls, secrets and generated data excluded from task effects',403);
   resolveSafeProjectPath(r,path);
   for(const member of expandCompoundAssetPaths(path)){
    if(!scopeAllows(m.scope,member)||(m.scope.excluded??[]).some(e=>within(e,member)))fail('SCOPE_DENIED','Compound task asset outside mission scope',403);
    if(!coordinator&&!(entry.paths??entry.definition?.ownershipPaths??[]).some(e=>within(member,e)))fail('SCOPE_DENIED','Task path outside specialist ownership',403);
   }
  }
  if(w.mode==='contribution'&&computeRiskLevel({operationKind:'delegation.reserve',targetPaths:w.writeScope})==='R4')fail('POLICY_DENIED','R4 changes require separate independent review',403);
  return {specialistId:entry.id,mode:w.mode,readScope:w.readScope,writeScope:w.writeScope,definitionHash:digest(entry.definition??{id:entry.id,paths:entry.paths??[],role:entry.role}),archmage:coordinator||archmage};
 }
 function preflight(ctx,m){
  const invalid=[];
  for(const t of m.plan.tasks){
   try{
    const w=workContract(ctx,m,t);
    if(!w||!w.readScope.length||!t.criteria.length||!Array.isArray(t.dependsOn))invalid.push({taskId:t.id,reason:'INCOMPLETE_CONTRACT'});
   }catch(e){invalid.push({taskId:t.id,reason:e.code??'INVALID_WORK_CONTRACT'});}
  }
  if(invalid.length){
   const error=new CommandError('INVALID_WORK_CONTRACT','Revise o responsável, as pastas e os critérios de '+invalid.length+' tarefa(s) antes de iniciar.',422);
   throw Object.assign(error,{details:{invalid}});
  }
  return true;
 }
 function inspect(ctx,mid){
  const p=actor(ctx),r=missions.resume(ctx,mid),m=r.mission,plan=m.plan;
  if(!plan)return {missionId:mid,state:m.state,revision:m.revision,tasks:[],nextAction:'register_plan',executionAuthorized:false};
  const topology=validateDagTopology(plan.tasks),byId=new Map(plan.tasks.map(t=>[t.id,t])),lengths=new Map();
  for(const wave of [...topology.waves].reverse())for(const id of wave)lengths.set(id,1+Math.max(0,...plan.tasks.filter(t=>t.dependsOn.includes(id)).map(t=>lengths.get(t.id))));
  const ds=records(p,mid),all=records(p),rs=runs(p,mid),ws=managed(p,mid);
  const compensations=dagCoordination?.unsettled?.(p,mid)??[];
  const recoveryResources=[...rs.filter(x=>uncertain.has(x.state)),...ws.filter(x=>uncertainWorktree.has(x.state)),...compensations];
  const missionRecoveryRequired=recoveryResources.some(x=>!x.taskId||!byId.has(x.taskId)||(x.kind==='compensation'?x.planVersion!==plan.version:x.planHash!==plan.hash));
  const accepted=new Set(r.acceptedTaskIds),blocked=new Set(r.blockingTaskIds),authorityBlocked=new Set(r.authorityBlockedTaskIds??[]);
  const live=all.filter(d=>active.has(d.state)&&(!Number.isFinite(d.leaseExpiresAt)||d.leaseExpiresAt>now()));
  const policy=delegations.budget?.(p)??capacity();
  const tasks=topology.waves.flatMap((wave,i)=>wave.map(id=>{
   const t=byId.get(id),attempts=ds.filter(d=>d.planVersion===plan.version&&d.taskId===id),latest=attempts.at(-1);
   const taskRuns=rs.filter(x=>x.taskId===id&&x.planHash===plan.hash),taskWorktrees=ws.filter(x=>x.taskId===id&&x.planHash===plan.hash);
   const attemptsUsed=attempts.length;
   let work=null,contractError=null;
   try{work=workContract(ctx,m,t)}catch(e){contractError=e.code??'INVALID_WORK_CONTRACT'}
   const unmet=t.dependsOn.filter(d=>!accepted.has(d));
   let dependencyBase=null,dependencyError=null;
   if(!unmet.length&&dependencyBaseFor&&work)try{dependencyBase=dependencyBaseFor(p,m,t.id,[...accepted]);}catch(e){dependencyError=e.code??'DEPENDENCY_INTEGRATION_REQUIRED';}
   const unknown=missionRecoveryRequired||compensations.some(x=>x.taskId===id)||taskRuns.some(x=>uncertain.has(x.state))||taskWorktrees.some(x=>uncertainWorktree.has(x.state));
   const own=live.filter(d=>d.missionId===mid&&d.taskId===id);
   const scopeConflict=work&&live.some(d=>d.taskId!==id||d.missionId!==mid ? conflicts(work.writeScope,[...(d.readScope??[]),...(d.writeScope??[])])||conflicts(work.readScope,d.writeScope??[]):false);
   const review=latest?.state==='review';
   const state=unknown||own.some(d=>d.planVersion!==plan.version||!Number.isFinite(d.leaseExpiresAt))?'recovery_required':accepted.has(id)?'accepted':plan.carryForward?.some(x=>x.taskId===id)?'carry_review_required':r.baselineChanged?'stale_baseline':blocked.has(id)?'awaiting_decision':authorityBlocked.has(id)?'awaiting_creator_authority':own.length?'reserved':review?'review_pending':attemptsUsed>=3?'replan_required':unmet.length?'awaiting_predecessors':dependencyError?'awaiting_dependency_integration':contractError?'contract_blocked':!work?'needs_work_contract':m.state!=='executing'?'mission_not_executing':scopeConflict?'scope_conflict':!available(policy,live,!!work?.writeScope.length)?'awaiting_slot':'ready';
   return {taskId:id,title:t.title,weight:t.weight,dependsOn:t.dependsOn,wave:i,criticalDepth:lengths.get(id),state,unmetPredecessors:unmet,work,contractError,dependencyBase,dependencyError,attemptsUsed,correctionCount:Math.min(2,attemptsUsed),latestDelegationId:latest?.delegationId??null,latestDelegationState:latest?.state??null,latestDelegationRevision:latest?.revision??null,declaredInvocation:latest?.invocation??null,activeDelegationIds:own.map(d=>d.delegationId),runs:taskRuns,worktrees:taskWorktrees};
  }));
  const ready=tasks.filter(t=>t.state==='ready').sort((a,b)=>b.criticalDepth-a.criticalDepth||b.weight-a.weight||a.taskId.localeCompare(b.taskId));
  // A ready task can be eligible alone but conflict with another ready task.
  // This is a suggestion only. Every actual reservation rechecks the current graph.
  const group=[],scheduled=[...live];
  for(const item of ready){
   const w=item.work;
   if(!available(policy,scheduled,!!w.writeScope.length))continue;
   if(scheduled.some(d=>d.specialistId===w.specialistId||
     conflicts(w.writeScope,[...(d.readScope??[]),...(d.writeScope??[])])||
     conflicts(w.readScope,d.writeScope??[])))continue;
   scheduled.push(w);group.push(item.taskId);
  }
  const out={suggestedTaskIds:group,missionId:mid,projectId:p,state:m.state,revision:m.revision,planHash:plan.hash,planVersion:plan.version,baselineHash:digest(r.liveBaseline),waves:topology.waves,tasks,recoveryResources,missionRecoveryRequired,readyTaskIds:ready.map(t=>t.taskId),acceptedWeight:tasks.filter(t=>t.state==='accepted').reduce((sum,t)=>sum+t.weight,0),capacity:{activeReservations:live.length,maxReservations:policy.workers,policy,hostParallelism:policy.observedPeak>1?'observed_cli_overlap':'not_verified',actualNativeConcurrency:rs.filter(x=>['running','cancel_intent'].includes(x.state)).length},nextAction:ready.length?'reserve_ready_task':tasks.some(t=>t.state==='recovery_required')?'reconcile_effect':tasks.some(t=>['replan_required','carry_review_required'].includes(t.state))?'replan_or_escalate':tasks.some(t=>t.state==='review_pending')?'review_task':tasks.every(t=>t.state==='accepted')?'mission_review':'await_current_gates',executionAuthorized:false,writeAuthorized:false};
  return {...out,snapshotHash:digest(out)};
 }
 function reserve(ctx,mid,input){
  const p=actor(ctx);assertShape(input,['expectedSnapshotHash','taskId','idempotencyKey']);assertKey(input.idempotencyKey);
  const taskId=identifier(input.taskId),did='exp-'+digest({p,mid,taskId,key:input.idempotencyKey}).slice(0,40);
  const old=records(p,mid).find(d=>d.delegationId===did);
  if(old){if(old.managedBinding?.requestHash!==digest(input))fail('IDEMPOTENCY_CONFLICT','Reservation key reused',409);return {reservation:old,replay:true,executionAuthorized:false,writeAuthorized:false};}
  const snap=inspect(ctx,mid);
  if(snap.snapshotHash!==input.expectedSnapshotHash)fail('REVISION_CONFLICT','Expedition snapshot changed',409);
  const item=snap.tasks.find(t=>t.taskId===taskId);
  if(!item||item.state!=='ready')fail('POLICY_DENIED','Task not ready: '+(item?.state??'unknown'),403);
  const m=missions.read(ctx,mid),t=m.plan.tasks.find(t=>t.id===taskId),w=item.work;
  const taskAuthority=policyApprovals.guardTaskAuthority(ctx,{missionId:mid,planVersion:m.planVersion,planHash:m.plan.hash,taskId});
  const policyReceipt={...requireCoreAction(ctx,{operationKind:'delegation.reserve',missionId:mid,planVersion:m.planVersion,targetHash:m.plan.hash,targetPaths:[]}),taskAuthority};
  const managedBinding={kind:'expedition_task_contract',planHash:m.plan.hash,contractHash:digest(w),requestHash:digest(input),mode:w.mode,definitionHash:w.definitionHash,dependencyBase:item.dependencyBase??null,computedWriteRisk:computeRiskLevel({operationKind:'delegation.reserve',targetPaths:w.writeScope}),sourceWriteAuthorized:false};
  const reservation=delegations.reserveTask(rootFor(p),{projectId:p,missionId:mid,planVersion:m.planVersion,taskId,delegationId:did,specialistId:w.specialistId,goal:t.title,paths:[...new Set([...w.readScope,...w.writeScope])],readScope:w.readScope,writeScope:w.writeScope,acceptance:JSON.stringify(t.criteria),correctionCount:item.correctionCount,depth:1},{managedBinding,policyReceipt,beforePersist:w.specialistId.startsWith('temp-')?d=>temporaryMages.bindReservation(ctx,d):undefined,now:now()});
  return {reservation,replay:false,executionAuthorized:false,writeAuthorized:false,nextAction:w.mode==='contribution'?'propose_reviewed_contribution':w.mode==='direct'?'coordinate_directly':'request_native_or_cooperative_handoff'};
 }
 function guardManaged(ctx,mid,delegationId,{contributionOnly=false}={}){
  const p=actor(ctx),r=missions.resume(ctx,mid),m=r.mission,d=records(p,mid).find(x=>x.delegationId===delegationId);
  if(!d||!m.plan||m.state!=='executing'||r.baselineChanged||d.planVersion!==m.planVersion||d.managedBinding?.planHash!==m.plan.hash||!active.has(d.state)||!Number.isFinite(d.leaseExpiresAt)||d.leaseExpiresAt<=now())fail('REVISION_CONFLICT','Current managed reservation and baseline required',409);
  if(dagCoordination?.unsettled?.(p,mid).some(x=>!x.taskId||x.taskId===d.taskId))fail('RECOVERY_REQUIRED','Interrupted compensation blocks reservation effects',409);
  const t=m.plan.tasks.find(x=>x.id===d.taskId);
  if(!t||r.acceptedTaskIds.includes(t.id)||r.blockingTaskIds.includes(t.id)||(r.authorityBlockedTaskIds??[]).includes(t.id)||t.dependsOn.some(x=>!r.acceptedTaskIds.includes(x)))fail('POLICY_DENIED','Task or predecessor blocked',403);
  const w=workContract(ctx,m,t);
  if(!w||contributionOnly&&w.mode!=='contribution'||digest(w)!==d.managedBinding.contractHash||!same(w.writeScope,d.canonicalWriteScope)||!same(w.readScope,d.canonicalReadScope))fail('REVISION_CONFLICT','Task ownership or contract changed',409);
  const otherLive=records(p).filter(x=>x.delegationId!==d.delegationId&&active.has(x.state)&&(!Number.isFinite(x.leaseExpiresAt)||x.leaseExpiresAt>now()));
  if(otherLive.some(x=>conflicts(w.writeScope,[...(x.canonicalReadScope??x.readScope??[]),...(x.canonicalWriteScope??x.writeScope??[])])||conflicts(w.readScope,x.canonicalWriteScope??x.writeScope??[])))fail('SCOPE_DENIED','Live task ownership conflict',403);
  if(d.policyReceipt?.policyDigest!==corePolicyDigest||d.policyReceipt?.policyVersion!==corePolicyVersion||d.policyReceipt?.targetHash!==m.plan.hash)fail('POLICY_DENIED','Reservation policy changed',403);
  policyApprovals.guardTaskAuthority(ctx,{missionId:mid,planVersion:m.planVersion,planHash:m.plan.hash,taskId:t.id},d.policyReceipt.taskAuthority??{});
  if(d.temporaryMage)temporaryMages.guardLiveReservation(ctx,d);
  const dependencyBase=dependencyBaseFor?dependencyBaseFor(p,m,t.id,r.acceptedTaskIds):null;
  // Retain the originally approved ancestor artifact even if a later equivalent integration exists.
  const pinned=d.managedBinding.dependencyBase??null;
  if(digest(dependencyBase?.required??[])!==digest(pinned?.required??[]))fail('STALE_BASELINE','Accepted dependency set changed',409);
  const dependencyRoot=pinned?dependencyRootFor(p,m,pinned).root:null;
  return {mission:m,task:t,work:w,reservation:d,dependencyRoot,binding:{dependencyBase:pinned,projectId:p,missionId:mid,planHash:m.plan.hash,planVersion:m.planVersion,taskId:t.id,delegationId:d.delegationId,leaseId:d.leaseId,fencingEpoch:d.fencingEpoch,revision:d.revision,leaseExpiresAt:d.leaseExpiresAt,definitionHash:w.definitionHash,contractHash:d.managedBinding.contractHash,baselineHash:digest(r.liveBaseline)}};
 }
 function guardContribution(ctx,mid,delegationId){return guardManaged(ctx,mid,delegationId,{contributionOnly:true});}
 function finishManagedAttempt(ctx,mid,delegationId,evidenceRef){
  const g=guardManaged(ctx,mid,delegationId),d=g.reservation;
  if(typeof evidenceRef!=='string'||!evidenceRef.trim()||evidenceRef.length>500)fail('INVALID_INPUT','Exact Core receipt reference required');
  return delegations.recordTaskResult(ctx.projectId,d.delegationId,{leaseId:d.leaseId,fencingEpoch:d.fencingEpoch,expectedRevision:d.revision,state:'review',evidenceRefs:[evidenceRef],summary:'Core observed output; independent review and acceptance still required'},{now:now()});
 }
 function controlPreview(ctx,operation,targetId,reason){
  const p=actor(ctx),id=identifier(targetId);
  if(operation==='expedition.resume'){
   const m=missions.read(ctx,id),s=inspect(ctx,id);
   if(!['suspended','blocked'].includes(m.state)||s.tasks.some(t=>t.state==='recovery_required')||managed(p,id).some(w=>['creating','writing_contribution','integrating','publishing','removing','recovery_required'].includes(w.state)))fail('RECOVERY_REQUIRED','Mission must be paused and uncertain effects reconciled',409);
   return {operation,targetId:id,targetRevision:m.revision,missionId:id,taskId:'mission-control',planVersion:m.planVersion??1,snapshotHash:s.snapshotHash,targetState:m.resumeState??(m.plan?'planned':'preparing')};
  }
  if(operation==='expedition.preserve'){
   const row=db.prepare('SELECT body,body_hash FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1').get(p,id);
   if(!row)fail('NOT_FOUND','Managed worktree not found',404);
   const b=JSON.parse(row.body);
   if(digest(b)!==row.body_hash||b.projectId!==p||b.resourceId!==id)fail('INTEGRITY_FAILED','Worktree manifest changed',422);
   if(!['creating','writing_contribution','integrating','publishing','removing','testing','recovery_required'].includes(b.state))fail('INVALID_TRANSITION','Interrupted worktree required',422);
   return {operation,targetId:id,targetRevision:b.revision,missionId:b.missionId,taskId:b.taskId??'mission-control',planVersion:b.planVersion,manifestHash:row.body_hash,decision:'preserve_for_inspection',workspaceReverted:false};
  }
  const d=records(p).find(x=>x.delegationId===id);
  if(!d||d.managedBinding?.kind!=='expedition_task_contract')fail('NOT_FOUND','Managed task reservation not found',404);
  const m=missions.read(ctx,d.missionId),s=inspect(ctx,d.missionId),task=s.tasks.find(t=>t.taskId===d.taskId);
  if(!m.plan||m.planVersion!==d.planVersion||m.plan.hash!==d.managedBinding.planHash||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Current mission plan required',409);
  const binding={operation,targetId:id,targetRevision:d.revision,missionId:d.missionId,taskId:d.taskId,planVersion:m.planVersion,planHash:m.plan.hash,missionRevision:m.revision,leaseId:d.leaseId,fencingEpoch:d.fencingEpoch,leaseExpiresAt:d.leaseExpiresAt,state:d.state,snapshotHash:s.snapshotHash};
  if(operation==='expedition.release'){
   if(!active.has(d.state)||d.leaseExpiresAt<=now()||task?.runs.some(r=>uncertain.has(r.state)))fail('RECOVERY_REQUIRED','Reconcile native execution before releasing live lease',409);
   return binding;
  }
  if(operation==='expedition.reject'){
   if(d.state!=='review'||task?.runs.some(r=>uncertain.has(r.state))||task?.worktrees.some(w=>['writing_contribution','recovery_required'].includes(w.state)))fail('INVALID_TRANSITION','Settled review attempt required',422);
   return binding;
  }
  if(operation==='expedition.replan'){
   if(!['review','planned','implemented','awaiting_creator'].includes(m.state)||!(['failed','expired','cancelled'].includes(d.state)||active.has(d.state)&&Number.isFinite(d.leaseExpiresAt)&&d.leaseExpiresAt<=now())||s.tasks.some(t=>t.state==='recovery_required'||t.activeDelegationIds.length))fail('RECOVERY_REQUIRED','Replanning requires settled mission and failed attempt',409);
   const prior=m.plan.tasks.find(t=>t.id===d.taskId);
   if(!prior?.work)fail('INVALID_INPUT','Explicit task work contract required');
   const alternatives=catalogFor(p).filter(e=>e.id!==d.specialistId&&(e.state??'active')==='active'&&e.routingEligible!==false&&e.definition?.artifactKind==='agent_definition').sort((a,b)=>a.id.localeCompare(b.id)).filter(e=>{try{return !!workContract(ctx,m,{...prior,work:{...prior.work,specialistId:e.id}})}catch{return false}});
   const replacement=alternatives[0]?.id??prior.work.specialistId;
   const title=(prior.title.slice(0,180)+' [replan: '+shortText(reason,500).slice(0,95)+']').slice(0,300);
   const tasks=m.plan.tasks.map(t=>t.id===prior.id?{...t,title,work:{...t.work,specialistId:replacement}}:t);
   return {...binding,replacementSpecialistId:replacement,alternatives:alternatives.slice(0,5).map(x=>x.id),plan:{tasks},reason:shortText(reason,500),priorEvidencePreserved:true,priorGrantsAutomaticallyReused:false};
  }
  fail('INVALID_INPUT','Unknown expedition control operation');
 }
 function checkpoint(ctx,mid,input,key){
  const p=actor(ctx);assertShape(input,['expectedSnapshotHash','action','reason'],['expectedSnapshotHash','action','reason']);assertKey(key);
  const reason=shortText(input.reason,500),snap=inspect(ctx,mid);
  if(snap.snapshotHash!==input.expectedSnapshotHash)fail('REVISION_CONFLICT','Expedition snapshot changed',409);
  const m=missions.read(ctx,mid);
  if(input.action==='pause')return missions.transition(ctx,mid,{expectedRevision:m.revision,targetState:'suspended',reason},key);
  if(input.action==='resume'){
   actor(ctx,true);
   if(snap.tasks.some(t=>t.state==='recovery_required'))fail('RECOVERY_REQUIRED','Reconcile uncertain external effects before resume',409);
   return missions.transition(ctx,mid,{expectedRevision:m.revision,targetState:m.resumeState??'executing',reason},key);
  }
  if(input.action==='review')return missions.transition(ctx,mid,{expectedRevision:m.revision,targetState:'review',reason},key);
  fail('INVALID_INPUT','Unknown expedition checkpoint action');
 }
 function release(ctx,mid,input){
  actor(ctx,true);
  return dagCoordination.releaseReservation(ctx,mid,input,{missions,delegations});
 }
 function escalation(ctx,mid,input){
  const p=actor(ctx);assertShape(input,['expectedSnapshotHash','taskId','reason','requestId']);
  const snap=inspect(ctx,mid),task=snap.tasks.find(t=>t.taskId===input.taskId);
  if(snap.snapshotHash!==input.expectedSnapshotHash||task?.state!=='replan_required')fail('REVISION_CONFLICT','Current exhausted task required',409);
  const id=identifier(input.requestId),old=db.prepare('SELECT 1 FROM council_requests WHERE project_id=? AND request_id=?').get(p,id);
  if(old){const q=council.readRequest(ctx,id);if(q.missionId!==mid||q.taskId!==task.taskId||q.planHash!==snap.planHash)fail('IDEMPOTENCY_CONFLICT','Council ID reused',409);return q;}
  return council.openRequest(ctx,{requestId:id,tier:'technical',missionId:mid,taskId:task.taskId,requesterId:'guild.archmage',question:shortText(input.reason,1200),blocking:true});
 }
 return {inspect,preflight,reserve,guardManaged,guardContribution,finishManagedAttempt,controlPreview,checkpoint,release,escalation};
}
