import {assertShape,assertRevision,digest,fail} from '../domain/commands.mjs';
import {identifier,shortText} from '../domain/missions.mjs';
import {ensureProjectScope} from '../../apps/local-service/services/scopes.mjs';
import {isIP} from 'node:net';
const integer=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('INVALID_INPUT','Integer outside bounds');return v};
function source(input){
 assertShape(input,['url','title','version','license','publishedAt','accessedAt','compatibility','finding']);
 let url;try{url=new URL(input.url)}catch{fail('INVALID_INPUT','Invalid source URL')}
 const hostname=url.hostname.toLowerCase().replace(/\.$/,'');
 // Source recording is not a network fetch. Reject explicit local/IP addresses
 // and nonpublic names; DNS/public availability remains unverified.
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||url.href.length>1000||url.port||isIP(hostname.replace(/^\[|\]$/g,''))||!hostname.includes('.')||/\.(?:localhost|local|internal|lan|home|test|invalid|example|onion)$/.test(hostname))fail('INVALID_INPUT','Public HTTPS URL without credentials, query or fragment required');
 const date=v=>{if(v===null)return null;if(typeof v!=='string'||v.length>40||!Number.isFinite(Date.parse(v)))fail('INVALID_INPUT','Invalid source date');return new Date(v).toISOString()};
 const value={url:url.href,title:shortText(input.title,200),version:input.version===null?null:shortText(input.version,100),license:input.license===null?null:shortText(input.license,100),publishedAt:date(input.publishedAt),accessedAt:date(input.accessedAt),compatibility:shortText(input.compatibility,300),finding:shortText(input.finding,1500),provenance:'reported_by_actor_not_fetched',trust:'unvalidated_hypothesis',reuse:'blocked_pending_review'};
 if(!value.accessedAt)fail('INVALID_INPUT','Access date required');
 return {...value,sourceId:digest(value)};
}
export function openScriptorium(db,{now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Local user required',403);return project(ctx)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 function budget(p){const b=db.prepare('SELECT revision,max_reserved AS maxReserved FROM research_budget WHERE project_id=?').get(p);const used=db.prepare("SELECT COALESCE(SUM(units),0) AS n FROM research_queue WHERE project_id=? AND state='reserved'").get(p).n;return {revision:b?.revision??0,maxReserved:b?.maxReserved??0,reserved:used,unit:'local_research_reservation_unit',accountQuota:null,configured:!!b}}
 function configure(ctx,input){const p=user(ctx);assertShape(input,['expectedRevision','maxReserved']);assertRevision(input.expectedRevision);integer(input.maxReserved,0,100);
  return tx(()=>{ensureProjectScope(db,p);const b=budget(p);if(b.revision!==input.expectedRevision)fail('REVISION_CONFLICT','Budget changed',409,true);if(input.maxReserved<b.reserved)fail('INVALID_TRANSITION','Active reservations exceed requested limit',422);
   db.prepare('INSERT INTO research_budget VALUES(?,?,?) ON CONFLICT(project_id) DO UPDATE SET revision=excluded.revision,max_reserved=excluded.max_reserved').run(p,b.revision+1,input.maxReserved);return budget(p)});
 }
 function get(p,id){const row=db.prepare('SELECT * FROM research_queue WHERE project_id=? AND research_id=?').get(p,identifier(id));if(!row)fail('NOT_FOUND','Research request not found',404);return {...JSON.parse(row.body),researchId:id,revision:row.revision,state:row.state,impact:row.impact,units:row.units}}
 function history(p,v){db.prepare('INSERT INTO research_history VALUES(?,?,?,?)').run(p,v.researchId,v.revision,JSON.stringify(v))}
 function enqueue(ctx,input){
  const p=project(ctx);assertShape(input,['researchId','question','impact','units','validUntil']);const id=identifier(input.researchId),impact=integer(input.impact,1,5),units=integer(input.units,1,100);
  if(typeof input.validUntil!=='string'||input.validUntil.length>40||!Number.isFinite(Date.parse(input.validUntil)))fail('INVALID_INPUT','Valid expiry required');
  const value={question:shortText(input.question,1500),validUntil:new Date(input.validUntil).toISOString(),impact,units},requestHash=digest(value);
  return tx(()=>{ensureProjectScope(db,p);const existing=db.prepare('SELECT body FROM research_queue WHERE project_id=? AND research_id=?').get(p,id);
   if(existing){if(JSON.parse(existing.body).requestHash!==requestHash)fail('IDEMPOTENCY_CONFLICT','Research ID reused with different request',409);return get(p,id)}
   if(Date.parse(value.validUntil)<=Date.parse(now()))fail('INVALID_INPUT','Request already expired');
   const body={...value,requestHash,createdAt:now(),updatedAt:now(),provenance:'explicit_request',execution:'not_observed',knowledgeState:'unvalidated'};
   db.prepare("INSERT INTO research_queue VALUES(?,?,1,'queued',?,?,?)").run(p,id,impact,units,JSON.stringify(body));const v=get(p,id);history(p,v);return v});
 }
 function transition(ctx,input){
  const p=user(ctx);assertShape(input,['researchId','expectedRevision','action','sources'],['researchId','expectedRevision','action']);assertRevision(input.expectedRevision);
  if(!['reserve','report','cancel'].includes(input.action))fail('INVALID_INPUT','Unknown research action');
  if(input.action!=='report'&&input.sources!==undefined)fail('INVALID_INPUT','Sources only for report');
  let sources=[];if(input.action==='report'){if(!Array.isArray(input.sources)||input.sources.length<1||input.sources.length>12)fail('INVALID_INPUT','1–12 sources required');sources=input.sources.map(source);if(new Set(sources.map(s=>s.sourceId)).size!==sources.length)fail('INVALID_INPUT','Duplicate sources')}
  const requestHash=digest({action:input.action,sources});
  return tx(()=>{const old=get(p,input.researchId);if(old.revision!==input.expectedRevision){if(old.revision===input.expectedRevision+1&&old.lastActionHash===requestHash)return old;fail('REVISION_CONFLICT','Research changed',409,true)}
   let state;
   if(input.action==='reserve'){if(old.state!=='queued'||Date.parse(old.validUntil)<=Date.parse(now()))fail('INVALID_TRANSITION','Request unavailable or expired',422);const b=budget(p);if(!b.configured||b.reserved+old.units>b.maxReserved)fail('BUDGET_EXCEEDED','Local reservation limit reached or unconfigured',422);state='reserved'}
   else if(input.action==='report'){if(old.state!=='reserved')fail('INVALID_TRANSITION','Reserve before recording sources',422);state='reported'}
   else {if(!['queued','reserved'].includes(old.state))fail('INVALID_TRANSITION','Cannot cancel terminal request',422);state='cancelled'}
   const {researchId,revision,impact,units,state:_,...rest}=old;const body={...rest,updatedAt:now(),lastActionHash:requestHash,execution:'not_observed',knowledgeState:'unvalidated'};
   db.prepare('UPDATE research_queue SET revision=revision+1,state=?,body=? WHERE project_id=? AND research_id=?').run(state,JSON.stringify(body),p,researchId);
   for(const s of sources)db.prepare('INSERT INTO research_sources VALUES(?,?,?,?)').run(p,researchId,s.sourceId,JSON.stringify(s));
   const v=get(p,researchId);history(p,v);return v});
 }
 function list(ctx){const p=project(ctx),rows=db.prepare('SELECT research_id FROM research_queue WHERE project_id=? ORDER BY CASE state WHEN \'queued\' THEN 0 WHEN \'reserved\' THEN 1 ELSE 2 END,impact DESC,units ASC,research_id LIMIT 201').all(p);return {items:rows.slice(0,200).map(r=>get(p,r.research_id)),truncated:rows.length>200,budget:budget(p),limitations:['Queue does not launch a host or fetch sources. Reported findings are hypotheses.','Reservation units limit only concurrent Scriptorium reservations, not provider quota or actual tokens.']}}
 function read(ctx,id){const p=project(ctx),v=get(p,id);return {...v,sources:db.prepare('SELECT body FROM research_sources WHERE project_id=? AND research_id=? ORDER BY source_id').all(p,id).map(r=>JSON.parse(r.body))}}
 return {configure,enqueue,transition,list,read};
}
