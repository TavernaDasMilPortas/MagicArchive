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
