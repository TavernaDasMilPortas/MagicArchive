import {ensureProjectScope} from './scopes.mjs';
// Exact text-file proposals. A project principal may propose but not apply.
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {assertShape,assertKey,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
import {corePolicyVersion,corePolicyDigest,requireCoreAction} from './policy.mjs';
const kind='expedition.contribution.proposal';
const sha=v=>createHash('sha256').update(v).digest('hex');
const maxBytes=32768;
function actor(ctx,user=false){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||user&&ctx.kind!=='local_user')fail('POLICY_DENIED','Local project authority required',403);return identifier(ctx.projectId);}
function fileText(root,path){
 const target=resolveSafeProjectPath(root,path).fullPath;
 if(!existsSync(target))return null;
 const st=lstatSync(target);if(!st.isFile()||st.nlink!==1||st.size>maxBytes)fail('INVALID_INPUT','Only bounded regular text files supported',422);
 const bytes=readFileSync(target),text=bytes.toString('utf8');
 if(!Buffer.from(text).equals(bytes)||text.includes('\0'))fail('INVALID_INPUT','Binary/non-UTF8 file requires separate reviewed workflow',422);
 return text;
}
const guid=t=>/^guid:\s*([a-f0-9]{32})\s*$/mi.exec(t??'')?.[1]?.toLowerCase()??null;
export function openExpeditionContributions(db,{expedition,worktrees,rootFor,missions,policyApprovals,now=()=>Date.now()}){
 function read(ctx,id){
  const p=actor(ctx),row=db.prepare("SELECT * FROM operations WHERE scope_id=? AND operation_id=? AND kind=?").get('project:'+p,identifier(id),kind);
  if(!row)fail('NOT_FOUND','Contribution proposal not found',404);
  const b=JSON.parse(row.body);
  if(b.projectId!==p||b.proposalId!==row.operation_id||row.input_hash!==digest(b)||row.state!=='completed')fail('INTEGRITY_FAILED','Contribution proposal altered',422);
  return b;
 }
 function normalizeFiles(files){
  if(!Array.isArray(files)||!files.length||files.length>16)fail('INVALID_INPUT','Choose 1–16 exact text files');
  let bytes=0;const seen=new Set();
  return files.map(f=>{
   assertShape(f,['path','expectedBaseHash','content']);
   const path=normalizeSafeRelPath(f.path);
   if(seen.has(path.toLowerCase()))fail('INVALID_INPUT','Duplicate canonical file');seen.add(path.toLowerCase());
   if(f.expectedBaseHash!==null)hashValue(f.expectedBaseHash);
   if(f.content!==null&&(typeof f.content!=='string'||f.content.includes('\0')||/Bearer\s+[\w.-]{16,}/i.test(f.content)))fail('INVALID_INPUT','Only bounded text without obvious credentials');
   if(f.content===null&&f.expectedBaseHash===null)fail('INVALID_INPUT','Cannot delete absent file');
   bytes+=Buffer.byteLength(f.content??'');if(bytes>maxBytes)fail('CAPACITY_EXCEEDED','Contribution bytes exceed review budget',422);
   return {path,expectedBaseHash:f.expectedBaseHash,content:f.content};
  }).sort((a,b)=>a.path.localeCompare(b.path));
 }
 function verifyFiles(ctx,guard,files){
  const root=guard.dependencyRoot??rootFor(guard.binding.projectId),approved=new Set(guard.work.writeScope);
  let total=0;
  const result=files.map(f=>{
   if(!approved.has(f.path))fail('SCOPE_DENIED','File is not in the immutable exact write scope: '+f.path,403);
   const before=fileText(root,f.path),baseHash=before===null?null:sha(before),nextHash=f.content===null?null:sha(f.content);
   if(baseHash!==f.expectedBaseHash||baseHash===nextHash)fail('STALE_BASELINE','Missing or changed preimage, or no-op: '+f.path,409);
   total+=Buffer.byteLength(before??'')+Buffer.byteLength(f.content??'');if(total>maxBytes)fail('CAPACITY_EXCEEDED','Before/after review exceeds byte budget',422);
   return {...f,before,baseHash,nextHash,action:before===null?'create':f.content===null?'delete':'update'};
  });
  const byPath=new Map(result.map(f=>[f.path,f]));
  for(const f of result){
   if(!/^Assets\//i.test(f.path))continue;
   const meta=f.path.toLowerCase().endsWith('.meta');
   const pair=byPath.get(meta?f.path.slice(0,-5):f.path+'.meta');
   if(f.action==='create'||f.action==='delete'){
    if(!pair||pair.action!==f.action)fail('POLICY_DENIED','Unity creation/deletion requires paired asset and .meta: '+f.path,403);
   }
   if(meta&&f.content!==null){
    const g=guid(f.content);if(!g||f.before!==null&&guid(f.before)!==g)fail('POLICY_DENIED','Unity .meta GUID must exist and remain unchanged',403);
    if(result.some(other=>other!==f&&other.path.toLowerCase().endsWith('.meta')&&guid(other.content)===g))fail('POLICY_DENIED','Duplicate GUID in proposal',403);
   }
  }
  return result;
 }
 function stage(ctx,mid,input){
  const p=actor(ctx);assertShape(input,['delegationId','expectedLeaseRevision','files','reason','idempotencyKey']);assertKey(input.idempotencyKey);
  const delegationId=identifier(input.delegationId),reason=shortText(input.reason,500),files=normalizeFiles(input.files);
  const requestHash=digest({mid,delegationId,expectedLeaseRevision:input.expectedLeaseRevision,files,reason});
  const proposalId='contrib-'+digest({p,key:input.idempotencyKey}).slice(0,40);
  const prior=db.prepare("SELECT operation_id FROM operations WHERE scope_id=? AND operation_id=? AND kind=?").get('project:'+p,proposalId,kind);
  if(prior){const b=read(ctx,proposalId);if(b.requestHash!==requestHash)fail('IDEMPOTENCY_CONFLICT','Contribution key reused',409);return summary(b);}
  const guard=expedition.guardContribution(ctx,mid,delegationId);
  if(guard.binding.revision!==input.expectedLeaseRevision)fail('REVISION_CONFLICT','Lease revision changed',409);
  const exact=verifyFiles(ctx,guard,files);
  // A proposal is durable source data, never an instruction to execute code.
  const b={schemaVersion:1,proposalId,projectId:p,missionId:mid,taskId:guard.task.id,revision:1,binding:guard.binding,requestHash,reason,files:exact,createdAt:now()};
  if(db.prepare("SELECT COUNT(*) AS n FROM operations WHERE scope_id=? AND kind=?").get('project:'+p,kind).n>=500)fail('CAPACITY_EXCEEDED','Contribution archive limit reached',409);
  ensureProjectScope(db,p);
  db.prepare("INSERT INTO operations(operation_id,scope_id,principal_id,kind,idempotency_key,input_hash,state,revision,epoch,body) VALUES(?,?,?,?,?,?,'completed',0,0,?)").run(proposalId,'project:'+p,ctx.principalId,kind,input.idempotencyKey,digest(b),JSON.stringify(b));
  return summary(b);
 }
 function summary(b){return {proposalId:b.proposalId,missionId:b.missionId,taskId:b.taskId,revision:b.revision,proposalHash:digest(b),files:b.files.map(({before,content,...f})=>f),state:'proposed',writeAuthorized:false};}
 function preview(ctx,id){
  const b=read(ctx,id),g=expedition.guardContribution(ctx,b.missionId,b.binding.delegationId);
  if(digest(g.binding)!==digest(b.binding)||digest(verifyFiles(ctx,g,b.files.map(f=>({path:f.path,expectedBaseHash:f.expectedBaseHash,content:f.content}))))!==digest(b.files))fail('REVISION_CONFLICT','Contribution scope, preimage or lease changed',409);
  const resourceId='expwt-'+digest({p:b.projectId,proposalId:id}).slice(0,40);
  return {proposalId:id,proposalHash:digest(b),revision:b.revision,missionId:b.missionId,taskId:b.taskId,planHash:b.binding.planHash,planVersion:b.binding.planVersion,binding:b.binding,resourceId,files:b.files,reason:b.reason,sourceWriteAuthorized:false,mergeAuthorized:false};
 }
 function integrationPreview(ctx,mid){
  const p=actor(ctx),snap=expedition.inspect(ctx,mid),m=missions.read(ctx,mid);
  if(!m.plan||!['executing','review'].includes(m.state)||snap.missionRecoveryRequired||snap.tasks.some(t=>t.state==='stale_baseline'))fail('STALE_BASELINE','Current mission baseline required',409);
  const contributions=[];
  for(const id of snap.waves.flat()){
   const task=snap.tasks.find(t=>t.taskId===id);
   const carried=m.plan.carryForward?.some(x=>x.taskId===id);
   if(carried&&task.state==='accepted'&&m.plan.tasks.find(t=>t.id===id)?.work?.mode==='contribution'){
    const a=worktrees.expeditionArtifact(p,m,id),row=db.prepare('SELECT body,body_hash FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1').get(p,a.binding.resourceId),b=JSON.parse(row.body);
    if(digest(b)!==row.body_hash)fail('INTEGRITY_FAILED','Carried artifact manifest altered',422);
    contributions.push({taskId:id,resourceId:b.resourceId,commit:b.commit,manifestHash:row.body_hash,proposalHash:b.contribution.proposalHash,paths:b.contribution.files.map(f=>f.path)});continue;
   }
   if(!['review_pending','accepted'].includes(task.state)||task.latestDelegationState!=='review')continue;
   const current=task.worktrees.filter(w=>w.kind==='contribution'&&w.state==='created'&&w.planHash===m.plan.hash&&w.delegationId===task.latestDelegationId);
   if(current.length>1)fail('REVISION_CONFLICT','Multiple contribution candidates require explicit reconciliation',409);
   if(!current.length)continue;
   const w=current[0],row=db.prepare("SELECT body,body_hash FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1").get(p,w.resourceId),b=JSON.parse(row.body);
   if(digest(b)!==row.body_hash||b.contribution?.observed!==true||b.commit!==w.commit)fail('INTEGRITY_FAILED','Unverified contribution receipt',422);
   if(worktrees.expeditionArtifact){const a=worktrees.expeditionArtifact(p,m,id);if(a.binding.resourceId!==w.resourceId||a.binding.commit!==w.commit)fail('INTEGRITY_FAILED','Integration artifact changed',422);}
   policyApprovals.guardTaskAuthority(ctx,{missionId:mid,planVersion:m.planVersion,planHash:m.plan.hash,taskId:id});
   if(task.dependsOn.some(d=>!snap.tasks.some(t=>t.taskId===d&&t.state==='accepted')&&!contributions.some(c=>c.taskId===d)))continue;
   contributions.push({taskId:id,resourceId:w.resourceId,commit:w.commit,manifestHash:w.manifestHash,proposalHash:b.contribution.proposalHash,paths:b.contribution.files.map(f=>f.path)});
  }
  if(!contributions.length||contributions.length>8)fail('INVALID_TRANSITION','Choose a mission with 1–8 current compatible contribution receipts',422);
  const resourceId='expint-'+digest({p,mid,planHash:m.plan.hash,contributions}).slice(0,40);
  return {missionId:mid,planHash:m.plan.hash,planVersion:m.planVersion,missionRevision:m.revision,baselineHash:snap.baselineHash,resourceId,contributions,sourceMerged:false,acceptanceAuthorized:false};
 }
 function applyIntegration(ctx,intent){
  actor(ctx,true);const v=intent.preview;
  if(intent.state!=='approved'||intent.receipt?.kind!=='canonical_integration_authorization'||v.operationKind!=='expedition.integration'||intent.projectId!==ctx.projectId)fail('POLICY_DENIED','Approved integration intent required',403);
  const old=effect(ctx,intent);if(old?.state!=='approved_not_applied')return old;
  if(now()>=intent.expiresAt||v.policyDigest!==corePolicyDigest||v.policyVersion!==corePolicyVersion)fail('REVISION_CONFLICT','Integration approval expired or policy changed',409);
  const fresh=integrationPreview(ctx,v.targetId);
  if(digest(fresh)!==digest(v.integration))fail('REVISION_CONFLICT','Contribution set or mission changed',409);
  worktrees.createExpeditionIntegration(ctx,{resourceId:fresh.resourceId,missionId:fresh.missionId,planVersion:fresh.planVersion,planHash:fresh.planHash,contributions:fresh.contributions.map(c=>({taskId:c.taskId,commit:c.commit})),confirmTrustedCommits:true},fresh.contributions);
  return effect(ctx,intent);
 }
 function effect(ctx,intent){
  if(intent.state!=='approved'||!['canonical_contribution_authorization','canonical_integration_authorization'].includes(intent.receipt?.kind))return null;
  const p=actor(ctx),isIntegration=intent.preview.operationKind==='expedition.integration',v=isIntegration?intent.preview.integration:intent.preview.contribution,id=v.resourceId;
  const row=db.prepare("SELECT body,body_hash FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1").get(p,id);
  if(!row)return {state:'approved_not_applied',resourceId:id};
  const b=JSON.parse(row.body);if(digest(b)!==row.body_hash||b.projectId!==p||b.resourceId!==id)fail('INTEGRITY_FAILED','Contribution effect altered',422);
  return {state:!isIntegration&&b.state==='created'&&!b.contribution?'worktree_prepared':b.state,resourceId:id,commit:b.state==='created'&&(isIntegration&&b.expeditionReceipts||b.contribution?.observed===true)?b.commit:null,manifestHash:row.body_hash,revision:b.revision,taskId:v.taskId??null,sourceMerged:false,acceptanceAuthorized:false};
 }
 function apply(ctx,intent){
  const p=actor(ctx,true),v=intent.preview;
  if(intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_contribution_authorization'||v.operationKind!=='expedition.contribution')fail('POLICY_DENIED','Approved contribution intent required',403);
  const previous=effect(ctx,intent);
  if(previous?.commit||previous?.state==='recovery_required'||previous?.state==='writing_contribution')return previous;
  if(now()>=intent.expiresAt||v.policyDigest!==corePolicyDigest||v.policyVersion!==corePolicyVersion)fail('REVISION_CONFLICT','Contribution approval expired or policy changed',409);
  const fresh=preview(ctx,v.targetId);
  if(digest(fresh)!==digest(v.contribution))fail('REVISION_CONFLICT','Approved contribution changed',409);
  requireCoreAction(ctx,{operationKind:'worktree.integrate',missionId:fresh.missionId,planVersion:fresh.planVersion,targetHash:fresh.proposalHash,targetPaths:fresh.files.map(f=>f.path)});
  const prepared=worktrees.create(ctx,{resourceId:fresh.resourceId,missionId:fresh.missionId,planVersion:fresh.planVersion,planHash:fresh.planHash,allowDirtySource:false},{taskId:fresh.taskId,delegationId:fresh.binding.delegationId,proposalId:fresh.proposalId,dependencyBase:fresh.binding.dependencyBase??null});
  if(prepared.state!=='created'||prepared.contribution)return effect(ctx,intent);
  const applied=worktrees.applyExpeditionContribution(ctx,{resourceId:prepared.resourceId,expectedRevision:prepared.revision,expectedManifestHash:prepared.manifestHash,contribution:fresh},()=>{
   const next=preview(ctx,v.targetId);if(digest(next)!==digest(fresh))fail('REVISION_CONFLICT','Live contribution authorization changed',409);return next.binding;
  });
  if(applied.state==='created'&&applied.contribution?.observed===true){
   try{expedition.finishManagedAttempt(ctx,fresh.missionId,fresh.binding.delegationId,'worktree:'+applied.resourceId+':'+applied.manifestHash)}catch{/* Committed artifact is retained. Lease may require explicit release. */}
  }
  return effect(ctx,intent);
 }
 return {stage,read,preview,apply,effect,integrationPreview,applyIntegration};
}
