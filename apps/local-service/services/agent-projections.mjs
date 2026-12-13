// Canonical catalog -> documented Custom Agent projection. The creator approves
// a fresh byte-level preview. Disk effects never occur in the SQLite decision transaction.
import {createHash} from 'node:crypto';
import {realpathSync,readFileSync,existsSync} from 'node:fs';
import {digest,fail} from '../../../packages/domain/commands.mjs';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
import {corePolicyVersion,corePolicyDigest} from './policy.mjs';
import {identifier} from '../../../packages/domain/missions.mjs';
import {buildAgentDefinition,currentLocalAgentDefinition} from '../../../packages/domain/mages.mjs';
import {previewAgentMaterialization,applyAgentMaterialization,rollbackAgentMaterialization,listAgentMaterializations} from '../../../packages/adapter-antigravity/agent-materializer.mjs';
export function openAgentProjections({rootFor,catalogFor,dataDir}){
 function project(ctx,user=false){
  if(!ctx||!['project_agent','local_user'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||user&&ctx.kind!=='local_user')fail('POLICY_DENIED','Local project authority required',403);
  return identifier(ctx.projectId);
 }
 function root(p){const v=rootFor(p);if(!v)fail('NOT_FOUND','Project root unavailable',404);return realpathSync.native(v)}
 function list(ctx){return listAgentMaterializations({dataDir,projectId:project(ctx)})}
 function upgrade(entries,p,r,id){
  const matches=entries.filter(e=>[e.id,...(e.aliases??[])].some(x=>x?.toLowerCase()===id.toLowerCase()));
  const e=matches[0];
  if(matches.length!==1||e.id!==id||e.projectId!==p||e.scope!=='project'||e.routingEligible===false||
    (e.state??'active')!=='active'||['retired','historical','superseded','quarantined','disabled'].includes(e.lifecycleState)||
    e.definition?.artifactKind!=='skill_only'||e.skillPath!=='.agents/skills/'+id+'/SKILL.md'||!e.competencies?.length||
    !/^[a-zA-Z0-9._-]+$/.test(id)||id.startsWith('guild.')||e.role==='checker')return null;
  const path=resolveSafeProjectPath(r,e.skillPath).fullPath;
  if(!existsSync(path))return null;
  const sourceHash=createHash('sha256').update(readFileSync(path)).digest('hex');
  return buildAgentDefinition({...e,role:'specialist',entityKind:'agent_definition',executionMode:'specialist_definition',
    hash:digest({sourceHash,entry:e.hash}),expectedPermissions:['read-only'],
    competencies:[...e.competencies,'Consultar '+e.skillPath+' (SHA-256 '+sourceHash+') respeitando os limites da tarefa.']},{projectId:p});
 }
 function inspect(ctx,catalog){
  const p=project(ctx),r=root(p),history=list(ctx);
  const agents=catalog.agents.map((a,i)=>{
   if(i>=60||a.definition?.scope!=='local')return a;
   try{
    const {preview,binding}=prepare(ctx,a.id,{entries:catalog.agents,r,history,inspectOnly:true});
    const current=preview.files.every(f=>f.action==='unchanged'||(f.action==='update'&&readFileSync(resolveSafeProjectPath(r,f.path).fullPath,'utf8').replaceAll('\r\n','\n')===f.content.replaceAll('\r\n','\n')));
    const managed=history.some(h=>h.definitionId===a.id&&h.state==='materialized'&&h.rootFingerprint===digest(r));
    if(current&&!managed)return {...a,sync:'received'};
    if(!preview.ready||preview.files.some(f=>f.customizationConflict))return {...a,sync:'customized'};
    return {...a,sync:current&&managed?'installed':binding.fromSkill?'from_skill':managed?'outdated':'missing'};
   }catch(err){return {...a,sync:err.code==='CUSTOMIZATION_CONFLICT'?'customized':err.code==='RECOVERY_REQUIRED'?'recover':a.routingEligible===false?'blocked':'reference'};}
  });
  return {...catalog,agents};
 }
 function prepare(ctx,targetId,cache){
  const p=project(ctx),r=cache?.r??root(p),id=identifier(targetId);
  const entries=cache?.entries??catalogFor(p);
  const original=currentLocalAgentDefinition(entries,p,id);
  const d=original??upgrade(entries,p,r,id);
  if(!d||d.scope!=='local'||d.projectId!==p||d.artifactKind!=='agent_definition'||!d.executableMage)fail('POLICY_DENIED','Active local agent definition required',403);
  const previous=(cache?.history??list(ctx)).filter(x=>x.definitionId===id&&x.hostProjectionSurface==='.agents/agents').at(-1);
  if(previous&&['materialization_intent','recovery_required','rollback_intent'].includes(previous.state))fail('RECOVERY_REQUIRED','Recover previous projection before writing',409);
  const lastKnownHashes=previous?.state==='materialized'&&previous.rootFingerprint===digest(r)?Object.fromEntries(previous.files.map(f=>[f.path,f.nextHash])):{};
  const preview=previewAgentMaterialization({root:r,definition:d,toolScope:['read_file'],hostContract:{syntaxVersion:'antigravity-documented-v1'},projectToHostAgentsDir:true,documentedCandidate:true,lastKnownHashes});
  if(!cache?.inspectOnly&&(!preview.ready||preview.files.some(f=>f.customizationConflict)))fail('CUSTOMIZATION_CONFLICT','Projection conflicts with existing customization; preserve human changes',409);
  const binding={...(!original?{fromSkill:true}:{}),definitionId:id,definitionHash:digest(d),rootFingerprint:digest(r),previewHash:preview.previewHash,files:preview.files.map(({content,...f})=>f),hostDiscoveryStatus:'not_tested',executionAuthorized:false};
  return {binding,preview};
 }
 function rollbackPreview(ctx,targetId){
  const p=project(ctx),r=root(p),id=identifier(targetId);
  const record=list(ctx).find(x=>x.materializationId===id);
  if(!record||!['materialized','materialization_intent','recovery_required','rollback_intent'].includes(record.state))fail('INVALID_TRANSITION','Recoverable projection required',422);
  if(record.rootFingerprint!==digest(r))fail('REVISION_CONFLICT','Projection belongs to a different workspace; rollback cannot cross a root rebind',409);
  return {definitionId:record.definitionId,materializationId:id,recordHash:digest(record),rootFingerprint:digest(r),files:record.files,hostDiscoveryStatus:'not_tested',executionAuthorized:false};
 }
 function apply(ctx,intent){
  const p=project(ctx,true),r=root(p);
  if(intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_projection_authorization')fail('POLICY_DENIED','Approved projection intent required',403);
  const v=intent.preview;
  if(v.operationKind==='mage.projection.install'){
   // An identical completed operation may be read again, but never replayed after rollback.
   const operationId='mat-'+digest(intent.intentId).slice(0,40),prior=list(ctx).find(x=>x.materializationId===operationId);
   if(prior){if(prior.state==='materialized'&&prior.previewHash===v.projection.previewHash&&v.projection.rootFingerprint===digest(r)){if(effect(ctx,intent)?.state!=='materialized')fail('CUSTOMIZATION_CONFLICT','Previously materialized projection has changed',409);return prior;}fail('RECOVERY_REQUIRED','Projection already applied or recovery required',409)}
   if(Date.now()>=intent.expiresAt||v.policyVersion!==corePolicyVersion||v.policyDigest!==corePolicyDigest)fail('REVISION_CONFLICT','Projection approval expired or policy changed',409);
   const fresh=prepare(ctx,v.targetId);
   if(digest(fresh.binding)!==digest(v.projection))fail('REVISION_CONFLICT','Catalog, workspace or preview changed; request new confirmation',409);
   return applyAgentMaterialization({root:r,dataDir,projectId:p,preview:fresh.preview,expectedPreviewHash:fresh.preview.previewHash,confirm:true,operationId});
  }
  if(v.operationKind==='mage.projection.rollback'){
   const record=list(ctx).find(x=>x.materializationId===v.targetId);
   if(record?.state==='rolled_back'&&v.projection.rootFingerprint===digest(r))return record;
   if(Date.now()>=intent.expiresAt||v.policyVersion!==corePolicyVersion||v.policyDigest!==corePolicyDigest)fail('REVISION_CONFLICT','Rollback approval expired or policy changed',409);
   if(digest(rollbackPreview(ctx,v.targetId))!==digest(v.projection))fail('REVISION_CONFLICT','Rollback preview changed',409);
   return rollbackAgentMaterialization({root:r,dataDir,projectId:p,materializationId:v.targetId,confirm:true});
  }
  fail('POLICY_DENIED','Unknown projection intent',403);
 }
 function effect(ctx,intent){
  if(intent.state!=='approved'||intent.receipt?.kind!=='canonical_projection_authorization')return null;
  const p=project(ctx),v=intent.preview,id=v.operationKind==='mage.projection.install'?'mat-'+digest(intent.intentId).slice(0,40):v.targetId;
  const record=list(ctx).find(x=>x.materializationId===id);
  if(!record)return {state:'approved_not_applied',materializationId:id,hostDiscoveryStatus:'not_tested'};
  let state=record.state;
  if(state==='materialized'){
   try{const r=root(p);if(record.rootFingerprint&&record.rootFingerprint!==digest(r)||record.files.some(f=>{const path=resolveSafeProjectPath(r,f.path).fullPath;return !existsSync(path)||createHash('sha256').update(readFileSync(path)).digest('hex')!==f.nextHash}))state='customization_changed';}
   catch{state='recovery_required';}
  }
  return {state,materializationId:id,hostDiscoveryStatus:record.hostDiscoveryStatus,hostExecutionVerified:false};
 }
 return {inspect,prepare,rollbackPreview,list,apply,effect};
}
