import {lstatSync,readdirSync,existsSync} from 'node:fs';
import {archivePaths,observedArchivePaths} from '../../../packages/project-kit/academy/promotion-paths.mjs';
import {digest,assertShape,assertRevision,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {hash} from '../../../packages/domain/index.mjs';
import {readEvaluationPackage,stageObservedBaseline} from '../../../packages/project-kit/academy/staging.mjs';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {buildGenealogy} from '../../../packages/project-kit/academy/genealogy.mjs';
const compare=(a,b)=>a<b?-1:a>b?1:0;
const version=v=>{if(!Number.isSafeInteger(v)||v<1)fail('INVALID_INPUT','Positive version required');return v};
export function openEntityHistory(db,data,{inspection,rootFor,now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Local user review required',403);return project(ctx)}
 function row(p,id,v){const r=db.prepare('SELECT * FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?').get(p,id,v);if(!r)fail('NOT_FOUND','Entity version not found',404);return r}
 function decode(r){
  const b=JSON.parse(r.body);
  if(digest(b)!==r.snapshot_hash||b.entityId!==r.entity_id||b.version!==r.version||b.packageHash!==r.package_hash||b.projectId!==r.project_id||b.files.some(f=>hash(f.content)!==f.sha256))fail('INTEGRITY_FAILED','Historical snapshot integrity failed',422);
  return b;
 }
 function view(r){
  const b=decode(r);const {files,...meta}=b;
  const retirement=db.prepare('SELECT * FROM entity_archive_retirements WHERE project_id=? AND entity_id=? AND version=?').get(r.project_id,r.entity_id,r.version);
  let disposition=null;if(retirement){const d=JSON.parse(retirement.body);if(digest(d)!==retirement.body_hash||retirement.snapshot_hash!==r.snapshot_hash||d.snapshotHash!==r.snapshot_hash||d.projectId!==r.project_id||d.entityId!==r.entity_id||d.version!==r.version||d.state!=='retired_review_only')fail('INTEGRITY_FAILED','Archive retirement changed',422);disposition={...d,recordHash:retirement.body_hash}}
  return {...meta,snapshotHash:r.snapshot_hash,files:files.map(({content,...f})=>f),createdAt:r.created_at,state:disposition?'retired_review_only':'registered_review_only',disposition,promotion:'blocked',executionAuthorized:false,competenceInherited:false};
 }
 function register(ctx,input){
  const p=user(ctx);assertShape(input,['entityId','version','expectedLatestVersion','expectedHash','parents','reason','reviewContext'],['entityId','version','expectedLatestVersion','expectedHash','parents','reason']);
  const id=identifier(input.entityId),v=version(input.version),h=hashValue(input.expectedHash),reason=shortText(input.reason,1000);
  assertRevision(input.expectedLatestVersion);
  if(v<=input.expectedLatestVersion||!Array.isArray(input.parents)||input.parents.length>8)fail('INVALID_INPUT','Require increasing staged version and at most eight parents');
  const parents=input.parents.map(ref=>{assertShape(ref,['entityId','version','snapshotHash']);return {entityId:identifier(ref.entityId),version:version(ref.version),snapshotHash:hashValue(ref.snapshotHash)}}).sort((a,b)=>compare(a.entityId,b.entityId)||a.version-b.version);
  if(new Set(parents.map(x=>JSON.stringify([x.entityId,x.version]))).size!==parents.length||parents.some(x=>x.entityId===id&&x.version>=v))fail('INVALID_INPUT','Duplicate or non-ancestral parent');
  let reviewContext=null;
  if(input.reviewContext!==undefined){
   assertShape(input.reviewContext,['proposalId','recordHash','previewHash','impact','risks']);
   reviewContext={proposalId:identifier(input.reviewContext.proposalId),recordHash:hashValue(input.reviewContext.recordHash),previewHash:hashValue(input.reviewContext.previewHash),impact:shortText(input.reviewContext.impact,1000),risks:shortText(input.reviewContext.risks,1000)};
  }
  const requestHash=digest({id,v,h,reason,parents,expectedLatestVersion:input.expectedLatestVersion,...(reviewContext?{reviewContext}:{})});
  db.exec('BEGIN IMMEDIATE');
  try{
   ensureProjectScope(db,p);
   const prior=db.prepare('SELECT * FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?').get(p,id,v);
   if(prior){if(decode(prior).requestHash!==requestHash)fail('REVISION_CONFLICT','Immutable registered version already exists',409);const result=view(prior);db.exec('COMMIT');return result}
   const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM academy_entity_versions WHERE project_id=? AND entity_id=?').get(p,id).v;
   if(latest!==input.expectedLatestVersion)fail('REVISION_CONFLICT','Entity version changed',409,true);
   if(latest&&!parents.some(x=>x.entityId===id&&x.version===latest))fail('INVALID_INPUT','Latest entity version must be an explicit parent');
   for(const parent of parents){const actual=row(p,parent.entityId,parent.version);decode(actual);if(actual.snapshot_hash!==parent.snapshotHash)fail('REVISION_CONFLICT','Parent snapshot hash changed',409)}
   const count=db.prepare('SELECT COUNT(*) AS n FROM academy_entity_versions WHERE project_id=?').get(p).n;
   if(count>=200)fail('CAPACITY_EXCEEDED','Review archive capacity before registering more versions',409);
   let staged;try{staged=readEvaluationPackage(data,p,id,v,h)}catch{fail('INTEGRITY_FAILED','Exact staged version unavailable or tampered',422)}
   const paths=archivePaths(staged.manifest.targetKind,id).sort(compare);
   const files=staged.files.map(f=>({path:f.relativePath,sha256:f.actualSha256,content:f.content})).sort((a,b)=>compare(a.path,b.path));
   if(JSON.stringify(files.map(f=>f.path))!==JSON.stringify(paths)||files.reduce((n,f)=>n+Buffer.byteLength(f.content),0)>262144)fail('INVALID_INPUT','Unexpected artifact paths or archive budget exceeded');
   const body={schemaVersion:1,projectId:p,entityId:id,version:v,packageHash:h,kind:staged.manifest.targetKind,role:staged.manifest.role,parents,reason,requestHash,files,...(reviewContext?{reviewContext}:{})};
   const snapshotHash=digest(body);
   db.prepare('INSERT INTO academy_entity_versions VALUES(?,?,?,?,?,?,?)').run(p,id,v,h,snapshotHash,JSON.stringify(body),now());
   const result=view(row(p,id,v));db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function baselinePreview(ctx,input){
  const p=user(ctx);assertShape(input,['entityId','kind','role']);
  const entityId=identifier(input.entityId),kind=input.kind,role=identifier(input.role);
  if(db.prepare('SELECT 1 FROM academy_entity_versions WHERE project_id=? AND entity_id=? LIMIT 1').get(p,entityId))fail('REVISION_CONFLICT','Entity already has archived history; use its exact latest version',409);
  if(!inspection||!rootFor)fail('CAPABILITY_UNAVAILABLE','Workspace inspection unavailable',503);
  const paths=observedArchivePaths(kind,entityId),binding=inspection.bind(ctx);
  const result=inspection.run(inspection.validate({paths}),{...ctx,binding});
  if(result.totalBytes>262144)fail('CAPACITY_EXCEEDED','Baseline budget exceeded',422);
  const dir=resolveSafeProjectPath(data,'staging/'+p+'/'+entityId).fullPath;
  const versions=existsSync(dir)?readdirSync(dir).map(x=>/^v(\d+)$/.exec(x)?.[1]).filter(Boolean).map(Number):[];
  const preview={entityId,kind,role,version:Math.max(0,...versions)+1,rootFingerprint:binding.rootFingerprint,files:result.files.map(f=>({relativePath:f.path,sha256:f.sha256,bytes:f.bytes}))};
  return {...preview,previewHash:digest(preview),executionAuthorized:false,limitations:['Observed bytes only; not evidence of competence or host activation.','A later candidate must be staged after this baseline.']};
 }
 function captureBaseline(ctx,input){
  const p=user(ctx);assertShape(input,['entityId','kind','role','expectedPreviewHash','reason','confirm']);
  if(input.confirm!==true)fail('POLICY_DENIED','Explicit local archive confirmation required',403);
  const reason=shortText(input.reason,1000),preview=baselinePreview(ctx,{entityId:input.entityId,kind:input.kind,role:input.role});
  if(preview.previewHash!==hashValue(input.expectedPreviewHash))fail('REVISION_CONFLICT','Baseline preview changed',409);
  const manifest=stageObservedBaseline(data,p,rootFor(p),{candidateId:preview.entityId,targetKind:preview.kind,role:preview.role,version:preview.version,files:preview.files});
  return register(ctx,{entityId:preview.entityId,version:preview.version,expectedLatestVersion:0,expectedHash:manifest.packageHash,parents:[],reason});
 }
 function read(ctx,id,v){return view(row(project(ctx),identifier(id),version(v)))}
 function list(ctx){const p=project(ctx);return {items:db.prepare('SELECT * FROM academy_entity_versions WHERE project_id=? ORDER BY entity_id,version DESC LIMIT 200').all(p).map(view),limitations:['Only explicitly registered staged versions; no claim of host activation or competence.','Parents are declared provenance, not verified semantic derivation.']}}
 function libraryRecords(ctx){const p=project(ctx),rs=db.prepare('SELECT * FROM academy_entity_versions WHERE project_id=? ORDER BY entity_id,version DESC LIMIT 1001').all(p);return {items:rs.slice(0,1000).map(view),truncated:rs.length>1000};}
 function source(ctx,id,v,path){const b=decode(row(user(ctx),identifier(id),version(v)));const file=b.files.find(f=>f.path===path);if(!file)fail('NOT_FOUND','Archived source not found',404);return {entityId:id,version:v,packageHash:b.packageHash,...file,executionAuthorized:false}}
 function restorePreview(ctx,input){
  const p=user(ctx);assertShape(input,['entityId','version','expectedSnapshotHash']);
  const id=identifier(input.entityId),v=version(input.version),r=row(p,id,v),b=decode(r);
  if(r.snapshot_hash!==hashValue(input.expectedSnapshotHash))fail('REVISION_CONFLICT','Historical snapshot hash changed',409);
  if(!inspection||!rootFor)fail('CAPABILITY_UNAVAILABLE','Workspace inspection unavailable',503);
  const binding=inspection.bind(ctx),root=rootFor(p);
  const changes=b.files.map(f=>{
   inspection.validate({paths:[f.path]});
   const full=resolveSafeProjectPath(root,f.path).fullPath;
   let exists=true;try{lstatSync(full)}catch(e){if(e.code==='ENOENT')exists=false;else throw e}
   const currentHash=exists?inspection.run({paths:[f.path]},{...ctx,binding}).files[0].sha256:null;
   return {path:f.path,currentHash,archivedHash:f.sha256,action:!exists?'create':currentHash===f.sha256?'unchanged':'replace_requires_review'};
  });
  if(inspection.bind(ctx).rootFingerprint!==binding.rootFingerprint)fail('REVISION_CONFLICT','Workspace changed during preview',409);
  const preview={entityId:id,version:v,snapshotHash:r.snapshot_hash,rootFingerprint:binding.rootFingerprint,changes};
  return {...preview,previewHash:digest(preview),state:'historical_restore_preview_only',executionAuthorized:false,limitations:['No files changed. A restore must create a new reviewed revision, recheck hashes and satisfy the independent gate.','Only exact artifact paths inspected; no workspace-wide consistency guarantee.']};
 }
 function genealogy(ctx){return buildGenealogy(list(ctx).items);}
 return {register,read,list,libraryRecords,source,restorePreview,genealogy,baselinePreview,captureBaseline};
}
