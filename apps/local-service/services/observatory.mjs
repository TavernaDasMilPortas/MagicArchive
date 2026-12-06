import {mkdirSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {id} from '../../../packages/domain/index.mjs';
import {ensureProjectScope} from './scopes.mjs';
const safeModel=v=>typeof v==='string'&&/^[a-zA-Z0-9][\w.:-]{0,127}$/.test(v)?v:null;
export function openObservatory(db,data){
 const consent=db.prepare('SELECT enabled FROM invocation_consent WHERE project_id=?');
 const enabled=p=>consent.get(id(p))?.enabled===1;
 function setConsent(p,value){
  id(p);if(typeof value!=='boolean')fail('INVALID_INPUT','Explicit boolean consent required');
  const dir=join(data,'telemetry-consent'),path=join(dir,p+'.json');mkdirSync(dir,{recursive:true});
  // Disable collection before updating DB. Enable DB first; a failed mirror never grants permission.
  if(!value)rmSync(path,{force:true});
  db.exec('BEGIN IMMEDIATE');
  try{ensureProjectScope(db,p);db.prepare('INSERT INTO invocation_consent VALUES(?,?) ON CONFLICT(project_id) DO UPDATE SET enabled=excluded.enabled').run(p,value?1:0);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  if(value){const temp=path+'.'+randomUUID()+'.tmp';writeFileSync(temp,JSON.stringify({enabled:true}),{flag:'wx',mode:0o600});renameSync(temp,path);}
  return {enabled:value};
 }
 function ingest(e){
  if(e?.eventType!=='host.invocation_observation'||e.source!=='hook'||e.runId!=='unattributed'||e.agentDefinitionId!=='unattributed')fail('POLICY_DENIED','Only observational ingress',403);
  const p=id(e.projectId),eventId=id(e.eventId),sid=id(e.sessionId);
  if(!enabled(p))return {discarded:true};
  const payload=e.payload;
  // Queue may append only clock-skew diagnostics. No arbitrary text retained.
  assertShape(payload,['hook','invocationNum','modelName','clockSkewAdjusted','rawOccurredAt'],['hook','invocationNum','modelName']);
  if(!['PreInvocation','PostInvocation'].includes(payload.hook)||payload.invocationNum!==null&&(!Number.isSafeInteger(payload.invocationNum)||payload.invocationNum<0)||payload.modelName!==null&&safeModel(payload.modelName)===null)fail('INVALID_INPUT','Invalid observation');
  const at=typeof e.occurredAt==='string'&&Number.isFinite(Date.parse(e.occurredAt))?new Date(e.occurredAt).toISOString():new Date().toISOString();
  const bodyHash=digest({sid,hook:payload.hook,invocationNum:payload.invocationNum,modelName:payload.modelName});
  db.exec('BEGIN IMMEDIATE');
  try{
   const old=db.prepare('SELECT body_hash FROM invocation_observations WHERE project_id=? AND event_id=?').get(p,eventId);
   if(old){if(old.body_hash!==bodyHash)fail('IDEMPOTENCY_CONFLICT','Observation ID collision',409);db.exec('COMMIT');return {duplicate:true}}
   db.prepare('INSERT INTO invocation_observations VALUES(?,?,?,?,?,?,?,?,?)').run(p,eventId,sid,payload.invocationNum,payload.hook,payload.modelName,at,new Date().toISOString(),bodyHash);
   db.exec('COMMIT');return {recorded:true};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function summary(p){
  id(p);
  const common={enabled:enabled(p),provenance:'hook_payload_local_unverified',hostDiscovery:'not_tested',tokens:{status:'unavailable',value:null},quota:{status:'unavailable',value:null},attribution:'conversation_only_no_mission_inference'};
  if(!common.enabled)return {...common,observations:0,identifiedInvocations:0,unidentifiedObservations:0,models:[]};
  const count=db.prepare('SELECT COUNT(*) AS n FROM invocation_observations WHERE project_id=?').get(p).n;
  const unknown=db.prepare('SELECT COUNT(*) AS n FROM invocation_observations WHERE project_id=? AND invocation_num IS NULL').get(p).n;
  const groups=db.prepare('SELECT session_id,invocation_num,COUNT(DISTINCT model_name) AS variants,MAX(model_name) AS model FROM invocation_observations WHERE project_id=? AND invocation_num IS NOT NULL GROUP BY session_id,invocation_num').all(p);
  const models=new Map();for(const g of groups){const label=g.variants===1?g.model:null;models.set(label,(models.get(label)??0)+1)}
  return {...common,observations:count,identifiedInvocations:groups.length,unidentifiedObservations:unknown,models:[...models].map(([modelName,count])=>({modelName,count})).sort((a,b)=>(a.modelName??'').localeCompare(b.modelName??'')),conflictingModelInvocations:groups.filter(g=>g.variants>1).length};
 }
 function purge(p){id(p);return {deleted:db.prepare('DELETE FROM invocation_observations WHERE project_id=?').run(p).changes}}
 return {enabled,setConsent,ingest,summary,purge};
}
