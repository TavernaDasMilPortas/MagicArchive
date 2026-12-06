import {randomUUID} from 'node:crypto';
import {assertShape,assertKey,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {id} from '../../../packages/domain/index.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {authorizeOperation,policyDigest} from './policy.mjs';
const EVENT={pending:'requested',running:'started',completed:'completed',failed:'failed',cancelled:'cancelled',recovery_required:'recovery_required'};
export function openOperations(db,{handlers={},onEvent=()=>{},isPaused=()=>false,now=()=>new Date().toISOString()}={}){
 const row=db.prepare('SELECT * FROM operations WHERE scope_id=? AND operation_id=?');
 const keyed=db.prepare('SELECT * FROM operations WHERE scope_id=? AND principal_id=? AND kind=? AND idempotency_key=?');
 const insert=db.prepare('INSERT INTO operations(operation_id,scope_id,principal_id,kind,idempotency_key,input_hash,state,revision,epoch,body) VALUES(?,?,?,?,?,?,?,?,?,?)');
 const outbox=db.prepare('INSERT INTO outbox(operation_id,sequence,kind,state,body) VALUES(?,0,?,?,?)');
 const update=db.prepare('UPDATE operations SET state=?,revision=?,epoch=?,body=? WHERE scope_id=? AND operation_id=? AND revision=? AND epoch=?');
 const updateOutbox=db.prepare('UPDATE outbox SET state=?,body=? WHERE operation_id=? AND sequence=0 AND state=?');
 const event=db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)');
 const receipt=db.prepare('INSERT INTO evidence(evidence_id,scope_id,operation_id,event_id,kind,provenance,baseline_digest,artifact_hash,coverage_json,body) VALUES(?,?,?,?,?,?,?,?,?,?)');
 const projection=db.prepare("INSERT INTO projection_versions(name,version,cursor) VALUES('operations-v2',2,?) ON CONFLICT(name) DO UPDATE SET cursor=MAX(cursor,excluded.cursor)");
 const hasPending=db.prepare("SELECT 1 FROM operations WHERE state IN ('pending','running','unknown_effect','recovery_required') LIMIT 1");
 const projects=db.prepare('SELECT project_id FROM projects WHERE scope_id=?');
 const handlersMap=new Map(Object.entries(handlers));
 const context=ctx=>{
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind))fail('SCOPE_DENIED','Authenticated project context required',403);
  id(ctx.projectId,'projectId');
  if(ctx.kind==='project_agent'&&ctx.principalId!=='agent:'+ctx.projectId)fail('SCOPE_DENIED','Project principal mismatch',403);
  if(ctx.kind==='local_user'&&ctx.principalId!=='local-user')fail('SCOPE_DENIED','Invalid local principal',403);
  return 'project:'+ctx.projectId;
 };
 const view=r=>({operationId:r.operation_id,scopeId:r.scope_id,kind:r.kind,status:r.state,revision:r.revision,epoch:r.epoch,...JSON.parse(r.body)});
 function transaction(fn){
  const emitted=[];db.exec('BEGIN IMMEDIATE');
  let result;
  try{result=fn(emitted);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  for(const e of emitted){try{onEvent(e)}catch{/* committed; reconnect/replay */}}
  return result;
 }
 function journal(r,events,proof=null){
  const projectId=projects.get(r.scope_id)?.project_id;
  if(!projectId)throw Error('Operation scope is not a project');
  const eventId=randomUUID(), evidenceId=proof?'operation-receipt:'+r.operation_id:null,at=now();
  const e={schemaVersion:2,eventId,eventType:'operation.'+EVENT[r.state],scopeId:r.scope_id,projectId,operationId:r.operation_id,actorRef:r.principal_id,provenance:'core_operation_journal',receivedAt:at,occurredAt:at,source:'core',sessionId:'unattributed',runId:'unattributed',agentDefinitionId:'unattributed',payload:{state:r.state,revision:r.revision,epoch:r.epoch},evidenceRefs:evidenceId?[evidenceId]:[]};
  const cursor=Number(event.run(projectId,r.scope_id,eventId,JSON.stringify(e)).lastInsertRowid);
  if(proof)receipt.run(evidenceId,r.scope_id,r.operation_id,eventId,'operation_observation','core_operation_journal',null,digest(proof),JSON.stringify({kind:'explicit_files_only',complete:proof.complete===true}),JSON.stringify({inputDigest:r.input_hash,outputDigest:digest(proof),result:proof,trustClass:'observed_not_acceptance',capturedAt:at}));
  projection.run(cursor);events.push({cursor,...e});
 }
 function transition(r,state,changes,events,proof=null){
  const next={...r,state,revision:r.revision+1,epoch:r.epoch+(state==='running'||state==='cancelled'||state==='recovery_required'?1:0)};
  next.body=JSON.stringify({...JSON.parse(r.body),...changes,updatedAt:now()});
  if(update.run(next.state,next.revision,next.epoch,next.body,r.scope_id,r.operation_id,r.revision,r.epoch).changes!==1)fail('REVISION_CONFLICT','Operation changed',409,true);
  if(updateOutbox.run(state,JSON.stringify({revision:next.revision,epoch:next.epoch}),r.operation_id,r.state).changes!==1)throw Error('Outbox state conflict');
  journal(next,events,proof);return view(next);
 }
 function submitOperation(ctx,command,key){
  const scope=context(ctx);assertKey(key);assertShape(command,['kind','input']);
  const policy=authorizeOperation(ctx,command.kind);
  const handler=handlersMap.get(command.kind);
  if(!handler)fail('POLICY_DENIED','Operation kind not registered',403);
  // The handler validates a bounded semantic input; no arbitrary commands.
  const input=handler.validate(command.input),inputHash=digest(input);
  return transaction(events=>{
   const prior=keyed.get(scope,ctx.principalId,command.kind,key);
   if(prior){if(prior.input_hash!==inputHash)fail('IDEMPOTENCY_CONFLICT','Key already used for different input',409);return view(prior)}
   if(isPaused())fail('RECOVERY_REQUIRED','Operations temporarily paused',503,true);
   ensureProjectScope(db,ctx.projectId);
   const binding=handler.bind?handler.bind(ctx):null;
   const r={operation_id:randomUUID(),scope_id:scope,principal_id:ctx.principalId,kind:command.kind,idempotency_key:key,input_hash:inputHash,state:'pending',revision:0,epoch:0,body:JSON.stringify({input,policy,binding,createdAt:now(),updatedAt:now()})};
   insert.run(r.operation_id,scope,r.principal_id,r.kind,key,inputHash,r.state,0,0,r.body);
   outbox.run(r.operation_id,r.kind,'pending',JSON.stringify({revision:0,epoch:0}));
   journal(r,events);return view(r);
  });
 }
 function getOperation(ctx,operationId){const r=row.get(context(ctx),id(operationId,'operationId'));if(!r)fail('NOT_FOUND','Operation not found',404);return view(r)}
 function listOperations(ctx,{cursor=null,limit=50}={}){
  const scope=context(ctx);if(!Number.isInteger(limit)||limit<1||limit>200||cursor!==null&&(typeof cursor!=='string'||!/^[0-9a-f-]{36}$/.test(cursor)))fail('INVALID_INPUT','Invalid operation page');
  const rows=db.prepare('SELECT o.* FROM operations o JOIN outbox b ON b.operation_id=o.operation_id AND b.sequence=0 WHERE o.scope_id=? AND o.operation_id>? ORDER BY o.operation_id LIMIT ?').all(scope,cursor??'',limit+1);
  return {items:rows.slice(0,limit).map(view),nextCursor:rows.length>limit?rows[limit-1].operation_id:null};
 }
 function cancelOperation(ctx,operationId,expectedRevision){
  const scope=context(ctx);assertRevision(expectedRevision);id(operationId,'operationId');
  return transaction(events=>{
   const r=row.get(scope,operationId);if(!r)fail('NOT_FOUND','Operation not found',404);
   if(ctx.kind!=='local_user'&&r.principal_id!==ctx.principalId)fail('POLICY_DENIED','Only operation owner or local user may cancel',403);
   if(r.state==='cancelled'&&r.revision===expectedRevision+1)return view(r);
   if(r.revision!==expectedRevision)fail('REVISION_CONFLICT','Operation changed',409,true);
   if(r.state!=='pending'&&r.state!=='running')fail('INVALID_TRANSITION','Operation is not cancellable',422);
   if(r.state==='running'&&handlersMap.get(r.kind)?.readOnly!==true)fail('RECOVERY_REQUIRED','Running external effect requires reconciliation',503);
   return transition(r,'cancelled',{cancellation:'result publication fenced; no external process killed'},events);
  });
 }
 function reconcileReadOnly(ctx,operationId,expectedRevision,reason){
  const scope=context(ctx);authorizeOperation(ctx,'operation.reconcile_readonly');assertRevision(expectedRevision);
  if(typeof reason!=='string'||!reason.trim()||reason.length>500)fail('INVALID_INPUT','Recovery reason required');
  return transaction(events=>{
   const r=row.get(scope,id(operationId,'operationId'));if(!r)fail('NOT_FOUND','Operation not found',404);
   if(r.revision!==expectedRevision)fail('REVISION_CONFLICT','Operation changed',409,true);
   if(r.state!=='recovery_required'||handlersMap.get(r.kind)?.readOnly!==true)fail('INVALID_TRANSITION','Only interrupted read-only jobs can be reconciled here',422);
   return transition(r,'cancelled',{recovery:{decision:'discard_unpublished_read_result',reason,actor:'local-user',at:now()}},events);
  });
 }
 function claimNext(){
  return transaction(events=>{
   if(isPaused())return null;
   const r=db.prepare("SELECT o.* FROM operations o JOIN outbox b ON b.operation_id=o.operation_id AND b.sequence=0 WHERE o.state='pending' AND b.state='pending' ORDER BY o.rowid LIMIT 1").get();
   if(!r)return null;
   if(JSON.parse(r.body).policy?.digest!==policyDigest){transition(r,'recovery_required',{reason:'Policy changed; review the pending operation'},events);return null}
   return transition(r,'running',{},events);
  });
 }
 function finish(job,status,output){
  return transaction(events=>{
   const r=row.get(job.scopeId,job.operationId);
   if(!r||r.state!=='running'||r.revision!==job.revision||r.epoch!==job.epoch)return null;
   return transition(r,status,status==='completed'?{result:output,evidenceId:'operation-receipt:'+job.operationId}:{reason:output.reason},events,status==='completed'?output:null);
  });
 }
 async function workOnce(){
  const job=claimNext();if(!job)return null;
  const handler=handlersMap.get(job.kind);
  let output;
  try{
   if(!handler||handler.readOnly!==true)throw Error('Handler unavailable');
   output=await handler.run(job.input,{projectId:projects.get(job.scopeId).project_id,operationId:job.operationId,binding:job.binding});
   if(!output||typeof output!=='object'||Array.isArray(output)||Buffer.byteLength(JSON.stringify(output))>256000)throw Error('Invalid operation output');
  }catch{return finish(job,'failed',{reason:'Operation could not complete; inspect local configuration or path constraints'})}
  return finish(job,'completed',output);
 }
 // Only the exclusive service owner may call on startup, never from HTTP/MCP.
 function recoverInterrupted(){
  return transaction(events=>{
   const rows=db.prepare("SELECT * FROM operations WHERE state='running'").all();
   for(const r of rows)transition(r,'recovery_required',{reason:'Interrupted before durable receipt; explicit reconciliation required'},events);
   return rows.length;
  });
 }
 return {submitOperation,getOperation,listOperations,cancelOperation,reconcileReadOnly,workOnce,recoverInterrupted,hasUnsettled:()=>!!hasPending.get()};
}
