import {archivePermission} from './archive-permission.mjs';
import {randomUUID} from 'node:crypto';
import {assertShape,assertKey,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {normalizeScope,normalizeMissionPlan,normalizeMissionQuestion,identifier,shortText,TRANSITIONS} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {evaluateAcceptance,gateVersion} from './acceptance.mjs';
import {planStrategy,selectAdaptiveStrategy} from '../../../packages/project-kit/delegation/strategy.mjs';
import {buildMissionPlanningProjection} from './mission-planning.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
export function openMissions(db,{preflight=null,baselineFor,inspectFile,onEvent=()=>{},isPaused=()=>false,now=()=>new Date().toISOString(),catalogFor=()=>[],settingsFor=null,taskAuthorityFor=null,expeditionArtifact=null,expeditionFile=null,expeditionReadFile=null,expeditionUnity=null,expeditionGuardian=null,expeditionFinal=null,unsettledCompensations=null}={}){
 const get=db.prepare('SELECT * FROM missions WHERE project_id=? AND mission_id=?');
 const current=db.prepare('SELECT * FROM mission_plans WHERE project_id=? AND mission_id=? AND version=?');
 const event=db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)');
 const saveOp=db.prepare('INSERT INTO operations(operation_id,scope_id,principal_id,kind,idempotency_key,input_hash,state,revision,epoch,body) VALUES(?,?,?,?,?,?,\'completed\',0,0,?)');
 const priorOp=db.prepare('SELECT input_hash,body FROM operations WHERE scope_id=? AND principal_id=? AND kind=? AND idempotency_key=?');
 const projectOf=ctx=>{
  if(!ctx||!(ctx.kind==='remote_device'?/^device:[0-9a-f-]{36}$/.test(ctx.principalId??''):['local_user','project_agent'].includes(ctx.kind)&&ctx.principalId===(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)))fail('SCOPE_DENIED','Authenticated project required',403);
  return identifier(ctx.projectId);
 };
 function mission(p,m){const row=get.get(p,identifier(m));if(!row)fail('NOT_FOUND','Mission not found',404);return row}
 function plan(r){if(!r.current_plan_version)return null;const row=current.get(r.project_id,r.mission_id,r.current_plan_version);if(!row)throw Error('Plan pointer invalid');const body=JSON.parse(row.body);if(digest(body)!==row.hash)throw Error('Plan integrity invalid');return {...body,hash:row.hash,version:row.version}}
 function view(r){return {...JSON.parse(r.body),missionId:r.mission_id,projectId:r.project_id,scopeId:r.scope_id,parentMissionId:r.parent_id,state:r.state,revision:r.revision,planVersion:r.current_plan_version,plan:plan(r)}}
 function journal(ctx,r,type,payload,events,evidenceRefs=[]){
  const at=now(),e={schemaVersion:2,eventId:randomUUID(),eventType:'mission.'+type,scopeId:r.scope_id,projectId:r.project_id,missionId:r.mission_id,actorRef:ctx.principalId,provenance:'core_mission_journal',source:'core',sessionId:'unattributed',runId:'unattributed',agentDefinitionId:'unattributed',occurredAt:at,receivedAt:at,payload,evidenceRefs};
  const cursor=Number(event.run(r.project_id,r.scope_id,e.eventId,JSON.stringify(e)).lastInsertRowid);db.prepare("INSERT INTO projection_versions(name,version,cursor) VALUES('missions-v2',2,?) ON CONFLICT(name) DO UPDATE SET cursor=MAX(cursor,excluded.cursor)").run(cursor);events.push({cursor,...e});return e;
 }
 function retry(ctx,kind,key,input){
  const p=projectOf(ctx);assertKey(key);
  const prior=priorOp.get('project:'+p,ctx.principalId,'mission.'+kind,key);
  if(!prior)return null;
  if(prior.input_hash!==digest(input))fail('IDEMPOTENCY_CONFLICT','Key already used with another input',409);
  return JSON.parse(prior.body).result;
 }
 function command(ctx,kind,key,input,fn){
  const p=projectOf(ctx),scope='project:'+p;assertKey(key);const inputHash=digest(input),events=[];
  if(isPaused())fail('RECOVERY_REQUIRED','Maintenance active',503,true);
  db.exec('BEGIN IMMEDIATE');let result;
  try{
   const prior=priorOp.get(scope,ctx.principalId,'mission.'+kind,key);
   if(prior){if(prior.input_hash!==inputHash)fail('IDEMPOTENCY_CONFLICT','Key already used with another input',409);result=JSON.parse(prior.body).result}
   else{
    ensureProjectScope(db,p);result=fn(p,events);
    saveOp.run(randomUUID(),scope,ctx.principalId,'mission.'+kind,key,inputHash,JSON.stringify({result}));
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  for(const e of events)try{onEvent(e)}catch{}
  return result;
 }
 function checkRev(row,revision){assertRevision(revision);if(row.revision!==revision)fail('REVISION_CONFLICT','Mission changed',409,true)}
 function update(r,state,body,version=r.current_plan_version){
  const next={...r,state,revision:r.revision+1,current_plan_version:version,body:JSON.stringify({...body,updatedAt:now()})};
  if(db.prepare('UPDATE missions SET state=?,revision=?,current_plan_version=?,body=? WHERE project_id=? AND mission_id=? AND revision=?').run(next.state,next.revision,next.current_plan_version,next.body,r.project_id,r.mission_id,r.revision).changes!==1)fail('REVISION_CONFLICT','Mission changed',409,true);
  return next;
 }
 function create(ctx,input,key,parent=null){
  assertShape(input,['objective','scope']);const normalized={objective:shortText(input.objective),scope:normalizeScope(input.scope)};
  const p=projectOf(ctx),kind=parent?'branch':'create',request={...normalized,parent};
  const previous=retry(ctx,kind,key,request);if(previous)return previous;
  const baseline=baselineFor(p,{scope:normalized.scope});
  return command(ctx,kind,key,request,(pid,events)=>{
   if(parent)mission(pid,parent);
   const mid=randomUUID(),sid='mission:'+mid,body={...normalized,initialBaseline:baseline,createdAt:now(),updatedAt:now()};
   db.prepare("INSERT INTO scopes(scope_id,kind,parent_scope_id) VALUES(?,'mission',?)").run(sid,'project:'+pid);
   db.prepare("INSERT INTO missions(project_id,mission_id,scope_id,parent_id,state,revision,current_plan_version,body) VALUES(?,?,?,?,'preparing',0,NULL,?)").run(pid,mid,sid,parent,JSON.stringify(body));
   const r=mission(pid,mid);journal(ctx,r,parent?'branched':'created',{revision:0,parentMissionId:parent},events);return view(r);
  });
 }
 function delegationRecords(p,mid){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='delegations'").get())return [];
  const rows=db.prepare('SELECT body FROM delegations WHERE project_id=? AND mission_id=? ORDER BY updated_at,delegation_id LIMIT 1001').all(p,mid);
  if(rows.length>1000)fail('CAPACITY_EXCEEDED','Delegation history exceeds bounded reconciliation; review required',409);
  return rows.map(x=>JSON.parse(x.body));
 }
 function leaseView(p,r){
  const instant=Date.parse(now());
  return delegationRecords(p,r.mission_id).map(d=>{
   const active=['reserved','running_declared','waiting'].includes(d.state);
   const live=active&&Number.isFinite(d.leaseExpiresAt)&&d.leaseExpiresAt>instant;
   const state=!active?d.state:!Number.isFinite(d.leaseExpiresAt)?'reconciliation_required':!live?'expired_observed':d.planVersion!==r.current_plan_version?'stale_plan_live_lease':d.state;
   return {delegationId:d.delegationId,taskId:d.taskId,planVersion:d.planVersion,specialistId:d.specialistId,state,revision:d.revision??null,leaseExpiresAt:d.leaseExpiresAt??null,correctionCount:d.correctionCount??0,evidenceRefs:Array.isArray(d.evidenceRefs)?d.evidenceRefs:[],requiresReconciliation:active,ownershipGranted:false};
  });
 }
 // Re-read canonical evidence, not just the cached accepted bit. Human
 // homologation remains a separate decision and does not manufacture a
 // deterministic receipt or an independent host reviewer.
 function verifyCarriedTask(p,r,body,cp,task,live){
  const carry=cp.carryForward?.find(x=>x.taskId===task.id);if(!carry)return null;
  if(!Number.isSafeInteger(carry.originPlanVersion)||carry.originPlanVersion>=cp.version)fail('INTEGRITY_FAILED','Invalid carried plan lineage',422);
  const originRow={...r,current_plan_version:carry.originPlanVersion},origin=plan(originRow),prior=origin.tasks.find(x=>x.id===task.id),receipt=carry.receipt;
  if(origin.hash!==carry.originPlanHash||!prior||digest(prior)!==digest(task)||digest(origin.baseline)!==digest(cp.baseline)||digest(cp.baseline)!==digest(live)||origin.carryForward?.some(x=>x.taskId===task.id))fail('STALE_BASELINE','Carried task contract or baseline changed',409);
  const {receiptHash,...b}=receipt;
  if(digest(b)!==receiptHash||b.projectId!==p||b.missionId!==r.mission_id||b.taskId!==task.id||b.planVersion!==origin.version||b.planHash!==origin.hash||b.kind!=='creator_task_homologation'||b.actor!=='local-user'||b.policyDigest!==corePolicyDigest||b.policyVersion!==corePolicyVersion)fail('INTEGRITY_FAILED','Historical creator acceptance altered',422);
  const proof=verifyCriterionReceipts(p,originRow,body,origin,[prior],live);
  if(digest(proof)!==digest(receipt.evidence))fail('STALE_BASELINE','Carried evidence changed',409);
  return proof;
 }
 function verifyCriterionReceipts(p,r,body,cp,tasks,live){
  if(live.status!=='observed'||digest(live)!==digest(cp.baseline))fail('STALE_BASELINE','Live workspace differs from reviewed plan; refresh and recheck before validation',409);
  const latest=db.prepare('SELECT evidence_id,accepted,body FROM mission_criterion_results WHERE project_id=? AND mission_id=? AND plan_version=? AND task_id=? AND criterion_id=? ORDER BY rowid DESC LIMIT 1');
  const evidence=db.prepare('SELECT kind,provenance,baseline_digest,artifact_hash,body FROM evidence WHERE scope_id=? AND evidence_id=?');
  const verified=[],artifacts=[],carriedIds=new Set();
  for(const t of tasks){
   const carry=verifyCarriedTask(p,r,body,cp,t,live);if(carry){carriedIds.add(t.id);verified.push(...carry.verified);artifacts.push(...(carry.artifacts??[]));continue;}
   if(t.work?.mode==='contribution'){
    if(!expeditionArtifact)fail('CAPABILITY_UNAVAILABLE','Contribution verifier unavailable',503);
    artifacts.push(expeditionArtifact(p,view(r),t.id).binding);
   }
  }
  for(const t of tasks.filter(t=>!carriedIds.has(t.id)))for(const c of t.criteria){
   if(c.type==='human'){
    const item=(body.manualEvidence??[]).filter(x=>x.planVersion===cp.version&&x.taskId===t.id&&x.criterionId===c.id).at(-1);
    const row=item&&evidence.get(r.scope_id,item.evidenceId);
    if(!item||item.outcome!=='passed'||(t.work?.mode==='contribution'&&digest(item.artifact??null)!==digest(artifacts.find(a=>a.taskId===t.id)))||item.actor!=='local-user'||(item.planHash!==undefined&&item.planHash!==cp.hash)||(item.baselineDigest!==undefined&&item.baselineDigest!==digest(live))||!row||row.kind!=='human_homologation'||row.provenance!=='local_user_manual_homologation'||row.baseline_digest!==(cp.baseline?.dirtyDigest??'0'.repeat(64))||row.artifact_hash!==digest(item)||digest(JSON.parse(row.body))!==digest(item))fail('INTEGRITY_FAILED','Human criterion evidence is missing or inconsistent: '+c.id,422);
    verified.push({taskId:t.id,criterionId:c.id,evidenceId:item.evidenceId,kind:'human_homologation'});
    continue;
   }
   const result=latest.get(p,r.mission_id,cp.version,t.id,c.id),row=result&&evidence.get(r.scope_id,result.evidence_id);
   if(!result||result.accepted!==1||!row||row.kind!=='criterion_check'||row.provenance!==(c.check?.kind==='unity_compile'?'core_unity_compile_v1':c.check?.kind==='unity_test'?'core_unity_nunit_v1':c.check?.kind==='pending_checker'?'core_static_guardian_v1':'core_file_sha256_v1'))fail('INTEGRITY_FAILED','Technical criterion receipt missing: '+c.id,422);
   const receipt=JSON.parse(row.body),recorded=JSON.parse(result.body);
   const acceptance=evaluateAcceptance({criterion:c,planHash:cp.hash,planVersion:cp.version,missionId:r.mission_id,taskId:t.id,baseline:cp.baseline,liveBaseline:live,receipt,scopeId:r.scope_id});
   if(!acceptance.accepted||digest(acceptance)!==digest(recorded)||receipt.evidenceId!==result.evidence_id||row.baseline_digest!==receipt.baselineDigest||row.artifact_hash!==receipt.observedSha256)fail('INTEGRITY_FAILED','Technical criterion receipt invalid: '+c.id,422);
   const unity=['unity_test','unity_compile'].includes(c.check?.kind),guardian=c.check?.kind==='pending_checker';
   const observed=guardian?expeditionGuardian(p,view(r),t.id,c):unity?expeditionUnity(p,view(r),t.id,c):t.work?.mode==='contribution'?expeditionFile(p,view(r),t.id,c.check.path):(t.work&&expeditionReadFile?expeditionReadFile(p,view(r),t.id,c.check.path,receipt.artifact??null):null)??inspectFile(p,c.check.path);
   if((t.work&&digest(receipt.artifact??null)!==digest(observed.artifact??null))||(guardian?digest(receipt.guardian)!==digest(observed.guardian):unity?digest(receipt.unity)!==digest(observed.unity):observed?.path!==c.check.path)||observed.sha256!==receipt.observedSha256)fail('STALE_BASELINE','Criterion bytes changed after review: '+c.id,409);
   verified.push({taskId:t.id,criterionId:c.id,evidenceId:receipt.evidenceId,kind:'criterion_check'});
  }
  return {baselineDigest:digest(live),verified,...(artifacts.length?{artifacts}:{})};
 }
 function verifyClosureReceipts(p,r,body,cp,tasks=cp.tasks){
  const live=baselineFor(p,{scope:body.scope}),receipt=verifyCriterionReceipts(p,r,body,cp,tasks,live);
  const after=baselineFor(p,{scope:body.scope});
  if(after.status!=='observed'||digest(after)!==digest(live))fail('STALE_BASELINE','Workspace changed during validation; repeat review',409);
  return receipt;
 }
 // Task acceptance is a creator decision over the exact current evidence,
 // not an agent self-report or native reviewer identity. A new plan, new
 // evidence or blocking decision invalidates the old authorization.
 function currentTaskAcceptances(p,r,body,cp,live,blocked){
  if(!cp||live.status!=='observed'||digest(live)!==digest(cp.baseline))return [];
  const candidates=new Map();
  for(const receipt of body.taskAcceptances??[]){
   const {receiptHash,...b}=receipt;
   if(b.planVersion!==cp.version||b.planHash!==cp.hash||blocked.includes(b.taskId))continue;
   const task=cp.tasks.find(t=>t.id===b.taskId);
   if(!task||digest(b)!==receiptHash||b.projectId!==p||b.missionId!==r.mission_id||b.actor!=='local-user'||b.kind!=='creator_task_homologation'||b.policyDigest!==corePolicyDigest||b.policyVersion!==corePolicyVersion)continue;
   try{if(digest(verifyCriterionReceipts(p,r,body,cp,[task],live))===digest(b.evidence))candidates.set(task.id,receipt);}catch{/* Fail closed; stale/invalid evidence cannot release a dependent task. */}
  }
  for(const carry of cp.carryForward??[]){const task=cp.tasks.find(t=>t.id===carry.taskId);if(!task||blocked.includes(task.id))continue;try{if(verifyCarriedTask(p,r,body,cp,task,live))candidates.set(task.id,carry.receipt);}catch{/* A stale carry remains fenced until a revised plan. */}}
  const accepted=new Set();
  for(let i=0;i<cp.tasks.length;i++)for(const t of cp.tasks)if(candidates.has(t.id)&&t.dependsOn.every(d=>accepted.has(d)))accepted.add(t.id);
  if(accepted.size){const after=baselineFor(p,{scope:body.scope});if(after.status!=='observed'||digest(after)!==digest(live))return [];}
  return [...accepted].sort();
 }
 // Uncertain external effects remain fenced even after lease expiry or plan change.
 function assertNoUnsettledEffects(p,mid,taskId=null){
  if(unsettledCompensations?.(p,mid).some(x=>!taskId||!x.taskId||x.taskId===taskId))fail('RECOVERY_REQUIRED','Reconcile interrupted compensation first',409);
  const table=n=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);
  if(table('adapter_dispatches')){
   const rows=db.prepare("SELECT task_id,status FROM adapter_dispatches WHERE project_id=? AND mission_id=? AND execution_mode='native_cli_observed' AND status IN ('dispatch_intent','running','cancel_intent','recovery_required')").all(p,mid);
   if(rows.some(x=>!taskId||!x.task_id||x.task_id===taskId))fail('RECOVERY_REQUIRED','Reconcile uncertain native execution first',409);
  }
  if(table('managed_worktree_revisions')){
   const rows=db.prepare("SELECT a.body FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.missionId')=?").all(p,mid).map(x=>JSON.parse(x.body));
   if(rows.some(x=>['creating','writing_contribution','integrating','publishing','removing','testing','recovery_required'].includes(x.state)&&(!taskId||!x.taskId||x.taskId===taskId)))fail('RECOVERY_REQUIRED','Reconcile uncertain worktree effects first',409);
  }
 }
 function taskReviewAllowed(r,cp,tid){return ['review','implemented'].includes(r.state)||r.state==='executing'&&!!cp.tasks.find(t=>t.id===tid)?.work;}
 function previewExpeditionDecision(ctx,mid,operation,taskId=null,criterionId=null){
  const p=projectOf(ctx),r=mission(p,mid),m=view(r),cp=m.plan,body=JSON.parse(r.body);
  if(operation==='expedition.archive'){
   if(r.state!=='validated')fail('INVALID_TRANSITION','Expedition archive requires a separately validated mission',422);
   assertNoUnsettledEffects(p,mid);
   return {missionId:mid,missionRevision:r.revision,planVersion:cp.version,planHash:cp.hash,state:r.state,homologationHash:digest(body.humanHomologation)};
  }
  if(!cp||['archived','validated'].includes(r.state))fail('INVALID_TRANSITION','Current open plan required',422);
  const live=baselineFor(p,{scope:body.scope}),blocked=blockers(p,r),accepted=currentTaskAcceptances(p,r,body,cp,live,blocked);
  if(live.status!=='observed'||digest(live)!==digest(cp.baseline))fail('STALE_BASELINE','Current baseline required',409);
  const common={missionId:mid,missionRevision:r.revision,planVersion:cp.version,planHash:cp.hash,baselineHash:digest(live),state:r.state};
  if(operation==='expedition.validate'){
   assertNoUnsettledEffects(p,mid);
   if(!['implemented','review'].includes(r.state)||blocked.length||accepted.length!==cp.tasks.length||leaseView(p,r).some(d=>d.requiresReconciliation&&d.state!=='expired_observed'))fail('INSUFFICIENT_EVIDENCE','All task acceptances, settled leases and mission review required',422);
   const evidence=verifyClosureReceipts(p,r,body,cp);
   if(cp.tasks.some(t=>t.work?.mode==='contribution'))evidence.integration=expeditionFinal(p,m);
   return {...common,evidence,acceptedTaskIds:accepted};
  }
  const task=cp.tasks.find(t=>t.id===taskId);
  if(cp.carryForward?.some(x=>x.taskId===taskId))fail('POLICY_DENIED','Carried acceptance is immutable; revise plan if evidence has changed',409);
  if(!task||!taskReviewAllowed(r,cp,taskId)||blocked.includes(taskId)||task.dependsOn.some(d=>!accepted.includes(d)))fail('POLICY_DENIED','Task not currently reviewable',403);
  assertNoUnsettledEffects(p,mid,taskId);
  if(leaseView(p,r).some(d=>d.taskId===taskId&&d.requiresReconciliation&&d.state!=='expired_observed'))fail('RECOVERY_REQUIRED','Settle task lease first',409);
  if(operation==='expedition.accept')return {...common,taskId,evidence:verifyClosureReceipts(p,r,body,cp,[task])};
  const criterion=task.criteria.find(c=>c.id===criterionId&&c.type==='human');
  if(!criterion)fail('POLICY_DENIED','Only an explicit human criterion may be manually reviewed',403);
  return {...common,taskId,criterionId,criterion,artifact:task.work?.mode==='contribution'?expeditionArtifact(p,m,taskId).binding:null,outcome:operation==='expedition.human.pass'?'passed':'failed'};
 }
 function acceptTask(ctx,mid,input,key){
  if(ctx.kind!=='local_user')fail('POLICY_DENIED','Task homologation requires local user',403);
  assertShape(input,['expectedRevision','expectedPlanVersion','expectedPlanHash','taskId','reason']);
  const taskId=identifier(input.taskId),reason=shortText(input.reason,1000);
  return command(ctx,'accept_task',key,{mid,...input,taskId,reason},(p,events)=>{
   const r=mission(p,mid);checkRev(r,input.expectedRevision);const cp=plan(r),body=JSON.parse(r.body);
   if(!cp||cp.version!==input.expectedPlanVersion||cp.hash!==input.expectedPlanHash)fail('REVISION_CONFLICT','Exact current plan required',409);
   if(!taskReviewAllowed(r,cp,taskId))fail('INVALID_TRANSITION','Task acceptance requires review or an executing explicit work contract',422);
   assertNoUnsettledEffects(p,mid,taskId);
   if(cp.carryForward?.some(x=>x.taskId===taskId))fail('POLICY_DENIED','Carried acceptance is immutable; revise plan if evidence has changed',409);
   const task=cp.tasks.find(t=>t.id===taskId);if(!task)fail('NOT_FOUND','Task not found',404);
   const blocked=blockers(p,r);if(blocked.includes(taskId))fail('POLICY_DENIED','Task awaits a blocking decision',403);
   if(leaseView(p,r).some(d=>d.taskId===taskId&&d.requiresReconciliation&&!['expired_observed'].includes(d.state)))fail('RECOVERY_REQUIRED','Release or reconcile live task leases first',409);
   const live=baselineFor(p,{scope:body.scope}),accepted=currentTaskAcceptances(p,r,body,cp,live,blocked);
   if(task.dependsOn.some(d=>!accepted.includes(d)))fail('POLICY_DENIED','Predecessor acceptance required',403);
   const policy=requireCoreAction(ctx,{operationKind:'mission.validate',missionId:mid,planVersion:cp.version,targetHash:cp.hash});
   const evidence=verifyClosureReceipts(p,r,body,cp,[task]);
   const record={kind:'creator_task_homologation',projectId:p,missionId:mid,taskId,planVersion:cp.version,planHash:cp.hash,actor:'local-user',policyDigest:policy.policyDigest,policyVersion:policy.policyVersion,evidence,reason,at:now(),nativeIndependentReviewVerified:false,writeAuthorized:false};
   const receipt={...record,receiptHash:digest(record)};
   body.taskAcceptances=[...(body.taskAcceptances??[]).filter(x=>x.taskId!==taskId),receipt];
   const next=update(r,r.state,body);journal(ctx,next,'task_accepted',receipt,events,evidence.verified.map(x=>x.evidenceId));
   return {receipt,mission:view(next),executionAuthorized:false};
  });
 }
 function computeClosureGates(p,r,body,cp,blockingTasks,openRuns,observation=null){
  const techRows=cp?db.prepare('SELECT task_id AS taskId,criterion_id AS criterionId,accepted,result_id AS resultId FROM mission_criterion_results WHERE project_id=? AND mission_id=? AND plan_version=? ORDER BY rowid DESC LIMIT 500').all(p,r.mission_id,cp.version):[];
  const latestTech=new Map();
  for(const row of techRows){const k=`${row.taskId}:${row.criterionId}`;if(!latestTech.has(k))latestTech.set(k,row);}
  const latestManual=new Map();
  for(const m of body.manualEvidence??[]){if(cp&&m.planVersion===cp.version)latestManual.set(`${m.taskId}:${m.criterionId}`,m);}
  const pendingHumanCriteria=[],failedHumanCriteria=[],pendingTechnicalCriteria=[],failedTechnicalCriteria=[];
  const carriedAccepted=new Set(cp?.carryForward?.length?(observation?.acceptedTaskIds??currentTaskAcceptances(p,r,body,cp,baselineFor(p,{scope:body.scope}),blockingTasks)):[]);
  for(const t of cp?.tasks??[]){
   if(cp?.carryForward?.some(x=>x.taskId===t.id)&&carriedAccepted.has(t.id))continue;
   for(const c of t.criteria??[]){
    const k=`${t.id}:${c.id}`;
    if(c.type==='human'){
     const man=latestManual.get(k);
     if(!man)pendingHumanCriteria.push({taskId:t.id,criterionId:c.id,description:c.description});
     else if(man.outcome==='failed')failedHumanCriteria.push({taskId:t.id,criterionId:c.id,description:c.description});
    }else{
     const res=latestTech.get(k);
     if(!res)pendingTechnicalCriteria.push({taskId:t.id,criterionId:c.id,description:c.description,checkKind:c.check?.kind??'unknown'});
     else if(!res.accepted)failedTechnicalCriteria.push({taskId:t.id,criterionId:c.id,description:c.description});
    }
   }
  }
  const staleHomologation=Boolean(body.humanHomologation?.approved&&cp&&body.humanHomologation?.planVersion!==undefined&&body.humanHomologation.planVersion!==cp.version);
  const canValidate=['implemented','review'].includes(r.state)&&Boolean(cp)&&blockingTasks.length===0&&failedHumanCriteria.length===0&&failedTechnicalCriteria.length===0&&pendingTechnicalCriteria.length===0;
  const canArchive=r.state!=='archived'&&r.state!=='executing';
  const nextAction=r.state==='archived'?'archived_read_only':!cp?'register_plan':blockingTasks.length?'acknowledge_blocking_questions':(failedHumanCriteria.length||failedTechnicalCriteria.length)?'resolve_failed_criteria':r.state==='validated'?'archive_mission':pendingTechnicalCriteria.length?'collect_technical_evidence':canValidate?'human_validate_mission':openRuns.length?'finish_open_runs':'continue_mission_lifecycle';
  return {
   runFinished:openRuns.length===0,
   openRunIds:openRuns.map(x=>x.runId),
   implemented:['implemented','validated'].includes(r.state)||(r.state==='archived'&&body.archive?.archivedFromState==='implemented'),
   validated:r.state==='validated'||(r.state==='archived'&&body.archive?.closureKind==='validated_archive'),
   archived:r.state==='archived',
   closureKind:body.archive?.closureKind??null,
   staleHomologation,
   blockingDecisions:blockingTasks,
   pendingHumanCriteria,
   failedHumanCriteria,
   pendingTechnicalCriteria,
   failedTechnicalCriteria,
   canValidate,
   canArchive,
   nextAction
  };
 }
 // A single read projection describes one observation. Commands still recheck evidence independently.
 function diagnoseRow(p,r,observation=null){
  const body=JSON.parse(r.body),cp=plan(r),live=observation?.live??baselineFor(p,{scope:body.scope});
  const inconsistencies=[];
  if(!cp){
   inconsistencies.push({
    code:'missing_plan_version',
    severity:r.state==='preparing'?'info':'blocking',
    message:'Mission has no registered plan (planVersion is null).',
    recoveryAction:'revise_mission_plan',
    details:{expectedRevision:r.revision,expectedVersion:0,retrospective:r.state!=='preparing'||Boolean(body.resumeState)}
   });
  }
  if(['blocked','suspended'].includes(r.state)){
   const targetResume=body.resumeState??(cp?'planned':'preparing');
   inconsistencies.push({
    code:r.state==='blocked'?'mission_blocked':'mission_suspended',
    severity:'blocking',
    message:`Mission is ${r.state}; transition back to "${targetResume}" before revising plan or continuing execution.`,
    recoveryAction:'transition_mission',
    details:{expectedRevision:r.revision,targetState:targetResume}
   });
  }
  const blockingTasks=blockers(p,r);
  if(blockingTasks.length){
   inconsistencies.push({
    code:'unacknowledged_blocking_questions',
    severity:'blocking',
    message:`Blocking creator consultations await acknowledgement for tasks: ${blockingTasks.join(', ')}.`,
    recoveryAction:'list_mission_answers',
    details:{blockingTaskIds:blockingTasks}
   });
  }
  const baselineMatches=Boolean(cp&&live.status==='observed'&&digest(live)===digest(cp.baseline));
  if(cp&&!baselineMatches){
   inconsistencies.push({
    code:'stale_baseline',
    severity:r.state==='executing'||r.state==='review'?'warning':'info',
    message:'Workspace baseline differs from current plan baseline.',
    recoveryAction:r.state==='planned'||r.state==='review'?'revise_mission_plan':'transition_mission',
    details:{liveStatus:live.status,sameCommit:Boolean(cp.baseline?.commit&&live.commit===cp.baseline.commit),expectedRevision:r.revision,expectedVersion:cp.version}
   });
  }
  const openRuns=db.prepare("SELECT session_id AS sessionId,run_id AS runId FROM mission_run_links WHERE project_id=? AND mission_id=?").all(p,r.mission_id).filter(link=>{
   const evs=db.prepare("SELECT json_extract(body,'$.eventType') AS t FROM events WHERE project=? AND json_extract(body,'$.sessionId')=? AND json_extract(body,'$.runId')=?").all(p,link.sessionId,link.runId).map(x=>x.t);
   return evs.includes('run.started')&&!evs.includes('run.finished')&&!evs.includes('run.failed');
  });
  if(openRuns.length){
   inconsistencies.push({
    code:'open_declared_runs',
    severity:'warning',
    message:`Declared V1 run(s) still open: ${openRuns.map(x=>x.runId).join(', ')}.`,
    recoveryAction:'finish_run',
    details:{openRuns}
   });
  }
  let allowedTransitions=[];
  if(['blocked','suspended'].includes(r.state)){
   allowedTransitions=[body.resumeState??(cp?'planned':'preparing')];
  }else{
   allowedTransitions=(TRANSITIONS[r.state]??[]).filter(s=>s!=='validated');
  }
  const recoveryGuidance=[];
  if(['blocked','suspended'].includes(r.state)){
   const targetResume=body.resumeState??(cp?'planned':'preparing');
   recoveryGuidance.push({step:1,tool:'transition_mission',reason:`Unblock mission from ${r.state} to ${targetResume}`,args:{missionId:r.mission_id,expectedRevision:r.revision,targetState:targetResume}});
  }
  if(!cp){
   recoveryGuidance.push({step:recoveryGuidance.length+1,tool:'revise_mission_plan',reason:'Register mission plan (use retrospective:true if work already occurred before plan registration)',args:{missionId:r.mission_id,expectedVersion:0,retrospective:true}});
  }else if(!baselineMatches&&['planned','review'].includes(r.state)){
   recoveryGuidance.push({step:recoveryGuidance.length+1,tool:'revise_mission_plan',reason:'Refresh plan baseline to match current workspace before executing or checking file_sha256 criteria',args:{missionId:r.mission_id,expectedVersion:cp.version}});
  }
  if(blockingTasks.length){
   recoveryGuidance.push({step:recoveryGuidance.length+1,tool:'list_mission_answers',reason:'Check and acknowledge pending blocking questions with acknowledge_mission_answer',args:{missionId:r.mission_id}});
  }
  if(r.state==='implemented'){
   recoveryGuidance.push({step:recoveryGuidance.length+1,tool:'POST /api/v1/missions/:id/validate (local_user)',reason:'Mission is implemented and awaiting local user homologation before archiving'});
  }
  const closureGates=computeClosureGates(p,r,body,cp,blockingTasks,openRuns,observation);
  if(cp&&!baselineMatches&&['review','implemented'].includes(r.state)){closureGates.canValidate=false;closureGates.nextAction='refresh_baseline_and_recheck';}
  if(closureGates.staleHomologation){
   inconsistencies.push({
    code:'stale_homologation',
    severity:'blocking',
    message:`Human homologation bound to plan v${body.humanHomologation.planVersion} is stale against current plan v${cp.version}.`,
    recoveryAction:'validate_mission',
    details:{homologatedPlanVersion:body.humanHomologation.planVersion,currentPlanVersion:cp.version}
   });
  }
  return {
   missionId:r.mission_id,
   state:r.state,
   revision:r.revision,
   planVersion:r.current_plan_version,
   hasPlan:Boolean(cp),
   resumeState:body.resumeState??null,
   baselineMatches,
   allowedTransitions,
   inconsistencies,
   closureGates,
   recoveryGuidance
  };
 }
 function diagnose(ctx,mid){const p=projectOf(ctx),r=mission(p,mid);return diagnoseRow(p,r);}
 function revise(ctx,mid,input,key){
  assertShape(input,['expectedRevision','expectedVersion','plan','reason','failedDelegationId','retrospective'],['expectedRevision','expectedVersion','plan','reason']);const reason=shortText(input.reason,500),p=projectOf(ctx);
  if(input.retrospective!==undefined&&typeof input.retrospective!=='boolean')fail('INVALID_INPUT','Invalid retrospective flag');
  const retrospective=input.retrospective===true;
  const request={mid,...input,reason},previous=retry(ctx,'plan',key,request);if(previous)return previous;
  const preRow=mission(p,mid),preBody=JSON.parse(preRow.body);
  const baseline=baselineFor(p,{scope:preBody.scope});
  return command(ctx,'plan',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);
   if(input.expectedVersion!==(r.current_plan_version??0))fail('REVISION_CONFLICT','Plan version changed',409,true);
   if(['archived','validated','executing','blocked','suspended'].includes(r.state))fail('INVALID_TRANSITION','Review or resume mission before revising plan',422);
   if(retrospective&&r.current_plan_version!==null)fail('INVALID_INPUT','Retrospective registration is only valid when current planVersion is null');
   const body=JSON.parse(r.body),old=plan(r),normalized=normalizeMissionPlan(input.plan,body.scope,old);
   assertNoUnsettledEffects(pid,mid);
   const leases=leaseView(pid,r);
   if(leases.some(x=>x.requiresReconciliation&&!['expired_observed'].includes(x.state)))fail('RECOVERY_REQUIRED','Release or reconcile live/unknown delegations before revising plan',409);
   let replan=null;
   if(input.failedDelegationId!==undefined){
    const id=identifier(input.failedDelegationId),failure=leases.find(x=>x.delegationId===id);
    if(!old||!failure||failure.planVersion!==old.version||!['failed','expired','expired_observed','cancelled'].includes(failure.state))fail('INVALID_INPUT','Replan requires a failed or expired delegation of current plan');
    const priorTask=old.tasks.find(t=>t.id===failure.taskId),nextTask=normalized.tasks.find(t=>t.id===failure.taskId);
    if(!priorTask||!nextTask||digest({title:priorTask.title,dependsOn:priorTask.dependsOn,work:priorTask.work??null})===digest({title:nextTask.title,dependsOn:nextTask.dependsOn,work:nextTask.work??null}))fail('INVALID_INPUT','Describe changed approach in existing task title or dependencies');
    replan={failedDelegationId:id,taskId:failure.taskId,priorPlanVersion:old.version,priorPlanHash:old.hash,declaredEvidenceRefs:failure.evidenceRefs,priorResultIds:db.prepare('SELECT result_id FROM mission_criterion_results WHERE project_id=? AND mission_id=? AND plan_version=? AND task_id=? ORDER BY rowid LIMIT 200').all(pid,mid,old.version,failure.taskId).map(x=>x.result_id)};
   }
   // Carry only exact unchanged tasks whose complete predecessor chain is also
   // retained, with the original creator receipt and observed baseline intact.
   const carryForward=[];
   if(old&&baseline.status==='observed'&&digest(baseline)===digest(old.baseline)){
    const accepted=new Set(currentTaskAcceptances(pid,r,body,old,baseline,blockers(pid,r))),retained=new Set();
    for(let i=0;i<normalized.tasks.length;i++)for(const t of normalized.tasks){
     if(retained.has(t.id)||!accepted.has(t.id)||t.dependsOn.some(d=>!retained.has(d)))continue;
     const prior=old.tasks.find(x=>x.id===t.id);if(!prior||digest(prior)!==digest(t))continue;
     const historical=old.carryForward?.find(x=>x.taskId===t.id),receipt=historical?.receipt??(body.taskAcceptances??[]).find(x=>x.taskId===t.id&&x.planHash===old.hash);
     if(!receipt)continue;
     carryForward.push({taskId:t.id,originPlanVersion:historical?.originPlanVersion??old.version,originPlanHash:historical?.originPlanHash??old.hash,receipt});retained.add(t.id);
    }
   }
   const version=(r.current_plan_version??0)+1,at=now();
   const provenance=retrospective?{kind:'retrospective_recovery',preRegistered:false,registeredRetrospectivelyAt:at,historicalPreRegistrationPreservedAbsent:true}:{kind:'pre_registered',preRegistered:true};
   const payload={...normalized,baseline,reason,createdAt:at,provenance,...(carryForward.length?{carryForward}:{}),...(replan?{replan}: {})},hash=digest(payload);
   db.prepare('INSERT INTO mission_plans(project_id,mission_id,version,hash,body) VALUES(?,?,?,?,?)').run(pid,mid,version,hash,JSON.stringify(payload));
   const next=update(r,'planned',body,version);journal(ctx,next,'plan_revised',{version,hash,revision:next.revision,previousVersion:r.current_plan_version,provenance,carriedTaskIds:carryForward.map(x=>x.taskId),...(replan?{replan}: {})},events);
   if(old){
    // Replanning never silently clears a blocking Council decision. Preserve
    // the old record and start a new consultation bound to the new plan.
    for(const q of pendingCouncil(pid,r,old)){
     const requestId='cnl-'+randomUUID(),replacement={...q,requestId,planVersion:version,planHash:hash,supersedesRequestId:q.requestId,requesterPrincipalId:ctx.principalId,requesterIdentityStatus:'authenticated_project_principal_not_native_instance',requesterSessionId:null,requesterRunId:null,deadlineAt:null,opinions:[],divergences:[],resolution:null,appeals:[],evidenceRefs:[],state:'open',revision:1,createdAt:at,updatedAt:at};
     db.prepare('INSERT INTO council_requests VALUES(?,?,?,?,?,?,?,?,?)').run(pid,requestId,replacement.tier,'open',1,JSON.stringify(replacement),digest(replacement),at,at);
     journal(ctx,next,'council_reissued',{requestId,previousRequestId:q.requestId,planVersion:version,taskId:q.taskId,blocking:true},events);
    }
    const priorQuestions=db.prepare("SELECT question_id,body FROM mission_questions WHERE project_id=? AND mission_id=? AND plan_version=? AND state<>'acknowledged'").all(pid,mid,old.version);
    for(const q of priorQuestions){
     const previous=JSON.parse(q.body);if(!previous.blocking)continue;
     const qid=randomUUID(),replacement={...previous,planVersion:version,openedAt:now(),openedBy:ctx.principalId,supersedesQuestionId:q.question_id,expiresAt:null};
     db.prepare("INSERT INTO mission_questions VALUES(?,?,?,?,0,'open',?)").run(pid,qid,mid,version,JSON.stringify(replacement));
     journal(ctx,next,'question_reissued',{questionId:qid,previousQuestionId:q.question_id,planVersion:version,taskId:previous.taskId,blocking:true},events);
    }
   }
   return view(next);
  });
 }
 function bind(ctx,mid,input,key){
  assertShape(input,['expectedRevision','sessionId','runId','replacePrimary','expectedPrimaryVersion'],['expectedRevision','sessionId']);
  const session=identifier(input.sessionId),run=input.runId===undefined?null:identifier(input.runId),replace=input.replacePrimary===true;
  if(input.replacePrimary!==undefined&&typeof input.replacePrimary!=='boolean')fail('INVALID_INPUT','Invalid replacePrimary');
  if(replace)assertRevision(input.expectedPrimaryVersion);
  return command(ctx,'bind',key,{mid,session,run,replace,expectedPrimaryVersion:input.expectedPrimaryVersion??null,expectedRevision:input.expectedRevision},(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);
   if(r.state==='archived'||session==='unattributed'||run==='unattributed')fail('INVALID_TRANSITION','Explicit observed session/run required',422);
   const primary=db.prepare("SELECT * FROM session_bindings WHERE project_id=? AND session_id=? AND is_primary=1 AND state='active'").get(pid,session);
   if(primary&&primary.mission_id!==mid&&(!replace||input.expectedPrimaryVersion!==primary.binding_version))fail('REVISION_CONFLICT','Session already has a primary mission; explicit replacement with current binding version required',409);
   if(run){
    const exists=db.prepare('SELECT mission_id FROM mission_run_links WHERE project_id=? AND session_id=? AND run_id=?').get(pid,session,run);
    if(exists&&exists.mission_id!==mid)fail('REVISION_CONFLICT','Run already linked to another mission',409);
    if(!exists)db.prepare("INSERT INTO mission_run_links VALUES(?,?,?,?,'explicit')").run(pid,session,run,mid);
   }
   if(!primary||primary.mission_id!==mid){
    if(primary)db.prepare("UPDATE session_bindings SET state='superseded' WHERE project_id=? AND session_id=? AND binding_version=?").run(pid,session,primary.binding_version);
    const v=db.prepare('SELECT COALESCE(MAX(binding_version),0)+1 AS v FROM session_bindings WHERE project_id=? AND session_id=?').get(pid,session).v;
    db.prepare("INSERT INTO session_bindings VALUES(?,?,?,?,1,'active')").run(pid,session,v,mid);
   }
   const next=update(r,r.state,JSON.parse(r.body));journal(ctx,next,'session_bound',{sessionId:session,runId:run,replacedMissionId:primary&&primary.mission_id!==mid?primary.mission_id:null,attribution:'explicit',revision:next.revision},events);return view(next);
  });
 }
 function transition(ctx,mid,input,key){
  assertShape(input,['expectedRevision','targetState','reason']);const reason=shortText(input.reason,500);
  const p=projectOf(ctx),request={mid,...input,reason},previous=retry(ctx,'transition',key,request);if(previous)return previous;
  const preRow=mission(p,mid),preBody=JSON.parse(preRow.body);
  const live=baselineFor(p,{scope:preBody.scope});
  return command(ctx,'transition',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);const body=JSON.parse(r.body),target=input.targetState;
   if(target==='validated')fail('POLICY_DENIED','Validation cannot be declared; reviewed acceptance activation pending',403);
   const fallbackResume=!body.resumeState?(r.current_plan_version?'planned':'preparing'):body.resumeState;
   const resume=['blocked','suspended'].includes(r.state)&&fallbackResume===target;
   const canUserArchive=target==='archived'&&['preparing','planned','review','implemented','awaiting_creator','blocked','suspended','validated'].includes(r.state);
   if(resume||target==='archived'||target==='implemented')assertNoUnsettledEffects(pid,mid);
   let permission=null;
   if(target==='archived'&&ctx.kind!=='local_user'){
    permission=archivePermission(ctx,settingsFor?.(pid),view(r));
    if(!permission)fail('POLICY_DENIED','Archive requires local user',403);
   }
   if(target==='archived'&&!permission){requireCoreAction(ctx,{operationKind:'mission.archive',missionId:mid,planVersion:r.current_plan_version,targetHash:plan(r)?.hash??null});}
   if(!resume&&!canUserArchive&&!TRANSITIONS[r.state].includes(target))fail('INVALID_TRANSITION',`Transition from "${r.state}" to "${target}" not permitted (allowed: ${['blocked','suspended'].includes(r.state)?fallbackResume:TRANSITIONS[r.state].filter(s=>s!=='validated').join(', ')||'none'})`,422);
   if(target==='implemented'&&blockers(pid,r).length)fail('INVALID_TRANSITION','Blocking decisions not acknowledged',422);
   if(target==='executing'&&(!plan(r)||live.status!=='observed'||digest(live)!==digest(plan(r).baseline))){
    const extra=live.status==='unknown'?` [liveBaseline.status=unknown, reason=${live.reason??'unknown'}${live.diagnostics?.hint?`: ${live.diagnostics.hint}`:''}]`:'';
    fail('STALE_BASELINE',`Observe matching plan baseline before execution (call revise_mission_plan with reason "refresh baseline" if workspace changed)${extra}`,409);
   }
   if(target==='executing')preflight?.(ctx,view(r));
   if(['blocked','suspended'].includes(target))body.resumeState=r.state;else if(resume)delete body.resumeState;
   if(target==='archived'){
    const validated=r.state==='validated'&&!body.humanHomologation?false:r.state==='validated';
    body.archive={archivedFromState:r.state,closureKind:validated?'validated_archive':'unvalidated_archive',validated,archivedAt:now(),archivedBy:ctx.principalId,...(permission?{permission}:{}),reason};
   }
   const next=update(r,target,body);journal(ctx,next,'state_changed',{from:r.state,to:target,reason,revision:next.revision,...(target==='archived'?{closureKind:body.archive.closureKind,...(permission?{permission}:{})}:{})},events);return view(next);
  });
 }
 function recordManualEvidence(ctx,mid,input,key){
  if(ctx.kind!=='local_user')fail('POLICY_DENIED','Manual homologation evidence requires local user',403);
  assertShape(input,['expectedRevision','planVersion','taskId','criterionId','outcome','notes','evidenceRefs'],['expectedRevision','planVersion','taskId','criterionId','outcome','notes']);
  if(!['passed','failed'].includes(input.outcome))fail('INVALID_INPUT','Outcome must be passed or failed');
  const notes=shortText(input.notes,2000),refs=Array.isArray(input.evidenceRefs)?input.evidenceRefs.map(x=>shortText(x,500)).slice(0,20):[];
  return command(ctx,'manual_evidence',key,{mid,...input,notes,evidenceRefs:refs},(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);
   if(['archived','validated'].includes(r.state))fail('INVALID_TRANSITION','Closed mission is read-only',422);
   const cp=plan(r);
   if(!cp||cp.version!==input.planVersion)fail('REVISION_CONFLICT','Plan version mismatch',409,true);
   if(cp.carryForward?.some(x=>x.taskId===input.taskId))fail('POLICY_DENIED','Carried criterion is immutable; revise plan if evidence has changed',409);
   const task=cp.tasks.find(t=>t.id===input.taskId),crit=task?.criteria.find(c=>c.id===input.criterionId);
   if(!crit)fail('NOT_FOUND','Criterion not found in plan',404);
   if(crit.type!=='human')fail('POLICY_DENIED','Technical criteria require a deterministic checker receipt',403);
   const body=JSON.parse(r.body),live=baselineFor(pid,{scope:body.scope});
   if(live.status!=='observed'||digest(live)!==digest(cp.baseline))fail('STALE_BASELINE','Manual evidence requires the current observed plan baseline',409);
   const evidenceId=randomUUID(),at=now();
   const record={evidenceId,planVersion:cp.version,planHash:cp.hash,baselineDigest:digest(live),...(task.work?.mode==='contribution'?{artifact:expeditionArtifact(pid,view(r),task.id).binding}:{}),taskId:task.id,criterionId:crit.id,outcome:input.outcome,notes,evidenceRefs:refs,actor:'local-user',at};
   body.manualEvidence=[...(body.manualEvidence??[]),record];
   const e=journal(ctx,r,'manual_evidence_recorded',record,events,[evidenceId]);
   db.prepare('INSERT INTO evidence(evidence_id,scope_id,event_id,kind,provenance,baseline_digest,artifact_hash,coverage_json,body) VALUES(?,?,?,?,?,?,?,?,?)').run(evidenceId,r.scope_id,e.eventId,'human_homologation','local_user_manual_homologation',cp.baseline?.dirtyDigest??'0'.repeat(64),digest(record),JSON.stringify({complete:true,criterionId:crit.id}),JSON.stringify(record));
   const next=update(r,r.state,body);
   return {recorded:true,evidenceId,record,mission:view(next)};
  });
 }
 function validateMission(ctx,mid,input,key){
  if(ctx.kind!=='local_user')fail('POLICY_DENIED','Human homologation requires local user',403);
  assertShape(input,['expectedRevision','expectedPlanVersion','expectedPlanHash','reason','evidenceRefs','acceptAllHumanCriteria','acceptCriterionIds'],['expectedRevision','reason']);
  if(input.acceptAllHumanCriteria!==undefined&&typeof input.acceptAllHumanCriteria!=='boolean')fail('INVALID_INPUT','acceptAllHumanCriteria must be boolean');
  if(input.acceptCriterionIds!==undefined&&(!Array.isArray(input.acceptCriterionIds)||input.acceptCriterionIds.some(x=>typeof x!=='string'||!x.trim())))fail('INVALID_INPUT','acceptCriterionIds must be an array of criterion IDs');
  const reason=shortText(input.reason,1000),refs=Array.isArray(input.evidenceRefs)?input.evidenceRefs.map(x=>shortText(x,500)).slice(0,20):[];
  return command(ctx,'validate',key,{mid,...input,reason,evidenceRefs:refs},(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);
   if(r.state==='archived')fail('INVALID_TRANSITION','Archived mission cannot be validated',422);
   assertNoUnsettledEffects(pid,mid);
   if(!['implemented','review'].includes(r.state))fail('INVALID_TRANSITION','Mission must be in implemented or review state before human validation',422);
   if(blockers(pid,r).length)fail('INVALID_TRANSITION','Blocking decisions not acknowledged',422);
   const cp=plan(r);
   if(!cp)fail('INVALID_TRANSITION','Cannot validate mission without a registered plan',422);
   requireCoreAction(ctx,{operationKind:'mission.validate',missionId:mid,planVersion:cp.version,targetHash:cp.hash});
   if(input.expectedPlanVersion!==undefined&&input.expectedPlanVersion!==cp.version)fail('REVISION_CONFLICT','Plan version changed; review the current plan before validating',409,true);
   if(input.expectedPlanHash!==undefined&&input.expectedPlanHash!==cp.hash)fail('REVISION_CONFLICT','Plan hash changed; review the current plan before validating',409,true);
   const body=JSON.parse(r.body);
   if(cp.tasks.some(t=>t.work)&&(input.acceptAllHumanCriteria===true||input.acceptCriterionIds?.length))fail('POLICY_DENIED','Expedition requires individually reviewed human criteria and task acceptance',403);
   const critIndex=new Map();
   for(const t of cp.tasks)for(const c of t.criteria)critIndex.set(c.id,{task:t,crit:c});
   const groupedIds=[];
   if(Array.isArray(input.acceptCriterionIds)){
    for(const cid of input.acceptCriterionIds){
     const hit=critIndex.get(cid);
     if(!hit)fail('NOT_FOUND',`Criterion "${cid}" not found in plan v${cp.version}`,404);
     if(hit.crit.type!=='human')fail('POLICY_DENIED',`Criterion "${cid}" is technical and cannot be accepted without deterministic evidence`,403);
     groupedIds.push(hit);
    }
   }else if(input.acceptAllHumanCriteria===true){
    for(const t of cp.tasks)for(const c of t.criteria)if(c.type==='human')groupedIds.push({task:t,crit:c});
   }
   const groupedAcceptedCriteria=[];
   for(const {task,crit} of groupedIds){
    const existing=(body.manualEvidence??[]).filter(m=>m.planVersion===cp.version&&m.taskId===task.id&&m.criterionId===crit.id).at(-1);
    if(existing?.outcome==='passed')continue;
    if(existing?.outcome==='failed')fail('INVALID_TRANSITION','Failed human criterion must be explicitly rechecked: '+crit.id,422);
    const evidenceId=randomUUID(),at=now();
    const record={evidenceId,planVersion:cp.version,taskId:task.id,criterionId:crit.id,outcome:'passed',notes:reason,evidenceRefs:refs,actor:'local-user',groupedHomologation:true,at};
    body.manualEvidence=[...(body.manualEvidence??[]),record];
    const ev=journal(ctx,r,'manual_evidence_recorded',record,events,[evidenceId]);
    db.prepare('INSERT INTO evidence(evidence_id,scope_id,event_id,kind,provenance,baseline_digest,artifact_hash,coverage_json,body) VALUES(?,?,?,?,?,?,?,?,?)').run(evidenceId,r.scope_id,ev.eventId,'human_homologation','local_user_manual_homologation',cp.baseline?.dirtyDigest??'0'.repeat(64),digest(record),JSON.stringify({complete:true,criterionId:crit.id}),JSON.stringify(record));
    groupedAcceptedCriteria.push({taskId:task.id,criterionId:crit.id,evidenceId});
   }
   const gates=computeClosureGates(pid,r,body,cp,blockers(pid,r),[]);
   if(gates.failedHumanCriteria.length)fail('INVALID_TRANSITION',`Failed human criterion blocks validation: ${gates.failedHumanCriteria.map(x=>x.criterionId).join(', ')}`,422);
   if(gates.failedTechnicalCriteria.length)fail('INVALID_TRANSITION',`Failed technical criterion blocks validation: ${gates.failedTechnicalCriteria.map(x=>x.criterionId).join(', ')}`,422);
   if(gates.pendingTechnicalCriteria.length)fail('INVALID_TRANSITION',`Missing technical evidence blocks validation: ${gates.pendingTechnicalCriteria.map(x=>x.criterionId).join(', ')}`,422);
   if(gates.pendingHumanCriteria.length)fail('INVALID_TRANSITION',`Pending human criteria block validation: ${gates.pendingHumanCriteria.map(x=>x.criterionId).join(', ')}`,422);
   const closureEvidence=verifyClosureReceipts(pid,r,body,cp);
   const explicit=cp.tasks.some(t=>t.work);
   if(explicit&&currentTaskAcceptances(pid,r,body,cp,baselineFor(pid,{scope:body.scope}),blockers(pid,r)).length!==cp.tasks.length)fail('INSUFFICIENT_EVIDENCE','Every explicit Expedition task needs current individual acceptance',422);
   if(cp.tasks.some(t=>t.work?.mode==='contribution')){
    if(!expeditionFinal)fail('CAPABILITY_UNAVAILABLE','Integration verifier unavailable',503);
    closureEvidence.integration=expeditionFinal(pid,view(r));
   }
   body.humanHomologation={approved:true,planVersion:cp.version,planHash:cp.hash,missionRevision:r.revision+1,reason,evidenceRefs:refs,groupedAcceptedCriteria,closureEvidence,actor:'local-user',at:now()};
   const next=update(r,'validated',body);
   journal(ctx,next,'state_changed',{from:r.state,to:'validated',reason,planVersion:cp.version,planHash:cp.hash,actor:'local-user',revision:next.revision},events,refs);
   return view(next);
  });
 }
 function read(ctx,mid){return view(mission(projectOf(ctx),mid))}
 function list(ctx,{cursor=null,limit=50}={}){
  const p=projectOf(ctx);if(!Number.isSafeInteger(limit)||limit<1||limit>200)fail('INVALID_INPUT','Invalid page');if(cursor!==null)identifier(cursor);
  const rows=db.prepare('SELECT * FROM missions WHERE project_id=? AND mission_id>? ORDER BY mission_id LIMIT ?').all(p,cursor??'',limit+1);
  return {items:rows.slice(0,limit).map(view),nextCursor:rows.length>limit?rows[limit-1].mission_id:null};
 }
 function question(p,qid){
  const row=db.prepare('SELECT * FROM mission_questions WHERE project_id=? AND question_id=?').get(p,identifier(qid));if(!row)fail('NOT_FOUND','Question not found',404);return row;
 }
 function questionView(row){
  const body=JSON.parse(row.body),m=mission(row.project_id,row.mission_id);
  const answer=db.prepare('SELECT body FROM mission_answers WHERE project_id=? AND question_id=? ORDER BY revision DESC LIMIT 1').get(row.project_id,row.question_id);
  return {...body,questionId:row.question_id,state:row.state,revision:row.revision,stale:m.current_plan_version!==row.plan_version||m.state==='archived',expired:!!body.expiresAt&&Date.parse(body.expiresAt)<=Date.parse(now()),answer:answer?JSON.parse(answer.body):null};
 }
 function liveQuestion(p,qid,expectedRevision,version){
  const q=question(p,qid),v=questionView(q);assertRevision(expectedRevision);
  if(q.revision!==expectedRevision||q.plan_version!==version||v.stale)fail('REVISION_CONFLICT','Question/plan revision changed',409,true);
  if(v.expired)fail('INVALID_TRANSITION','Question expired; open a new question',422);
  return {q,v,m:mission(p,q.mission_id)};
 }
 function openQuestion(ctx,input,key){
  const body=normalizeMissionQuestion(input);
  return command(ctx,'question',key,body,(p,events)=>{
   const m=mission(p,body.missionId),cp=plan(m);
   if(!cp||cp.version!==body.planVersion||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Question requires current plan',409);
   if(body.taskId&&!cp.tasks.some(t=>t.id===body.taskId))fail('INVALID_INPUT','Unknown task');
   if(body.expiresAt&&Date.parse(body.expiresAt)<=Date.parse(now()))fail('INVALID_INPUT','Question expiry must be future');
   const qid=randomUUID();
   db.prepare("INSERT INTO mission_questions VALUES(?,?,?,?,0,'open',?)").run(p,qid,m.mission_id,cp.version,JSON.stringify({...body,openedAt:now(),openedBy:ctx.principalId}));
   journal(ctx,m,'question_opened',{questionId:qid,planVersion:cp.version,taskId:body.taskId,blocking:body.blocking},events);return questionView(question(p,qid));
  });
 }
 function answerQuestion(ctx,qid,input,key){
  if(ctx.kind!=='local_user')fail('POLICY_DENIED','Only local user can answer a consultation',403);
  assertShape(input,['expectedRevision','planVersion','action','choiceId','notes'],['expectedRevision','planVersion','action']);
  if(!['choose','defer'].includes(input.action)||input.action==='choose'&&typeof input.choiceId!=='string'||input.action==='defer'&&input.choiceId!=null)fail('INVALID_INPUT','Invalid decision action');
  const notes=input.notes==null||input.notes===''?'':shortText(input.notes,2000);
  return command(ctx,'answer',key,{qid,...input,notes},(p,events)=>{
   const {q,v,m}=liveQuestion(p,qid,input.expectedRevision,input.planVersion);
   if(!['open','deferred'].includes(q.state))fail('INVALID_TRANSITION','Question already answered',422);
   if(input.action==='choose'&&!v.options.some(o=>o.id===input.choiceId))fail('INVALID_INPUT','Unknown option');
   const next=q.revision+1,answerId=randomUUID(),state=input.action==='defer'?'deferred':'answered';
   const answer={answerId,action:input.action,choiceId:input.choiceId??null,notes,actorRef:'local-user',at:now(),planVersion:q.plan_version,revision:next,technicalValidation:false};
   db.prepare('INSERT INTO mission_answers VALUES(?,?,?,?,?,?)').run(p,qid,answerId,next,'local-user',JSON.stringify(answer));
   if(db.prepare('UPDATE mission_questions SET state=?,revision=? WHERE project_id=? AND question_id=? AND revision=?').run(state,next,p,qid,q.revision).changes!==1)fail('REVISION_CONFLICT','Question changed',409,true);
   journal(ctx,m,'question_answered',{questionId:qid,answerId,planVersion:q.plan_version,action:input.action,revision:next},events);return questionView(question(p,qid));
  });
 }
 function acknowledgeQuestion(ctx,qid,input,key){
  assertShape(input,['expectedRevision','planVersion','answerId','sessionId']);identifier(input.answerId);identifier(input.sessionId);
  return command(ctx,'ack',key,{qid,...input},(p,events)=>{
   const {q,v,m}=liveQuestion(p,qid,input.expectedRevision,input.planVersion);
   if(q.state!=='answered'||v.answer?.answerId!==input.answerId)fail('INVALID_TRANSITION','Answer not deliverable',422);
   const bound=db.prepare("SELECT 1 FROM session_bindings WHERE project_id=? AND mission_id=? AND session_id=? AND state='active' AND is_primary=1").get(p,m.mission_id,input.sessionId);
   if(!bound)fail('SCOPE_DENIED','Explicit active session binding required',403);
   const next=q.revision+1;
   if(db.prepare("UPDATE mission_questions SET state='acknowledged',revision=? WHERE project_id=? AND question_id=? AND revision=?").run(next,p,qid,q.revision).changes!==1)fail('REVISION_CONFLICT','Question changed',409,true);
   journal(ctx,m,'question_acknowledged',{questionId:qid,answerId:input.answerId,sessionId:input.sessionId,planVersion:q.plan_version,revision:next},events);return questionView(question(p,qid));
  });
 }
 function questions(ctx,mid,{cursor=null,limit=50}={}){
  const p=projectOf(ctx);mission(p,mid);
  if(!Number.isSafeInteger(limit)||limit<1||limit>200)fail('INVALID_INPUT','Invalid page');if(cursor!==null)identifier(cursor);
  const rows=db.prepare('SELECT * FROM mission_questions WHERE project_id=? AND mission_id=? AND question_id>? ORDER BY question_id LIMIT ?').all(p,mid,cursor??'',limit+1);
  return {items:rows.slice(0,limit).map(questionView),nextCursor:rows.length>limit?rows[limit-1].question_id:null};
 }
 function pendingCouncil(p,m,cp){
  if(!cp||!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='council_requests'").get())return [];
  const requests=db.prepare("SELECT * FROM council_requests WHERE project_id=? AND json_extract(body,'$.missionId')=? AND json_extract(body,'$.planVersion')=? AND json_extract(body,'$.blocking')=1").all(p,m.mission_id,cp.version);
  return requests.map(row=>{
   const q=JSON.parse(row.body);
   if(digest(q)!==row.body_hash||q.projectId!==p||q.requestId!==row.request_id||q.state!==row.state||q.revision!==row.revision||q.tier!==row.tier||q.planHash!==cp.hash||!cp.tasks.some(t=>t.id===q.taskId))fail('INTEGRITY_FAILED','Blocking Council request integrity failed',422);
   return q;
  }).filter(q=>q.state!=='resolved'||q.resolution?.authority!=='local_user'||q.resolution?.outcome!=='resolved'||!q.resolution?.verifiedEvidenceRefs?.length);
 }
 function blockers(p,m){
  if(!m.current_plan_version)return [];
  // Unacknowledged decisions block only their declared task and descendants.
  // Expiry is not approval; expired questions stay blocked until replan.
  const rows=db.prepare("SELECT body FROM mission_questions WHERE project_id=? AND mission_id=? AND plan_version=? AND state<>'acknowledged'").all(p,m.mission_id,m.current_plan_version);
  const cp=plan(m),tasks=cp.tasks,blocked=new Set(rows.map(r=>JSON.parse(r.body)).filter(q=>q.blocking).map(q=>q.taskId));
  for(const q of pendingCouncil(p,m,cp))blocked.add(q.taskId);
  for(let i=0;i<tasks.length;i++)for(const t of tasks)if(t.dependsOn.some(d=>blocked.has(d)))blocked.add(t.id);
  return [...blocked].sort();
 }
 function resume(ctx,mid){
  const p=projectOf(ctx),r=mission(p,mid),m=view(r),live=baselineFor(p,{scope:m.scope});
  const bindings=db.prepare('SELECT session_id AS sessionId,binding_version AS version,state FROM session_bindings WHERE project_id=? AND mission_id=? ORDER BY session_id,binding_version LIMIT 200').all(p,mid);
  const runs=db.prepare('SELECT session_id AS sessionId,run_id AS runId,attribution FROM mission_run_links WHERE project_id=? AND mission_id=? ORDER BY session_id,run_id LIMIT 200').all(p,mid);
  const blockingTaskIds=blockers(p,r),acceptedTaskIds=currentTaskAcceptances(p,r,JSON.parse(r.body),m.plan,live,blockingTaskIds);
  const taskAuthorities=taskAuthorityFor&&m.plan?m.plan.tasks.map(t=>({taskId:t.id,...taskAuthorityFor(ctx,{missionId:mid,planVersion:m.plan.version,planHash:m.plan.hash,taskId:t.id})})):[];
  const authorityBlockedTaskIds=taskAuthorities.filter(t=>!t.authorized).map(t=>t.taskId);
  return {mission:m,capacity:settingsFor?.(p)?.budget??null,questions:questions(ctx,mid),blockingTaskIds,acceptedTaskIds,taskAuthorities,authorityBlockedTaskIds,liveBaseline:live,baselineChanged:!m.plan||live.status!=='observed'||digest(live)!==digest(m.plan.baseline),bindings,runs,leaseReconciliation:leaseView(p,r),diagnostics:diagnoseRow(p,r,{live,acceptedTaskIds}),limitations:['Bindings explicitly declared; not host observation','Acceptance activation pending independent review','Lease history is observational; never regrants ownership.']};
 }
 function checkCriterion(ctx,mid,input,key){
  assertShape(input,['expectedRevision','planVersion','taskId','criterionId']);const p=projectOf(ctx);
  const request={mid,...input},previous=retry(ctx,'check',key,request);if(previous)return previous;
  const initial=mission(p,mid);checkRev(initial,input.expectedRevision);const initialPlan=plan(initial);if(!initialPlan||!taskReviewAllowed(initial,initialPlan,input.taskId))fail('INVALID_TRANSITION','Current reviewable task required',422);
  assertNoUnsettledEffects(p,mid,input.taskId);
  if(initial.state==='executing'&&leaseView(p,initial).some(d=>d.taskId===input.taskId&&d.requiresReconciliation&&!['expired_observed'].includes(d.state)))fail('RECOVERY_REQUIRED','Release task lease before evaluating criterion',409);
  if(initialPlan.version!==input.planVersion)fail('REVISION_CONFLICT','Plan version changed',409,true);
  if(initialPlan.carryForward?.some(x=>x.taskId===input.taskId))fail('POLICY_DENIED','Carried criterion is immutable; revise plan if evidence has changed',409);
  const criterion=initialPlan.tasks.find(t=>t.id===input.taskId)?.criteria.find(c=>c.id===input.criterionId);
  if(!criterion||criterion.type!=='technical'||!['file_sha256','unity_test','unity_compile','pending_checker'].includes(criterion.check.kind))fail('CAPABILITY_UNAVAILABLE','Only exact-file SHA-256 and observed Unity NUnit criteria supported; other checkers remain pending',503);
  // Capture the live bytes outside the SQLite transaction, then CAS the plan.
  const before=baselineFor(p,{scope:JSON.parse(initial.body).scope});
  if(before.status!=='observed'||digest(before)!==digest(initialPlan.baseline)){
   const extra=before.status==='unknown'?` [liveBaseline.status=unknown, reason=${before.reason??'unknown'}${before.diagnostics?.hint?`: ${before.diagnostics.hint}`:''}]`:'';
   fail('STALE_BASELINE',`Plan baseline differs from live workspace. Revise the plan baseline via revise_mission_plan(expectedRevision, expectedVersion, plan, reason: "refresh baseline") in review/planned state before re-checking.${extra}`,409);
  }
  const task=initialPlan.tasks.find(t=>t.id===input.taskId);
  const unity=['unity_test','unity_compile'].includes(criterion.check.kind),guardian=criterion.check.kind==='pending_checker';
  if(guardian&&task.work?.mode!=='contribution')fail('CAPABILITY_UNAVAILABLE','Guardian requires owned contribution artifact',422);
  const observed=guardian?expeditionGuardian(p,view(initial),task.id,criterion):unity?expeditionUnity(p,view(initial),task.id,criterion):task.work?.mode==='contribution'?expeditionFile(p,view(initial),task.id,criterion.check.path):(task.work&&expeditionReadFile?expeditionReadFile(p,view(initial),task.id,criterion.check.path):null)??inspectFile(p,criterion.check.path);
  if((!unity&&!guardian&&observed?.path!==criterion.check.path)||!/^[a-f0-9]{64}$/.test(observed.sha256??''))fail('INSUFFICIENT_EVIDENCE','Invalid file observation',422);
  const after=baselineFor(p,{scope:JSON.parse(initial.body).scope});
  return command(ctx,'check',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);const cp=plan(r);
   if(!cp||cp.version!==input.planVersion||cp.hash!==initialPlan.hash||!taskReviewAllowed(r,cp,input.taskId))fail('REVISION_CONFLICT','Check requires current reviewable task',409);
   assertNoUnsettledEffects(pid,mid,input.taskId);
   if(r.state==='executing'&&leaseView(pid,r).some(d=>d.taskId===input.taskId&&d.requiresReconciliation&&!['expired_observed'].includes(d.state)))fail('RECOVERY_REQUIRED','Release task lease before evaluating criterion',409);
   const evidenceId=randomUUID(),resultId=randomUUID();
   const receipt={evidenceId,scopeId:r.scope_id,missionId:mid,planVersion:cp.version,planHash:cp.hash,taskId:input.taskId,criterionId:criterion.id,criterionHash:digest(criterion),baselineDigest:digest(before),observedSha256:observed.sha256,...(observed.artifact?{artifact:observed.artifact}:{}),...(guardian?{issuer:'core-static-guardian-v1',trustClass:'deterministic_scoped_guardian',coverage:observed.guardian.coverage,guardian:observed.guardian,status:observed.guardian.status}:unity?{issuer:criterion.check.kind==='unity_compile'?'core-unity-compile-v1':'core-unity-nunit-v1',trustClass:'observed_authorized_unity_cli',coverage:{complete:true,mode:observed.unity.mode},unity:observed.unity,status:'passed'}:{issuer:'core-file-sha256-v1',trustClass:'deterministic_exact_file',coverage:{complete:true,path:criterion.check.path},status:observed.sha256===criterion.check.sha256?'passed':'failed'}),capturedAt:now()};
   const acceptance=evaluateAcceptance({criterion,planHash:cp.hash,planVersion:cp.version,missionId:mid,taskId:input.taskId,baseline:cp.baseline,liveBaseline:after,receipt,scopeId:r.scope_id});
   const e=journal(ctx,r,'criterion_evaluated',{planVersion:cp.version,taskId:input.taskId,criterionId:criterion.id,resultId,accepted:acceptance.accepted,gateVersion},events,[evidenceId]);
   db.prepare('INSERT INTO evidence(evidence_id,scope_id,event_id,kind,provenance,baseline_digest,artifact_hash,coverage_json,body) VALUES(?,?,?,?,?,?,?,?,?)').run(evidenceId,r.scope_id,e.eventId,'criterion_check',guardian?'core_static_guardian_v1':criterion.check.kind==='unity_compile'?'core_unity_compile_v1':unity?'core_unity_nunit_v1':'core_file_sha256_v1',receipt.baselineDigest,receipt.observedSha256,JSON.stringify(receipt.coverage),JSON.stringify(receipt));
   db.prepare('INSERT INTO mission_criterion_results VALUES(?,?,?,?,?,?,?,?,?)').run(pid,mid,cp.version,input.taskId,criterion.id,resultId,evidenceId,acceptance.accepted?1:0,JSON.stringify(acceptance));
   return {...acceptance,resultId,planVersion:cp.version,missionId:mid,activation:'blocked_pending_independent_review'};
  });
 }
 function previewPlanning(ctx,mid,observed=null){
  const p=projectOf(ctx),r=mission(p,mid),snapshot=observed??resume(ctx,mid);
  if(snapshot.mission.revision!==r.revision)fail('REVISION_CONFLICT','Mission changed during strategy preview',409,true);
  const receipts=results(ctx,mid),leases=leaseView(p,r),base=planStrategy(snapshot,receipts,leases);
  let entries=[],catalogAvailable=true;
  try{entries=catalogFor(p);if(!Array.isArray(entries))throw Error('Catalog unavailable')}catch{catalogAvailable=false;}
  const planning=buildMissionPlanningProjection(snapshot,receipts,leases,entries);
  const settings=settingsFor?.(p);const guidance=settings?selectAdaptiveStrategy({resume:snapshot,results:receipts,delegations:leases,capabilities:{parallelSupported:snapshot.capacity?.observedPeak>1,parallelAuthorized:snapshot.capacity?.workers>1},efficiencyProfile:settings.settings.efficiency,quotaManagementEnabled:false}):null;
  return {...base,planning,catalogAvailable,...(settings?{preferences:{revision:settings.revision,recordHash:settings.recordHash,autonomy:settings.settings.autonomy,efficiency:settings.settings.efficiency,guidance},strategyHash:base.strategyHash?digest({base:base.strategyHash,settings:settings.recordHash}):null}:{})};
 }
 function recordStrategy(ctx,mid,input,key){
  assertShape(input,['expectedRevision','expectedStrategyHash','reason'],['expectedRevision','reason']);const p=projectOf(ctx),reason=shortText(input.reason,500),request={mid,...input,reason};
  const previous=retry(ctx,'strategy',key,request);if(previous)return previous;
  const observed=resume(ctx,mid);checkRev({revision:observed.mission.revision},input.expectedRevision);
  return command(ctx,'strategy',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);
   if(r.state==='archived')fail('INVALID_TRANSITION','Archived mission is read-only',422);
   const priorStrategy=db.prepare("SELECT 1 FROM events WHERE project=? AND scope_id=? AND json_extract(body,'$.eventType')='mission.strategy_recorded' LIMIT 1").get(pid,r.scope_id);
   const preview=previewPlanning(ctx,mid,observed);
   if(!preview.strategyHash)fail('INVALID_TRANSITION','Mission has no current plan; register a plan via revise_mission_plan before recording a strategy',422);
   const providedHash=input.expectedStrategyHash??null;
   if(priorStrategy){
    if(!providedHash)fail('REVISION_CONFLICT','expectedStrategyHash is required because an initial strategy already exists; call list_mission_strategy or resume_mission to inspect it',409,true);
    if(preview.strategyHash!==providedHash)fail('REVISION_CONFLICT','Strategy changed; prepare a fresh preview',409,true);
   }else if(providedHash!==null&&preview.strategyHash!==providedHash){
    fail('REVISION_CONFLICT','Strategy changed; prepare a fresh preview',409,true);
   }
   const record={strategy:preview.strategy,strategyHash:preview.strategyHash,planVersion:preview.planVersion,planHash:preview.planHash,missionRevision:preview.missionRevision,reason,taskStates:preview.tasks.map(t=>({taskId:t.taskId,state:t.state,criteria:t.criteria})),planning:preview.planning,catalogAvailable:preview.catalogAvailable,preferences:preview.preferences??null,executionAuthorized:false};
   const e=journal(ctx,r,'strategy_recorded',record,events);return {...record,eventId:e.eventId,at:e.occurredAt};
  });
 }
 function strategyHistory(ctx,mid,{cursor=0,limit=50}={}){
  const p=projectOf(ctx),r=mission(p,mid);
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isSafeInteger(limit)||limit<1||limit>100)fail('INVALID_INPUT','Invalid strategy page');
  const rows=db.prepare("SELECT cursor,body FROM events WHERE project=? AND scope_id=? AND cursor>? AND json_extract(body,'$.eventType') IN ('mission.strategy_recorded','mission.plan_revised','mission.state_changed') ORDER BY cursor LIMIT ?").all(p,r.scope_id,cursor,limit+1);
  const items=rows.slice(0,limit).map(x=>{const e=JSON.parse(x.body);return {cursor:x.cursor,eventId:e.eventId,eventType:e.eventType,at:e.occurredAt,actorRef:e.actorRef,payload:e.payload}});
  return {items,nextCursor:rows.length>limit?items.at(-1).cursor:null,limitations:['Journaled decisions and state transitions, not private reasoning or host execution evidence.']};
 }
 function handoffView(r){
  const cp=plan(r);
  const prompt='Use a skill magicarchive-mission. Retome a missão '+r.mission_id+' do projeto '+r.project_id+' pelo MCP resume_mission. Confira baseline, plano v'+(cp?.version??0)+', escopo e consultas pendentes; vincule a sessão somente se o ID real estiver disponível. Não crie outra missão nem declare validação sem evidência.';
  const binding={missionId:r.mission_id,projectId:r.project_id,missionRevision:r.revision,planHash:cp?.hash??null,prompt};
  return {...binding,handoffId:digest(binding),state:'prepared',hostDispatched:false,hostAcknowledged:false,executionAuthorized:false};
 }
 function prepareHandoff(ctx,mid){const r=mission(projectOf(ctx),mid);if(r.state==='archived')fail('INVALID_TRANSITION','Archived mission cannot be handed off',422);return handoffView(r)}
 function recordHandoff(ctx,mid,input,key){
  if(ctx?.kind!=='local_user')fail('POLICY_DENIED','Local user required',403);
  assertShape(input,['expectedRevision','expectedHandoffId','action']);
  if(input.action!=='copied')fail('POLICY_DENIED','Host dispatch/acknowledgment requires independently observed capability',403);
  return command(ctx,'handoff',key,{mid,...input},(p,events)=>{
   const r=mission(p,mid);checkRev(r,input.expectedRevision);
   if(r.state==='archived')fail('INVALID_TRANSITION','Archived mission cannot be handed off',422);
   const current=handoffView(r);
   if(current.handoffId!==input.expectedHandoffId)fail('REVISION_CONFLICT','Handoff changed; prepare again',409,true);
   const payload={handoffId:current.handoffId,missionRevision:r.revision,planHash:current.planHash,state:'copied',copyProvenance:'local_user_declared_clipboard_success',hostDispatched:false,hostAcknowledged:false,executionAuthorized:false};
   const e=journal(ctx,r,'handoff_recorded',payload,events);
   return {...payload,eventId:e.eventId,at:e.occurredAt};
  });
 }
 function results(ctx,mid){const p=projectOf(ctx),r=mission(p,mid);return db.prepare('SELECT plan_version AS planVersion,task_id AS taskId,criterion_id AS criterionId,result_id AS resultId,body FROM mission_criterion_results WHERE project_id=? AND mission_id=? ORDER BY rowid DESC LIMIT 200').all(p,r.mission_id).map(x=>({...JSON.parse(x.body),planVersion:x.planVersion,taskId:x.taskId,criterionId:x.criterionId,resultId:x.resultId}));}
 return {canArchiveByDelegation:(ctx,m)=>m.state==='validated'&&!!archivePermission(ctx,settingsFor?.(projectOf(ctx)),m),previewExpeditionDecision,create,revise,bind,transition,read,list,resume,diagnose,previewPlanning,checkCriterion,recordManualEvidence,acceptTask,validate:validateMission,results,recordStrategy,strategyHistory,prepareHandoff,recordHandoff,openQuestion,answerQuestion,acknowledgeQuestion,questions,hasActive:()=>!!db.prepare("SELECT 1 FROM missions WHERE state IN ('executing','review','blocked','awaiting_creator') LIMIT 1").get()};
}
