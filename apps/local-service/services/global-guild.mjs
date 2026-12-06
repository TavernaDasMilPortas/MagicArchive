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
 // Deliberately conservative review prefilter. Never a guarantee against
 // hidden identifiers, copyright issues, encoded secrets or semantic leakage.
 if(/[\\/<>@`{}\[\]\r\n]/.test(s)||/\b(?:https?:|file:|bearer\b|password\s*[:=]|api[_ -]?key\s*[:=]|token\s*[:=]|sk-[a-z0-9]{12,}|gh[pousr]_[a-z0-9]{12,}|[a-f0-9]{32,})/i.test(s)||privateIds.some(x=>x.length>=4&&normalized.includes(x.normalize('NFKC').toLowerCase())))fail('PRIVACY_REVIEW_REQUIRED','Possible private identifier, path, code or secret; revise generalized text',422);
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
export function openGlobalGuild(db,{entityHistory,rootFor,now=()=>new Date().toISOString()}={}){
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
  const content={scope,title:sanitized(input.title,100,privateIds),summary:sanitized(input.summary,2000,privateIds),competencies:[...new Set(input.competencies.map(v=>sanitized(v,80,privateIds)))].sort(),license:input.license,kind:local.kind,role:local.role};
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
 function list(ctx){
  const p=user(ctx),observed=unityVersion(rootFor(p));
  const items=db.prepare('SELECT a.* FROM guild_global_versions a WHERE a.version=(SELECT MAX(b.version) FROM guild_global_versions b WHERE b.global_id=a.global_id) ORDER BY a.global_id LIMIT 200').all().map(r=>{const b=decode(r);return {...b,compatibility:compatible(b.scope,observed)}});
  const adaptations=db.prepare('SELECT a.* FROM guild_local_adaptations a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM guild_local_adaptations b WHERE b.project_id=a.project_id AND b.alias_id=a.alias_id) ORDER BY a.alias_id LIMIT 200').all(p).map(r=>{const b=aliasView(r),global=decode(row(b.globalId,b.globalVersion)),latest=db.prepare('SELECT MAX(version) AS v FROM guild_global_versions WHERE global_id=?').get(b.globalId).v;return {...b,currentCompatibility:compatible(global.scope,observed),updateAvailable:latest>b.globalVersion,latestGlobalVersion:latest}});
  return {items,adaptations,observedUnityVersion:observed,limitations:['Global candidates are visible only to the local user. No agent context injection or promotion.','No raw source transfer; origin records remain project-private. License and privacy review remain unverified.','Local aliases pin versions; new global versions never change local artifacts or inherit competence.']};
 }
 return {stage,adapt,list,read:(ctx,g,v)=>{user(ctx);return decode(row(g,v))},readOrigin:(ctx,g,v)=>origin(id(g),version(v),user(ctx))};
}
