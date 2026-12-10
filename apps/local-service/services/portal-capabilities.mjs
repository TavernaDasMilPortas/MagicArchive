import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier} from '../../../packages/domain/missions.mjs';
import {probeUnityPortal,portalProjectFingerprint,planUnityOperation} from '../../../packages/portal-unity/capabilities.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openPortalCapabilities(db,{rootFor,probe=probeUnityPortal,now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind))fail('POLICY_DENIED','Project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Only local user may invoke external diagnostics',403);return project(ctx)}
 function latest(p){return db.prepare('SELECT * FROM portal_capability_snapshots WHERE project_id=? ORDER BY revision DESC LIMIT 1').get(p)}
 function view(row){if(!row)return null;const report=JSON.parse(row.body);if(digest(report)!==row.body_hash)fail('INTEGRITY_FAILED','Capability snapshot altered',422);return {revision:row.revision,report,status:Date.parse(report.expiresAt)<=Date.parse(now())?'expired':'observed_diagnostics_only'}}
 function capture(ctx,input){
  const p=user(ctx);assertShape(input,['expectedRevision']);assertRevision(input.expectedRevision);
  if((latest(p)?.revision??0)!==input.expectedRevision)fail('REVISION_CONFLICT','Capability revision changed',409);
  const root=rootFor(p);if(!root)fail('NOT_FOUND','Project root unavailable',404);
  const report=probe(root,{now});
  db.exec('BEGIN IMMEDIATE');try{
   ensureProjectScope(db,p);const rev=latest(p)?.revision??0;if(rev!==input.expectedRevision)fail('REVISION_CONFLICT','Capability revision changed during probe',409);
   if(portalProjectFingerprint(root)!==report.projectFingerprint)fail('REVISION_CONFLICT','Project metadata changed during probe',409);
   if(rev>=200)fail('CAPACITY_EXCEEDED','Capability archive limit reached',409);
   db.prepare('INSERT INTO portal_capability_snapshots VALUES(?,?,?,?)').run(p,rev+1,JSON.stringify(report),digest(report));
   const result=view(latest(p));db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function read(ctx){return view(latest(project(ctx)))??{revision:0,report:null,status:'not_tested'}}
 function plan(ctx,input){
  const p=project(ctx);assertShape(input,['operation','expectedRevision','explicitFallback']);assertRevision(input.expectedRevision);
  if(typeof input.explicitFallback!=='boolean')fail('INVALID_INPUT','Explicit fallback flag required');
  if(input.explicitFallback)user(ctx);
  const r=read(ctx);if(r.revision!==input.expectedRevision||!r.report)fail('REVISION_CONFLICT','Fresh capability snapshot required',409);
  return planUnityOperation(r.report,input.operation,portalProjectFingerprint(rootFor(p)),{now,explicitFallback:input.explicitFallback});
 }
 function readiness(ctx){
  const p=project(ctx),r=read(ctx),root=rootFor(p),fingerprint=portalProjectFingerprint(root),lockfilePresent=existsSync(join(root,'Temp','UnityLockfile'));
  const fresh=r.status==='observed_diagnostics_only'&&r.report?.projectFingerprint===fingerprint;
  const flags=r.report?.helpEvidence?.find(x=>x.command==='test'&&x.status==='observed')?.flags??[];
  const cliTestAvailable=!!(fresh&&r.report?.project?.editorVersion&&r.report?.cliVersion&&r.report.cliManifest.names.includes('test')&&['--mode','--output','--editor-version','--timeout','--format'].every(x=>flags.includes(x)));
  return {revision:r.revision,projectFingerprint:fingerprint,reportHash:fresh?r.report.reportHash:null,status:fresh?r.status:'refresh_required',lockfilePresent,editorState:lockfilePresent?'open_unverified':'closed_or_unobserved',cliTestAvailable,editorVersion:fresh?r.report.project.editorVersion:null,cliVersion:fresh?r.report.cliVersion:null,executionAuthorized:false};
 }
 return {capture,read,plan,readiness};
}
