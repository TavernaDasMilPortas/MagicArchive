import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
import {readFileSync,lstatSync} from 'node:fs';
import {ensureProjectScope} from './scopes.mjs';
const version=v=>{if(!Number.isSafeInteger(v)||v<1)fail('INVALID_INPUT','Positive version required');return v};
const id=v=>{identifier(v);if(!/^[a-z][a-z0-9-]{0,63}$/.test(v))fail('INVALID_INPUT','Public identifier must use bounded lower-case slug');return v};
const licenseSet=new Set(['CC0-1.0','CC-BY-4.0','MIT','Apache-2.0','BSD-2-Clause','BSD-3-Clause']);
function sanitized(v,limit,privateIds){
 const s=shortText(v,limit),normalized=s.normalize('NFKC').toLowerCase();
 // Reject invisible formatting rather than letting it split screened tokens.
 // Deliberately conservative review prefilter. Never a guarantee against
 // hidden identifiers, copyright issues, encoded secrets or semantic leakage.
 if(/[\\/<>@`{}\[\]\r\n]/.test(normalized)||/\p{Cf}/u.test(s)||/\b(?:https?:|file:|bearer\b|password\s*[:=]|api[_ -]?key\s*[:=]|token\s*[:=]|sk-[a-z0-9]{12,}|gh[pousr]_[a-z0-9]{12,}|[a-f0-9]{32,})/i.test(normalized)||privateIds.some(x=>x.length>=4&&normalized.includes(x.normalize('NFKC').toLowerCase())))fail('PRIVACY_REVIEW_REQUIRED','Possible private identifier, path, code or secret; revise generalized text',422);
 return s;
}
function compatible(scope,observed){
 if(scope.kind==='universal')return 'compatible_scope_only';
 if(!observed)return 'unknown';
 return scope.version===observed?'compatible_exact_editor_version':'incompatible';
}
function unityVersion(root){
 try{const p=resolveSafeProjectPath(root,'ProjectSettings/ProjectVersion.txt',{allowMissingLeaf:false}).fullPath,s=lstatSync(p);
 if(!s.isFile()||s.nlink!==1||s.size>16384)return null;
 return readFileSync(p,'utf8').match(/^m_EditorVersion:\s*([0-9]+\.[0-9]+\.[0-9]+[abfp][0-9]+)\s*$/m)?.[1]??null}catch{return null}
}
export function openGlobalGuild(db,{entityHistory,rootFor,evaluations,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Global review requires local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function row(g,v){const r=db.prepare('SELECT * FROM guild_global_versions WHERE global_id=? AND version=?').get(id(g),version(v));if(!r)fail('NOT_FOUND','Global version not found',404);return r}
 function decode(r){const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.globalId!==r.global_id||b.version!==r.version)fail('INTEGRITY_FAILED','Global candidate changed',422);return {...b,globalHash:r.body_hash,state:'generalization_review_only',promotionAuthorized:false,contextEligible:false,competenceValidated:false}}
 function origin(g,v,p){const r=db.prepare('SELECT * FROM guild_global_origins WHERE global_id=? AND version=? AND project_id=?').get(g,v,p);if(!r)fail('NOT_FOUND','Origin not in this project',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==p||b.globalId!==g||b.version!==v)fail('INTEGRITY_FAILED','Private origin changed',422);return b}
 function stage(ctx,input){
  const p=user(ctx);assertShape(input,['globalId','expectedVersion','source','scope','title','competencies','summary','license','reviewedGeneralization']);
  const g=id(input.globalId);assertRevision(input.expectedVersion);
  if(input.reviewedGeneralization!==true||!licenseSet.has(input.license))fail('PRIVACY_REVIEW_REQUIRED','Explicit generalization review and supported declared license required',422);
  assertShape(input.source,['entityId','version','snapshotHash']);
  const local=entityHistory.read(ctx,identifier(input.source.entityId),version(input.source.version));
  if(local.state==='retired_review_only')fail('INVALID_TRANSITION','Retired archive cannot be a new global candidate',422);
  if(local.snapshotHash!==hashValue(input.source.snapshotHash))fail('REVISION_CONFLICT','Local source changed',409);
  const privateIds=[p,local.entityId,...local.files.flatMap(f=>[f.path])];
  sanitized(g,64,privateIds);
  assertShape(input.scope,['kind','version'],['kind']);
  const scope=input.scope.kind==='universal'&&input.scope.version===undefined?{kind:'universal'}:input.scope.kind==='unity'&&typeof input.scope.version==='string'&&/^\d+\.\d+\.\d+[abfp]\d+$/.test(input.scope.version)?{kind:'unity',version:input.scope.version}:null;
  if(!scope)fail('INVALID_INPUT','Universal or exact Unity version scope required');
  if(!Array.isArray(input.competencies)||input.competencies.length<1||input.competencies.length>20)fail('INVALID_INPUT','Bounded competencies required');
  const content={scope,title:sanitized(input.title,100,privateIds),summary:sanitized(input.summary,2000,privateIds),competencies:[...new Set(input.competencies.map(v=>sanitized(v,80,privateIds)))].sort(),license:input.license,kind:sanitized(local.kind,80,privateIds),role:sanitized(local.role,80,privateIds)};
  // Source identity and hash never occur in shared rows. No source copying.
  const privateRef={entityId:local.entityId,version:local.version,snapshotHash:local.snapshotHash};
  const requestHash=digest({content,privateRef});
  return tx(()=>{ensureProjectScope(db,p);const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM guild_global_versions WHERE global_id=?').get(g).v;
   if(latest) {const lastOrigin=origin(g,latest,p);if(latest===input.expectedVersion+1&&lastOrigin.requestHash===requestHash)return decode(row(g,latest))}
   if(latest!==input.expectedVersion)fail('REVISION_CONFLICT','Global identity/version changed',409);
   if(db.prepare('SELECT COUNT(*) AS n FROM guild_global_versions').get().n>=1000)fail('CAPACITY_EXCEEDED','Review library capacity',409);
   const body={globalId:g,version:latest+1,...content,parentHash:latest?row(g,latest).body_hash:null,createdAt:now(),provenance:'explicit_generalized_summary',licenseVerified:false,screening:'bounded_prefilter_not_privacy_proof'};
   const privateBody={projectId:p,globalId:g,version:body.version,source:privateRef,requestHash,reviewActor:'local-user'};
   db.prepare('INSERT INTO guild_global_versions VALUES(?,?,?,?)').run(g,body.version,JSON.stringify(body),digest(body));
   db.prepare('INSERT INTO guild_global_origins VALUES(?,?,?,?,?)').run(g,body.version,p,JSON.stringify(privateBody),digest(privateBody));
   return decode(row(g,body.version));
  });
 }
 function aliasRow(p,alias){return db.prepare('SELECT * FROM guild_local_adaptations WHERE project_id=? AND alias_id=? ORDER BY revision DESC LIMIT 1').get(p,alias)}
 function aliasView(r){
  if(!r)return null;const b=JSON.parse(r.body);
  if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.aliasId!==r.alias_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Adaptation changed',422);
  return {...b,adaptationHash:r.body_hash,state:'local_adaptation_proposal',executionAuthorized:false,localOverridePreserved:true,competenceInherited:false};
 }
 function adapt(ctx,input){
  const p=user(ctx);assertShape(input,['aliasId','expectedRevision','globalId','globalVersion','expectedGlobalHash','localEntityId','localVersion','expectedLocalHash','reason']);
  const alias=id(input.aliasId);assertRevision(input.expectedRevision);
  const global=decode(row(input.globalId,input.globalVersion));
  if(global.globalHash!==hashValue(input.expectedGlobalHash))fail('REVISION_CONFLICT','Global version changed',409);
  const local=entityHistory.read(ctx,identifier(input.localEntityId),version(input.localVersion));
  if(local.state==='retired_review_only')fail('INVALID_TRANSITION','Retired archive cannot be a new adaptation',422);
  if(local.snapshotHash!==hashValue(input.expectedLocalHash))fail('REVISION_CONFLICT','Local version changed',409);
  if(local.kind!==global.kind||local.role!==global.role)fail('INVALID_INPUT','Local artifact kind/role differs');
  const observed=unityVersion(rootFor(p)),compatibility=compatible(global.scope,observed);
  if(!compatibility.startsWith('compatible'))fail('INCOMPATIBLE','Compatibility unknown or mismatched; adaptation blocked',422);
  const proposal={globalId:global.globalId,globalVersion:global.version,globalHash:global.globalHash,localEntityId:local.entityId,localVersion:local.version,localHash:local.snapshotHash,reason:shortText(input.reason,1000),compatibility,observedUnityVersion:observed};
  const requestHash=digest(proposal);
  return tx(()=>{ensureProjectScope(db,p);const old=aliasView(aliasRow(p,alias)),rev=old?.revision??0;
   if(rev!==input.expectedRevision){if(rev===input.expectedRevision+1&&old.requestHash===requestHash)return old;fail('REVISION_CONFLICT','Local alias changed',409)}
   if(old&&(old.globalId!==global.globalId||old.localEntityId!==local.entityId))fail('INVALID_INPUT','Alias identity is stable; choose another alias');
   if(old&&(old.globalVersion>global.version||old.localVersion>local.version))fail('INVALID_INPUT','No implicit downgrade');
   if(db.prepare('SELECT COUNT(*) AS n FROM guild_local_adaptations WHERE project_id=?').get(p).n>=500)fail('CAPACITY_EXCEEDED','Review local adaptation capacity',409);
   const b={projectId:p,aliasId:alias,revision:rev+1,...proposal,requestHash,previousHash:old?.adaptationHash??null,createdAt:now()};
   db.prepare('INSERT INTO guild_local_adaptations VALUES(?,?,?,?,?)').run(p,alias,b.revision,JSON.stringify(b),digest(b));
   return aliasView(aliasRow(p,alias));
  });
 }
 // Summary publication is deliberately distinct from promoting a skill,
 // transferring source files, or inheriting competence. The human-approved
 // generalized text is the only cross-project payload.
 const approvalRow=(g,v)=>db.prepare('SELECT * FROM guild_summary_approvals WHERE global_id=? AND version=? ORDER BY revision DESC LIMIT 1').get(g,v);
 const adoptionRow=(p,g,v)=>db.prepare('SELECT * FROM guild_summary_adoptions WHERE project_id=? AND global_id=? AND version=? ORDER BY revision DESC LIMIT 1').get(p,g,v);
 function record(r,kind){
  if(!r)return null;const b=JSON.parse(r.body);
  if(digest(b)!==r.body_hash||b.globalId!==r.global_id||b.version!==r.version||b.revision!==r.revision||(kind==='approval'?b.originProjectId!==r.origin_project_id:b.projectId!==r.project_id))fail('INTEGRITY_FAILED','Summary review record changed',422);
  return {...b,recordHash:r.body_hash};
 }
 function approvalView(a){return {globalId:a.globalId,version:a.version,globalHash:a.globalHash,revision:a.revision,state:a.state,approvalHash:a.recordHash,summaryOnly:true,competenceValidated:false,executionAuthorized:false}}
 function approved(ctx,input){
  const p=user(ctx);assertShape(input,['globalId','version','expectedGlobalHash','expectedRevision','trialId','confirmPrivacyLicenseAndGeneralization']);
  assertRevision(input.expectedRevision);const g=id(input.globalId),v=version(input.version),global=decode(row(g,v));
  if(global.globalHash!==hashValue(input.expectedGlobalHash)||input.confirmPrivacyLicenseAndGeneralization!==true)fail('PRIVACY_REVIEW_REQUIRED','Exact hash and explicit summary privacy/license review required',422);
  const o=origin(g,v,p),a=entityHistory.read(ctx,o.source.entityId,o.source.version);
  if(a.snapshotHash!==o.source.snapshotHash||a.state==='retired_review_only')fail('REVISION_CONFLICT','Origin archive is not available',409);
  if(!evaluations)fail('CAPABILITY_UNAVAILABLE','Static evaluation replay unavailable',503);
  const t=evaluations.verifyTrial(ctx,identifier(input.trialId));
  if(t.entityId!==a.entityId||t.candidateVersion!==a.version||t.packageHash!==a.packageHash||!t.cases.some(c=>c.split==='heldout')||t.cases.some(c=>!c.passed))fail('POLICY_DENIED','Exact-version static suite including all reserved cases must pass',403);
  const old=record(approvalRow(g,v),'approval'),requestHash=digest(input);
  if(old){if(old.revision===input.expectedRevision+1&&old.requestHash===requestHash&&old.state==='approved_summary')return approvalView(old);fail('REVISION_CONFLICT','Summary version already reviewed or revoked',409)}
  if(input.expectedRevision!==0)fail('REVISION_CONFLICT','Initial summary revision must be zero',409);
  const b={globalId:g,version:v,globalHash:global.globalHash,originProjectId:p,source:o.source,revision:1,state:'approved_summary',requestHash,trialId:t.trialId,trialHash:digest(t),actor:'local-user',at:now(),privacyAndLicense:'human_reviewed_not_certified',sourceEvidence:'replayed_static_only'};
  return tx(()=>{if(approvalRow(g,v))fail('REVISION_CONFLICT','Summary review changed',409);db.prepare('INSERT INTO guild_summary_approvals VALUES(?,?,?,?,?,?)').run(g,v,p,1,JSON.stringify(b),digest(b));return approvalView(record(approvalRow(g,v),'approval'))});
 }
 function revokeSummary(ctx,input){
  const p=user(ctx);assertShape(input,['globalId','version','expectedRevision','expectedApprovalHash']);assertRevision(input.expectedRevision);
  const g=id(input.globalId),v=version(input.version);origin(g,v,p);
  const old=record(approvalRow(g,v),'approval');
  if(!old||old.revision!==input.expectedRevision||old.recordHash!==hashValue(input.expectedApprovalHash)||old.state!=='approved_summary')fail('REVISION_CONFLICT','Active approval changed',409);
  const {recordHash,...body}=old,b={...body,revision:old.revision+1,state:'revoked',previousHash:recordHash,revokedAt:now()};
  return tx(()=>{if(approvalRow(g,v)?.body_hash!==recordHash)fail('REVISION_CONFLICT','Summary changed',409);db.prepare('INSERT INTO guild_summary_approvals VALUES(?,?,?,?,?,?)').run(g,v,p,b.revision,JSON.stringify(b),digest(b));return approvalView(record(approvalRow(g,v),'approval'))});
 }
 function active(g,v,global){
  const a=record(approvalRow(g,v),'approval');
  if(!a||a.state!=='approved_summary'||a.globalHash!==global.globalHash)fail('POLICY_DENIED','Summary unavailable or revoked',403);
  // Only compare private origin metadata here. Never load raw source or
  // replay source files from another project's request.
  const src=a.source;
  const meta=db.prepare('SELECT snapshot_hash FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?').get(a.originProjectId,src.entityId,src.version);
  const retired=db.prepare('SELECT 1 FROM entity_archive_retirements WHERE project_id=? AND entity_id=? AND version=?').get(a.originProjectId,src.entityId,src.version);
  if(!meta||meta.snapshot_hash!==src.snapshotHash||retired)fail('POLICY_DENIED','Summary source no longer eligible',403);
  return a;
 }
 function adoptSummary(ctx,input){
  const p=user(ctx);assertShape(input,['globalId','version','expectedGlobalHash','expectedApprovalHash','expectedRevision','confirmLocalUse']);assertRevision(input.expectedRevision);
  const g=id(input.globalId),v=version(input.version),global=decode(row(g,v)),a=active(g,v,global);
  if(input.confirmLocalUse!==true||global.globalHash!==hashValue(input.expectedGlobalHash)||a.recordHash!==hashValue(input.expectedApprovalHash))fail('REVISION_CONFLICT','Exact approved summary and local confirmation required',409);
  const comp=compatible(global.scope,unityVersion(rootFor(p)));if(!comp.startsWith('compatible'))fail('INCOMPATIBLE','Summary scope incompatible or unknown',422);
  const old=record(adoptionRow(p,g,v),'adoption'),requestHash=digest(input);
  if(old){if(old.revision===input.expectedRevision+1&&old.requestHash===requestHash&&old.state==='adopted')return {...old,executionAuthorized:false};fail('REVISION_CONFLICT','Summary adoption already recorded or revoked',409)}
  if(input.expectedRevision!==0)fail('REVISION_CONFLICT','Initial adoption revision must be zero',409);
  const b={projectId:p,globalId:g,version:v,globalHash:global.globalHash,approvalHash:a.recordHash,revision:1,state:'adopted',requestHash,compatibility:comp,actor:'local-user',at:now()};
  return tx(()=>{ensureProjectScope(db,p);if(adoptionRow(p,g,v))fail('REVISION_CONFLICT','Adoption changed',409);if(db.prepare('SELECT COUNT(*) AS n FROM guild_summary_adoptions WHERE project_id=?').get(p).n>=200)fail('CAPACITY_EXCEEDED','Summary adoption capacity',409);db.prepare('INSERT INTO guild_summary_adoptions VALUES(?,?,?,?,?,?)').run(p,g,v,1,JSON.stringify(b),digest(b));return {...record(adoptionRow(p,g,v),'adoption'),executionAuthorized:false}});
 }
 function revokeAdoption(ctx,input){
  const p=user(ctx);assertShape(input,['globalId','version','expectedRevision','expectedRecordHash']);assertRevision(input.expectedRevision);
  const g=id(input.globalId),v=version(input.version),old=record(adoptionRow(p,g,v),'adoption');
  if(!old||old.revision!==input.expectedRevision||old.recordHash!==hashValue(input.expectedRecordHash)||old.state!=='adopted')fail('REVISION_CONFLICT','Adoption changed',409);
  const {recordHash,...body}=old,b={...body,revision:old.revision+1,state:'revoked',previousHash:recordHash,revokedAt:now()};
  return tx(()=>{if(adoptionRow(p,g,v)?.body_hash!==recordHash)fail('REVISION_CONFLICT','Adoption changed',409);db.prepare('INSERT INTO guild_summary_adoptions VALUES(?,?,?,?,?,?)').run(p,g,v,b.revision,JSON.stringify(b),digest(b));return {...record(adoptionRow(p,g,v),'adoption'),executionAuthorized:false}});
 }
 function readSummary(ctx,g,v){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);
  const p=identifier(ctx.projectId),global=decode(row(g,v)),a=active(g,v,global),local=record(adoptionRow(p,g,v),'adoption');
  if(!local||local.state!=='adopted'||local.globalHash!==global.globalHash||local.approvalHash!==a.recordHash)fail('POLICY_DENIED','Explicit local adoption required',403);
  const comp=compatible(global.scope,unityVersion(rootFor(p)));if(!comp.startsWith('compatible'))fail('INCOMPATIBLE','Local scope no longer compatible',422);
  const {globalId,version,globalHash,scope,title,summary,competencies,license}=global;
  return {globalId,version,globalHash,scope,title,summary,competencies,license,compatibility:comp,authority:'human_reviewed_generalized_summary',trust:'advisory_only',competenceValidated:false,executionAuthorized:false,limitations:['No raw origin, private evidence, code or automatic skill activation.','Local contracts and current project evidence take precedence. Privacy and license review are human declarations.']};
 }
 function listAdoptions(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM guild_summary_adoptions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM guild_summary_adoptions b WHERE b.project_id=a.project_id AND b.global_id=a.global_id AND b.version=a.version) ORDER BY a.global_id,a.version DESC LIMIT 200').all(p).map(r=>{const a=record(r,'adoption');return {globalId:a.globalId,version:a.version,revision:a.revision,recordHash:a.recordHash,state:a.state,executionAuthorized:false}})}}
 function listApproved(ctx){
  user(ctx);
  return {items:db.prepare('SELECT a.* FROM guild_summary_approvals a WHERE a.revision=(SELECT MAX(b.revision) FROM guild_summary_approvals b WHERE b.global_id=a.global_id AND b.version=a.version) ORDER BY a.global_id,a.version DESC LIMIT 200').all().map(r=>approvalView(record(r,'approval')))};
 }
 function list(ctx){
  const p=user(ctx),observed=unityVersion(rootFor(p));
  const items=db.prepare('SELECT a.* FROM guild_global_versions a WHERE a.version=(SELECT MAX(b.version) FROM guild_global_versions b WHERE b.global_id=a.global_id) ORDER BY a.global_id LIMIT 200').all().map(r=>{const b=decode(r);return {...b,compatibility:compatible(b.scope,observed)}});
  const adaptations=db.prepare('SELECT a.* FROM guild_local_adaptations a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM guild_local_adaptations b WHERE b.project_id=a.project_id AND b.alias_id=a.alias_id) ORDER BY a.alias_id LIMIT 200').all(p).map(r=>{const b=aliasView(r),global=decode(row(b.globalId,b.globalVersion)),latest=db.prepare('SELECT MAX(version) AS v FROM guild_global_versions WHERE global_id=?').get(b.globalId).v;return {...b,currentCompatibility:compatible(global.scope,observed),updateAvailable:latest>b.globalVersion,latestGlobalVersion:latest}});
  return {items,adaptations,observedUnityVersion:observed,limitations:['Global candidates are visible only to the local user. No agent context injection or promotion.','No raw source transfer; origin records remain project-private. License and privacy review remain unverified.','Local aliases pin versions; new global versions never change local artifacts or inherit competence.']};
 }
 return {stage,adapt,list,approveSummary:approved,revokeSummary,adoptSummary,revokeAdoption,readSummary,listApproved,listAdoptions,read:(ctx,g,v)=>{user(ctx);return decode(row(g,v))},readOrigin:(ctx,g,v)=>origin(id(g),version(v),user(ctx))};
}
