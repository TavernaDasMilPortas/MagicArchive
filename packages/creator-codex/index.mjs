import {assertShape,assertRevision,digest,fail} from '../domain/commands.mjs';
import {identifier,shortText} from '../domain/missions.mjs';
import {ensureProjectScope} from '../../apps/local-service/services/scopes.mjs';
const types=new Set(['rule','preference','hypothesis','context_decision']);
export function openCreatorCodex(db,{now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Local user required',403);return project(ctx)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 const head=(p,id)=>db.prepare('SELECT revision,state FROM creator_preferences WHERE project_id=? AND preference_id=?').get(p,id);
 const read=(p,id,revision)=>JSON.parse(db.prepare('SELECT body FROM creator_preference_revisions WHERE project_id=? AND preference_id=? AND revision=?').get(p,id,revision).body);
 function put(ctx,input){
  const p=user(ctx);assertShape(input,['preferenceId','expectedRevision','type','subject','text','state']);const id=identifier(input.preferenceId);assertRevision(input.expectedRevision);
  if(!types.has(input.type)||!['active','disabled'].includes(input.state))fail('INVALID_INPUT','Invalid preference type/state');
  const payload={preferenceId:id,scope:'project',type:input.type,subject:identifier(input.subject),text:shortText(input.text,1500),state:input.state,provenance:'explicit_local_user',authority:'context_only_not_execution_policy'};
  return tx(()=>{ensureProjectScope(db,p);const old=head(p,id),rev=old?.revision??0;
   if(old?.state==='removed')fail('INVALID_TRANSITION','Removed identity cannot be reused',422);
   if(rev!==input.expectedRevision){if(rev===input.expectedRevision+1&&read(p,id,rev).contentHash===digest(payload))return read(p,id,rev);fail('REVISION_CONFLICT','Preference changed',409,true)}
   const next={...payload,revision:rev+1,contentHash:digest(payload),at:now()};
   db.prepare('INSERT INTO creator_preferences VALUES(?,?,?,?) ON CONFLICT(project_id,preference_id) DO UPDATE SET revision=excluded.revision,state=excluded.state').run(p,id,next.revision,next.state);
   db.prepare('INSERT INTO creator_preference_revisions VALUES(?,?,?,?)').run(p,id,next.revision,JSON.stringify(next));return next;
  });
 }
 function remove(ctx,input){
  const p=user(ctx);assertShape(input,['preferenceId','expectedRevision','confirm']);const id=identifier(input.preferenceId);assertRevision(input.expectedRevision);
  if(input.confirm!==true)fail('INVALID_INPUT','Explicit deletion confirmation required');
  return tx(()=>{const old=head(p,id);if(!old)fail('NOT_FOUND','Preference not found',404);if(old.state==='removed'&&old.revision===input.expectedRevision+1)return {preferenceId:id,revision:old.revision,state:'removed'};
   if(old.revision!==input.expectedRevision)fail('REVISION_CONFLICT','Preference changed',409,true);
   db.prepare('DELETE FROM creator_preference_revisions WHERE project_id=? AND preference_id=?').run(p,id);
   db.prepare("UPDATE creator_preferences SET revision=revision+1,state='removed' WHERE project_id=? AND preference_id=?").run(p,id);
   return {preferenceId:id,revision:old.revision+1,state:'removed',limitations:['Payload removed from active database; older backups and SQLite physical pages require separate retention procedure.']};
  });
 }
 function history(ctx,id){const p=user(ctx);identifier(id);const h=head(p,id);if(!h)fail('NOT_FOUND','Preference not found',404);return {head:h,items:db.prepare('SELECT body FROM creator_preference_revisions WHERE project_id=? AND preference_id=? ORDER BY revision DESC LIMIT 100').all(p,id).map(r=>JSON.parse(r.body))}}
 function list(ctx,{includeDisabled=false,limit=100}={}){
  const p=project(ctx);if(!Number.isSafeInteger(limit)||limit<1||limit>200)fail('INVALID_INPUT','Invalid limit');
  if(includeDisabled)user(ctx);
  const rows=db.prepare(`SELECT r.body FROM creator_preferences h JOIN creator_preference_revisions r ON r.project_id=h.project_id AND r.preference_id=h.preference_id AND r.revision=h.revision WHERE h.project_id=? AND (h.state='active' OR (?=1 AND h.state='disabled')) ORDER BY h.preference_id LIMIT ?`).all(p,includeDisabled?1:0,limit+1);
  const items=rows.slice(0,limit).map(r=>JSON.parse(r.body)),bySubject=new Map();
  for(const r of items.filter(r=>r.state==='active'&&r.type!=='hypothesis')){const group=bySubject.get(r.subject)??[];group.push(r);bySubject.set(r.subject,group)}
  const possibleConflicts=[...bySubject].filter(([,g])=>new Set(g.map(x=>x.text)).size>1).map(([subject,g])=>({subject,preferenceIds:g.map(x=>x.preferenceId),status:'requires_context_review',resolved:false}));
  return {items,truncated:rows.length>limit,possibleConflicts,limitations:['Project-local only; no automatic transfer to global or other projects.','Context statements cannot grant permissions, and possible conflicts are not semantic contradiction proofs.']};
 }
 return {put,remove,history,list};
}
