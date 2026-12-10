import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,realpathSync,readFileSync,unlinkSync,statfsSync} from 'node:fs';
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path';
import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,scopeAllows} from '../../../packages/domain/missions.mjs';
import {requireCoreAction} from './policy.mjs';
import {ensureSafeDirectory,resolveSafeProjectPath,normalizeSafeRelPath,writeAtomicSafe} from '../../../packages/project-kit/safe-path.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {workspaceInspection} from './workspace-inspection.mjs';
import {inspectRoslyn} from '../../../scripts/roslyn-inspect.mjs';
import {runUnityBatchBridge,inspectUnityEnvironment,validateBridgeReport} from '../../../packages/project-kit/checkers/unity-bridge.mjs';
import {runUnityTests,readNUnitSummary} from '../../../packages/portal-unity/test-runner.mjs';
import {observeExpeditionGuardian} from '../../../packages/project-kit/checkers/expedition-static.mjs';
import {auditUnityMetaPairing} from '../../../packages/portal-unity/coordination.mjs';
import {promotionBundle} from '../../../packages/project-kit/academy/promotion-paths.mjs';
const canonical=p=>realpathSync.native(p);
const same=(a,b)=>relative(a,b)==='';
const inside=(a,b)=>{const r=relative(a,b);return r===''||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
const fingerprint=p=>{const s=lstatSync(p,{bigint:true});return digest({path:p,dev:String(s.dev),ino:String(s.ino)})};
const commitHash=v=>typeof v==='string'&&/^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(v);
// Conservative committed-tree disk estimate; no automatic deletion.
function requireDiskCapacity(root,run,commit){
 const lines=run(['ls-tree','-r','-l','-z',commit]).split('\0').filter(Boolean);
 let bytes=0;
 for(const line of lines){const m=line.match(/^\d+ blob [a-f0-9]+\s+(\d+)\t/);if(!m)fail('CAPABILITY_UNAVAILABLE','Cannot bound worktree disk cost',422);bytes+=Number(m[1]);if(!Number.isSafeInteger(bytes))fail('CAPACITY_EXCEEDED','Tree too large',422);}
 const stat=statfsSync(root,{bigint:true}),free=stat.bavail*stat.bsize,required=BigInt(bytes)*2n+256n*1024n*1024n;
 if(free<required)fail('CAPACITY_EXCEEDED','Insufficient free space for isolated worktree; preserve existing data',409);
 return {trackedBytes:bytes,minimumFreeBytes:String(required),freeBytes:String(free)};
}
function git(root,args,hookPath,runner){
 const allowed=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive']);
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toLowerCase()))),GIT_CONFIG_NOSYSTEM:'1',GIT_ATTR_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',GIT_ALLOW_PROTOCOL:'',GIT_LFS_SKIP_SMUDGE:'1'};
 if(existsSync(hookPath))fail('CAPABILITY_UNAVAILABLE','Disabled hook path unexpectedly exists',409);
 const result=runner('git',['-c','core.hooksPath='+hookPath,'-c','core.fsmonitor=false','-c','core.untrackedCache=false','-c','core.protectNTFS=true','-c','core.protectHFS=true','-c','submodule.recurse=false','-C',root,...args],{env,shell:false,windowsHide:true,timeout:60000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
 if(result.status!==0||result.error)fail('GIT_OPERATION_UNAVAILABLE','Git command failed or timed out: '+args[0],503);
 return result.stdout.toString('utf8');
}
function commonDir(root,run){return canonical(resolve(root,run(['rev-parse','--git-common-dir']).trim()))}
function inspectConfig(run){
 const keys=run(['config','--list','--name-only','-z']).split('\0').map(x=>x.toLowerCase());
 if(keys.some(k=>k.startsWith('filter.')||k.startsWith('include.')||k.startsWith('includeif.')||k==='core.worktree'||k==='core.attributesfile'))fail('CAPABILITY_UNAVAILABLE','Custom filter/config includes/worktree/attribute file require separate trusted handling',422);
}
function inspectTree(run,commit){
 const records=run(['ls-tree','-r','-z','--full-tree',commit]).split('\0').filter(Boolean);
 if(records.length>50000)fail('CAPACITY_EXCEEDED','Git tree exceeds inspection budget',422);
 for(const entry of records){
  const tab=entry.indexOf('\t'),meta=entry.slice(0,tab),path=entry.slice(tab+1);
  if(tab<0||!/^100(?:644|755) blob [a-f0-9]{40,64}$/.test(meta))fail('CAPABILITY_UNAVAILABLE','Submodules, symlinks or unsupported tree entries require review',422);
  if(normalizeSafeRelPath(path)!==path)fail('CAPABILITY_UNAVAILABLE','Nonportable Git path',422);
  if(path.split('/').at(-1)==='.gitattributes'){
   const text=run(['cat-file','blob',commit+':'+path]);
   if(text.length>65536||/\b(?:filter|working-tree-encoding)\s*=/.test(text))fail('CAPABILITY_UNAVAILABLE','External filter or encoding attributes require review',422);
  }
 }
}
function worktreeEntries(run){
 return run(['worktree','list','--porcelain','-z']).split('\0\0').filter(Boolean).map(block=>{const lines=block.split('\0').filter(Boolean);return {path:lines.find(x=>x.startsWith('worktree '))?.slice(9),head:lines.find(x=>x.startsWith('HEAD '))?.slice(5),detached:lines.includes('detached'),locked:lines.some(x=>x==='locked'||x.startsWith('locked ')),prunable:lines.some(x=>x==='prunable'||x.startsWith('prunable '))}})
}
export function openManagedWorktrees(db,data,{rootFor,missions,runner=spawnSync,unityTests=runUnityTests,unityCompile=runUnityBatchBridge,unityPathFor=()=>null,unityReadinessFor=null,allowUnityTests=()=>false,now=()=>new Date().toISOString()}={}){
 const runningUnityTests=new Set();
 function guardianCacheFor(p,baselineHash,commit){
  const kind='expedition-guardian-v1',cacheKey=k=>digest({baselineHash,commit,key:k});
  return {get(k){const r=db.prepare('SELECT content_hash,payload FROM foundation_compute_cache WHERE project_id=? AND cache_kind=? AND cache_key=?').get(p,kind,cacheKey(k));if(!r)return undefined;const v=JSON.parse(r.payload);if(digest(v)!==r.content_hash)fail('INTEGRITY_FAILED','Guardian cache payload altered',422);return v;},set(k,value){const payload=JSON.stringify(value);if(Buffer.byteLength(payload)>32768)return;const at=now();db.prepare('INSERT OR IGNORE INTO foundation_compute_cache(project_id,cache_kind,cache_key,content_hash,parser_version,generator_version,schema_version,baseline_hash,policy_hash,payload,byte_length,created_at,last_accessed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(p,kind,cacheKey(k),digest(value),'guardian-inventory-v1','guardian-contract-v1',1,baselineHash,null,payload,Buffer.byteLength(payload),at,at);db.prepare('DELETE FROM foundation_compute_cache WHERE project_id=? AND cache_kind=? AND cache_key IN (SELECT cache_key FROM foundation_compute_cache WHERE project_id=? AND cache_kind=? ORDER BY last_accessed_at DESC,cache_key DESC LIMIT -1 OFFSET 128)').run(p,kind,p,kind);}};
 }
 const unityTestKey=(p,id)=>p+':'+id;
 function isUnityTesting(p,id){return runningUnityTests.has(unityTestKey(p,id));}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Worktree effects require local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function row(p,id){return db.prepare('SELECT * FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id))}
 function decode(r){if(!r)fail('NOT_FOUND','Worktree resource not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.resourceId!==r.resource_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Worktree manifest changed',422);return b}
 function view(r){const b=decode(r);return {...b,manifestHash:r.body_hash,effectiveState:['creating','removing','testing','integrating','publishing','writing_contribution'].includes(b.state)?'recovery_required':b.state,executionAuthorized:false,limitations:['Git worktree isolation is cooperative, not OS sandboxing. No candidate code executed.','No automatic recovery deletion, no force, no stash/reset; external changes and races are not prevented.']}}
 function insert(b){db.prepare('INSERT INTO managed_worktree_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.resourceId,b.revision,JSON.stringify(b),digest(b));return view(row(b.projectId,b.resourceId))}
 function next(old,state,extra={}){return tx(()=>{const r=row(old.projectId,old.resourceId),b=decode(r);if(r.body_hash!==old.manifestHash)fail('REVISION_CONFLICT','Worktree manifest changed',409);return insert({...b,...extra,revision:b.revision+1,state,updatedAt:now(),previousHash:r.body_hash})})}
 function location(p,id){
  const parent='worktrees/'+digest(p).slice(0,24),targetRel=parent+'/'+digest({p,id}).slice(0,32);
  return {parent,targetRel,hookRel:parent+'/disabled-hooks-'+digest({p,id}).slice(0,32)};
 }
 function source(p,id){
  const root=canonical(rootFor(p)),dataRoot=canonical(data),loc=location(p,id);
  if(inside(root,dataRoot)||inside(dataRoot,root))fail('SCOPE_DENIED','Project and managed data must be disjoint',403);
  const hookPath=resolveSafeProjectPath(dataRoot,loc.hookRel).fullPath,run=args=>git(root,args,hookPath,runner);
  if(!same(canonical(run(['rev-parse','--show-toplevel']).trim()),root))fail('SCOPE_DENIED','Registered root is not Git root',403);
  const common=commonDir(root,run);
  inspectConfig(run);
  return {root,dataRoot,loc,hookPath,run,rootHash:fingerprint(root),commonHash:fingerprint(common)};
 }
 function inspectOwned(b,s){
  if(b.rootHash!==s.rootHash||b.commonHash!==s.commonHash||b.targetRel!==s.loc.targetRel)fail('SCOPE_DENIED','Repository binding changed',403);
  const target=resolveSafeProjectPath(s.dataRoot,b.targetRel,{allowMissingLeaf:false}).fullPath;
  const real=canonical(target),run=args=>git(real,args,s.hookPath,runner);
  if(!same(real,target)||!same(canonical(run(['rev-parse','--show-toplevel']).trim()),target)||fingerprint(commonDir(real,run))!==b.commonHash)fail('SCOPE_DENIED','Worktree root or Git common directory differs',403);
  const entry=worktreeEntries(s.run).find(x=>x.path&&same(resolve(x.path),target));
  if(!entry||!entry.detached||entry.head!==b.commit||entry.locked||entry.prunable||run(['rev-parse','HEAD']).trim()!==b.commit)fail('RECOVERY_REQUIRED','Worktree identity, detached HEAD or lock differs; preserve for review',409);
  inspectConfig(run);
  return {target,run,rootHash:fingerprint(real),clean:run(['status','--porcelain=v1','-z','--untracked-files=all','--ignored']).length===0};
 }
 function create(ctx,input,expeditionBinding=null){
  const p=user(ctx);assertShape(input,['resourceId','missionId','planVersion','planHash','allowDirtySource']);
  const id=identifier(input.resourceId),mid=identifier(input.missionId),planHash=hashValue(input.planHash);
  if(!Number.isSafeInteger(input.planVersion)||input.planVersion<1||typeof input.allowDirtySource!=='boolean')fail('INVALID_INPUT','Explicit plan and dirty-source policy required');
  const requestHash=digest(expeditionBinding?{input,expeditionBinding}:input),prior=row(p,id);
  if(prior){const old=view(prior);if(old.requestHash===requestHash)return old;fail('IDEMPOTENCY_CONFLICT','Resource ID already used',409)}
  const m=missions.read(ctx,mid),plan=m.plan;
  if(!plan||plan.version!==input.planVersion||plan.hash!==planHash||plan.baseline?.status!=='observed'||!commitHash(plan.baseline.commit)||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Current observed mission baseline required',409);
  const s=source(p,id),head=s.run(['rev-parse','HEAD']).trim();
  const dependency=expeditionBinding?.dependencyBase?expeditionDependencyRoot(p,m,expeditionBinding.dependencyBase):null;
  const commit=dependency?.binding.commit??plan.baseline.commit;
  if(head!==plan.baseline.commit)fail('STALE_BASELINE','Source HEAD differs from mission plan',409);
  const status=s.run(['status','--porcelain=v1','-z','--untracked-files=all']);
  if(status&&!input.allowDirtySource)fail('DIRTY_SOURCE','Explicit committed-only baseline required when source is dirty',422);
  inspectTree(s.run,commit);
  const diskBudget=requireDiskCapacity(s.dataRoot,s.run,commit);
  const policyReceipt=requireCoreAction(ctx,{operationKind:'worktree.create',missionId:mid,planVersion:plan.version,targetHash:planHash});
  ensureSafeDirectory(s.dataRoot,s.loc.parent);
  const target=resolveSafeProjectPath(s.dataRoot,s.loc.targetRel).fullPath;
  if(existsSync(target)||worktreeEntries(s.run).some(x=>x.path&&same(resolve(x.path),target)))fail('RECOVERY_REQUIRED','Managed target already exists; no overwrite',409);
  const pending=tx(()=>{ensureProjectScope(db,p);if(row(p,id))fail('REVISION_CONFLICT','Resource already exists',409);
   const count=db.prepare('SELECT COUNT(DISTINCT resource_id) AS n FROM managed_worktree_revisions WHERE project_id=?').get(p).n;
   if(count>=100)fail('CAPACITY_EXCEEDED','Worktree history limit reached',409);
   return insert({projectId:p,resourceId:id,missionId:mid,planVersion:plan.version,planHash,...(expeditionBinding?{taskId:identifier(expeditionBinding.taskId),delegationId:identifier(expeditionBinding.delegationId),proposalId:identifier(expeditionBinding.proposalId),dependencyBase:expeditionBinding.dependencyBase??null}:{}),commit,rootHash:s.rootHash,commonHash:s.commonHash,targetRel:s.loc.targetRel,sourceWasDirty:!!status,baselineCoverage:'committed_tree_only',diskBudget,policyReceipt,requestHash,revision:1,state:'creating',createdAt:now(),updatedAt:now(),previousHash:null});
  });
  try{
   s.run(['worktree','add','--detach','--',target,commit]);
   const owned=inspectOwned(pending,s);
   if(!owned.clean||s.run(['rev-parse','HEAD']).trim()!==head||s.run(['status','--porcelain=v1','-z','--untracked-files=all'])!==status)fail('RECOVERY_REQUIRED','Source or new worktree changed during creation',409);
   return next(pending,'created',{worktreeRootHash:owned.rootHash});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'WORKTREE_CREATION_UNCERTAIN'});}
 }
 // Called only by the supervised contribution broker after exact preview approval.
 function applyExpeditionContribution(ctx,input,guard){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash','contribution']);assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  const old=view(row(p,input.resourceId)),c=input.contribution;
  if(old.contribution?.proposalHash===c.proposalHash&&old.state==='created')return old;
  if(old.state!=='created'||old.contribution||old.baseCommit||old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash||old.missionId!==c.missionId||old.planHash!==c.planHash||typeof guard!=='function')fail('REVISION_CONFLICT','Current dedicated managed worktree required',409);
  const m=missions.read(ctx,c.missionId),plan=m.plan;
  if(!plan||plan.hash!==c.planHash||plan.version!==c.planVersion||(old.dependencyBase?old.dependencyBase.commit:plan.baseline.commit)!==old.commit)fail('REVISION_CONFLICT','Contribution baseline changed',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s),base=old.commit;
  if(!owned.clean||owned.rootHash!==old.worktreeRootHash||s.run(['rev-parse','HEAD']).trim()!==plan.baseline.commit||s.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('DIRTY_WORKTREE','Clean source and dedicated worktree required; preserve external changes',409);
  if(digest(guard())!==digest(c.binding))fail('REVISION_CONFLICT','Lease binding changed',409);
  const sha=v=>createHash('sha256').update(v).digest('hex'),paths=c.files.map(f=>normalizeSafeRelPath(f.path));
  if(!paths.length||paths.length>16||new Set(paths.map(x=>x.toLowerCase())).size!==paths.length||paths.some(x=>!scopeAllows(m.scope,x)))fail('SCOPE_DENIED','Contribution paths outside approved mission scope',403);
  const preimage=f=>{const path=resolveSafeProjectPath(owned.target,f.path).fullPath;if(!existsSync(path))return null;const st=lstatSync(path);if(!st.isFile()||st.nlink!==1||st.size>32768)fail('POLICY_DENIED','Unsafe worktree file',403);return sha(readFileSync(path));};
  for(const f of c.files)if(preimage(f)!==f.baseHash||(f.content===null?null:sha(f.content))!==f.nextHash)fail('STALE_BASELINE','Worktree bytes differ from approved contribution',409);
  const policyReceipt=requireCoreAction(ctx,{operationKind:'worktree.integrate',missionId:c.missionId,planVersion:c.planVersion,targetHash:c.proposalHash,targetPaths:paths});
  const contribution={proposalId:c.proposalId,proposalHash:c.proposalHash,taskId:c.taskId,bindingHash:digest(c.binding),files:c.files.map(({before,content,...f})=>f),policyReceipt};
  const pending=next(old,'writing_contribution',{baseCommit:plan.baseline.commit,taskId:c.taskId,delegationId:c.binding.delegationId,contribution:{...contribution,parentCommit:base}});
  try{
   // The intent and exact file hashes are durable before the first write.
   for(const f of c.files){
    if(digest(guard())!==digest(c.binding)||preimage(f)!==f.baseHash)fail('REVISION_CONFLICT','Authority or file changed during contribution',409);
    if(f.content===null)unlinkSync(resolveSafeProjectPath(owned.target,f.path,{allowMissingLeaf:false}).fullPath);
    else writeAtomicSafe(owned.target,f.path,f.content);
   }
   if(digest(guard())!==digest(c.binding))fail('REVISION_CONFLICT','Authority changed before commit',409);
   owned.run(['--literal-pathspecs','add','--',...paths]);
   const changed=owned.run(['diff','--cached','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z']).split('\0').filter(Boolean).sort();
   if(digest(changed)!==digest([...paths].sort()))fail('INTEGRITY_FAILED','Staged paths differ from approved files',422);
   const tree=owned.run(['write-tree']).trim();
   const commit=owned.run(['-c','user.name=MagicArchive Contribution','-c','user.email=contribution@magicarchive.invalid','-c','commit.gpgsign=false','commit-tree',tree,'-p',base,'-m','MagicArchive contribution '+c.proposalId]).trim();
   if(!commitHash(commit)||owned.run(['rev-list','--parents','-n','1',commit]).trim()!==commit+' '+base)fail('RECOVERY_REQUIRED','Contribution commit identity not observed',409);
   inspectTree(owned.run,commit);
   for(const f of c.files)if(f.content!==null&&sha(owned.run(['cat-file','blob',commit+':'+f.path]))!==f.nextHash)fail('INTEGRITY_FAILED','Git transformed approved text bytes; review line endings/attributes',422);
   if(digest(guard())!==digest(c.binding))fail('REVISION_CONFLICT','Authority changed before detached HEAD publication',409);
   owned.run(['update-ref','HEAD',commit,base]);
   const final=inspectOwned({...pending,commit},s);
   if(!final.clean||final.rootHash!==old.worktreeRootHash||s.run(['rev-parse','HEAD']).trim()!==plan.baseline.commit||s.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('RECOVERY_REQUIRED','Contribution or source changed; preserve worktree',409);
   return next(pending,'created',{commit,contribution:{...contribution,parentCommit:base,commit,tree,observed:true,accepted:false},integrationAcceptance:false,mergeIntoSourceAuthorized:false});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'CONTRIBUTION_EFFECT_UNCERTAIN'});}
 }
 function createIntegration(ctx,input,expeditionReceipts=null){
  const p=user(ctx);assertShape(input,['resourceId','missionId','planVersion','planHash','contributions','confirmTrustedCommits']);
  const id=identifier(input.resourceId),mid=identifier(input.missionId),planHash=hashValue(input.planHash);
  if(input.confirmTrustedCommits!==true||!Number.isSafeInteger(input.planVersion)||input.planVersion<1||!Array.isArray(input.contributions)||input.contributions.length<(expeditionReceipts?1:3)||input.contributions.length>8)fail('INVALID_INPUT','Three to eight trusted dependent contributions required');
  const contributions=input.contributions.map(c=>{assertShape(c,['taskId','commit']);if(!commitHash(c.commit))fail('INVALID_INPUT','Exact commit SHA required');return {taskId:identifier(c.taskId),commit:c.commit}});
  if(new Set(contributions.map(c=>c.taskId)).size!==contributions.length||new Set(contributions.map(c=>c.commit)).size!==contributions.length)fail('INVALID_INPUT','Distinct task and commit references required');
  const requestHash=digest(expeditionReceipts?{input,expeditionReceipts}:input),prior=row(p,id);if(prior){const old=view(prior);if(old.requestHash===requestHash)return old;fail('IDEMPOTENCY_CONFLICT','Resource ID reused',409)}
  const m=missions.read(ctx,mid),plan=m.plan;
  if(!plan||plan.version!==input.planVersion||plan.hash!==planHash||plan.baseline?.status!=='observed'||!commitHash(plan.baseline.commit)||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Current observed mission plan required',409);
  // Require the complete selected mission DAG in its topological order. No
  // task with a missing predecessor is silently treated as independent.
  if(!expeditionReceipts&&plan.tasks.length!==contributions.length)fail('INVALID_INPUT','All mission tasks must have a contribution for this bounded integration');
  const taskMap=new Map(plan.tasks.map(t=>[t.id,t])),seen=new Set(expeditionReceipts?missions.resume(ctx,mid).acceptedTaskIds.filter(t=>!contributions.some(c=>c.taskId===t)):[]);
  let edges=0;
  for(const c of contributions){const t=taskMap.get(c.taskId);if(!t||!Array.isArray(t.dependsOn)||t.dependsOn.some(d=>!seen.has(d)))fail('INVALID_DAG','Contributions must follow the mission dependency order',422);edges+=t.dependsOn.length;seen.add(c.taskId)}
  const reachable=new Set([contributions[0].taskId]);
  let changed=true;while(changed){changed=false;for(const t of plan.tasks){if(reachable.has(t.id)||t.dependsOn.some(d=>reachable.has(d))){for(const id of [t.id,...t.dependsOn])if(!reachable.has(id)){reachable.add(id);changed=true}}}}
  if(!expeditionReceipts&&(edges<2||reachable.size!==contributions.length))fail('INVALID_DAG','Integration requires connected dependent systems',422);
  const base=plan.baseline.commit,s=source(p,id);
  const head=s.run(['rev-parse','HEAD']).trim(),status=s.run(['status','--porcelain=v1','-z','--untracked-files=all']);
  if(head!==base||status)fail('STALE_BASELINE','Clean registered source at mission baseline required',409);
  // merge-tree can invoke custom drivers; refuse configurable external
  // drivers, info attributes and all nonstandard tree entry types.
  const config=s.run(['config','--list','--name-only','-z']).split('\0').map(x=>x.toLowerCase());
  if(config.some(k=>k.startsWith('merge.')||k.startsWith('rerere.')||k.startsWith('diff.'))||existsSync(join(commonDir(s.root,s.run),'info','attributes')))fail('CAPABILITY_UNAVAILABLE','Custom merge/diff/rerere/attributes require separate trusted handling',422);
  inspectTree(s.run,base);
  const changedPaths=new Set();
  for(const c of contributions){
   const receipt=expeditionReceipts?.find(x=>x.taskId===c.taskId),record=receipt?view(row(p,receipt.resourceId)):null;
   const parent=record?.contribution?.parentCommit??base;
   if(s.run(['rev-parse','--verify',c.commit+'^{commit}']).trim()!==c.commit||s.run(['rev-list','--parents','-n','1',c.commit]).trim()!==c.commit+' '+parent)fail('INVALID_INPUT','Each contribution must be an exact single-parent commit on its approved baseline');
   s.run(['merge-base','--is-ancestor',base,parent]);
   inspectTree(s.run,c.commit);
   const names=s.run(['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',parent,c.commit]).split('\0').filter(Boolean);
   if(!names.length||names.length>500||names.some(n=>n.split('/').at(-1)==='.gitattributes'||n.split('/').at(-1)==='.gitmodules'))fail('POLICY_DENIED','Empty/oversized contribution or attributes/modules change requires separate review',403);
   if(expeditionReceipts){
    const expected=expeditionReceipts.find(x=>x.taskId===c.taskId),record=expected&&view(row(p,expected.resourceId));
    if(!record||record.state!=='created'||record.manifestHash!==expected.manifestHash||record.contribution?.observed!==true||record.commit!==c.commit||(record.planHash!==planHash&&expeditionArtifact(p,m,c.taskId).binding.resourceId!==record.resourceId)||record.taskId!==c.taskId||digest([...names].sort())!==digest(record.contribution.files.map(f=>f.path).sort()))fail('INTEGRITY_FAILED','Contribution lacks current scoped worktree receipt',422);
    for(const f of record.contribution.files)if(f.nextHash!==null&&createHash('sha256').update(s.run(['cat-file','blob',c.commit+':'+f.path])).digest('hex')!==f.nextHash)fail('INTEGRITY_FAILED','Contribution blob changed',422);
   }
   for(const path of names){if(!m.scope||!scopeAllows(m.scope,normalizeSafeRelPath(path)))fail('SCOPE_DENIED','Contribution path outside canonical mission scope',403);changedPaths.add(path)}
  }
  const policyReceipt=requireCoreAction(ctx,{operationKind:'worktree.integrate',missionId:mid,planVersion:plan.version,targetHash:planHash,targetPaths:[...changedPaths].sort()});
  ensureSafeDirectory(s.dataRoot,s.loc.parent);
  const target=resolveSafeProjectPath(s.dataRoot,s.loc.targetRel).fullPath;
  if(existsSync(target)||worktreeEntries(s.run).some(x=>x.path&&same(resolve(x.path),target)))fail('RECOVERY_REQUIRED','Managed target already exists',409);
  let pending=tx(()=>{ensureProjectScope(db,p);if(row(p,id))fail('REVISION_CONFLICT','Resource exists',409);
   if(db.prepare('SELECT COUNT(DISTINCT resource_id) AS n FROM managed_worktree_revisions WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Worktree archive capacity',409);
   return insert({projectId:p,resourceId:id,missionId:mid,planVersion:plan.version,planHash,baseCommit:base,commit:base,contributions,...(expeditionReceipts?{expeditionReceipts}:{}),rootHash:s.rootHash,commonHash:s.commonHash,targetRel:s.loc.targetRel,sourceWasDirty:false,baselineCoverage:'integrated_committed_tree_only',policyReceipt,requestHash,revision:1,state:'integrating',createdAt:now(),updatedAt:now(),previousHash:null});
  });
  try{
   let tip=contributions[0].commit;
   for(const c of contributions.slice(1)){
    // Git creates objects, never checks out or changes the registered branch.
    // A nonzero conflict exit is not automatically resolved.
    // A descendant already contains its approved ancestors; merge-tree also handles independent branches.
    const out=s.run(['merge-tree','--write-tree',tip,c.commit]).split(/\r?\n/)[0].trim();
    if(!commitHash(out)||s.run(['cat-file','-t',out]).trim()!=='tree')fail('RECOVERY_REQUIRED','Merge tree not conclusively observed',409);
    const merged=s.run(['-c','user.name=MagicArchive Integration','-c','user.email=integration@magicarchive.invalid','-c','commit.gpgsign=false','commit-tree',out,'-p',tip,'-p',c.commit,'-m','MagicArchive integration '+id]).trim();
    if(!commitHash(merged)||s.run(['rev-list','--parents','-n','1',merged]).trim()!==merged+' '+tip+' '+c.commit)fail('RECOVERY_REQUIRED','Merge commit identity not observed',409);
    inspectTree(s.run,merged);tip=merged;
   }
   for(const c of contributions)s.run(['merge-base','--is-ancestor',c.commit,tip]);
   const diskBudget=requireDiskCapacity(s.dataRoot,s.run,tip);
   pending=next(pending,'creating',{commit:tip,diskBudget,integratedTree:s.run(['rev-parse',tip+'^{tree}']).trim()});
   s.run(['worktree','add','--detach','--',target,tip]);
   const owned=inspectOwned(pending,s);
   if(!owned.clean||s.run(['rev-parse','HEAD']).trim()!==head||s.run(['status','--porcelain=v1','-z','--untracked-files=all'])!==status)fail('RECOVERY_REQUIRED','Source or integration worktree changed',409);
   return next(pending,'created',{worktreeRootHash:owned.rootHash,integrationAcceptance:false});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'INTEGRATION_UNCERTAIN'});}
 }
 function createExpeditionIntegration(ctx,input,receipts){
  if(!Array.isArray(receipts)||!receipts.length||receipts.length!==input.contributions.length)fail('INVALID_INPUT','Exact contribution receipts required');
  return createIntegration(ctx,input,receipts);
 }
 function publishIntegrationReview(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash','expectedObservationHash','confirmCreateLocalReviewBranch']);
  assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);hashValue(input.expectedObservationHash);
  const old=view(row(p,input.resourceId)),requestHash=digest(input);
  if(old.publishRequestHash===requestHash)return old;
  if(input.confirmCreateLocalReviewBranch!==true||!old.baseCommit||!old.contributions||old.state!=='created'||old.publishedReviewRef||old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash)fail('POLICY_DENIED','Explicit current integration review branch authorization required',403);
  const m=missions.read(ctx,old.missionId),plan=m.plan;
  if(!plan||plan.hash!==old.planHash||plan.version!==old.planVersion||plan.baseline?.commit!==old.baseCommit||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Mission plan changed',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s);
  if(s.run(['rev-parse','HEAD']).trim()!==old.baseCommit||s.run(['status','--porcelain=v1','-z','--untracked-files=all'])||owned.rootHash!==old.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Registered baseline or integrated committed tree changed',409);
  const observed=observe(ctx,{resourceId:old.resourceId,expectedManifestHash:old.manifestHash});
  if(observed.observationHash!==input.expectedObservationHash||observed.criteria.some(c=>c.status!=='matched')||new Set(observed.criteria.map(c=>c.taskId)).size<3)fail('POLICY_DENIED','All fixed cross-task technical criteria must match before review branch publication',403);
  const ref='refs/heads/magicarchive-integration/'+digest({p,id:old.resourceId}).slice(0,32);
  const paths=s.run(['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',old.baseCommit,old.commit]).split('\0').filter(Boolean);
  if(!paths.length||paths.some(path=>!m.scope||!scopeAllows(m.scope,normalizeSafeRelPath(path))))fail('SCOPE_DENIED','Integrated path outside canonical mission scope',403);
  const publicationPolicyReceipt=requireCoreAction(ctx,{operationKind:'worktree.integrate',missionId:old.missionId,planVersion:old.planVersion,targetHash:old.manifestHash,targetPaths:paths});
  const pending=next(old,'publishing',{publishRequestHash:requestHash,reviewRef:ref,reviewObservationHash:observed.observationHash,publicationPolicyReceipt});
  try{
   // CAS against nonexistence. This creates only a NEW local review branch;
   // never moves main/current branch, pushes remotely or accepts the mission.
   s.run(['update-ref',ref,old.commit,'0'.repeat(old.commit.length)]);
   if(s.run(['rev-parse','--verify',ref]).trim()!==old.commit||s.run(['rev-parse','HEAD']).trim()!==old.baseCommit)fail('RECOVERY_REQUIRED','Review branch state uncertain',409);
   return next(pending,'created',{publishedReviewRef:ref,publication:'local_review_branch_only',integrationAcceptance:false,mergeIntoSourceAuthorized:false,reviewCoverage:'exact_file_criteria_only'});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'REVIEW_BRANCH_PUBLICATION_UNCERTAIN'})}
 }
 function previewExpeditionPublication(ctx,id){
  const p=identifier(ctx.projectId),b=view(row(p,id)),m=missions.read(ctx,b.missionId);
  if(m.state!=='validated'||b.state!=='created'||b.publishedReviewRef||!b.expeditionReceipts||m.plan?.hash!==b.planHash)fail('INVALID_TRANSITION','Publication requires a validated current Expedition integration',422);
  const proof=m.homologation?.closureEvidence?.integration??m.humanHomologation?.closureEvidence?.integration;
  const fresh=expeditionFinal(p,m,b.resourceId);
  if(!proof||proof.resourceId!==b.resourceId||digest(proof)!==digest(fresh))fail('STALE_BASELINE','Validated integration evidence changed',409);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);
  if(s.run(['rev-parse','HEAD']).trim()!==b.baseCommit||s.run(['status','--porcelain=v1','-z','--untracked-files=all'])||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Source or integration changed',409);
  const paths=s.run(['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',b.baseCommit,b.commit]).split('\0').filter(Boolean).sort();
  if(!paths.length||paths.some(path=>!scopeAllows(m.scope,normalizeSafeRelPath(path))))fail('SCOPE_DENIED','Integration path outside mission scope',403);
  return {operation:'expedition.publish',targetId:b.resourceId,targetRevision:b.revision,missionId:b.missionId,planVersion:b.planVersion,planHash:b.planHash,missionRevision:m.revision,resourceId:b.resourceId,manifestHash:b.manifestHash,commit:b.commit,proofHash:digest(proof),paths,reviewRef:'refs/heads/magicarchive-integration/'+digest({p,id:b.resourceId}).slice(0,32),sourceMerged:false};
 }
 function publishExpeditionReview(ctx,control){
  const p=user(ctx),fresh=previewExpeditionPublication(ctx,control.resourceId);
  if(digest(fresh)!==digest(control))fail('REVISION_CONFLICT','Publication preview changed',409);
  const old=view(row(p,control.resourceId)),s=source(p,old.resourceId);
  const policyReceipt=requireCoreAction(ctx,{operationKind:'worktree.integrate',missionId:old.missionId,planVersion:old.planVersion,targetHash:old.manifestHash,targetPaths:control.paths});
  const pending=next(old,'publishing',{reviewRef:control.reviewRef,reviewObservationHash:control.proofHash,publicationPolicyReceipt:policyReceipt});
  try{
   s.run(['update-ref',control.reviewRef,old.commit,'0'.repeat(old.commit.length)]);
   if(s.run(['rev-parse','--verify',control.reviewRef]).trim()!==old.commit||s.run(['rev-parse','HEAD']).trim()!==old.baseCommit)fail('RECOVERY_REQUIRED','Review branch publication uncertain',409);
   return next(pending,'created',{publishedReviewRef:control.reviewRef,publication:'local_review_branch_only',mergeIntoSourceAuthorized:false});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'REVIEW_BRANCH_PUBLICATION_UNCERTAIN'})}
 }
 function remove(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash']);assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  const old=view(row(p,input.resourceId)),removeHash=digest(input);
  if(old.state==='removed'&&old.removeHash===removeHash)return old;
  if(old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash)fail('REVISION_CONFLICT','Worktree manifest changed',409);
  if(old.state!=='created')fail('RECOVERY_REQUIRED','Worktree is not safely removable',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s);
  if(!owned.clean||owned.rootHash!==old.worktreeRootHash)fail('DIRTY_WORKTREE','Worktree contains changes or ownership differs; preserve all files',422);
  const removalPolicyReceipt=requireCoreAction(ctx,{operationKind:'worktree.remove',missionId:old.missionId,planVersion:old.planVersion,targetHash:old.manifestHash});
  const pending=next(old,'removing',{removeHash,removalPolicyReceipt});
  try{
   const rechecked=inspectOwned(pending,s);
   if(!rechecked.clean||rechecked.rootHash!==old.worktreeRootHash)fail('DIRTY_WORKTREE','Worktree changed immediately before removal',422);
   s.run(['worktree','remove','--',owned.target]);
   if(existsSync(owned.target)||worktreeEntries(s.run).some(x=>x.path&&same(resolve(x.path),owned.target)))fail('RECOVERY_REQUIRED','Worktree removal not conclusively observed',409);
   return next(pending,'removed');
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'WORKTREE_REMOVAL_UNCERTAIN'});}
 }
 function observe(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedManifestHash']);const b=view(row(p,input.resourceId));
  if(b.manifestHash!==hashValue(input.expectedManifestHash)||b.state!=='created')fail('REVISION_CONFLICT','Owned created worktree manifest required',409);
  const m=missions.read(ctx,b.missionId),plan=m.plan;
  if(!plan||plan.version!==b.planVersion||plan.hash!==b.planHash||plan.baseline?.commit!==(b.baseCommit??b.commit))fail('REVISION_CONFLICT','Mission contract changed',409);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);
  if(owned.rootHash!==b.worktreeRootHash)fail('SCOPE_DENIED','Worktree root changed',403);
  const inspection=workspaceInspection(()=>owned.target),binding=inspection.bind(ctx);
  const definitions=plan.tasks.flatMap(t=>t.criteria.map(c=>({taskId:t.id,criterion:c})));
  if(definitions.length>32)fail('CAPACITY_EXCEEDED','Worktree observation limited to 32 criteria',422);
  const paths=[...new Set(definitions.filter(x=>x.criterion.type==='technical'&&x.criterion.check?.kind==='file_sha256').map(x=>x.criterion.check.path))];
  const snapshot=()=>digest({status:owned.run(['status','--porcelain=v1','-z','--untracked-files=all','--ignored']),diff:owned.run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--'])});
  const before=snapshot(),observations=new Map();
  if(paths.length){
   // Bounded total bytes and repeated observation; do not silently skip a failed read.
   for(const path of paths)try{inspection.validate({paths:[path]});observations.set(path,inspection.run({paths:[path]},{...ctx,binding}).files[0])}catch{observations.set(path,null)}
   if([...observations.values()].reduce((n,x)=>n+(x?.bytes??0),0)>8*1024*1024)fail('CAPACITY_EXCEEDED','Observation byte budget exceeded',422);
  }
  const criteria=definitions.map(({taskId,criterion:c})=>{
   const observed=c.type==='technical'&&c.check?.kind==='file_sha256'?observations.get(c.check.path):null;
   return {taskId,criterionId:c.id,criterionHash:digest({taskId,criterion:c}),status:observed?observed.sha256===c.check.sha256?'matched':'mismatch':'not_executed',observedSha256:observed?.sha256??null};
  });
  for(const [path,o] of observations)if(o){const second=inspection.run({paths:[path]},{...ctx,binding}).files[0];if(second.sha256!==o.sha256)fail('STALE_BASELINE','File changed during observation',409)}
  if(snapshot()!==before||inspectOwned(b,s).rootHash!==owned.rootHash)fail('STALE_BASELINE','Worktree changed during observation',409);
  const result={resourceId:b.resourceId,manifestHash:b.manifestHash,commit:b.commit,planHash:b.planHash,environmentHash:digest({checker:'exact-file-sha256-v1',platform:process.platform,node:process.versions.node}),gitVisibleDigest:before,criteria,coverage:'exact_file_criteria_only',acceptanceAuthorized:false};
  return {...result,observationHash:digest(result),observedAt:now()};
 }
 function unityPreview(ctx,resourceId,mode){
  const p=identifier(ctx.projectId),b=view(row(p,resourceId)),m=missions.read(ctx,b.missionId);
  if(!allowUnityTests(p)||!['EditMode','PlayMode','Compile'].includes(mode)||b.state!=='created'||!m.plan||m.plan.hash!==b.planHash||['archived','validated'].includes(m.state))fail('POLICY_DENIED','Local Unity execution configuration and current clean worktree required',403);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);
  if(owned.rootHash!==b.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all'])||existsSync(join(s.root,'Temp','UnityLockfile'))||existsSync(join(owned.target,'Temp','UnityLockfile')))fail('RECOVERY_REQUIRED','Source/target Editor open or worktree changed; no additional Editor launched',409);
  if(!existsSync(join(owned.target,'ProjectSettings','ProjectVersion.txt')))fail('CAPABILITY_UNAVAILABLE','Unity project absent',422);
  if(mode!=='Compile'&&unityReadinessFor&&!unityReadinessFor(ctx).cliTestAvailable)fail('CAPABILITY_UNAVAILABLE','Refresh local Unity CLI capability discovery first',422);
  if(mode==='Compile'){const e=inspectUnityEnvironment(owned.target,unityPathFor(p));if(!e.validBinaryName||!e.installedPackage)fail('CAPABILITY_UNAVAILABLE','Configured Unity Editor and installed UPM bridge required for compilation',422);}
  return {resourceId:b.resourceId,missionId:b.missionId,revision:b.revision,manifestHash:b.manifestHash,planHash:b.planHash,commit:b.commit,mode,backend:mode==='Compile'?'explicit_upm_batch_compile':'unity_cli_test',timeoutSeconds:300,rootHash:owned.rootHash,executionAuthorized:false};
 }
 function unityEvidence(projectId,mission,resourceId,mode,minTests=1){
  const b=view(row(projectId,resourceId)),s=source(projectId,resourceId),owned=inspectOwned(b,s);
  if(b.state!=='created'||b.missionId!==mission.missionId||b.planHash!==mission.plan.hash||owned.rootHash!==b.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Unity test artifact no longer current',409);
  const latest=(b.testHistory??[]).filter(x=>x.mode===mode).at(-1)??(b.testMode===mode&&b.testResult?{mode,reportRel:b.testReportRel,result:b.testResult}:null);
  const r=latest?.result;
  if(!r||r.observedByCore!==true||r.status!=='passed'||r.stale||r.uncertain||r.baselineCommit!==b.commit||r.planHash!==b.planHash||r.evidence?.mode!==mode||!r.report)fail('INSUFFICIENT_EVIDENCE','No current successful Unity '+mode+' observation',422);
  const path=resolveSafeProjectPath(s.dataRoot,latest.reportRel,{allowMissingLeaf:false,allowedPrefixes:['artifacts/unity-tests']}).fullPath,st=lstatSync(path);
  if(!st.isFile()||st.nlink!==1||st.size>8*1024*1024)fail('INTEGRITY_FAILED','Invalid NUnit artifact',422);
  const bytes=readFileSync(path),sha=createHash('sha256').update(bytes).digest('hex');
  if(mode==='Compile'){
   const parsed=JSON.parse(bytes.toString('utf8')),e=r.evidence;
   if(sha!==r.report.sha256||!validateBridgeReport(parsed,{nonce:e.nonce,checkerId:'unity-editor-compile',revision:b.commit,fingerprint:b.planHash,exitCode:e.exitCode})||parsed.status!=='passed'||parsed.exitCode!==0||parsed.compileStateObserved!==true||parsed.editorIdle!==true||!parsed.unityVersion)fail('CHECK_FAILED','Compile report invalid or stale',422);
   return {resourceId,commit:b.commit,planHash:b.planHash,mode,reportHash:sha,unityVersion:parsed.unityVersion,coverage:'observed_upm_batch_compile_only',authority:'local_user_authorized_cli_observation'};
  }
  const summary=readNUnitSummary(bytes);
  if(sha!==r.report.sha256||digest(summary)!==digest(r.report.summary)||summary.total<minTests||summary.total!==summary.passed||summary.verdict!=='Passed')fail('CHECK_FAILED','NUnit evidence failed, stale or incomplete',422);
  return {resourceId,commit:b.commit,planHash:b.planHash,mode,reportHash:sha,summary,minimumTests:minTests,coverage:'all_reported_cases_not_full_behavior',authority:'local_user_authorized_cli_observation'};
 }
 async function testUnity(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash','mode','timeoutSeconds','confirmTrustedCommittedCode']);
  assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  if(input.confirmTrustedCommittedCode!==true||!allowUnityTests(p))fail('POLICY_DENIED','Explicit local config and trusted committed code confirmation required',403);
  if(!['EditMode','PlayMode','Compile'].includes(input.mode)||!Number.isInteger(input.timeoutSeconds)||input.timeoutSeconds<30||input.timeoutSeconds>900)fail('INVALID_INPUT','Explicit mode and bounded timeout required');
  const old=view(row(p,input.resourceId)),requestHash=digest(input);
  if(old.testRequestHash===requestHash||(old.testHistory??[]).some(x=>x.requestHash===requestHash))return old;
  if(old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash||old.state!=='created')fail('REVISION_CONFLICT','Current dedicated worktree required',409);
  const m=missions.read(ctx,old.missionId);
  if(!m.plan||m.plan.hash!==old.planHash||m.plan.version!==old.planVersion||m.plan.baseline?.commit!==(old.baseCommit??old.commit)||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Mission plan changed',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s);
  if(owned.run(['status','--porcelain=v1','-z','--untracked-files=all'])||owned.rootHash!==old.worktreeRootHash||existsSync(join(s.root,'Temp','UnityLockfile'))||existsSync(join(owned.target,'Temp','UnityLockfile')))fail('DIRTY_WORKTREE','Tests require clean owned committed-only worktree and closed Editors',422);
  const rel='artifacts/unity-tests/'+digest({p,resourceId:old.resourceId,requestHash});
  const outputRel=rel+(input.mode==='Compile'?'/compile.json':'/results.xml');
  const testPolicyReceipt=requireCoreAction(ctx,{operationKind:'worktree.unity_test',missionId:old.missionId,planVersion:old.planVersion,targetHash:old.manifestHash});
  const pending=next(old,'testing',{testRequestHash:requestHash,testMode:input.mode,testReportRel:outputRel,testPolicyReceipt});
  const runningKey=unityTestKey(p,old.resourceId);runningUnityTests.add(runningKey);
  try{
   ensureSafeDirectory(s.dataRoot,'artifacts/unity-tests');
   const folder=resolveSafeProjectPath(s.dataRoot,rel).fullPath;
   if(existsSync(folder))fail('RECOVERY_REQUIRED','Test report directory already exists',409);
   ensureSafeDirectory(s.dataRoot,rel);
   const target=inspectOwned(pending,s);
   if(target.run(['status','--porcelain=v1','-z','--untracked-files=all'])||target.rootHash!==old.worktreeRootHash||existsSync(join(s.root,'Temp','UnityLockfile'))||existsSync(join(target.target,'Temp','UnityLockfile')))fail('DIRTY_WORKTREE','Worktree changed or Editor opened before execution',422);
   const reportPath=resolveSafeProjectPath(s.dataRoot,outputRel).fullPath;
   let result;
   if(input.mode==='Compile'){
    const r=await unityCompile(target.target,{unityPath:unityPathFor(p),authorizedByUserConfig:true,allowEditorSideEffects:true,batchMethod:'MagicArchive.Editor.MagicArchiveBatchRunner.RunSelectedTests',requireIdleCompile:true,def:{checkerId:'unity-editor-compile'},revision:old.commit,fingerprint:old.planHash,timeoutMs:120000,reportSink:bytes=>{writeAtomicSafe(s.dataRoot,outputRel,bytes.toString('utf8'));}});
    result={status:r.status,reason:r.status==='passed'?'compile_runner_observed':(r.limitations??[])[0]??r.status,uncertain:r.status==='infrastructure_error',evidence:{mode:'Compile',...r.meta},report:r.meta?.reportHash?{sha256:r.meta.reportHash}:null};
   }else result=await unityTests({root:target.target,reportPath,mode:input.mode,timeoutSeconds:input.timeoutSeconds});
   const final=inspectOwned(pending,s);
   const plan=missions.read(ctx,old.missionId).plan;
   const stale=existsSync(join(s.root,'Temp','UnityLockfile'))||!plan||plan.hash!==old.planHash||plan.version!==old.planVersion||final.rootHash!==old.worktreeRootHash||final.run(['status','--porcelain=v1','-z','--untracked-files=all']).length!==0;
   // An import or concurrent edit of tracked/nonignored content invalidates the committed-only evidence.
   const evidence=stale?{...result,reportedStatus:result.status,status:'infrastructure_error',reason:'committed_baseline_changed'}:result;
   const testResult={...evidence,observedByCore:input.mode==='Compile'?unityCompile===runUnityBatchBridge:unityTests===runUnityTests,baselineCommit:old.commit,planHash:old.planHash,stale,missionAcceptance:false,authority:'local_user_authorized_cli_observation',limitations:['Trusted committed project code only, not OS sandbox. Original project not opened. Generated files preserved.','No automatic merge, rerun or criterion acceptance. Child process tree isolation not established.']};
   return next(pending,result.uncertain||stale?'recovery_required':'created',{testResult,testHistory:[...(old.testHistory??[]),{requestHash,mode:input.mode,reportRel:outputRel,result:testResult}].slice(-20),testFinishedAt:now()});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'UNITY_TEST_EXECUTION_UNCERTAIN'})}finally{runningUnityTests.delete(runningKey)}
 }
 // Internal Core observation, never accepts caller-declared hashes or paths.
 function expeditionArtifact(projectId,mission,taskId){
  const p=identifier(projectId),plan=mission.plan;
  if(!plan||mission.projectId!==p)fail('SCOPE_DENIED','Current mission required',403);
  const carry=plan.carryForward?.find(x=>x.taskId===taskId);
  if(carry){
   const row=db.prepare('SELECT body,hash FROM mission_plans WHERE project_id=? AND mission_id=? AND version=?').get(p,mission.missionId,carry.originPlanVersion);
   if(!row||carry.originPlanVersion>=plan.version||row.hash!==carry.originPlanHash)fail('INTEGRITY_FAILED','Carried contribution origin absent',422);
   const origin=JSON.parse(row.body);if(digest(origin)!==row.hash||digest(origin.baseline)!==digest(plan.baseline)||digest(origin.tasks.find(t=>t.id===taskId))!==digest(plan.tasks.find(t=>t.id===taskId))||origin.carryForward?.some(x=>x.taskId===taskId))fail('INTEGRITY_FAILED','Carried contribution contract altered',422);
   return expeditionArtifact(p,{...mission,plan:{...origin,version:carry.originPlanVersion,hash:row.hash},planVersion:carry.originPlanVersion},taskId);
  }
  const d=db.prepare("SELECT * FROM delegations WHERE project_id=? AND mission_id=? AND plan_version=? AND task_id=? ORDER BY updated_at DESC,delegation_id DESC LIMIT 1").get(p,mission.missionId,plan.version,taskId);
  if(!d||d.state!=='review')fail('INSUFFICIENT_EVIDENCE','Settled reviewed contribution required',422);
  const delegation=JSON.parse(d.body);
  if(delegation.delegationId!==d.delegation_id||delegation.state!==d.state||delegation.managedBinding?.planHash!==plan.hash||delegation.managedBinding?.mode!=='contribution')fail('INTEGRITY_FAILED','Contribution reservation identity changed',422);
  const rows=db.prepare("SELECT a.* FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.delegationId')=? AND json_extract(a.body,'$.missionId')=?").all(p,d.delegation_id,mission.missionId).map(view).filter(b=>b.state==='created'&&b.contribution?.observed===true);
  if(rows.length!==1)fail('INSUFFICIENT_EVIDENCE','Exactly one settled contribution artifact required',422);
  const b=rows[0],s=source(p,b.resourceId),owned=inspectOwned(b,s);
  if(b.planHash!==plan.hash||b.taskId!==taskId||b.contribution.commit!==b.commit||b.worktreeRootHash!==owned.rootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Contribution artifact changed',409);
  const files=b.contribution.files;
  if(!Array.isArray(files)||!files.length||files.some(f=>!scopeAllows(mission.scope,f.path)))fail('INTEGRITY_FAILED','Contribution file manifest invalid',422);
  const parent=b.contribution.parentCommit??b.baseCommit;
  if(owned.run(['rev-list','--parents','-n','1',b.commit]).trim()!==b.commit+' '+parent)fail('INTEGRITY_FAILED','Contribution parent changed',422);
  const names=owned.run(['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',parent,b.commit]).split('\0').filter(Boolean).sort();
  if(digest(names)!==digest(files.map(f=>f.path).sort()))fail('INTEGRITY_FAILED','Contribution path set changed',422);
  for(const f of files){
   const path=resolveSafeProjectPath(owned.target,f.path).fullPath;
   if(existsSync(path)){const st=lstatSync(path);if(!st.isFile()||st.nlink!==1||st.size>32768)fail('STALE_BASELINE','Contribution file outside exact observation limit',409);}
   const actual=existsSync(path)?createHash('sha256').update(readFileSync(path)).digest('hex'):null;
   if(actual!==f.nextHash)fail('STALE_BASELINE','Contribution content changed',409);
  }
  const binding={resourceId:b.resourceId,commit:b.commit,proposalHash:b.contribution.proposalHash,rootHash:owned.rootHash,planHash:plan.hash,taskId,delegationId:d.delegation_id};
  return {binding,root:owned.target,run:owned.run,files};
 }
 // Dependencies are read only from verified accepted artifact lineage, never
 // an arbitrary caller path. A join needs a reviewed integration containing
 // exactly its accepted contribution ancestors.
 function expeditionDependencyBase(projectId,mission,taskId,acceptedIds){
  const p=identifier(projectId),plan=mission.plan,byId=new Map(plan.tasks.map(t=>[t.id,t])),ancestors=new Set();
  const visit=id=>{for(const d of byId.get(id)?.dependsOn??[])if(!ancestors.has(d)){ancestors.add(d);visit(d)}};
  visit(taskId);
  const required=[...ancestors].filter(id=>byId.get(id)?.work?.mode==='contribution').sort().map(id=>{
   if(!acceptedIds.includes(id))fail('POLICY_DENIED','Contribution predecessor not accepted',403);
   return expeditionArtifact(p,mission,id).binding;
  });
  if(!required.length)return null;
  const rows=db.prepare("SELECT a.* FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.missionId')=?").all(p,mission.missionId).map(view);
  const candidates=rows.filter(b=>b.state==='created'&&(b.planHash===plan.hash||required.some(a=>a.resourceId===b.resourceId&&a.planHash===b.planHash))&&(b.contribution?.observed&&required.some(a=>a.resourceId===b.resourceId)||Array.isArray(b.expeditionReceipts)&&b.expeditionReceipts.every(x=>required.some(a=>a.resourceId===x.resourceId))));
  for(const b of candidates.sort((a,b)=>a.resourceId.localeCompare(b.resourceId))){
   try{
    const owned=inspectOwned(b,source(p,b.resourceId));if(owned.rootHash!==b.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))continue;
    for(const a of required)owned.run(['merge-base','--is-ancestor',a.commit,b.commit]);
    return {resourceId:b.resourceId,commit:b.commit,rootHash:owned.rootHash,required:required.map(a=>({taskId:a.taskId,resourceId:a.resourceId,commit:a.commit,planHash:a.planHash}))};
   }catch{/* No matching ancestor snapshot: keep task blocked. */}
  }
  fail('DEPENDENCY_INTEGRATION_REQUIRED','Integrate accepted predecessor contributions before reserving this task',409);
 }
 function expeditionDependencyRoot(projectId,mission,binding){
  const p=identifier(projectId),b=view(row(p,binding.resourceId)),owned=inspectOwned(b,source(p,b.resourceId));
  if(b.missionId!==mission.missionId||(b.planHash!==mission.plan.hash&&!binding.required.some(a=>a.resourceId===b.resourceId&&a.planHash===b.planHash))||b.state!=='created'||b.commit!==binding.commit||owned.rootHash!==binding.rootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Dependency artifact changed',409);
  for(const a of binding.required){const current=expeditionArtifact(p,mission,a.taskId);if(current.binding.resourceId!==a.resourceId||current.binding.commit!==a.commit)fail('STALE_BASELINE','Predecessor artifact changed',409);owned.run(['merge-base','--is-ancestor',a.commit,b.commit]);}
  return {root:owned.target,binding};
 }
 function expeditionReadFile(projectId,mission,taskId,path,expectedArtifact=null){
  const current=expeditionDependencyBase(projectId,mission,taskId,mission.plan.tasks.map(t=>t.id));
  if(!current){if(expectedArtifact)fail('STALE_BASELINE','Dependency artifact removed',409);return null;}
  const selected=expectedArtifact??{...current,kind:'accepted_dependency_context',planHash:mission.plan.hash,taskId};
  if(selected.kind!=='accepted_dependency_context'||selected.planHash!==mission.plan.hash||selected.taskId!==taskId||digest(selected.required)!==digest(current.required))fail('STALE_BASELINE','Dependency evidence changed',409);
  const {root}=expeditionDependencyRoot(projectId,mission,selected),inspection=workspaceInspection(()=>root),ctx={projectId},binding=inspection.bind(ctx);
  const observed=inspection.run(inspection.validate({paths:[path]}),{...ctx,binding}).files[0];
  return {...observed,artifact:selected};
 }
 function expeditionFile(projectId,mission,taskId,path){
  const artifact=expeditionArtifact(projectId,mission,taskId),inspection=workspaceInspection(()=>artifact.root),ctx={projectId},binding=inspection.bind(ctx);
  const observed=inspection.run(inspection.validate({paths:[path]}),{...ctx,binding}).files[0];
  return {...observed,artifact:artifact.binding};
 }
 function observeExpeditionCandidate(projectId,mission,resourceId,expectedManifestHash){
  const b=view(row(projectId,resourceId)),plan=mission.plan;
  if(b.state!=='created'||b.missionId!==mission.missionId||b.planHash!==plan.hash||b.manifestHash!==expectedManifestHash||b.contribution?.observed!==true)fail('REVISION_CONFLICT','Current contribution artifact required',409);
  const task=plan.tasks.find(t=>t.id===b.taskId),s=source(projectId,b.resourceId),owned=inspectOwned(b,s);
  if(!task||owned.rootHash!==b.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Candidate changed',409);
  const criteria=task.criteria.map(c=>{
   const common={criterionId:c.id,criterionHash:digest(c),type:c.type};
   if(c.type==='human')return {...common,status:'human_review_required'};
   if(c.check?.kind==='pending_checker')try{const g=observeExpeditionGuardian(owned.target,c.check,{cache:guardianCacheFor(projectId,mission.plan.hash,b.commit)});return {...common,status:g.report.status,evidence:g};}catch(e){return {...common,status:'not_executed',reason:e.code??'UNAVAILABLE'};}
   if(['unity_test','unity_compile'].includes(c.check?.kind))try{return {...common,status:'passed',evidence:unityEvidence(projectId,mission,resourceId,c.check.kind==='unity_compile'?'Compile':c.check.mode,c.check.minimumTests??1)}}catch(e){return {...common,status:e.code==='CHECK_FAILED'?'failed':'not_executed',reason:e.code??'UNAVAILABLE'};}
   if(c.check?.kind!=='file_sha256')return {...common,status:'not_executed'};
   try{const f=resolveSafeProjectPath(owned.target,c.check.path,{allowMissingLeaf:false}).fullPath,st=lstatSync(f);if(!st.isFile()||st.nlink!==1||st.size>8*1024*1024)throw Error('Invalid file');const sha256=createHash('sha256').update(readFileSync(f)).digest('hex');return {...common,status:sha256===c.check.sha256?'passed':'failed',sha256};}catch{return {...common,status:'not_executed'};}
  });
  if(owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Candidate changed during comparison',409);
  const result={resourceId,manifestHash:b.manifestHash,missionId:b.missionId,planHash:plan.hash,taskId:b.taskId,commit:b.commit,parentCommit:b.contribution.parentCommit??b.baseCommit,environmentHash:digest({checker:'expedition-chamber-v1',platform:process.platform,node:process.versions.node}),criteria,sourceMerged:false};
  return {...result,observationHash:digest(result)};
 }
 // Roslyn is a deterministic context diagnostic, not a substitute for Unity.
 // Context manifests remain declarations and cannot authorize acceptance.
 function inspectExpeditionRoslyn(ctx,input){
  if(!['local_user','project_agent'].includes(ctx?.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project required',403);
  const p=identifier(ctx.projectId);assertShape(input,['missionId','resourceId','expectedManifestHash','manifest']);
  const m=missions.read(ctx,identifier(input.missionId)),b=view(row(p,input.resourceId));
  if(!m.plan||b.missionId!==m.missionId||b.planHash!==m.plan.hash||b.state!=='created'||b.manifestHash!==hashValue(input.expectedManifestHash))fail('REVISION_CONFLICT','Current owned worktree required',409);
  const owned=inspectOwned(b,source(p,b.resourceId)),manifest=input.manifest;
  if(owned.rootHash!==b.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Roslyn worktree changed',409);
  if(!manifest||!Array.isArray(manifest.sources)||!Array.isArray(manifest.references)||Buffer.byteLength(JSON.stringify(manifest))>256*1024)fail('INVALID_INPUT','Bounded assembly context required');
  const paths=[...manifest.sources,...(manifest.asmdef?[manifest.asmdef]:[]),...manifest.references.filter(r=>r?.root==='project').map(r=>r.path)];
  if(paths.some(path=>typeof path!=='string'||!scopeAllows(m.scope,normalizeSafeRelPath(path))))fail('SCOPE_DENIED','Roslyn input outside mission scope',403);
  const executable=unityPathFor(p),editorRoot=executable?join(dirname(executable),'Data'):null;
  const result=inspectRoslyn({root:owned.target,editorRoot:editorRoot&&existsSync(editorRoot)?editorRoot:null,manifest});
  if(owned.run(['status','--porcelain=v1','-z','--untracked-files=all'])||missions.read(ctx,m.missionId).plan?.hash!==m.plan.hash)fail('STALE_BASELINE','Roslyn input changed',409);
  const summary={projectId:p,missionId:m.missionId,resourceId:b.resourceId,commit:b.commit,planHash:m.plan.hash,manifestHash:digest(manifest),status:result.status,reason:result.reason??null,reportHash:result.reportHash??null,assemblyName:result.evidence?.assemblyName??null,sourceCount:result.result?.sourceCount??null,referenceCount:result.result?.referenceCount??null,errorCount:result.result?.errorCount??null,unresolvedNameCount:result.result?.unresolvedNameCount??null,gapCount:result.evidence?.gaps?.length??null,unityCompilationVerified:false,acceptanceAuthorized:false,limitations:['Declared assembly context; no Unity import, compile, reload, PlayMode or full runtime proof.']};
  const key=digest(summary),scope='project:'+p;
  if(!db.prepare("SELECT 1 FROM operations WHERE scope_id=? AND operation_id=?").get(scope,'roslyn-'+key)){
   ensureProjectScope(db,p);
   if(db.prepare("SELECT COUNT(*) AS n FROM operations WHERE scope_id=? AND kind='expedition.roslyn.observation'").get(scope).n>=200)fail('CAPACITY_EXCEEDED','Roslyn observation archive limit reached',409);
   db.prepare("INSERT INTO operations(operation_id,scope_id,principal_id,kind,idempotency_key,input_hash,state,revision,epoch,body) VALUES(?,?,?,?,?,?,'completed',0,0,?)").run('roslyn-'+key,scope,ctx.principalId,'expedition.roslyn.observation','roslyn-'+key,key,JSON.stringify(summary));
  }
  return summary;
 }
 function expeditionGuardian(projectId,mission,taskId,criterion){
  const a=expeditionArtifact(projectId,mission,taskId),result=observeExpeditionGuardian(a.root,criterion.check,{cache:guardianCacheFor(projectId,mission.plan.hash,a.binding.commit)});
  if(a.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Contribution changed during guardian inspection',409);
  return {artifact:a.binding,sha256:result.reportHash,guardian:result.report};
 }
 function expeditionUnity(projectId,mission,taskId,criterion){
  const a=expeditionArtifact(projectId,mission,taskId),proof=unityEvidence(projectId,mission,a.binding.resourceId,criterion.check.kind==='unity_compile'?'Compile':criterion.check.mode,criterion.check.minimumTests??1);
  return {artifact:a.binding,sha256:proof.reportHash,unity:proof};
 }
 function expeditionFinal(projectId,mission,resourceId=null){
  const p=identifier(projectId),plan=mission.plan,required=plan.tasks.filter(t=>t.work?.mode==='contribution').map(t=>expeditionArtifact(p,mission,t.id));
  if(!required.length)return null;
  const rows=db.prepare("SELECT a.* FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.missionId')=?").all(p,mission.missionId).map(view);
  const candidates=rows.filter(b=>(!resourceId||b.resourceId===resourceId)&&b.state==='created'&&b.planHash===plan.hash&&Array.isArray(b.expeditionReceipts)&&b.expeditionReceipts.length===required.length&&required.every(a=>b.expeditionReceipts.some(x=>x.resourceId===a.binding.resourceId&&x.commit===a.binding.commit)));
  for(const b of candidates){
   const s=source(p,b.resourceId),owned=inspectOwned(b,s);
   if(owned.rootHash!==b.worktreeRootHash||owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))continue;
   for(const a of required)owned.run(['merge-base','--is-ancestor',a.binding.commit,b.commit]);
   const checks=[];
   for(const t of plan.tasks)for(const c of t.criteria)if(c.type==='technical'){
    if(c.check?.kind==='pending_checker'){const g=observeExpeditionGuardian(owned.target,c.check,{cache:guardianCacheFor(p,mission.plan.hash,b.commit)});if(g.report.status!=='passed')fail('CHECK_FAILED','Integration guardian failed: '+c.id,422);checks.push({taskId:t.id,criterionId:c.id,guardian:g});continue;}
    if(['unity_test','unity_compile'].includes(c.check?.kind)){checks.push({taskId:t.id,criterionId:c.id,unity:unityEvidence(p,mission,b.resourceId,c.check.kind==='unity_compile'?'Compile':c.check.mode,c.check.minimumTests??1)});continue;}
    if(c.check?.kind!=='file_sha256')fail('CAPABILITY_UNAVAILABLE','Required integration checker not implemented: '+c.id,422);
    const path=resolveSafeProjectPath(owned.target,c.check.path,{allowMissingLeaf:false}).fullPath,st=lstatSync(path);
    if(!st.isFile()||st.nlink!==1||st.size>8*1024*1024)fail('INSUFFICIENT_EVIDENCE','Invalid integration criterion file',422);
    const hash=createHash('sha256').update(readFileSync(path)).digest('hex');
    if(hash!==c.check.sha256)fail('CHECK_FAILED','Integration criterion mismatch: '+c.id,422);
    checks.push({taskId:t.id,criterionId:c.id,sha256:hash});
   }
   const unity=existsSync(join(owned.target,'ProjectSettings','ProjectVersion.txt'))?auditUnityMetaPairing(owned.target,{maxFiles:50000,requireAllAssets:true}):null;
   if(unity&&(!unity.scanned||unity.complete!==true||!unity.healthy))fail('CHECK_FAILED','Unity global meta/GUID audit incomplete or failed',422);
   if(owned.run(['status','--porcelain=v1','-z','--untracked-files=all']))fail('STALE_BASELINE','Integration changed during verification',409);
   return {resourceId:b.resourceId,commit:b.commit,planHash:plan.hash,checks,unity:unity?{visited:unity.visited,healthy:unity.healthy,complete:unity.complete}:null,sourceMerged:false};
  }
  fail('INSUFFICIENT_EVIDENCE','Create a current integration worktree containing all accepted contributions',422);
 }
 function observeExperimentCondition(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedManifestHash','skill','arm','initial']);
  if(!['control','treatment'].includes(input.arm)||typeof input.initial!=='boolean')fail('INVALID_INPUT','Invalid experiment condition');
  const b=view(row(p,input.resourceId));if(b.state!=='created'||b.manifestHash!==hashValue(input.expectedManifestHash))fail('REVISION_CONFLICT','Owned worktree changed',409);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);if(owned.rootHash!==b.worktreeRootHash)fail('SCOPE_DENIED','Worktree changed',403);
  const status=owned.run(['status','--porcelain=v1','-z','--untracked-files=all','--ignored']);
  let skillHash=null;
  if(input.skill!==null){
   const path=normalizeSafeRelPath(input.skill.path),expected=hashValue(input.skill.sha256);
   if(!/^\.agents\/skills\/[a-zA-Z0-9._-]+\/SKILL\.md$/.test(path))fail('INVALID_INPUT','Exact skill path required');
   const file=resolveSafeProjectPath(owned.target,path).fullPath;
   if(existsSync(file)){
    const inspection=workspaceInspection(()=>owned.target),binding=inspection.bind(ctx);
    skillHash=inspection.run(inspection.validate({paths:[path]}),{...ctx,binding}).files[0].sha256;
   }
   if(input.arm==='treatment'&&skillHash!==expected||input.arm==='control'&&skillHash!==null)fail('TREATMENT_MISMATCH','Exact skill must be present in treatment and absent in control',422);
   if(input.initial){
    const tree=owned.run(['ls-tree','-r','--full-tree',b.commit,'--',path]);
    if(!tree.trim())fail('STALE_BASELINE','Skill must exist in committed baseline',409);
    const expectedStatus=input.arm==='control'?' D '+path+'\0':'';
    if(status!==expectedStatus)fail('DIRTY_WORKTREE','Only the declared unstaged skill removal is allowed before control; treatment must be clean',422);
   }
  }else if(input.initial&&status)fail('DIRTY_WORKTREE','Product arms require clean committed baseline',422);
  const condition={resourceId:b.resourceId,manifestHash:b.manifestHash,commit:b.commit,arm:input.arm,skillHash,coverage:input.skill?'skill_file_presence_only':'product_condition_not_attested',gitVisibleHash:digest(status)};
  return {...condition,conditionHash:digest(condition)};
 }
 function observePromotionVariant(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedManifestHash','path','sha256','baselineSha256','initial']);
  const path=normalizeSafeRelPath(input.path),expected=hashValue(input.sha256),base=hashValue(input.baselineSha256);
  if(!/^\.agents\/skills\/[a-zA-Z0-9._-]+\/SKILL\.md$/.test(path)||typeof input.initial!=='boolean')fail('INVALID_INPUT','Exact archived skill path required');
  const b=view(row(p,input.resourceId));if(b.state!=='created'||b.manifestHash!==hashValue(input.expectedManifestHash)||b.baseCommit||b.sourceWasDirty)fail('REVISION_CONFLICT','Clean-baseline dedicated worktree required',409);
  const m=missions.read(ctx,b.missionId);if(!m.plan||m.plan.hash!==b.planHash||m.plan.version!==b.planVersion||m.plan.baseline?.commit!==b.commit)fail('REVISION_CONFLICT','Mission baseline changed',409);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);
  const status=()=>owned.run(['status','--porcelain=v1','-z','--untracked-files=all','--ignored']);
  const before=status();
  if(!input.initial&&before.split('\0').some(x=>x.startsWith('?? ')||x.startsWith('!! ')))fail('UNOBSERVED_OUTPUTS','Stage explicitly reviewed test outputs in the dedicated worktree or remove only known generated files; untracked/ignored bytes are outside the proof',422);
  const inspection=workspaceInspection(()=>owned.target),binding=inspection.bind(ctx);
  const read=()=>inspection.run(inspection.validate({paths:[path]}),{...ctx,binding}).files[0].sha256;
  const skillHash=read();
  if(skillHash!==expected)fail('TREATMENT_MISMATCH','Worktree does not contain exact archived variant',422);
  const committed=owned.run(['cat-file','blob',b.commit+':'+path]);
  // Text-only skill archive; LF/CRLF byte differences fail closed.
  if(createHash('sha256').update(committed,'utf8').digest('hex')!==base)fail('STALE_BASELINE','Committed baseline does not match archived skill',409);
  if(input.initial&&before!==(expected===base?'':' M '+path+'\0'))fail('DIRTY_WORKTREE','Only the candidate skill replacement is allowed before the trial',422);
  const observed=observe(ctx,{resourceId:b.resourceId,expectedManifestHash:b.manifestHash});
  if(status()!==before||read()!==skillHash)fail('STALE_BASELINE','Variant changed during observation',409);
  return {resourceId:b.resourceId,manifestHash:b.manifestHash,missionId:b.missionId,commit:b.commit,planHash:b.planHash,rootFingerprint:owned.rootHash,skillHash,gitVisibleDigest:observed.gitVisibleDigest,criteriaHash:digest(observed.criteria),coverage:'exact_skill_bytes_and_git_visible_state_only'};
 }
 // Called only by the local promotion service with content from an exact
 // version in the immutable archive. No arbitrary file or execution API.
 function applyPromotionVariant(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedManifestHash','path','sha256','baselineSha256','content']);
  const {content,...ref}=input;
  if(typeof content!=='string'||Buffer.byteLength(content)>262144||createHash('sha256').update(content,'utf8').digest('hex')!==hashValue(input.sha256))fail('INTEGRITY_FAILED','Archive bytes do not match candidate',422);
  try{return observePromotionVariant(ctx,{...ref,initial:true});}catch(e){if(e.code!=='TREATMENT_MISMATCH')throw e;}
  const baseline=observePromotionVariant(ctx,{...ref,sha256:ref.baselineSha256,initial:true});
  const b=view(row(p,ref.resourceId)),s=source(p,b.resourceId),owned=inspectOwned(b,s);
  if(owned.rootHash!==baseline.rootFingerprint)fail('STALE_BASELINE','Worktree changed before materialization',409);
  // The checked path is inside a dedicated clean worktree. External races
  // remain possible; do not force cleanup or overwrite unexpected contents.
  observePromotionVariant(ctx,{...ref,sha256:ref.baselineSha256,initial:true});
  requireCoreAction(ctx,{operationKind:'candidate.promote',missionId:b.missionId,planVersion:b.planVersion,targetHash:b.manifestHash,targetPaths:[ref.path]});
  writeAtomicSafe(owned.target,ref.path,content,{allowedPrefixes:['.agents/skills/']});
  return observePromotionVariant(ctx,{...ref,initial:true});
 }
 // Only exact archived entity files may differ before the trial. Resume partial
 // preparation only if every file still equals its baseline or candidate hash.
 function promotionBundleState(ctx,input,{allowMixed=false}={}){
  const p=user(ctx);assertShape(input,['resourceId','expectedManifestHash','kind','entityId','files','initial']);
  if(typeof input.initial!=='boolean')fail('INVALID_INPUT','Explicit phase required');
  const files=promotionBundle(input.kind,input.entityId,input.files);
  const b=view(row(p,input.resourceId));if(b.state!=='created'||b.manifestHash!==hashValue(input.expectedManifestHash)||b.baseCommit||b.sourceWasDirty)fail('REVISION_CONFLICT','Clean-baseline dedicated worktree required',409);
  const m=missions.read(ctx,b.missionId);
  if(!m.plan||m.plan.hash!==b.planHash||m.plan.version!==b.planVersion||m.plan.baseline?.commit!==b.commit)fail('REVISION_CONFLICT','Mission baseline changed',409);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);
  const status=()=>owned.run(['status','--porcelain=v1','-z','--untracked-files=all','--ignored']);
  const before=status(),inspection=workspaceInspection(()=>owned.target),binding=inspection.bind(ctx);
  const read=()=>inspection.run(inspection.validate({paths:files.map(f=>f.path)}),{...ctx,binding}).files;
  const observedFiles=read();
  for(const f of files){
   const actual=observedFiles.find(x=>x.path===f.path)?.sha256;
   const committed=owned.run(['cat-file','blob',b.commit+':'+f.path]);
   if(createHash('sha256').update(committed,'utf8').digest('hex')!==f.baselineSha256)fail('STALE_BASELINE','Committed artifact differs from archive: '+f.path,409);
   if(actual!==f.sha256&&!(allowMixed&&actual===f.baselineSha256))fail('TREATMENT_MISMATCH','Exact archived artifact required: '+f.path,422);
  }
  const actualStatus=before.split('\0').filter(Boolean).sort();
  if(input.initial){
   const allowed=files.filter(f=>observedFiles.find(x=>x.path===f.path).sha256!==f.baselineSha256).map(f=>' M '+f.path).sort();
   if(JSON.stringify(actualStatus)!==JSON.stringify(allowed))fail('DIRTY_WORKTREE','Only reviewed artifact replacements allowed before trial',422);
  }else if(actualStatus.some(x=>x.startsWith('?? ')||x.startsWith('!! ')))fail('UNOBSERVED_OUTPUTS','Untracked or ignored outputs are outside the proof',422);
  const observed=observe(ctx,{resourceId:b.resourceId,expectedManifestHash:b.manifestHash});
  if(status()!==before||digest(read())!==digest(observedFiles))fail('STALE_BASELINE','Bundle changed during observation',409);
  return {owned,files,observedFiles,receipt:{resourceId:b.resourceId,manifestHash:b.manifestHash,missionId:b.missionId,commit:b.commit,planHash:b.planHash,rootFingerprint:owned.rootHash,bundleHash:digest(observedFiles.map(f=>({path:f.path,sha256:f.sha256}))),gitVisibleDigest:observed.gitVisibleDigest,criteriaHash:digest(observed.criteria),coverage:'exact_entity_bundle_and_git_visible_state_only'}};
 }
 function observePromotionBundle(ctx,input){return promotionBundleState(ctx,input).receipt}
 function applyPromotionBundle(ctx,input){
  user(ctx);assertShape(input,['resourceId','expectedManifestHash','kind','entityId','files']);
  const files=promotionBundle(input.kind,input.entityId,input.files,{content:true});
  if(files.some(f=>typeof f.content!=='string'||createHash('sha256').update(f.content,'utf8').digest('hex')!==f.sha256)||files.reduce((n,f)=>n+Buffer.byteLength(f.content),0)>262144)fail('INTEGRITY_FAILED','Archive bundle bytes do not match',422);
  const request={...input,files:files.map(({content,...f})=>f),initial:true};
  const b=view(row(user(ctx),input.resourceId));
  requireCoreAction(ctx,{operationKind:'candidate.promote',missionId:b.missionId,planVersion:b.planVersion,targetHash:b.manifestHash,targetPaths:files.map(f=>f.path)});
  for(const f of files){
   const state=promotionBundleState(ctx,request,{allowMixed:true});
   if(state.observedFiles.find(x=>x.path===f.path).sha256===f.sha256)continue;
   writeAtomicSafe(state.owned.target,f.path,f.content,{allowedPrefixes:[f.path]});
  }
  return observePromotionBundle(ctx,request);
 }
 function preMergeCheck(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash','targetBranchCommit'],['resourceId','expectedRevision','expectedManifestHash']);
  assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  const b=view(row(p,input.resourceId));
  if(b.revision!==input.expectedRevision||b.manifestHash!==input.expectedManifestHash||b.state!=='created')fail('REVISION_CONFLICT','Created worktree at exact revision required',409);
  const s=source(p,b.resourceId),owned=inspectOwned(b,s);
  const sourceHead=s.run(['rev-parse','HEAD']).trim(),sourceStatus=s.run(['status','--porcelain=v1','-z','--untracked-files=all']);
  if(input.targetBranchCommit&&!commitHash(input.targetBranchCommit))fail('INVALID_INPUT','Valid Git commit SHA required for targetBranchCommit');
  const baseTarget=input.targetBranchCommit||sourceHead;
  if(!owned.clean||owned.rootHash!==b.worktreeRootHash)return {mergeReady:false,reason:'dirty_worktree',worktreeClean:false,sourceClean:!sourceStatus,conflictFree:null,requiresHumanMergeApproval:true};
  if(sourceStatus)return {mergeReady:false,reason:'dirty_source',worktreeClean:true,sourceClean:false,conflictFree:null,requiresHumanMergeApproval:true};
  let treeOut;
  try{treeOut=s.run(['merge-tree','--write-tree',baseTarget,b.commit]).split(/\r?\n/)[0].trim();}catch{return {mergeReady:false,reason:'merge_conflict_or_unavailable',worktreeClean:true,sourceClean:true,conflictFree:false,requiresHumanMergeApproval:true};}
  const conflictFree=commitHash(treeOut)&&s.run(['cat-file','-t',treeOut]).trim()==='tree';
  const gate={resourceId:b.resourceId,manifestHash:b.manifestHash,worktreeCommit:b.commit,baseTarget,mergedTree:treeOut,worktreeClean:true,sourceClean:true,conflictFree,mergeReady:conflictFree,requiresHumanMergeApproval:true,checkedAt:now()};
  return {...gate,preMergeGateHash:digest(gate)};
 }
 function recoverInterruptedWorktree(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash','decision','reason']);
  assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  if(!['preserve_for_inspection','reconcile_clean'].includes(input.decision))fail('INVALID_INPUT','Decision must be preserve_for_inspection or reconcile_clean');
  if(typeof input.reason!=='string'||!input.reason.trim())fail('INVALID_INPUT','Recovery reason required');
  const old=view(row(p,input.resourceId));
  if(old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash)fail('REVISION_CONFLICT','Worktree manifest changed',409);
  if(isUnityTesting(p,old.resourceId))fail('POLICY_DENIED','Unity test is still running; wait for its observed outcome',409);
  if(old.effectiveState!=='recovery_required'&&old.state!=='recovery_required')fail('INVALID_TRANSITION','Worktree is not in recovery_required state',422);
  if(input.decision==='preserve_for_inspection')return next(old,'recovery_preserved',{recovery:{decision:input.decision,reason:input.reason.trim(),at:now()}});
  if(old.contribution&&!old.contribution.observed)fail('RECOVERY_REQUIRED','Uncertain contribution must be preserved, not reclassified as complete',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s);
  if(!owned.clean)fail('DIRTY_WORKTREE','Cannot reconcile_clean with uncommitted worktree files; preserve_for_inspection required',422);
  return next(old,'created',{worktreeRootHash:owned.rootHash,recovery:{decision:input.decision,reason:input.reason.trim(),at:now()}});
 }
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) ORDER BY a.resource_id LIMIT 100').all(p).map(view)}}
 return {previewExpeditionPublication,publishExpeditionReview,inspectExpeditionRoslyn,expeditionGuardian,isUnityTesting,expeditionReadFile,observeExpeditionCandidate,unityPreview,unityEvidence,expeditionUnity,expeditionArtifact,expeditionFile,expeditionFinal,expeditionDependencyBase,expeditionDependencyRoot,create,applyExpeditionContribution,createIntegration,createExpeditionIntegration,publishIntegrationReview,preMergeCheck,recoverInterruptedWorktree,remove,observe,observeExperimentCondition,observePromotionVariant,applyPromotionVariant,observePromotionBundle,applyPromotionBundle,testUnity,list,read:(ctx,id)=>view(row(user(ctx),id)),hasUnsettled:()=>!!db.prepare("SELECT 1 FROM managed_worktree_revisions a WHERE a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.state') IN ('creating','removing','testing','integrating','publishing','writing_contribution','recovery_required') LIMIT 1").get()};
}
