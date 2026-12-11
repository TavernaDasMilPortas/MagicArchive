import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText} from '../../../packages/domain/missions.mjs';
import {normalizeToolPackage,validateStoredPackage} from '../../../packages/tool-forge/manifest.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openToolForge(db,{now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Source review requires local user',403);return project(ctx)}
 function version(v){if(!Number.isSafeInteger(v)||v<1)fail('INVALID_INPUT','Positive version required');return v}
 const row=(p,id,v)=>db.prepare('SELECT * FROM engineering_tool_versions WHERE project_id=? AND tool_id=? AND version=?').get(p,id,v);
 function validated(r){
  if(!r)fail('NOT_FOUND','Tool version not found',404);
  const pkg=validateStoredPackage(JSON.parse(r.body));
  if(pkg.packageHash!==r.package_hash||pkg.manifest.toolId!==r.tool_id)fail('INTEGRITY_FAILED','Stored tool package integrity failed',422);
  return pkg;
 }
 function disposition(r){
  const rows=db.prepare('SELECT * FROM engineering_tool_dispositions WHERE project_id=? AND tool_id=? AND version=? ORDER BY revision').all(r.project_id,r.tool_id,r.version);
  let prior={revision:0,state:'staged_review_only',reason:null,at:null,actorRef:null,recordHash:null};
  for(const entry of rows){
   const record=JSON.parse(entry.body);
   if(entry.revision!==prior.revision+1||digest(record)!==entry.body_hash||record.previousHash!==prior.recordHash||record.revision!==entry.revision||record.packageHash!==r.package_hash||record.projectId!==r.project_id||record.toolId!==r.tool_id||record.version!==r.version||record.actorRef!=='local-user'||!['quarantined','retired'].includes(record.state)||prior.state==='retired'||prior.state===record.state)fail('INTEGRITY_FAILED','Tool disposition history integrity failed',422);
   prior={...record,recordHash:entry.body_hash};
  }
  return prior;
 }
 function setDisposition(ctx,input){
  const p=user(ctx);assertShape(input,['toolId','version','expectedPackageHash','expectedRevision','action','reason']);assertRevision(input.expectedRevision);
  const id=identifier(input.toolId),v=version(input.version),reason=shortText(input.reason,1000);
  if(!['quarantine','retire'].includes(input.action))fail('INVALID_INPUT','Unsupported tool disposition');
  const state=input.action==='quarantine'?'quarantined':'retired';
  db.exec('BEGIN IMMEDIATE');try{
   const r=row(p,id,v);if(!r)fail('NOT_FOUND','Tool version not found',404);
   if(r.package_hash!==input.expectedPackageHash)fail('REVISION_CONFLICT','Tool package changed',409,true);
   // Do not require valid source to quarantine a corrupted package.
   const previous=disposition(r);
   if(previous.revision!==input.expectedRevision){
    if(previous.revision===input.expectedRevision+1&&previous.state===state&&previous.reason===reason){db.exec('COMMIT');return {...previous,executionAuthorized:false}}
    fail('REVISION_CONFLICT','Tool disposition changed',409,true)
   }
   if(previous.state==='retired'||previous.state===state)fail('INVALID_TRANSITION','Disposition terminal or already applied',422);
   const record={projectId:p,toolId:id,version:v,packageHash:r.package_hash,revision:previous.revision+1,state,reason,at:now(),actorRef:'local-user',previousHash:previous.recordHash};
   const recordHash=digest(record);
   db.prepare('INSERT INTO engineering_tool_dispositions VALUES(?,?,?,?,?,?)').run(p,id,v,record.revision,JSON.stringify(record),recordHash);
   db.exec('COMMIT');return {...record,recordHash,executionAuthorized:false};
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function history(ctx,id,v){
  const r=row(project(ctx),identifier(id),version(v));if(!r)fail('NOT_FOUND','Tool version not found',404);
  const current=disposition(r);
  return {current,items:db.prepare('SELECT body,body_hash FROM engineering_tool_dispositions WHERE project_id=? AND tool_id=? AND version=? ORDER BY revision').all(r.project_id,r.tool_id,r.version).map(x=>({...JSON.parse(x.body),recordHash:x.body_hash})),executionAuthorized:false};
 }
 function reuseReview(r){const x=db.prepare('SELECT * FROM arsenal_reuse_reviews WHERE project_id=? AND tool_id=? AND version=?').get(r.project_id,r.tool_id,r.version);if(!x)return {state:'legacy_without_search_receipt'};const b=JSON.parse(x.body);if(digest(b)!==x.body_hash||b.packageHash!==r.package_hash||b.toolId!==r.tool_id||b.version!==r.version||b.projectId!==r.project_id)fail('INTEGRITY_FAILED','Reuse review changed',422);return {...b,recordHash:x.body_hash};}
 function view(r,pkg=validated(r)){
  return {toolId:r.tool_id,version:r.version,packageHash:pkg.packageHash,manifest:pkg.manifest,files:pkg.fileManifest,bytes:pkg.bytes,reuseReview:reuseReview(r),proposedBy:r.proposed_by,createdAt:r.created_at,state:disposition(r).state,disposition:disposition(r),executionAuthorized:false,effectivePermissions:{readPaths:[],writePaths:[],network:false},limitations:['Provenance, risk and permissions are declarations, not independently verified grants.','Local dependency hashes and source bytes verified; imports, compilation, tests and sandbox not executed.','No promotion, install, dependency resolution or tool execution. Source is local-only and not comprehensively secret-scanned.']};
 }
 function search(ctx,{query,limit=20}={},decorate=null){
  const p=project(ctx),q=shortText(query,1000),tokens=[...new Set(q.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)??[])];
  if(!Number.isSafeInteger(limit)||limit<1||limit>50)fail('INVALID_INPUT','Invalid Arsenal page');
  const rows=db.prepare('SELECT * FROM engineering_tool_versions WHERE project_id=? ORDER BY tool_id,version DESC LIMIT 200').all(p);
  const catalog=rows.map(r=>({id:r.tool_id,version:r.version,hash:r.package_hash,disposition:disposition(r)}));
  const items=[];let invalid=0;
  for(const r of rows){try{const t=view(r),m=t.manifest,text=[m.toolId,m.title,m.purpose].join(' ').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),matched=tokens.filter(x=>text.includes(x));if(matched.length||m.toolId===q)items.push({toolId:t.toolId,version:t.version,packageHash:t.packageHash,title:m.title,purpose:m.purpose,runtime:m.runtime,license:m.license,permissions:m.permissions,risk:m.risk,state:t.state,matched,score:matched.length+(m.toolId===q?100:0),executionAuthorized:false});}catch{invalid++}}
  if(decorate)for(let i=0;i<items.length;i++)items[i]=decorate(items[i]);
  items.sort((a,b)=>Number(b.arsenal==='arsenal_registered')-Number(a.arsenal==='arsenal_registered')||Number(b.state==='staged_review_only')-Number(a.state==='staged_review_only')||b.score-a.score||a.toolId.localeCompare(b.toolId)||b.version-a.version);
  const catalogHash=digest(catalog),searchHash=digest({projectId:p,query:q,catalogHash});
  return {projectId:p,query:q,catalogHash,searchHash,items:items.slice(0,limit),totalCount:items.length,invalid,truncated:items.length>limit,coverage:'bounded lexical match; not semantic equivalence',executionAuthorized:false};
 }
 function stage(ctx,input){
  const p=project(ctx);assertShape(input,['expectedVersion','manifest','files','reuseReview'],['expectedVersion','manifest','files']);assertRevision(input.expectedVersion);
  const pkg=normalizeToolPackage({manifest:input.manifest,files:input.files}),id=pkg.manifest.toolId,target=input.expectedVersion+1;
  version(target);db.exec('BEGIN IMMEDIATE');
  try{
   ensureProjectScope(db,p);
   const prior=row(p,id,target);
   if(prior){if(prior.package_hash!==pkg.packageHash)fail('REVISION_CONFLICT','Immutable version already exists',409);const result=view(prior);db.exec('COMMIT');return result}
   let review=null;
   if(input.reuseReview!==undefined){
    assertShape(input.reuseReview,['query','searchHash','reason']);
    const checked=search(ctx,{query:input.reuseReview.query});
    if(checked.searchHash!==input.reuseReview.searchHash)fail('REVISION_CONFLICT','Arsenal search changed; review again before staging',409);
    review={projectId:p,toolId:id,version:target,packageHash:pkg.packageHash,state:'search_reviewed',query:checked.query,searchHash:checked.searchHash,catalogHash:checked.catalogHash,matchedCount:checked.totalCount,reason:shortText(input.reuseReview.reason,1000),actor:ctx.principalId,at:now()};
   }
   const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM engineering_tool_versions WHERE project_id=? AND tool_id=?').get(p,id).v;
   if(latest!==input.expectedVersion)fail('REVISION_CONFLICT','Tool version changed',409,true);
   const count=db.prepare('SELECT COUNT(*) AS n FROM engineering_tool_versions WHERE project_id=?').get(p).n;
   if(count>=200)fail('CAPACITY_EXCEEDED','Project tool version limit reached; review storage before staging more',409);
   const body=JSON.stringify({manifest:pkg.manifest,files:pkg.files});
   db.prepare('INSERT INTO engineering_tool_versions VALUES(?,?,?,?,?,?,?)').run(p,id,target,pkg.packageHash,body,ctx.kind,now());
   if(review)db.prepare('INSERT INTO arsenal_reuse_reviews VALUES(?,?,?,?,?)').run(p,id,target,JSON.stringify(review),digest(review));
   const result=view(row(p,id,target));db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function read(ctx,toolId,v){return view(row(project(ctx),identifier(toolId),version(v)))}
 function source(ctx,toolId,v,path){
  const p=user(ctx),r=row(p,identifier(toolId),version(v)),pkg=validated(r),file=pkg.files.find(f=>f.path===path);
  if(!file)fail('NOT_FOUND','Source file not found',404);
  return {toolId,version:v,packageHash:pkg.packageHash,...file,executionAuthorized:false};
 }
 function list(ctx){const p=project(ctx),rows=db.prepare('SELECT * FROM engineering_tool_versions WHERE project_id=? ORDER BY tool_id,version DESC LIMIT 200').all(p);return {items:rows.map(r=>({toolId:r.tool_id,version:r.version,packageHash:r.package_hash,createdAt:r.created_at,state:disposition(r).state,disposition:disposition(r),executionAuthorized:false})),limitations:['Metadata only; read an explicit version to revalidate source integrity.','At most 200 immutable versions per project.']}}
 function libraryRecords(ctx){const p=project(ctx),rs=db.prepare('SELECT * FROM engineering_tool_versions WHERE project_id=? ORDER BY tool_id,version DESC LIMIT 1001').all(p);return {items:rs.slice(0,1000).map(r=>view(r)),truncated:rs.length>1000};}
 function packageForTrial(ctx,id,v){const r=row(user(ctx),identifier(id),version(v));const pkg=validated(r);if(disposition(r).state!=='staged_review_only')fail('POLICY_DENIED','Inactive tool version',403);return pkg}
 function verifyPackageGate(ctx,input){
  const p=project(ctx);assertShape(input,['toolId','version','expectedPackageHash']);
  const tid=identifier(input.toolId),v=version(input.version),r=row(p,tid,v);
  const pkg=validated(r);
  if(pkg.packageHash!==input.expectedPackageHash)fail('REVISION_CONFLICT','Tool package hash mismatch',409,true);
  const disp=disposition(r);
  if(disp.state!=='staged_review_only')fail('POLICY_DENIED',`Tool version is ${disp.state}; execution/use blocked`,403);
  return {toolId:tid,version:v,packageHash:pkg.packageHash,state:disp.state,dispositionRevision:disp.revision,integrityVerified:true,executionAuthorized:false,requiresSandboxAndHumanReview:true};
 }
 return {stage,read,source,list,libraryRecords,search,setDisposition,history,packageForTrial,verifyPackageGate};
}
