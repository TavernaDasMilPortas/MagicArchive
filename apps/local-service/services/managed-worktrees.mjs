import {spawnSync} from 'node:child_process';
import {existsSync,lstatSync,realpathSync} from 'node:fs';
import {dirname,join,resolve,relative,isAbsolute,sep} from 'node:path';
import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {ensureSafeDirectory,resolveSafeProjectPath,normalizeSafeRelPath} from '../../../packages/project-kit/safe-path.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {workspaceInspection} from './workspace-inspection.mjs';
import {runUnityTests} from '../../../packages/portal-unity/test-runner.mjs';
const canonical=p=>realpathSync.native(p);
const same=(a,b)=>relative(a,b)==='';
const inside=(a,b)=>{const r=relative(a,b);return r===''||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
const fingerprint=p=>{const s=lstatSync(p,{bigint:true});return digest({path:p,dev:String(s.dev),ino:String(s.ino)})};
const commitHash=v=>typeof v==='string'&&/^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(v);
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
export function openManagedWorktrees(db,data,{rootFor,missions,runner=spawnSync,unityTests=runUnityTests,allowUnityTests=()=>false,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Worktree effects require local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function row(p,id){return db.prepare('SELECT * FROM managed_worktree_revisions WHERE project_id=? AND resource_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id))}
 function decode(r){if(!r)fail('NOT_FOUND','Worktree resource not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.resourceId!==r.resource_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Worktree manifest changed',422);return b}
 function view(r){const b=decode(r);return {...b,manifestHash:r.body_hash,effectiveState:['creating','removing','testing'].includes(b.state)?'recovery_required':b.state,executionAuthorized:false,limitations:['Git worktree isolation is cooperative, not OS sandboxing. No candidate code executed.','No automatic recovery deletion, no force, no stash/reset; external changes and races are not prevented.']}}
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
 function create(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','missionId','planVersion','planHash','allowDirtySource']);
  const id=identifier(input.resourceId),mid=identifier(input.missionId),planHash=hashValue(input.planHash);
  if(!Number.isSafeInteger(input.planVersion)||input.planVersion<1||typeof input.allowDirtySource!=='boolean')fail('INVALID_INPUT','Explicit plan and dirty-source policy required');
  const requestHash=digest(input),prior=row(p,id);
  if(prior){const old=view(prior);if(old.requestHash===requestHash)return old;fail('IDEMPOTENCY_CONFLICT','Resource ID already used',409)}
  const m=missions.read(ctx,mid),plan=m.plan;
  if(!plan||plan.version!==input.planVersion||plan.hash!==planHash||plan.baseline?.status!=='observed'||!commitHash(plan.baseline.commit)||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Current observed mission baseline required',409);
  const s=source(p,id),commit=plan.baseline.commit,head=s.run(['rev-parse','HEAD']).trim();
  if(head!==commit)fail('STALE_BASELINE','Source HEAD differs from mission plan',409);
  const status=s.run(['status','--porcelain=v1','-z','--untracked-files=all']);
  if(status&&!input.allowDirtySource)fail('DIRTY_SOURCE','Explicit committed-only baseline required when source is dirty',422);
  inspectTree(s.run,commit);
  ensureSafeDirectory(s.dataRoot,s.loc.parent);
  const target=resolveSafeProjectPath(s.dataRoot,s.loc.targetRel).fullPath;
  if(existsSync(target)||worktreeEntries(s.run).some(x=>x.path&&same(resolve(x.path),target)))fail('RECOVERY_REQUIRED','Managed target already exists; no overwrite',409);
  const pending=tx(()=>{ensureProjectScope(db,p);if(row(p,id))fail('REVISION_CONFLICT','Resource already exists',409);
   const count=db.prepare('SELECT COUNT(DISTINCT resource_id) AS n FROM managed_worktree_revisions WHERE project_id=?').get(p).n;
   if(count>=100)fail('CAPACITY_EXCEEDED','Worktree history limit reached',409);
   return insert({projectId:p,resourceId:id,missionId:mid,planVersion:plan.version,planHash,commit,rootHash:s.rootHash,commonHash:s.commonHash,targetRel:s.loc.targetRel,sourceWasDirty:!!status,baselineCoverage:'committed_tree_only',requestHash,revision:1,state:'creating',createdAt:now(),updatedAt:now(),previousHash:null});
  });
  try{
   s.run(['worktree','add','--detach','--',target,commit]);
   const owned=inspectOwned(pending,s);
   if(!owned.clean||s.run(['rev-parse','HEAD']).trim()!==head||s.run(['status','--porcelain=v1','-z','--untracked-files=all'])!==status)fail('RECOVERY_REQUIRED','Source or new worktree changed during creation',409);
   return next(pending,'created',{worktreeRootHash:owned.rootHash});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'WORKTREE_CREATION_UNCERTAIN'});}
 }
 function remove(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash']);assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  const old=view(row(p,input.resourceId)),removeHash=digest(input);
  if(old.state==='removed'&&old.removeHash===removeHash)return old;
  if(old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash)fail('REVISION_CONFLICT','Worktree manifest changed',409);
  if(old.state!=='created')fail('RECOVERY_REQUIRED','Worktree is not safely removable',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s);
  if(!owned.clean||owned.rootHash!==old.worktreeRootHash)fail('DIRTY_WORKTREE','Worktree contains changes or ownership differs; preserve all files',422);
  const pending=next(old,'removing',{removeHash});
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
  if(!plan||plan.version!==b.planVersion||plan.hash!==b.planHash||plan.baseline?.commit!==b.commit)fail('REVISION_CONFLICT','Mission contract changed',409);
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
 async function testUnity(ctx,input){
  const p=user(ctx);assertShape(input,['resourceId','expectedRevision','expectedManifestHash','mode','timeoutSeconds','confirmTrustedCommittedCode']);
  assertRevision(input.expectedRevision);hashValue(input.expectedManifestHash);
  if(input.confirmTrustedCommittedCode!==true||!allowUnityTests(p))fail('POLICY_DENIED','Explicit local config and trusted committed code confirmation required',403);
  if(!['EditMode','PlayMode'].includes(input.mode)||!Number.isInteger(input.timeoutSeconds)||input.timeoutSeconds<30||input.timeoutSeconds>900)fail('INVALID_INPUT','Explicit mode and bounded timeout required');
  const old=view(row(p,input.resourceId)),requestHash=digest(input);
  if(old.testRequestHash===requestHash)return old;
  if(old.revision!==input.expectedRevision||old.manifestHash!==input.expectedManifestHash||old.state!=='created'||old.testRequestHash)fail('REVISION_CONFLICT','Fresh dedicated worktree required',409);
  const m=missions.read(ctx,old.missionId);
  if(!m.plan||m.plan.hash!==old.planHash||m.plan.version!==old.planVersion||m.plan.baseline?.commit!==old.commit||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Mission plan changed',409);
  const s=source(p,old.resourceId),owned=inspectOwned(old,s);
  if(!owned.clean||owned.rootHash!==old.worktreeRootHash)fail('DIRTY_WORKTREE','Tests require clean owned committed-only worktree',422);
  const rel='artifacts/unity-tests/'+digest({p,resourceId:old.resourceId,requestHash});
  const outputRel=rel+'/results.xml';
  const pending=next(old,'testing',{testRequestHash:requestHash,testMode:input.mode,testReportRel:outputRel});
  try{
   ensureSafeDirectory(s.dataRoot,'artifacts/unity-tests');
   const folder=resolveSafeProjectPath(s.dataRoot,rel).fullPath;
   if(existsSync(folder))fail('RECOVERY_REQUIRED','Test report directory already exists',409);
   ensureSafeDirectory(s.dataRoot,rel);
   const target=inspectOwned(pending,s);
   if(!target.clean||target.rootHash!==old.worktreeRootHash)fail('DIRTY_WORKTREE','Worktree changed before execution',422);
   const reportPath=resolveSafeProjectPath(s.dataRoot,outputRel).fullPath;
   const result=await unityTests({root:target.target,reportPath,mode:input.mode,timeoutSeconds:input.timeoutSeconds});
   const final=inspectOwned(pending,s);
   const plan=missions.read(ctx,old.missionId).plan;
   const stale=!plan||plan.hash!==old.planHash||plan.version!==old.planVersion||final.rootHash!==old.worktreeRootHash||final.run(['status','--porcelain=v1','-z','--untracked-files=all']).length!==0;
   // An import or concurrent edit of tracked/nonignored content invalidates the committed-only evidence.
   const evidence=stale?{...result,reportedStatus:result.status,status:'infrastructure_error',reason:'committed_baseline_changed'}:result;
   return next(pending,result.uncertain||stale?'recovery_required':'created',{testResult:{...evidence,baselineCommit:old.commit,planHash:old.planHash,stale,missionAcceptance:false,authority:'local_user_authorized_cli_observation',limitations:['Trusted committed project code only, not OS sandbox. Original project not opened. Generated files preserved.','No automatic merge, rerun or criterion acceptance. Child process tree isolation not established.']},testFinishedAt:now()});
  }catch(e){return next(pending,'recovery_required',{failure:e.code??'UNITY_TEST_EXECUTION_UNCERTAIN'})}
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
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) ORDER BY a.resource_id LIMIT 100').all(p).map(view)}}
 return {create,remove,observe,observeExperimentCondition,testUnity,list,read:(ctx,id)=>view(row(user(ctx),id)),hasUnsettled:()=>!!db.prepare("SELECT 1 FROM managed_worktree_revisions a WHERE a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(a.body,'$.state') IN ('creating','removing','testing','recovery_required') LIMIT 1").get()};
}
