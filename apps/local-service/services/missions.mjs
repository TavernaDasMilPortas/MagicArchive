import {randomUUID} from 'node:crypto';
import {assertShape,assertKey,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {normalizeScope,normalizeMissionPlan,identifier,shortText,TRANSITIONS} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {evaluateAcceptance,gateVersion} from './acceptance.mjs';
export function openMissions(db,{baselineFor,inspectFile,onEvent=()=>{},isPaused=()=>false,now=()=>new Date().toISOString()}={}){
 const get=db.prepare('SELECT * FROM missions WHERE project_id=? AND mission_id=?');
 const current=db.prepare('SELECT * FROM mission_plans WHERE project_id=? AND mission_id=? AND version=?');
 const event=db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)');
 const saveOp=db.prepare('INSERT INTO operations(operation_id,scope_id,principal_id,kind,idempotency_key,input_hash,state,revision,epoch,body) VALUES(?,?,?,?,?,?,\'completed\',0,0,?)');
 const priorOp=db.prepare('SELECT input_hash,body FROM operations WHERE scope_id=? AND principal_id=? AND kind=? AND idempotency_key=?');
 const projectOf=ctx=>{
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('SCOPE_DENIED','Authenticated project required',403);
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
  const baseline=baselineFor(p);
  return command(ctx,kind,key,request,(pid,events)=>{
   if(parent)mission(pid,parent);
   const mid=randomUUID(),sid='mission:'+mid,body={...normalized,initialBaseline:baseline,createdAt:now(),updatedAt:now()};
   db.prepare("INSERT INTO scopes(scope_id,kind,parent_scope_id) VALUES(?,'mission',?)").run(sid,'project:'+pid);
   db.prepare("INSERT INTO missions(project_id,mission_id,scope_id,parent_id,state,revision,current_plan_version,body) VALUES(?,?,?,?,'preparing',0,NULL,?)").run(pid,mid,sid,parent,JSON.stringify(body));
   const r=mission(pid,mid);journal(ctx,r,parent?'branched':'created',{revision:0,parentMissionId:parent},events);return view(r);
  });
 }
 function revise(ctx,mid,input,key){
  assertShape(input,['expectedRevision','expectedVersion','plan','reason']);const reason=shortText(input.reason,500),p=projectOf(ctx);
  const request={mid,...input,reason},previous=retry(ctx,'plan',key,request);if(previous)return previous;
  const baseline=baselineFor(p);
  return command(ctx,'plan',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);
   if(input.expectedVersion!==(r.current_plan_version??0))fail('REVISION_CONFLICT','Plan version changed',409,true);
   if(['archived','validated','executing','blocked','suspended'].includes(r.state))fail('INVALID_TRANSITION','Review or resume mission before revising plan',422);
   const body=JSON.parse(r.body),old=plan(r),normalized=normalizeMissionPlan(input.plan,body.scope,old);
   const version=(r.current_plan_version??0)+1,payload={...normalized,baseline,reason,createdAt:now()},hash=digest(payload);
   db.prepare('INSERT INTO mission_plans(project_id,mission_id,version,hash,body) VALUES(?,?,?,?,?)').run(pid,mid,version,hash,JSON.stringify(payload));
   const next=update(r,'planned',body,version);journal(ctx,next,'plan_revised',{version,hash,revision:next.revision,previousVersion:r.current_plan_version},events);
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
  const live=baselineFor(p);
  return command(ctx,'transition',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);const body=JSON.parse(r.body),target=input.targetState;
   if(target==='validated')fail('POLICY_DENIED','Validation cannot be declared; reviewed acceptance activation pending',403);
   const resume=['blocked','suspended'].includes(r.state)&&body.resumeState===target;
   if(!resume&&!TRANSITIONS[r.state].includes(target))fail('INVALID_TRANSITION','Transition not permitted',422);
   if(target==='archived'&&ctx.kind!=='local_user')fail('POLICY_DENIED','Archive requires local user',403);
   if(target==='executing'&&(!plan(r)||live.status!=='observed'||digest(live)!==digest(plan(r).baseline)))fail('STALE_BASELINE','Observe matching plan baseline before execution',409);
   if(['blocked','suspended'].includes(target))body.resumeState=r.state;else if(resume)delete body.resumeState;
   const next=update(r,target,body);journal(ctx,next,'state_changed',{from:r.state,to:target,reason,revision:next.revision},events);return view(next);
  });
 }
 function read(ctx,mid){return view(mission(projectOf(ctx),mid))}
 function list(ctx,{cursor=null,limit=50}={}){
  const p=projectOf(ctx);if(!Number.isSafeInteger(limit)||limit<1||limit>200)fail('INVALID_INPUT','Invalid page');if(cursor!==null)identifier(cursor);
  const rows=db.prepare('SELECT * FROM missions WHERE project_id=? AND mission_id>? ORDER BY mission_id LIMIT ?').all(p,cursor??'',limit+1);
  return {items:rows.slice(0,limit).map(view),nextCursor:rows.length>limit?rows[limit-1].mission_id:null};
 }
 function resume(ctx,mid){
  const p=projectOf(ctx),r=mission(p,mid),m=view(r),live=baselineFor(p);
  const bindings=db.prepare('SELECT session_id AS sessionId,binding_version AS version,state FROM session_bindings WHERE project_id=? AND mission_id=? ORDER BY session_id,binding_version LIMIT 200').all(p,mid);
  const runs=db.prepare('SELECT session_id AS sessionId,run_id AS runId,attribution FROM mission_run_links WHERE project_id=? AND mission_id=? ORDER BY session_id,run_id LIMIT 200').all(p,mid);
  return {mission:m,liveBaseline:live,baselineChanged:!m.plan||live.status!=='observed'||digest(live)!==digest(m.plan.baseline),bindings,runs,limitations:['Bindings explicitly declared; not host observation','Acceptance activation pending independent review']};
 }
 function checkCriterion(ctx,mid,input,key){
  assertShape(input,['expectedRevision','planVersion','taskId','criterionId']);const p=projectOf(ctx);
  const request={mid,...input},previous=retry(ctx,'check',key,request);if(previous)return previous;
  const initial=mission(p,mid);checkRev(initial,input.expectedRevision);const initialPlan=plan(initial);if(!initialPlan||!['review','implemented'].includes(initial.state))fail('INVALID_TRANSITION','Current review/implemented plan required',422);
  if(initialPlan.version!==input.planVersion)fail('REVISION_CONFLICT','Plan version changed',409,true);
  const criterion=initialPlan.tasks.find(t=>t.id===input.taskId)?.criteria.find(c=>c.id===input.criterionId);
  if(!criterion||criterion.type!=='technical'||criterion.check.kind!=='file_sha256')fail('CAPABILITY_UNAVAILABLE','Only exact-file SHA-256 criterion supported; other checkers remain pending',503);
  // Capture the live bytes outside the SQLite transaction, then CAS the plan.
  const before=baselineFor(p);
  if(before.status!=='observed'||digest(before)!==digest(initialPlan.baseline))fail('STALE_BASELINE','Plan baseline differs from live workspace',409);
  const observed=inspectFile(p,criterion.check.path);
  if(observed?.path!==criterion.check.path||!/^[a-f0-9]{64}$/.test(observed.sha256??''))fail('INSUFFICIENT_EVIDENCE','Invalid file observation',422);
  const after=baselineFor(p);
  return command(ctx,'check',key,request,(pid,events)=>{
   const r=mission(pid,mid);checkRev(r,input.expectedRevision);const cp=plan(r);
   if(!cp||cp.version!==input.planVersion||cp.hash!==initialPlan.hash||!['review','implemented'].includes(r.state))fail('REVISION_CONFLICT','Check requires current review/implemented plan',409);
   const evidenceId=randomUUID(),resultId=randomUUID();
   const receipt={evidenceId,scopeId:r.scope_id,missionId:mid,planVersion:cp.version,planHash:cp.hash,taskId:input.taskId,criterionId:criterion.id,criterionHash:digest(criterion),baselineDigest:digest(before),observedSha256:observed.sha256,issuer:'core-file-sha256-v1',trustClass:'deterministic_exact_file',coverage:{complete:true,path:criterion.check.path},status:observed.sha256===criterion.check.sha256?'passed':'failed',capturedAt:now()};
   const acceptance=evaluateAcceptance({criterion,planHash:cp.hash,planVersion:cp.version,missionId:mid,taskId:input.taskId,baseline:cp.baseline,liveBaseline:after,receipt,scopeId:r.scope_id});
   const e=journal(ctx,r,'criterion_evaluated',{planVersion:cp.version,taskId:input.taskId,criterionId:criterion.id,resultId,accepted:acceptance.accepted,gateVersion},events,[evidenceId]);
   db.prepare('INSERT INTO evidence(evidence_id,scope_id,event_id,kind,provenance,baseline_digest,artifact_hash,coverage_json,body) VALUES(?,?,?,?,?,?,?,?,?)').run(evidenceId,r.scope_id,e.eventId,'criterion_check','core_file_sha256_v1',receipt.baselineDigest,receipt.observedSha256,JSON.stringify(receipt.coverage),JSON.stringify(receipt));
   db.prepare('INSERT INTO mission_criterion_results VALUES(?,?,?,?,?,?,?,?,?)').run(pid,mid,cp.version,input.taskId,criterion.id,resultId,evidenceId,acceptance.accepted?1:0,JSON.stringify(acceptance));
   return {...acceptance,resultId,planVersion:cp.version,missionId:mid,activation:'blocked_pending_independent_review'};
  });
 }
 function results(ctx,mid){const p=projectOf(ctx),r=mission(p,mid);return db.prepare('SELECT plan_version AS planVersion,task_id AS taskId,criterion_id AS criterionId,result_id AS resultId,body FROM mission_criterion_results WHERE project_id=? AND mission_id=? ORDER BY rowid DESC LIMIT 200').all(p,r.mission_id).map(x=>({...JSON.parse(x.body),planVersion:x.planVersion,taskId:x.taskId,criterionId:x.criterionId,resultId:x.resultId}));}
 return {create,revise,bind,transition,read,list,resume,checkCriterion,results,hasActive:()=>!!db.prepare("SELECT 1 FROM missions WHERE state IN ('executing','review','blocked','awaiting_creator') LIMIT 1").get()};
}
