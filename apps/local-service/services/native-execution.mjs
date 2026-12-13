import {workspaceInspection} from './workspace-inspection.mjs';
// Explicitly approved, isolated read-only Antigravity CLI execution.
// Native App subagent execution, workspace writes and parallel scheduling are
// separate capabilities; no project token or hook can manufacture this receipt.
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,realpathSync,rmSync,lstatSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {digest,fail} from '../../../packages/domain/commands.mjs';
import {buildAgentDefinition,currentLocalAgentDefinition} from '../../../packages/domain/mages.mjs';
import {identifier,scopeAllows} from '../../../packages/domain/missions.mjs';
import {corePolicyDigest,corePolicyVersion,requireCoreAction} from './policy.mjs';
import {resolveSafeProjectPath,writeAtomicSafe,ensureSafeDirectory} from '../../../packages/project-kit/safe-path.mjs';
import {previewAgentMaterialization} from '../../../packages/adapter-antigravity/agent-materializer.mjs';
import {findAgyExecutable,invokeDocumentedAgy} from '../../../packages/adapter-antigravity/cli-transport.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const checkedModel=v=>{
 if(v!==null&&(typeof v!=='object'||Array.isArray(v)))fail('INVALID_INPUT','Invalid model selection');
 const modelId=v?.modelId??null,effort=v?.effort??null;
 if(modelId!==null&&(typeof modelId!=='string'||! /^[a-zA-Z0-9._-]{1,100}$/.test(modelId))||effort!==null&&!['low','medium','high','xhigh','max'].includes(effort))fail('INVALID_INPUT','Invalid model or effort');
 return {modelId,effort};
};
const liveStates=['reserved','running_declared','waiting'];
const inside=(root,path)=>{const r=relative(root,path);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+(process.platform==='win32'?'\\':'/')))};
export function openNativeExecution(db,{missions,policyApprovals,rootFor,catalogFor,inspection,dataDir,temporaryMages=null,guardManaged=null,onManagedCompleted=null,councilFor=null,reviewEvidenceFor=null,onReviewCompleted=null,parallelWorkersFor=()=>1,modelFor=(_p,_m,_t,_s,v)=>v,findExecutable=findAgyExecutable,invoke=invokeDocumentedAgy,now=()=>Date.now()}){
 const running=new Map(),clock=()=>new Date(now()).toISOString();
 function actor(ctx,admin=false){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||admin&&ctx.kind!=='local_user')fail('POLICY_DENIED','Local project authority required',403);return identifier(ctx.projectId)}
 function row(p,id){return db.prepare('SELECT * FROM adapter_dispatches WHERE project_id=? AND dispatch_id=? AND execution_mode=?').get(p,identifier(id),'native_cli_observed')}
 function view(r){
  if(!r)fail('NOT_FOUND','Native execution not found',404);
  const request=JSON.parse(r.acceptance_receipt_json),completion=r.completion_receipt_json?JSON.parse(r.completion_receipt_json):null;
  if(request.projectId!==r.project_id||request.dispatchId!==r.dispatch_id||digest(request.binding)!==request.bindingHash||completion&&completion.bindingHash!==request.bindingHash)fail('INTEGRITY_FAILED','Native execution ledger changed',422);
  return {projectId:r.project_id,dispatchId:r.dispatch_id,missionId:r.mission_id,taskId:r.task_id,instanceId:r.instance_id,specialistId:r.specialist_id,executionMode:r.execution_mode,state:r.status,programmaticInvocation:Boolean(r.programmatic_invocation),binding:request.binding,receipt:completion,hostExecutionVerified:completion?.hostExecutionVerified===true&&r.status==='completed',executionAuthorized:false,acceptanceAuthorized:false,writeAuthorized:false,updatedAt:r.updated_at};
 }
 function prepare(ctx,targetId,reviewSpec=null,modelSelection={modelId:null,effort:null}){
  const p=actor(ctx),id=identifier(targetId);
  let {modelId,effort}=checkedModel(modelSelection);
  const raw=db.prepare('SELECT * FROM delegations WHERE project_id=? AND delegation_id=?').get(p,id);
  if(!raw)fail('NOT_FOUND','Reservation not found',404);
  const d=JSON.parse(raw.body);
  if(modelSelection?.pinned!==true){const chosen=modelFor(p,d.missionId,d.taskId,d.specialistId,{modelId,effort});({modelId,effort}=checkedModel(chosen??null));}
  if(d.projectId!==p||d.delegationId!==id||d.missionId!==raw.mission_id||d.taskId!==raw.task_id||d.specialistId!==raw.specialist_id||d.planVersion!==raw.plan_version||d.state!==raw.state)fail('INTEGRITY_FAILED','Reservation identity changed',422);
  const resumed=missions.resume(ctx,d.missionId),m=resumed.mission;
  if(!m.plan||m.state!=='executing'||resumed.baselineChanged||d.planVersion!==m.planVersion||!liveStates.includes(d.state)||d.leaseExpiresAt<=now()||!Number.isFinite(d.leaseExpiresAt))fail('REVISION_CONFLICT','Live current mission and lease required',409);
  const managed=d.managedBinding?.kind==='expedition_task_contract'?guardManaged?.(ctx,d.missionId,d.delegationId):null;
  if(d.managedBinding&&!managed)fail('POLICY_DENIED','Managed reservation requires the live expedition authority fence',403);
  const task=m.plan.tasks.find(t=>t.id===d.taskId);
  if(!task||resumed.acceptedTaskIds.includes(d.taskId)||resumed.blockingTaskIds.includes(d.taskId)||(resumed.authorityBlockedTaskIds??[]).includes(d.taskId)||task.dependsOn.some(x=>!resumed.acceptedTaskIds.includes(x))||!Array.isArray(d.writeScope)||(d.writeScope.length!==0&&!managed)||managed?.work.mode==='direct')fail('POLICY_DENIED','Only authorized unblocked read-only task can use CLI transport',403);
  if(d.policyReceipt?.policyDigest!==corePolicyDigest||d.policyReceipt?.policyVersion!==corePolicyVersion||d.policyReceipt?.missionId!==d.missionId||d.policyReceipt?.planVersion!==m.planVersion||d.policyReceipt?.targetHash!==m.plan.hash)fail('POLICY_DENIED','Current policy receipt required',403);
  requireCoreAction(ctx,{operationKind:'delegation.reserve',missionId:d.missionId,planVersion:m.planVersion,targetHash:m.plan.hash});
  policyApprovals.guardTaskAuthority(ctx,{missionId:d.missionId,planVersion:m.planVersion,planHash:m.plan.hash,taskId:d.taskId},d.policyReceipt.taskAuthority??{});
  let definition;
  if(d.temporaryMage||d.specialistId.startsWith('temp-')){
   if(!temporaryMages)fail('CAPABILITY_UNAVAILABLE','Temporary mage service unavailable',503);
   temporaryMages.guardLiveReservation(ctx,d);
   const mage=temporaryMages.read(ctx,d.specialistId);
   definition=buildAgentDefinition({id:mage.temporaryId,scope:'project',projectId:p,role:'specialist',entityKind:'agent_definition',lifecycleKind:'temporary',executionMode:'specialist_definition',version:mage.revision,paths:mage.paths,competencies:mage.competencies,expectedPermissions:['read-only']},{projectId:p});
  }else definition=currentLocalAgentDefinition(catalogFor(p),p,d.specialistId);
  if(!definition||definition.artifactKind!=='agent_definition'||!definition.executableMage||definition.scope!=='local'||definition.projectId!==p)fail('CAPABILITY_UNAVAILABLE','Native CLI requires an active scoped agent definition',503);
  const taskInspection=managed?.dependencyRoot?workspaceInspection(()=>managed.dependencyRoot):inspection;
  const scoped=taskInspection.validate({paths:d.canonicalReadScope??d.readScope});
  if(scoped.paths.some(x=>/(?:^|\/)(?:\.agents|\.agent|\.gemini|\.mcp|\.git)(?:\/|$)|(?:^|\/)(?:AGENTS|GEMINI)\.md$|(?:^|\/)mcp_config\.json$/i.test(x)))fail('POLICY_DENIED','Host control files may not be copied into isolated agent context',403);
  if(scoped.paths.some(x=>!scopeAllows(m.scope,x)||!definition.ownershipPaths.some(y=>x.toLowerCase()===y.toLowerCase()||x.toLowerCase().startsWith(y.toLowerCase()+'/'))))fail('SCOPE_DENIED','Exact files outside specialist or mission scope',403);
  const rootBinding=taskInspection.bind(ctx),observed=taskInspection.run(scoped,{...ctx,binding:rootBinding});
  const brief={goal:String(d.goal??task.title).slice(0,2000),acceptance:String(d.acceptance??'').slice(0,2000),taskTitle:String(task.title??'').slice(0,300)};
  let review=null;
  if(reviewSpec){
   if(!councilFor||!reviewEvidenceFor)fail('CAPABILITY_UNAVAILABLE','Council review integration unavailable',503);
   const q=councilFor(ctx,reviewSpec.requestId);
   if(q.missionId!==m.missionId||q.planVersion!==m.planVersion||q.planHash!==m.plan.hash||q.revision!==reviewSpec.revision||!['open','opinions_recorded','blocked_insufficient_evidence'].includes(q.state)||q.deadlineAt&&Date.parse(q.deadlineAt)<=now())fail('REVISION_CONFLICT','Current Council request and reviewer mission required',409);
   const refs=reviewEvidenceFor(ctx,q,reviewSpec.evidenceRefs);
   if(!refs.length||reviewSpec.evidenceRefs.some(x=>!refs.includes(x)))fail('INSUFFICIENT_EVIDENCE','Exact verified Council review evidence required',422);
   review={requestId:q.requestId,revision:q.revision,requestHash:q.requestHash,question:q.question,evidenceRefs:refs,requesterPrincipalId:q.requesterPrincipalId,requesterSessionId:q.requesterSessionId,requesterRunId:q.requesterRunId,requesterId:q.requesterId};
  }
  const binding={projectId:p,delegationId:id,targetRevision:d.revision,missionId:m.missionId,missionRevision:m.revision,planVersion:m.planVersion,planHash:m.plan.hash,taskId:d.taskId,specialistId:d.specialistId,definitionHash:digest(definition),leaseId:d.leaseId,fencingEpoch:d.fencingEpoch,leaseExpiresAt:d.leaseExpiresAt,parentRunId:d.parentRunId??null,rootFingerprint:rootBinding.rootFingerprint,files:observed.files,brief,review,managedContribution:managed?.work.mode==='contribution'?{contractHash:d.managedBinding.contractHash,writeScope:managed.work.writeScope}:null,executionMode:'isolated_readonly_cli',parallelWorkerLimit:managed?parallelWorkersFor(p):1,hostProofRequired:true,modelSelection:{modelId,effort,pinned:true,observedModel:null},writeAuthorized:false,acceptanceAuthorized:false};
  return {binding,definition,contextRoot:managed?.dependencyRoot??null};
 }
 function read(ctx,id){return view(row(actor(ctx),id))}
 function list(ctx){const p=actor(ctx),rows=db.prepare("SELECT * FROM adapter_dispatches WHERE project_id=? AND execution_mode='native_cli_observed' ORDER BY updated_at DESC LIMIT 31").all(p);
  const candidates=db.prepare("SELECT * FROM delegations WHERE project_id=? AND state IN ('reserved','running_declared','waiting') ORDER BY delegation_id LIMIT 12").all(p).map(r=>JSON.parse(r.body)).filter(d=>d.projectId===p&&d.leaseExpiresAt>now()&&Array.isArray(d.writeScope)&&(d.writeScope.length===0||d.managedBinding?.mode==='contribution')&&d.managedBinding?.mode!=='direct'&&typeof d.specialistId==='string').map(d=>({delegationId:d.delegationId,missionId:d.missionId,taskId:d.taskId,specialistId:d.specialistId,revision:d.revision}));
  return {items:rows.slice(0,30).map(view),truncated:rows.length>30,candidates};
 }
 function observatoryRecords(ctx,mid=null){const p=actor(ctx),rs=mid?db.prepare("SELECT * FROM adapter_dispatches WHERE project_id=? AND mission_id=? AND execution_mode='native_cli_observed' ORDER BY dispatch_id LIMIT 1001").all(p,identifier(mid)):db.prepare("SELECT * FROM adapter_dispatches WHERE project_id=? AND execution_mode='native_cli_observed' ORDER BY dispatch_id LIMIT 1001").all(p);return {items:rs.slice(0,1000).map(r=>{const v=view(r);const verified=v.hostExecutionVerified&&v.receipt?.provenance==='core_owned_cli_process'&&v.programmaticInvocation&&v.receipt.bindingHash===digest(v.binding);
  return {specialistId:v.specialistId,state:v.state,hostExecutionVerified:verified,...(verified?{start:v.receipt.invocationStart,end:v.receipt.invocationEnd}:{})}}),truncated:rs.length>1000};}
 function cancelPreview(ctx,id){
  const v=read(ctx,id);if(!['dispatch_intent','running','cancel_intent'].includes(v.state))fail('INVALID_TRANSITION','Native execution is not active',422);
  return {dispatchId:v.dispatchId,missionId:v.missionId,taskId:v.taskId,bindingHash:digest(v.binding),state:v.state};
 }
 function settle(p,id,status,completion,invoked=false){
  const current=row(p,id);if(!current||!['dispatch_intent','running','cancel_intent'].includes(current.status))return;
  const bindingHash=JSON.parse(current.acceptance_receipt_json).bindingHash;
  db.prepare("UPDATE adapter_dispatches SET status=?,programmatic_invocation=?,completion_receipt_json=?,updated_at=? WHERE project_id=? AND dispatch_id=? AND status=?").run(status,invoked?1:0,JSON.stringify({...completion,bindingHash}),clock(),p,id,current.status);
 }
 function recoverInterrupted(){
  const rows=db.prepare("SELECT project_id,dispatch_id FROM adapter_dispatches WHERE execution_mode='native_cli_observed' AND status IN ('dispatch_intent','running','cancel_intent')").all();
  for(const r of rows)settle(r.project_id,r.dispatch_id,'recovery_required',{reason:'core_restarted_unknown_external_effect',hostExecutionVerified:false});
 }
 function start(ctx,intent){
  const p=actor(ctx,true),v=intent.preview,id='native-'+digest(intent.intentId).slice(0,40);
  if(intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_native_run_authorization')fail('POLICY_DENIED','Approved native execution intent required',403);
  const existing=row(p,id);if(existing)return view(existing);
  if(now()>=intent.expiresAt)fail('REVISION_CONFLICT','Native approval expired before execution',409);
  const fresh=prepare(ctx,v.targetId,v.nativeRun.review?{requestId:v.nativeRun.review.requestId,revision:v.nativeRun.review.revision,evidenceRefs:v.nativeRun.review.evidenceRefs}:null,v.nativeRun.modelSelection);
  if(digest(fresh.binding)!==digest(v.nativeRun))fail('REVISION_CONFLICT','Native task, scope, lease or baseline changed',409);
  const active=db.prepare("SELECT * FROM adapter_dispatches WHERE execution_mode='native_cli_observed' AND status IN ('dispatch_intent','running','cancel_intent','recovery_required') LIMIT 3").all();
  // The Core owns one executor pool; project-scoped queries cannot multiply capacity.
  if(active.some(r=>r.project_id!==p))fail('CAPACITY_EXCEEDED','Executor busy or awaiting reconciliation in another project',409);
  if(active.some(r=>r.status==='recovery_required'||!running.has(r.dispatch_id)))fail('RECOVERY_REQUIRED','Reconcile existing native execution before launching another',409);
  if(active.length){
   if(fresh.binding.parallelWorkerLimit<2||active.length>=fresh.binding.parallelWorkerLimit||running.size>=fresh.binding.parallelWorkerLimit||!guardManaged)fail('CAPABILITY_UNAVAILABLE','Configured isolated worker capacity reached',409);
   for(const r of active){
    const prior=view(r).binding;
    if(prior.parallelWorkerLimit<=active.length||prior.missionId!==fresh.binding.missionId||prior.planHash!==fresh.binding.planHash||prior.delegationId===fresh.binding.delegationId||prior.taskId===fresh.binding.taskId)fail('POLICY_DENIED','Distinct live managed reservations required for parallel workers',403);
    // Revalidate both reservations and canonical scope/lease fences, not merely process count.
    const old=guardManaged(ctx,prior.missionId,prior.delegationId),next=guardManaged(ctx,fresh.binding.missionId,fresh.binding.delegationId);
    const overlaps=(a,b)=>{a=a.toLowerCase();b=b.toLowerCase();return a===b||a.startsWith(b+'/')||b.startsWith(a+'/')};
    const intersects=(a,b)=>a.some(x=>b.some(y=>overlaps(x,y)));
    if(intersects(old.work.writeScope,[...next.work.readScope,...next.work.writeScope])||intersects(old.work.readScope,next.work.writeScope))fail('SCOPE_DENIED','Concurrent managed contracts overlap',403);
   }
  }
  if(db.prepare("SELECT 1 FROM adapter_dispatches WHERE project_id=? AND execution_mode='native_cli_observed' AND json_extract(acceptance_receipt_json,'$.binding.delegationId')=? AND json_extract(acceptance_receipt_json,'$.binding.leaseId')=? LIMIT 1").get(p,fresh.binding.delegationId,fresh.binding.leaseId))fail('REVISION_CONFLICT','A native attempt already exists for this lease; reserve a fresh lease',409);
  const root=realpathSync.native(rootFor(p)),executable=findExecutable();
  if(!executable||inside(root,executable)||inside(realpathSync.native(dataDir),executable))fail('CAPABILITY_UNAVAILABLE','Trusted Antigravity CLI not found on local PATH',503);
  const at=clock(),instanceId='inst-'+digest(id).slice(0,24),request={projectId:p,dispatchId:id,binding:fresh.binding,bindingHash:digest(fresh.binding),provenance:'core_native_dispatch_intent',hostExecutionVerified:false};
  db.prepare('INSERT INTO adapter_dispatches VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(p,id,fresh.binding.missionId,fresh.binding.parentRunId??'run-'+digest(id).slice(0,24),fresh.binding.taskId,instanceId,fresh.binding.specialistId,'custom_agent','native_cli_observed','dispatch_intent',0,digest(fresh.binding.brief),JSON.stringify(request),null,null,at,at);
  const controller=new AbortController();running.set(id,controller);
  void execute(p,id,ctx,fresh,executable,root,controller,intent.expiresAt).finally(()=>running.delete(id));
  return view(row(p,id));
 }
 async function execute(p,id,ctx,fresh,executable,root,controller,approvalExpiresAt){
  let scratch=null,scratchIdentity=null,hostResult=null,hostAttempted=false,invocationStart=null;
  try{
   const {binding,definition}=fresh,reviewSpec=binding.review?{requestId:binding.review.requestId,revision:binding.review.revision,evidenceRefs:binding.review.evidenceRefs}:null,base=ensureSafeDirectory(dataDir,'native-runs');scratch=mkdtempSync(join(base,'run-'));scratchIdentity=lstatSync(scratch);
   const recorded=row(p,id),record=JSON.parse(recorded.acceptance_receipt_json);
   record.scratchRel=relative(realpathSync.native(dataDir),scratch).split(/[/\\\\]/).join('/');record.scratchIdentityHash=digest({dev:scratchIdentity.dev,ino:scratchIdentity.ino});
   db.prepare('UPDATE adapter_dispatches SET acceptance_receipt_json=? WHERE project_id=? AND dispatch_id=? AND status=?').run(JSON.stringify(record),p,id,'dispatch_intent');
   // Only exact previously inspected and approved bytes are staged.
   for(const file of binding.files){
    const {fullPath}=resolveSafeProjectPath(fresh.contextRoot??root,file.path,{allowMissingLeaf:false});
    const bytes=readFileSync(fullPath);if(bytes.length!==file.bytes||sha(bytes)!==file.sha256)fail('STALE_BASELINE','Approved context changed',409);
    writeAtomicSafe(scratch,file.path,bytes);
   }
   const agentName='ma-'+digest({id,definition:binding.definitionHash}).slice(0,30);
   const preview=previewAgentMaterialization({root:scratch,definition:{...definition,id:agentName},toolScope:['read_file'],hostContract:{syntaxVersion:'antigravity-documented-v1'},projectToHostAgentsDir:true,documentedCandidate:true});
   for(const file of preview.files)writeAtomicSafe(scratch,file.path,file.content);
   if(digest(prepare(ctx,binding.delegationId,reviewSpec,binding.modelSelection).binding)!==digest(binding))fail('REVISION_CONFLICT','Live authority changed before invocation',409);
   if(controller.signal.aborted){settle(p,id,'cancelled',{reason:'cancelled_before_invocation',hostExecutionVerified:false});return}
   const beginInvocation=()=>{
    if(controller.signal.aborted)fail('POLICY_DENIED','Cancelled before model invocation',403);
    const {missionRevision:before,...expected}=binding,{missionRevision:after,...current}=prepare(ctx,binding.delegationId,reviewSpec,binding.modelSelection).binding;
    if(digest(expected)!==digest(current))fail('REVISION_CONFLICT','Live authority changed during discovery',409);
    if(!Number.isFinite(approvalExpiresAt)||now()>=approvalExpiresAt)fail('REVISION_CONFLICT','Native approval expired during discovery',409);
    const updated=db.prepare("UPDATE adapter_dispatches SET status='running',updated_at=? WHERE project_id=? AND dispatch_id=? AND status='dispatch_intent'").run(clock(),p,id);
    if(updated.changes!==1)fail('REVISION_CONFLICT','Dispatch intent no longer active',409);
    invocationStart=now();hostAttempted=true;
   };
   const prompt=['Read-only MagicArchive task. Use only the copied files; do not edit or execute commands. Return findings and exact file references, not an acceptance decision.',JSON.stringify(binding.brief),...(binding.review?['Council question: '+binding.review.question,'Verified evidence IDs: '+binding.review.evidenceRefs.join(', ')]:[]),'Files: '+binding.files.map(f=>f.path).join(', '),...(binding.managedContribution?['Propose bounded text edits as data only, with path, expectedBaseHash and content. Do not write files. Allowed exact proposed write paths: '+binding.managedContribution.writeScope.join(', '),'Preimage hashes: '+JSON.stringify(binding.files.map(f=>({path:f.path,sha256:f.sha256})))]:[])].join('\n');
   if(invoke!==invokeDocumentedAgy)beginInvocation();
   hostResult=await invoke({executable,workspace:scratch,agentName,prompt,signal:controller.signal,modelId:binding.modelSelection.modelId,effort:binding.modelSelection.effort,onInvocation:invoke===invokeDocumentedAgy?beginInvocation:()=>{}});
   if(controller.signal.aborted){settle(p,id,'recovery_required',{reason:'cancelled_host_effect_unverified',invocationAttempted:hostAttempted,hostExecutionVerified:false});return}
   if(hostResult.state==='completed'&&(hostResult.hostExecutionVerified!==true||invoke!==invokeDocumentedAgy)){settle(p,id,'mock_completed',{reason:'fixture_only',hostExecutionVerified:false});return}
   if(hostResult.state!=='completed'){settle(p,id,hostResult.state,{reason:hostResult.reason,hostExecutionVerified:false});return}
   const duplicate=db.prepare("SELECT 1 FROM adapter_dispatches WHERE dispatch_id<>? AND execution_mode='native_cli_observed' AND json_extract(completion_receipt_json,'$.externalRunRef')=? LIMIT 1").get(id,hostResult.externalRunRef);
   if(duplicate)fail('INTEGRITY_FAILED','Host conversation reused',422);
   const {missionRevision:priorRevision,...stable}=binding,{missionRevision:liveRevision,...live}=prepare(ctx,binding.delegationId,reviewSpec,binding.modelSelection).binding;
   if(digest(live)!==digest(stable))fail('REVISION_CONFLICT','Live authority changed during invocation',409);
   settle(p,id,'completed',{...hostResult,invocationStart,invocationEnd:now(),response:hostResult.response.replace(/Bearer\s+[\w.-]{16,}/gi,'[redacted]'),authority:'core_observed_cli_process_not_task_acceptance',instanceId:'inst-'+digest(id).slice(0,24)},true);
   if(!binding.managedContribution&&onManagedCompleted){try{onManagedCompleted(ctx,binding,id)}catch{/* Output retained; do not claim lease release. */}}
   if(binding.review&&onReviewCompleted){let attachment;try{const q=onReviewCompleted(ctx,{requestId:binding.review.requestId,expectedRevision:binding.review.revision,dispatchId:id});attachment={state:'attached',requestId:q.requestId,revision:q.revision}}catch(e){attachment={state:'unattached',reason:e.code??'review_attachment_unavailable'}}const current=row(p,id),receipt=JSON.parse(current.completion_receipt_json);db.prepare("UPDATE adapter_dispatches SET completion_receipt_json=?,updated_at=? WHERE project_id=? AND dispatch_id=? AND status='completed'").run(JSON.stringify({...receipt,reviewAttachment:attachment}),clock(),p,id);}
  }catch(e){settle(p,id,!hostAttempted?(controller.signal.aborted?'cancelled':'not_executed'):'recovery_required',{reason:e.code??'native_effect_unverified',invocationAttempted:hostAttempted,hostExecutionVerified:false,historicalHostExecutionObserved:hostResult?.hostExecutionVerified===true,externalRunRef:hostResult?.externalRunRef??null,summaryDigest:hostResult?.summaryDigest??null});}
  finally{if(scratch&&scratchIdentity){try{const terminal=row(p,id)?.status;if(!hostAttempted||['completed','mock_completed'].includes(terminal)){const current=lstatSync(scratch);if(!current.isSymbolicLink()&&current.dev===scratchIdentity.dev&&current.ino===scratchIdentity.ino)rmSync(scratch,{recursive:true,force:true})}}catch{}}}
 }
 function cancel(ctx,intent){
  const p=actor(ctx,true),v=intent.preview;
  if(intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_native_cancel_authorization')fail('POLICY_DENIED','Approved cancellation intent required',403);
  const current=read(ctx,v.targetId);
  if(['cancelled','completed','recovery_required'].includes(current.state))return current;
  if(now()>=intent.expiresAt)fail('REVISION_CONFLICT','Cancellation approval expired',409);
  if(digest(cancelPreview(ctx,v.targetId))!==digest(v.nativeRun))fail('REVISION_CONFLICT','Native execution changed',409);
  const controller=running.get(v.targetId);
  if(!controller){settle(p,v.targetId,'recovery_required',{reason:'owned_process_unavailable',hostExecutionVerified:false});return read(ctx,v.targetId)}
  db.prepare("UPDATE adapter_dispatches SET status='cancel_intent',updated_at=? WHERE project_id=? AND dispatch_id=?").run(clock(),p,v.targetId);controller.abort();return read(ctx,v.targetId);
 }
 function reconcilePreview(ctx,id){
  const v=read(ctx,id);if(v.state!=='recovery_required'||running.has(id))fail('INVALID_TRANSITION','Only interrupted non-running execution may be reconciled',422);
  return {dispatchId:v.dispatchId,missionId:v.missionId,taskId:v.taskId,bindingHash:digest(v.binding),receiptHash:digest(v.receipt),state:v.state};
 }
 function reconcile(ctx,intent){
  const p=actor(ctx,true),v=intent.preview;
  if(intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_native_reconcile_authorization')fail('POLICY_DENIED','Approved reconciliation intent required',403);
  const current=read(ctx,v.targetId);if(current.state==='reconciled')return current;
  if(now()>=intent.expiresAt)fail('REVISION_CONFLICT','Reconciliation approval expired',409);
  if(digest(reconcilePreview(ctx,v.targetId))!==digest(v.nativeRun))fail('REVISION_CONFLICT','Native recovery record changed',409);
  db.prepare("UPDATE adapter_dispatches SET status='reconciled',updated_at=?,cancel_receipt_json=? WHERE project_id=? AND dispatch_id=? AND status='recovery_required'").run(clock(),JSON.stringify({authority:'local-user',reason:v.reason,priorEffect:'unknown_not_retried',intentId:intent.intentId}),p,v.targetId);
  return read(ctx,v.targetId);
 }
 function verifyReview(ctx,request,dispatchId){
  const run=read(ctx,dispatchId),b=run.binding,r=run.receipt;
  if(run.state!=='completed'||!run.hostExecutionVerified||r?.provenance!=='core_owned_cli_process'||b.review?.requestId!==request.requestId||b.review.revision!==request.revision||b.review.requestHash!==request.requestHash||b.planHash!==request.planHash||b.missionId!==request.missionId||r.externalRunRef===request.requesterSessionId||r.externalRunRef===request.requesterRunId)return null;
  // A declared run ID, even one matching an actual historical receipt,
  // does not authenticate the caller as that run. Only a distinct authenticated
  // local requester is currently proven; project-agent requesters stay unverified.
  const distinctRequester=request.requesterPrincipalId==='local-user';
  return {dispatchId,instanceId:run.instanceId,specialistId:run.specialistId,externalRunRef:r.externalRunRef,response:r.response,summaryDigest:r.summaryDigest,evidenceRefs:b.review.evidenceRefs,independentEvaluation:distinctRequester,provenance:'core_observed_cli_process'};
 }
 function effect(ctx,intent){
  if(intent.state!=='approved'||!intent.preview.operationKind.startsWith('native.'))return null;
  const p=actor(ctx),id=intent.preview.operationKind==='native.run'?'native-'+digest(intent.intentId).slice(0,40):intent.preview.targetId;
  const r=row(p,id);return r?view(r):{state:'approved_not_started',dispatchId:id,hostExecutionVerified:false};
 }
 return {observatoryRecords,prepare,start,cancel,cancelPreview,reconcile,reconcilePreview,effect,verifyReview,read,list,recoverInterrupted,hasActive:()=>running.size>0||Boolean(db.prepare("SELECT 1 FROM adapter_dispatches WHERE execution_mode='native_cli_observed' AND status IN ('dispatch_intent','running','cancel_intent','recovery_required') LIMIT 1").get())};
}
