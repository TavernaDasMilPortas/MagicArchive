import {assertShape,assertRevision,fail} from '../../../packages/domain/commands.mjs';
import {identifier} from '../../../packages/domain/missions.mjs';
import {normalizeToolPackage,validateStoredPackage} from '../../../packages/tool-forge/manifest.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openToolForge(db,{now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind))fail('POLICY_DENIED','Project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Source review requires local user',403);return project(ctx)}
 function version(v){if(!Number.isSafeInteger(v)||v<1)fail('INVALID_INPUT','Positive version required');return v}
 const row=(p,id,v)=>db.prepare('SELECT * FROM engineering_tool_versions WHERE project_id=? AND tool_id=? AND version=?').get(p,id,v);
 function validated(r){
  if(!r)fail('NOT_FOUND','Tool version not found',404);
  const pkg=validateStoredPackage(JSON.parse(r.body));
  if(pkg.packageHash!==r.package_hash||pkg.manifest.toolId!==r.tool_id)fail('INTEGRITY_FAILED','Stored tool package integrity failed',422);
  return pkg;
 }
 function view(r,pkg=validated(r)){
  return {toolId:r.tool_id,version:r.version,packageHash:pkg.packageHash,manifest:pkg.manifest,files:pkg.fileManifest,bytes:pkg.bytes,proposedBy:r.proposed_by,createdAt:r.created_at,state:'staged_review_only',executionAuthorized:false,effectivePermissions:{readPaths:[],writePaths:[],network:false},limitations:['Provenance, risk and permissions are declarations, not independently verified grants.','Local dependency hashes and source bytes verified; imports, compilation, tests and sandbox not executed.','No promotion, install, dependency resolution or tool execution. Source is local-only and not comprehensively secret-scanned.']};
 }
 function stage(ctx,input){
  const p=project(ctx);assertShape(input,['expectedVersion','manifest','files']);assertRevision(input.expectedVersion);
  const pkg=normalizeToolPackage({manifest:input.manifest,files:input.files}),id=pkg.manifest.toolId,target=input.expectedVersion+1;
  version(target);db.exec('BEGIN IMMEDIATE');
  try{
   ensureProjectScope(db,p);
   const prior=row(p,id,target);
   if(prior){if(prior.package_hash!==pkg.packageHash)fail('REVISION_CONFLICT','Immutable version already exists',409);const result=view(prior);db.exec('COMMIT');return result}
   const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM engineering_tool_versions WHERE project_id=? AND tool_id=?').get(p,id).v;
   if(latest!==input.expectedVersion)fail('REVISION_CONFLICT','Tool version changed',409,true);
   const count=db.prepare('SELECT COUNT(*) AS n FROM engineering_tool_versions WHERE project_id=?').get(p).n;
   if(count>=200)fail('CAPACITY_EXCEEDED','Project tool version limit reached; review storage before staging more',409);
   const body=JSON.stringify({manifest:pkg.manifest,files:pkg.files});
   db.prepare('INSERT INTO engineering_tool_versions VALUES(?,?,?,?,?,?,?)').run(p,id,target,pkg.packageHash,body,ctx.kind,now());
   const result=view(row(p,id,target));db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function read(ctx,toolId,v){return view(row(project(ctx),identifier(toolId),version(v)))}
 function source(ctx,toolId,v,path){
  const p=user(ctx),r=row(p,identifier(toolId),version(v)),pkg=validated(r),file=pkg.files.find(f=>f.path===path);
  if(!file)fail('NOT_FOUND','Source file not found',404);
  return {toolId,version:v,packageHash:pkg.packageHash,...file,executionAuthorized:false};
 }
 function list(ctx){const p=project(ctx),rows=db.prepare('SELECT tool_id AS toolId,version,package_hash AS packageHash,created_at AS createdAt FROM engineering_tool_versions WHERE project_id=? ORDER BY tool_id,version DESC LIMIT 200').all(p);return {items:rows.map(r=>({...r,state:'staged_review_only',executionAuthorized:false})),limitations:['Metadata only; read an explicit version to revalidate source integrity.','At most 200 immutable versions per project.']}}
 return {stage,read,source,list};
}
