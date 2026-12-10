import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
import {sandboxEligible,openRootlessSandbox} from '../../../packages/tool-forge/rootless-sandbox.mjs';
export function openArsenal(db,{forge,uses,configFor,sandboxFor=cfg=>openRootlessSandbox(cfg),now=()=>new Date().toISOString()}){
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
 async function promote(ctx,input){
  const p=creator(ctx);assertShape(input,['toolId','version','packageHash','expectedPreviewHash','reason','confirmSourceLicensePermissions']);
  const v=preview(ctx,{toolId:input.toolId,version:input.version,packageHash:input.packageHash}),reason=shortText(input.reason,1000);
  if(v.previewHash!==hashValue(input.expectedPreviewHash)||!v.eligibleForHumanReview||input.confirmSourceLicensePermissions!==true)fail('POLICY_DENIED','Exact eligible preview and source/license review required',403);
  const prior=record(p,v.toolId,v.version);if(prior){if(prior.previewHash===v.previewHash&&prior.reason===reason)return status(ctx,input);fail('REVISION_CONFLICT','Immutable promotion already recorded; stage a successor',409);}
  const cfg=configFor(p),pkg=forge.packageForTrial(ctx,v.toolId,v.version);
  if(!sandboxEligible(pkg)||uses.hasUnsettled())fail('POLICY_DENIED','No promotion without eligible isolated runtime',403);
  const observed=await sandboxFor(cfg).probe(pkg.manifest.maxMemoryMiB);
  if(observed.status!=='controls_observed'||observed.isolationVerified!==true||observed.environmentHash!==v.environmentHash)fail('POLICY_DENIED','Current sandbox controls do not match reviewed evidence',403);
  const live=preview(ctx,{toolId:v.toolId,version:v.version,packageHash:v.packageHash});
  if(live.previewHash!==v.previewHash)fail('REVISION_CONFLICT','Promotion evidence changed',409);
  const policy=requireCoreAction(ctx,{operationKind:'tool.promote',targetHash:v.previewHash});
  const body={...v,authority:'local-user',reason,policy,promotedAt:now(),executionAuthorized:false};
  db.prepare('INSERT INTO arsenal_promotions VALUES(?,?,?,?,?)').run(p,v.toolId,v.version,JSON.stringify(body),digest(body));
  return status(ctx,input);
 }
 function search(ctx,input){const x=forge.search(ctx,input);return {...x,items:x.items.map(t=>({...t,arsenal:status(ctx,t).state})).sort((a,b)=>Number(b.arsenal==='arsenal_registered')-Number(a.arsenal==='arsenal_registered')||b.score-a.score)};}
 return {search,preview,status,promote};
}
