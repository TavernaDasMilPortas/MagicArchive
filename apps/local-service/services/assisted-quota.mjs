import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
const date=v=>{if(typeof v!=='string'||v.length>40||!Number.isFinite(Date.parse(v))||!/(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(v))fail('INVALID_INPUT','Explicit timezone required');return new Date(v).toISOString()};
export function recommendTask(input){
 assertShape(input,['category','risk','complexity','sampleSize']);
 if(!['documentation','implementation','review','architecture','debugging'].includes(input.category)||!['R0','R1','R2','R3'].includes(input.risk)||!['low','medium','high'].includes(input.complexity)||!Number.isSafeInteger(input.sampleSize)||input.sampleSize<0)fail('INVALID_INPUT','Invalid recommendation inputs');
 const strategic=['R2','R3'].includes(input.risk)||input.complexity==='high'||input.category==='architecture';
 const category=strategic?'strategic':input.category==='documentation'&&input.complexity==='low'&&input.risk==='R0'?'economic':'balanced';
 return {category,reason:strategic?'High complexity or risk requires stronger review and user-selected model.':category==='economic'?'Bounded low-risk documentation.':'Ordinary implementation or review.',sampleSize:input.sampleSize,sampleProvenance:'caller_declared_not_outcome_evidence',model:null,ranking:null,accountQuota:null,selectionAuthorized:false,mainModelChanged:false,limitations:['Category recommendation only; supplied sample is not controlled performance evidence.','No provider quota enforcement or automatic model selection.']};
}
export function openAssistedQuota(db,{now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Account quota is local-user-only',403);return identifier(ctx.projectId)}
 function row(p,id){return db.prepare('SELECT * FROM assisted_quota_snapshots WHERE project_id=? AND group_id=? ORDER BY revision DESC LIMIT 1').get(p,id)}
 function view(r){const body=JSON.parse(r.body);if(digest(body)!==r.body_hash||body.groupId!==r.group_id||body.revision!==r.revision)fail('INTEGRITY_FAILED','Quota snapshot changed',422);return {...body,snapshotHash:r.body_hash,status:Date.parse(body.expiresAt)<=Date.parse(now())?'expired':'reported_current',verified:false,attribution:'account_group_only_no_mission_attribution'}}
 function record(ctx,input){
  const p=user(ctx);assertShape(input,['groupId','expectedRevision','source','hostVersion','observedAt','expiresAt','remainingPercent','models']);
  const groupId=identifier(input.groupId);assertRevision(input.expectedRevision);
  if(input.source!=='assisted_ui_observation')fail('INVALID_INPUT','Only explicitly assisted UI observation supported');
  const observedAt=date(input.observedAt),expiresAt=date(input.expiresAt),clock=Date.parse(now());
  if(Date.parse(observedAt)>clock||Date.parse(expiresAt)<=Date.parse(observedAt)||Date.parse(expiresAt)-Date.parse(observedAt)>7*86400000)fail('INVALID_INPUT','Invalid observation or expiry window');
  if(typeof input.remainingPercent!=='number'||!Number.isFinite(input.remainingPercent)||input.remainingPercent<0||input.remainingPercent>100)fail('INVALID_INPUT','Remaining percentage must be observed, 0–100');
  if(!Array.isArray(input.models)||input.models.length>30)fail('INVALID_INPUT','Bounded model group required');
  const models=[...new Set(input.models.map(identifier))].sort();
  const data={groupId,source:input.source,hostVersion:shortText(input.hostVersion,80),observedAt,expiresAt,remainingPercent:input.remainingPercent,models,scope:'account_model_group',provenance:'explicit_local_user_report_not_provider_api'};
  const requestHash=digest(data);
  db.exec('BEGIN IMMEDIATE');try{
   ensureProjectScope(db,p);const old=row(p,groupId),rev=old?.revision??0;
   if(rev!==input.expectedRevision){if(rev===input.expectedRevision+1&&view(old).requestHash===requestHash){const result=view(old);db.exec('COMMIT');return result}fail('REVISION_CONFLICT','Quota snapshot changed',409,true)}
   if(old&&Date.parse(observedAt)<Date.parse(view(old).observedAt))fail('INVALID_INPUT','Observation predates latest snapshot');
   if(db.prepare('SELECT COUNT(*) AS n FROM assisted_quota_snapshots WHERE project_id=?').get(p).n>=1000)fail('CAPACITY_EXCEEDED','Remove stale quota history before recording more',409);
   const body={...data,revision:rev+1,requestHash};db.prepare('INSERT INTO assisted_quota_snapshots VALUES(?,?,?,?,?)').run(p,groupId,rev+1,JSON.stringify(body),digest(body));
   const result=view(row(p,groupId));db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function list(ctx){const p=user(ctx);const rows=db.prepare('SELECT a.* FROM assisted_quota_snapshots a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM assisted_quota_snapshots b WHERE b.project_id=a.project_id AND b.group_id=a.group_id) ORDER BY a.group_id').all(p);return {items:rows.map(view),providerApiVerified:false,limitations:['Manual transcription, not a provider API or a real-time query.','Snapshots stored per project for privacy, not per-project account consumption. Expired observations must not be used as current quota.']}}
 function purge(ctx){const p=user(ctx);return {deleted:db.prepare('DELETE FROM assisted_quota_snapshots WHERE project_id=?').run(p).changes}}
 return {record,list,purge};
}

const VALID_EFFICIENCY=new Set(['economic','balanced','expedition','excellence']);
const VALID_AUTONOMY=new Set(['supervised','balanced','expedition','custom']);

export function evaluateBudgetAndModelGovernor({
 efficiencyProfile='balanced',
 autonomyProfile='balanced',
 quotaSnapshot=null,
 activeConcurrency=0,
 maxConcurrency=null,
 storageFreeBytes=null,
 minStorageBytes=128*1024*1024,
 requestedModel=null,
 supportedModels=null,
 hostModelSwitchSupported=false,
 extraCreditsAuthorized=false,
 approvalRevoked=false
}={}){
 if(!VALID_EFFICIENCY.has(efficiencyProfile))fail('INVALID_INPUT',`Unknown efficiencyProfile: ${efficiencyProfile}`);
 if(!VALID_AUTONOMY.has(autonomyProfile))fail('INVALID_INPUT',`Unknown autonomyProfile: ${autonomyProfile}`);

 const defaultCap=efficiencyProfile==='economic'?1:efficiencyProfile==='balanced'?2:3;
 const cap=Math.min(4,Math.max(1,Number.isSafeInteger(maxConcurrency)?maxConcurrency:defaultCap));
 if(!Number.isSafeInteger(activeConcurrency)||activeConcurrency<0)fail('INVALID_INPUT','Invalid observed concurrency');
 const quotaStatus=quotaSnapshot?.status==='expired'?'expired':quotaSnapshot?.status==='reported_current'&&Number.isFinite(quotaSnapshot.remainingPercent)&&quotaSnapshot.remainingPercent>=0&&quotaSnapshot.remainingPercent<=100?'reported_current':'unknown';
 const remainingPercent=quotaStatus==='reported_current'?quotaSnapshot.remainingPercent:null;
 const effectiveConcurrency=quotaStatus==='unknown'||quotaStatus==='expired'||efficiencyProfile==='economic'?1:cap;

 let paused=false;
 let pauseReason=null;
 if(approvalRevoked){
  paused=true;pauseReason='approval_revoked';
 }else if(storageFreeBytes!=null&&Number.isFinite(storageFreeBytes)&&storageFreeBytes<minStorageBytes){
  paused=true;pauseReason='storage_low';
 }else if(remainingPercent!==null&&remainingPercent<=5){
  paused=true;pauseReason='quota_limit_reached';
 }else if(activeConcurrency>=effectiveConcurrency){
  paused=true;pauseReason='concurrency_limit_reached';
 }

 let modelStatus='user_selected_or_host_default';
 let modelSupported=true;
 if(requestedModel){
  if(!hostModelSwitchSupported){
   modelSupported=false;modelStatus='model_switch_unsupported_by_host';
  }else if(Array.isArray(supportedModels)&&supportedModels.length>0&&!supportedModels.includes(requestedModel)){
   modelSupported=false;modelStatus='unsupported_model_requested';
  }else{
   modelStatus='host_verified_model_candidate';
  }
 }

 return {
  efficiencyProfile,
  autonomyProfile,
  profilesIndependent:true,
  quota:{
   status:quotaStatus,
   remainingPercent,
   tokens:{status:'unknown',value:null,derivedFromBytes:false}
  },
  concurrency:{active:activeConcurrency,maxAllowed:effectiveConcurrency,normativeCeiling:4},
  storage:{freeBytes:storageFreeBytes,minRequiredBytes:minStorageBytes,sufficient:storageFreeBytes==null?null:storageFreeBytes>=minStorageBytes},
  model:{requestedModel:requestedModel??null,status:modelStatus,supported:modelSupported,userChoiceRequired:!hostModelSwitchSupported},
  extraCreditsAllowed:false,
  paused,
  pauseReason,
  action:paused?'pause_safe_checkpoint':modelSupported?'proceed':'require_user_model_choice',
  resumeCheckpointEligible:!approvalRevoked
 };
}

export function openBudgetCheckpoints(db,{now=()=>new Date().toISOString()}={}){
 db.exec(`
  CREATE TABLE IF NOT EXISTS budget_checkpoints (
   project_id TEXT NOT NULL,
   checkpoint_id TEXT NOT NULL,
   mission_id TEXT NOT NULL,
   state TEXT NOT NULL,
   body TEXT NOT NULL,
   body_hash TEXT NOT NULL,
   created_at TEXT NOT NULL,
   PRIMARY KEY (project_id, checkpoint_id)
  );
 `);
 const projectOf=ctx=>{
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)){
   fail('POLICY_DENIED','Authenticated project actor required',403);
  }
  return identifier(ctx.projectId);
 };
 function pause(ctx,{missionId,planVersion,reason,snapshot={}}){
  const p=projectOf(ctx);
  const mid=identifier(missionId);
  if(!Number.isSafeInteger(planVersion)||planVersion<1)fail('INVALID_INPUT','Valid planVersion required');
  const cleanReason=shortText(reason,500);
  const checkpointId=`bchk-${digest({p,mid,planVersion,cleanReason,at:now()}).slice(0,16)}`;
  const at=now();
  const body={schemaVersion:1,projectId:p,checkpointId,missionId:mid,planVersion,reason:cleanReason,snapshot,state:'paused',createdAt:at};
  db.exec('BEGIN IMMEDIATE');
  try{
   ensureProjectScope(db,p);
   db.prepare('INSERT INTO budget_checkpoints VALUES(?,?,?,?,?,?,?)').run(p,checkpointId,mid,'paused',JSON.stringify(body),digest(body),at);
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return {...body,checkpointHash:digest(body)};
 }
 function resume(ctx,{checkpointId,approvalRevoked=false}){
  const p=projectOf(ctx);
  if(approvalRevoked)fail('POLICY_DENIED','Cannot resume checkpoint after approval revocation',403);
  const row=db.prepare('SELECT * FROM budget_checkpoints WHERE project_id=? AND checkpoint_id=?').get(p,identifier(checkpointId));
  if(!row)fail('NOT_FOUND','Checkpoint not found',404);
  const body=JSON.parse(row.body);
  if(digest(body)!==row.body_hash)fail('INTEGRITY_FAILED','Checkpoint integrity mismatch',422);
  const at=now();
  const next={...body,state:'resumed',resumedAt:at};
  db.prepare('UPDATE budget_checkpoints SET state=?, body=?, body_hash=? WHERE project_id=? AND checkpoint_id=?').run('resumed',JSON.stringify(next),digest(next),p,body.checkpointId);
  return {...next,checkpointHash:digest(next)};
 }
 return {pause,resume};
}
