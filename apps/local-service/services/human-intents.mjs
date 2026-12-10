// Durable, project-scoped intent broker. Requesting an intent is not approval.
// Initial allowlist is intentionally narrow: authorize one current task.
// The Core transaction commits the canonical grant and its intent receipt together.
import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';
import {assertShape,assertKey,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {corePolicyDigest,corePolicyVersion,requireCoreAction} from './policy.mjs';

export const HUMAN_INTENT_CONTRACT_VERSION=1;
const operationKind='task.authorize';
const TTL=10*60*1000;
export function openHumanIntents(db,{missions,policyApprovals,now=()=>Date.now()}={}){
 function principal(ctx,admin=false){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||(admin&&ctx.kind!=='local_user'))fail('POLICY_DENIED','Authenticated local creator required for decision',403);
  return identifier(ctx.projectId);
 }
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 function view(row){
  if(!row)fail('NOT_FOUND','Human intent not found',404);
  const b=JSON.parse(row.body);
  if(digest(b)!==row.body_hash||b.projectId!==row.project_id||b.intentId!==row.intent_id||b.requestKey!==row.request_key||b.state!==row.state||b.revision!==row.revision||digest(b.preview)!==b.previewHash)fail('INTEGRITY_FAILED','Human intent integrity failed',422);
  return b;
 }
 const row=(p,id)=>db.prepare('SELECT * FROM human_intents WHERE project_id=? AND intent_id=?').get(p,identifier(id));
 function publicView(b){
  const expired=b.state==='pending'&&now()>=b.expiresAt;
  // Neither requestKey nor any secret is needed by the UI. Status is derived;
  // read never mutates the ledger.
  const {requestKey,requestHash,decisionNonce,...v}=b;
  return {...v,contractVersion:1,availability:'available',correlationId:b.intentId,state:expired?'expired':b.state,decisionAllowed:!expired&&b.state==='pending',humanAuthorityVerified:false};
 }
 function snapshot(ctx,a){
  const m=missions.resume(ctx,a.missionId);
  const mission=m.mission;
  const task=mission.plan?.tasks.find(t=>t.id===a.taskId);
  if(!task||['archived','validated','cancelled'].includes(mission.state))fail('INVALID_TRANSITION','Current open mission task required',422);
  if(m.baselineChanged)fail('STALE_BASELINE','Review the mission baseline before authorizing',409);
  const binding={missionId:mission.missionId,taskId:task.id,planVersion:mission.planVersion,planHash:mission.plan.hash};
  const authority=policyApprovals.taskAuthority(ctx,binding);
  if(authority.mode==='explicit_task_authority'&&authority.authorized)fail('INVALID_TRANSITION','Task already has an active explicit grant',409);
  return {...binding,missionRevision:mission.revision,baselineHash:digest(m.liveBaseline),expectedCurrentApprovalId:authority.approvalId,currentApprovalHash:authority.approvalHash,targetHash:authority.targetHash,policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,computedRisk:'R2',operationKind,reason:a.reason};
 }
 function request(ctx,input){
  const p=principal(ctx);
  const a=assertShape(input,['operationKind','missionId','taskId','reason','idempotencyKey']);
  if(a.operationKind!==operationKind)fail('POLICY_DENIED','Unsupported human intent operation',403);
  const normalized={operationKind,missionId:identifier(a.missionId),taskId:identifier(a.taskId),reason:shortText(a.reason,500)};
  const requestKey=assertKey(a.idempotencyKey),requestHash=digest(normalized);
  return tx(()=>{
   const old=db.prepare('SELECT * FROM human_intents WHERE project_id=? AND request_key=?').get(p,requestKey);
   if(old){const b=view(old);if(b.requestHash!==requestHash)fail('REVISION_CONFLICT','Intent key reused with different request',409);return publicView(b)}
   const preview=snapshot(ctx,normalized),previewHash=digest(preview),at=now();
   // One live pending intent per exact preview; bounded pending set prevents flood.
   const pending=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND state='pending' AND json_extract(body,'$.expiresAt')>? ORDER BY rowid DESC LIMIT 21").all(p,at).map(view);
   const duplicate=pending.find(b=>b.preview.missionId===preview.missionId&&b.preview.taskId===preview.taskId&&b.preview.planHash===preview.planHash);
   if(duplicate)fail('REVISION_CONFLICT','A pending intent exists for this task and plan; consult its current status',409);
   if(pending.length>=20)fail('POLICY_DENIED','Too many pending human intents',429);
   const b={schemaVersion:HUMAN_INTENT_CONTRACT_VERSION,projectId:p,intentId:'intent-'+randomUUID(),requestKey,requestHash,requestedBy:ctx.principalId,preview,previewHash,state:'pending',revision:1,createdAt:at,expiresAt:at+TTL,decision:null,receipt:null,decisionNonce:randomBytes(32).toString('hex')};
   db.prepare('INSERT INTO human_intents VALUES(?,?,?,?,?,?,?)').run(p,b.intentId,requestKey,b.state,b.revision,JSON.stringify(b),digest(b));
   return publicView(b);
  });
 }
 function read(ctx,intentId){
  const b=view(row(principal(ctx),intentId)),v=publicView(b);
  if(b.state==='approved'){
   const resumed=missions.resume(ctx,b.preview.missionId),m=resumed.mission;
   const authority=m.plan&&m.plan.tasks.some(t=>t.id===b.preview.taskId)?policyApprovals.taskAuthority(ctx,{missionId:m.missionId,taskId:b.preview.taskId,planVersion:m.planVersion,planHash:m.plan.hash}):null;
   v.currentGrant=Boolean(!resumed.baselineChanged&&authority?.authorized&&authority.approvalId===b.receipt?.approvalId&&authority.approvalHash===b.receipt?.approvalHash&&!['archived','validated','cancelled'].includes(m.state));
  }
  return v;
 }
 function current(ctx,missionId,taskId){
  const p=principal(ctx);identifier(missionId);identifier(taskId);
  const m=missions.resume(ctx,missionId).mission;
  if(!m.plan?.tasks.some(t=>t.id===taskId))return null;
  const r=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND json_extract(body,'$.preview.missionId')=? AND json_extract(body,'$.preview.taskId')=? AND json_extract(body,'$.preview.planHash')=? ORDER BY rowid DESC LIMIT 1").get(p,missionId,taskId,m.plan.hash);
  return r?read(ctx,r.intent_id):null;
 }
 function currentSummaries(ctx,resumed){
  const p=principal(ctx),m=resumed.mission;if(!m.plan)return [];
  const rows=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND json_extract(body,'$.preview.missionId')=? AND json_extract(body,'$.preview.planHash')=? ORDER BY rowid DESC LIMIT 512").all(p,m.missionId,m.plan.hash);
  const seen=new Set(),items=[];
  for(const row of rows){const b=view(row),taskId=b.preview.taskId;if(seen.has(taskId)||!m.plan.tasks.some(t=>t.id===taskId))continue;seen.add(taskId);const v=publicView(b);const a=resumed.taskAuthorities?.find(t=>t.taskId===taskId);items.push({taskId,intentId:v.intentId,state:v.state,planVersion:v.preview.planVersion,currentGrant:v.state==='approved'?Boolean(!resumed.baselineChanged&&!['archived','validated','cancelled'].includes(m.state)&&a?.authorized&&a.approvalId===v.receipt?.approvalId&&a.approvalHash===v.receipt?.approvalHash):null,approvalId:v.receipt?.approvalId??null});}
  return items;
 }
 function readForDecision(ctx,intentId){const b=view(row(principal(ctx,true),intentId));const v=publicView(b);return {...v,decisionNonce:v.decisionAllowed?b.decisionNonce??null:null};}
 function decide(ctx,input){
  const p=principal(ctx,true);
  const a=assertShape(input,['intentId','expectedRevision','previewHash','decision','decisionNonce']);
  assertRevision(a.expectedRevision);hashValue(a.previewHash);
  if(!['approve','decline'].includes(a.decision))fail('INVALID_INPUT','Explicit approve or decline required');
  return tx(()=>{
   const b=view(row(p,a.intentId));
   if(typeof b.decisionNonce!=='string'||typeof a.decisionNonce!=='string'||!/^[a-f0-9]{64}$/.test(b.decisionNonce)||!/^[a-f0-9]{64}$/.test(a.decisionNonce)||!timingSafeEqual(Buffer.from(a.decisionNonce),Buffer.from(b.decisionNonce)))fail('POLICY_DENIED','Local confirmation nonce required',403);
   if(b.previewHash!==a.previewHash)fail('REVISION_CONFLICT','Preview changed',409);
   // A repeated identical decision returns the same immutable receipt.
   if(b.state!=='pending'){
    if(b.decision===a.decision&&b.revision===a.expectedRevision+1)return publicView(b);
    fail('REVISION_CONFLICT','Intent already resolved',409);
   }
   if(b.revision!==a.expectedRevision||now()>=b.expiresAt)fail('REVISION_CONFLICT','Intent expired or changed; prepare a new preview',409);
   let receipt=null;
   if(a.decision==='approve'){
    const live=snapshot(ctx,b.preview);
    if(digest(live)!==b.previewHash)fail('REVISION_CONFLICT','Mission, baseline, policy or prior grant changed',409);
    const policyReceipt=requireCoreAction(ctx,{operationKind:'delegation.reserve',missionId:live.missionId,planVersion:live.planVersion,targetHash:live.targetHash});
    const grant=policyApprovals.grantTask(ctx,live);
    receipt={kind:'canonical_task_grant',approvalId:grant.approvalId,approvalHash:grant.approvalHash,policyReceipt,authority:ctx.principalId};
   }
   const next={...b,state:a.decision==='approve'?'approved':'declined',revision:b.revision+1,decision:a.decision,decidedAt:now(),decidedBy:ctx.principalId,receipt};
   const result=db.prepare('UPDATE human_intents SET state=?,revision=?,body=?,body_hash=? WHERE project_id=? AND intent_id=? AND revision=?').run(next.state,next.revision,JSON.stringify(next),digest(next),p,b.intentId,b.revision);
   if(Number(result.changes)!==1)fail('REVISION_CONFLICT','Intent changed',409);
   return publicView(next);
  });
 }
 function pendingForMission(ctx,m){
  const p=principal(ctx);if(!m.plan||['archived','validated','cancelled'].includes(m.state))return {items:[],truncated:false};
  const rows=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND json_extract(body,'$.preview.missionId')=? AND json_extract(body,'$.preview.planHash')=? ORDER BY rowid DESC LIMIT 513").all(p,m.missionId,m.plan.hash);
  const seen=new Set(),items=[];
  for(const entry of rows.slice(0,512)){const b=view(entry),taskId=b.preview.taskId;if(seen.has(taskId)||!m.plan.tasks.some(t=>t.id===taskId))continue;seen.add(taskId);const v=publicView(b);if(v.state==='pending'||v.state==='expired')items.push({intentId:v.intentId,taskId,state:v.state,planVersion:v.preview.planVersion});}
  return {items:items.slice(0,30),truncated:rows.length>512||items.length>30};
 }
 return {request,read,current,currentSummaries,pendingForMission,readForDecision,decide};
}
