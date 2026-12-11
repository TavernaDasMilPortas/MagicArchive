import {requireForgeExecutionIdle} from './forge-execution-fence.mjs';
import {randomUUID} from 'node:crypto';
import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
import {sandboxEligible,openRootlessSandbox} from '../../../packages/tool-forge/rootless-sandbox.mjs';
export function openArsenal(db,{forge,uses,configFor,otherSandboxBusy=()=>false,sandboxFor=cfg=>openRootlessSandbox(cfg),now=()=>new Date().toISOString()}){
 db.exec('CREATE TABLE IF NOT EXISTS arsenal_promotions(project_id TEXT NOT NULL,tool_id TEXT NOT NULL,version INTEGER NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,tool_id,version))');
 const principal=ctx=>{if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Project principal required',403);return identifier(ctx.projectId)};
 const creator=ctx=>{const p=principal(ctx);if(ctx.kind!=='local_user')fail('POLICY_DENIED','Creator approval required',403);return p};
 const row=(p,id,v)=>db.prepare('SELECT * FROM arsenal_promotions WHERE project_id=? AND tool_id=? AND version=?').get(p,id,v);
 function record(p,id,v){const r=row(p,id,v);if(!r)return null;const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==p||b.toolId!==id||b.version!==v||b.authority!=='local-user')fail('INTEGRITY_FAILED','Arsenal record changed',422);return {...b,recordHash:r.body_hash};}
 function preview(ctx,input){
  const p=principal(ctx);assertShape(input,['toolId','version','packageHash']);
  const t=forge.read(ctx,identifier(input.toolId),input.version);if(t.packageHash!==hashValue(input.packageHash))fail('REVISION_CONFLICT','Exact package required',409);
  const s=uses.reuse(ctx,t.toolId,t.version,t.packageHash),cfg=configFor(p);
  const environments=[...new Set(s.receipts.map(x=>x.environmentHash))];
  const receiptRefs=s.receipts.map(x=>({useId:x.useId,missionId:x.missionId,useHash:x.useHash,environmentHash:x.environmentHash})).sort((a,b)=>a.useId.localeCompare(b.useId));
  const blockers=[];if(t.state!=='staged_review_only')blockers.push('PACKAGE_INACTIVE');if(s.distinctMissions<2)blockers.push('TWO_DISTINCT_MISSIONS_REQUIRED');if(!cfg||cfg.enabled!==true)blockers.push('SANDBOX_UNAVAILABLE');if(environments.length!==1||!environments[0])blockers.push('CONSISTENT_ISOLATION_RECEIPTS_REQUIRED');
  if(t.manifest.risk!=='R0'||t.manifest.runtime!=='node'||t.manifest.permissions.network||t.manifest.permissions.readPaths.length||t.manifest.permissions.writePaths.length)blockers.push('PURE_R0_ONLY');
  const proof={projectId:p,toolId:t.toolId,version:t.version,packageHash:t.packageHash,dispositionRevision:t.disposition.revision,license:t.manifest.license,origin:t.manifest.origin,permissions:t.manifest.permissions,receiptRefs,distinctMissions:s.distinctMissions,environmentHash:environments.length===1?environments[0]:null,configHash:cfg?digest(cfg):null,policyDigest:corePolicyDigest,policyVersion:corePolicyVersion,blockers};
  return {...proof,previewHash:digest(proof),eligibleForHumanReview:blockers.length===0,executionAuthorized:false,hostInvocationVerified:false};
 }
 function status(ctx,input){
  const p=principal(ctx),t=forge.read(ctx,input.toolId,input.version),rec=record(p,t.toolId,t.version);
  if(!rec)return {toolId:t.toolId,version:t.version,packageHash:t.packageHash,state:'not_promoted',record:null,executionAuthorized:false};
  let valid=false;try{const v=preview(ctx,{toolId:t.toolId,version:t.version,packageHash:t.packageHash});valid=v.eligibleForHumanReview&&rec.packageHash===t.packageHash&&rec.dispositionRevision===v.dispositionRevision&&rec.configHash===v.configHash&&rec.policyDigest===corePolicyDigest&&rec.policyVersion===corePolicyVersion&&rec.environmentHash===v.environmentHash&&rec.receiptRefs.every(x=>v.receiptRefs.some(y=>digest(x)===digest(y)));}catch{}
  return {toolId:t.toolId,version:t.version,packageHash:t.packageHash,state:valid?'arsenal_registered':'promotion_stale_or_inactive',record:rec,executionAuthorized:false,requiresFreshSandboxAndMissionApproval:true};
 }
 const hasUnsettled=()=>!!db.prepare("SELECT 1 FROM arsenal_promotion_attempts WHERE state IN ('running','recovery_required') LIMIT 1").get();
 function attempt(b,insert=false){const args=[b.projectId,b.attemptId,b.state,JSON.stringify(b),digest(b)];if(insert)db.prepare('INSERT INTO arsenal_promotion_attempts VALUES(?,?,?,?,?)').run(...args);else db.prepare('UPDATE arsenal_promotion_attempts SET state=?,body=?,body_hash=? WHERE project_id=? AND attempt_id=?').run(args[2],args[3],args[4],args[0],args[1]);}
 function recoverInterrupted(){for(const r of db.prepare("SELECT * FROM arsenal_promotion_attempts WHERE state='running'").all()){const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.attemptId!==r.attempt_id||b.state!==r.state)fail('INTEGRITY_FAILED','Promotion journal changed',422);attempt({...b,state:'recovery_required',reason:'interrupted_probe',finishedAt:now()})}}
 function pending(ctx){const p=principal(ctx);return db.prepare("SELECT * FROM arsenal_promotion_attempts WHERE project_id=? AND state IN ('running','recovery_required') LIMIT 30").all(p).map(r=>{const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==p||b.attemptId!==r.attempt_id||b.state!==r.state)fail('INTEGRITY_FAILED','Promotion journal changed',422);return {attemptId:b.attemptId,toolId:b.toolId,version:b.version,state:b.state,reason:b.reason??null}})}
 async function promote(ctx,input){
  const p=creator(ctx);assertShape(input,['toolId','version','packageHash','expectedPreviewHash','reason','confirmSourceLicensePermissions']);
  const v=preview(ctx,{toolId:input.toolId,version:input.version,packageHash:input.packageHash}),reason=shortText(input.reason,1000);
  if(v.previewHash!==hashValue(input.expectedPreviewHash)||!v.eligibleForHumanReview||input.confirmSourceLicensePermissions!==true)fail('POLICY_DENIED','Exact eligible preview and source/license review required',403);
  const prior=record(p,v.toolId,v.version);if(prior){if(prior.previewHash===v.previewHash&&prior.reason===reason)return status(ctx,input);fail('REVISION_CONFLICT','Immutable promotion already recorded; stage a successor',409);}
  const cfg=configFor(p),pkg=forge.packageForTrial(ctx,v.toolId,v.version);
  if(!sandboxEligible(pkg))fail('POLICY_DENIED','No promotion without eligible isolated runtime',403);
  if(uses.hasUnsettled()||otherSandboxBusy()||hasUnsettled())fail('RECOVERY_REQUIRED','Unsettled sandbox operation',409);
  const journal={projectId:p,attemptId:randomUUID(),toolId:v.toolId,version:v.version,previewHash:v.previewHash,state:'running',startedAt:now()};
  db.exec('BEGIN IMMEDIATE');try{requireForgeExecutionIdle(db);attempt(journal,true);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}let observed;
  try{observed=await sandboxFor(cfg).probe(pkg.manifest.maxMemoryMiB);}catch{attempt({...journal,state:'recovery_required',reason:'uncertain_probe',finishedAt:now()});fail('RECOVERY_REQUIRED','Sandbox probe outcome uncertain',409)}
  if(observed.status==='recovery_required'){attempt({...journal,state:'recovery_required',reason:'uncertain_probe',finishedAt:now()});fail('RECOVERY_REQUIRED','Sandbox probe cleanup unresolved',409)}
  attempt({...journal,state:'probe_finished',observedHash:digest(observed),finishedAt:now()});
  if(observed.status!=='controls_observed'||observed.isolationVerified!==true||observed.environmentHash!==v.environmentHash)fail('POLICY_DENIED','Current sandbox controls do not match reviewed evidence',403);
  const live=preview(ctx,{toolId:v.toolId,version:v.version,packageHash:v.packageHash});
  if(live.previewHash!==v.previewHash)fail('REVISION_CONFLICT','Promotion evidence changed',409);
  const policy=requireCoreAction(ctx,{operationKind:'tool.promote',targetHash:v.previewHash});
  const body={...v,authority:'local-user',reason,policy,probeEvidenceHash:digest(observed),probeAttemptId:journal.attemptId,promotedAt:now(),executionAuthorized:false};
  db.prepare('INSERT INTO arsenal_promotions VALUES(?,?,?,?,?)').run(p,v.toolId,v.version,JSON.stringify(body),digest(body));
  return status(ctx,input);
 }
 function search(ctx,input){return forge.search(ctx,input,t=>({...t,arsenal:status(ctx,t).state}));}
 return {search,preview,status,promote,hasUnsettled,recoverInterrupted,pending};
}
