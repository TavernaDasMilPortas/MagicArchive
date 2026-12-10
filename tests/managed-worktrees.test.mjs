import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {openStore} from '../apps/local-service/store.mjs';
import {openManagedWorktrees} from '../apps/local-service/services/managed-worktrees.mjs';
import {openChamber} from '../apps/local-service/services/chamber.mjs';
import {createHash} from 'node:crypto';
test('O05: real owned detached worktree, dirty source preserved, no forced cleanup, restart manifest',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-wt-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 let st=openStore(join(data,'db'));
 try{
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');
  writeFileSync(join(root,'tracked.txt'),'baseline\n');writeFileSync(join(root,'.gitignore'),'ignored.txt\n');git('add','.');git('commit','-m','baseline');
  const commit=git('rev-parse','HEAD'),plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit}};
  const user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={...user,kind:'project_agent',principalId:'agent:p'};
  const config={rootFor:()=>root,missions:{read:()=>({plan,state:'planned'})}};
  let svc=openManagedWorktrees(st.db,data,config);
  const req={resourceId:'work-one',missionId:'m',planVersion:1,planHash:plan.hash,allowDirtySource:false};
  assert.throws(()=>svc.create(agent,req),{code:'POLICY_DENIED'});
  writeFileSync(join(root,'tracked.txt'),'human edit\n');writeFileSync(join(root,'untracked.txt'),'human untracked');
  assert.throws(()=>svc.create(user,req),{code:'DIRTY_SOURCE'});
  const input={...req,allowDirtySource:true},created=svc.create(user,input);
  assert.equal(created.state,'created',JSON.stringify(created));assert.equal(created.sourceWasDirty,true);assert.equal(created.policyReceipt.authority,'local-user');assert.equal(created.policyReceipt.targetHash,plan.hash);assert.equal(created.executionAuthorized,false);
  const target=join(data,created.targetRel);assert.equal(readFileSync(join(target,'tracked.txt'),'utf8'),'baseline\n');assert.equal(readFileSync(join(root,'tracked.txt'),'utf8'),'human edit\n');assert.equal(readFileSync(join(root,'untracked.txt'),'utf8'),'human untracked');
  assert.equal(svc.create(user,input).manifestHash,created.manifestHash);assert.throws(()=>svc.create(user,{...input,missionId:'other'}),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>svc.read({...user,projectId:'q'},created.resourceId),{code:'NOT_FOUND'});
  st.close();st=openStore(join(data,'db'));svc=openManagedWorktrees(st.db,data,config);assert.equal(svc.read(user,created.resourceId).manifestHash,created.manifestHash);
  const remove={resourceId:created.resourceId,expectedRevision:created.revision,expectedManifestHash:created.manifestHash};
  writeFileSync(join(target,'ignored.txt'),'human ignored');assert.throws(()=>svc.remove(user,remove),{code:'DIRTY_WORKTREE'});assert(existsSync(join(target,'ignored.txt')));
  rmSync(join(target,'ignored.txt'));writeFileSync(join(target,'tracked.txt'),'human worktree change');assert.throws(()=>svc.remove(user,remove),{code:'DIRTY_WORKTREE'});assert.equal(readFileSync(join(target,'tracked.txt'),'utf8'),'human worktree change');
  writeFileSync(join(target,'tracked.txt'),'baseline\n');const removed=svc.remove(user,remove);assert.equal(removed.state,'removed',JSON.stringify(removed));assert(!existsSync(target));assert.deepEqual(svc.remove(user,remove),removed);
  assert.equal(git('rev-parse','HEAD'),commit);assert.equal(readFileSync(join(root,'tracked.txt'),'utf8'),'human edit\n');
  git('config','filter.fixture.smudge','unknown-filter');assert.throws(()=>svc.create(user,{...input,resourceId:'work-two'}),{code:'CAPABILITY_UNAVAILABLE'});git('config','--unset','filter.fixture.smudge');
  const broken=openManagedWorktrees(st.db,data,{...config,runner:(command,args,opts)=>args.includes('add')&&args.includes('worktree')?{status:1,stdout:Buffer.alloc(0)}:spawnSync(command,args,opts)});
  const uncertain=broken.create(user,{...input,resourceId:'uncertain'});assert.equal(uncertain.effectiveState,'recovery_required');assert.equal(broken.hasUnsettled(),true);assert.equal(broken.create(user,{...input,resourceId:'uncertain'}).manifestHash,uncertain.manifestHash);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('O06/O07: compare two real separate worktrees with fixed contract and all failures retained',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-chamber-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 const st=openStore(join(data,'db'));
 try{
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');writeFileSync(join(root,'tracked.txt'),'baseline');git('add','.');git('commit','-m','baseline');
  const commit=git('rev-parse','HEAD'),sha=createHash('sha256').update('better').digest('hex');
  const plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit},tasks:[{id:'t',criteria:[{id:'c',type:'technical',check:{kind:'file_sha256',path:'tracked.txt',sha256:sha}}]}]};
  const missions={read:()=>({plan,state:'planned'})},user={kind:'local_user',principalId:'local-user',projectId:'p'},worktrees=openManagedWorktrees(st.db,data,{rootFor:()=>root,missions}),chamber=openChamber(st.db,{missions,worktrees});
  const input={chamberId:'trial',missionId:'m',planVersion:1,planHash:plan.hash,allowDirtySource:false,alternatives:[{id:'a',approach:'First'},{id:'b',approach:'Second'}]};
  let c=chamber.prepare(user,input);assert.equal(chamber.prepare(user,input).chamberHash,c.chamberHash);
  const act=(action,alternativeId)=>{c=chamber.action(user,{chamberId:c.chamberId,expectedRevision:c.revision,action,...(alternativeId?{alternativeId}:{})});return c};
  act('materialize','a');act('materialize','b');assert.equal(c.state,'ready');
  const a=worktrees.read(user,c.alternatives[0].resourceId),b=worktrees.read(user,c.alternatives[1].resourceId);assert.notEqual(a.targetRel,b.targetRel);
  writeFileSync(join(data,a.targetRel,'tracked.txt'),'better');assert.equal(readFileSync(join(data,b.targetRel,'tracked.txt'),'utf8'),'baseline');assert.equal(readFileSync(join(root,'tracked.txt'),'utf8'),'baseline');
  act('observe','a');act('observe','b');assert.equal(c.state,'observed');assert.equal(c.alternatives[0].report.criteria[0].status,'matched');assert.equal(c.alternatives[1].report.criteria[0].status,'mismatch');
  const changed=c.revision;writeFileSync(join(data,b.targetRel,'tracked.txt'),'changed');
  assert.throws(()=>act('compare'),{code:'STALE_BASELINE'});assert.equal(chamber.read(user,'trial').revision,changed);
  writeFileSync(join(data,b.targetRel,'tracked.txt'),'baseline');act('compare');
  assert.equal(c.state,'compared');assert.deepEqual(c.comparison.eligibleForTechnicalReview,['a']);assert.equal(c.comparison.results[1].failed,1);assert.equal(c.mergeAuthorized,false);
  assert.throws(()=>chamber.read({...user,projectId:'q'},'trial'),{code:'NOT_FOUND'});
  let cancelled=chamber.prepare(user,{...input,chamberId:'cancel'});cancelled=chamber.action(user,{chamberId:'cancel',expectedRevision:1,action:'materialize',alternativeId:'a'});
  cancelled=chamber.action(user,{chamberId:'cancel',expectedRevision:cancelled.revision,action:'cancel'});assert.equal(cancelled.state,'cancelled');assert.equal(worktrees.read(user,cancelled.alternatives[0].resourceId).state,'created');
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('P05/O05: local trusted test intent fences removal, preserves reports and rejects changed baseline',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-wt-tests-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 const st=openStore(join(data,'db'));
 try{
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');writeFileSync(join(root,'tracked.txt'),'baseline');git('add','.');git('commit','-m','baseline');
  const commit=git('rev-parse','HEAD'),plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit}};
  const user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={...user,kind:'project_agent',principalId:'agent:p'};
  let allow=false,release,entered,mutate=false,calls=0;
  const ready=new Promise(r=>{entered=r});
  const worktrees=openManagedWorktrees(st.db,data,{rootFor:()=>root,missions:{read:()=>({plan,state:'planned'})},allowUnityTests:()=>allow,unityTests:async({root:target,reportPath,mode})=>{
   calls++;assert.notEqual(target,root);assert.equal(mode,'EditMode');
   writeFileSync(reportPath,'fixture report');
   if(mutate){writeFileSync(join(target,'tracked.txt'),'changed');return {status:'passed',uncertain:false,report:{sha256:'a'.repeat(64)}}}
   entered();await new Promise(r=>{release=r});
   return {status:'passed',uncertain:false,report:{sha256:'a'.repeat(64)}};
  }});
  const create=id=>worktrees.create(user,{resourceId:id,missionId:'m',planVersion:1,planHash:plan.hash,allowDirtySource:false});
  const input=x=>({resourceId:x.resourceId,expectedRevision:x.revision,expectedManifestHash:x.manifestHash,mode:'EditMode',timeoutSeconds:30,confirmTrustedCommittedCode:true});
  const w=create('test-one'),req=input(w);
  await assert.rejects(()=>worktrees.testUnity(user,req),{code:'POLICY_DENIED'});
  allow=true;await assert.rejects(()=>worktrees.testUnity(agent,req),{code:'POLICY_DENIED'});
  const pending=worktrees.testUnity(user,req);await ready;
  const current=worktrees.read(user,w.resourceId);assert.equal(current.state,'testing');assert.equal(worktrees.hasUnsettled(),true);
  assert.throws(()=>worktrees.remove(user,{resourceId:w.resourceId,expectedRevision:current.revision,expectedManifestHash:current.manifestHash}),{code:'RECOVERY_REQUIRED'});
  assert.equal((await worktrees.testUnity(user,req)).state,'testing');assert.equal(calls,1);
  release();const done=await pending;assert.equal(done.state,'created');assert.equal(done.testResult.status,'passed');assert.equal(done.testResult.missionAcceptance,false);
  assert.equal((await worktrees.testUnity(user,req)).manifestHash,done.manifestHash);assert(existsSync(join(data,done.testReportRel)));
  mutate=true;const other=create('test-two'),bad=await worktrees.testUnity(user,input(other));
  assert.equal(bad.state,'recovery_required');assert.equal(bad.testResult.status,'infrastructure_error');assert.equal(bad.testResult.reportedStatus,'passed');
  assert.equal(readFileSync(join(root,'tracked.txt'),'utf8'),'baseline');assert.equal(readFileSync(join(data,other.targetRel,'tracked.txt'),'utf8'),'changed');
  assert.equal(calls,2);assert.equal(worktrees.hasUnsettled(),true);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('V5 promotion variant verifies committed baseline and exact skill bytes in separate real worktrees',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-promotion-wt-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 const st=openStore(join(data,'db'));
 try{
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');
  const path='.agents/skills/mage/SKILL.md';mkdirSync(join(root,'.agents/skills/mage'),{recursive:true});writeFileSync(join(root,path),'old\n');git('add','.');git('commit','-m','baseline');
  const plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit:git('rev-parse','HEAD')},tasks:[]},ctx={kind:'local_user',principalId:'local-user',projectId:'p'};
  const svc=openManagedWorktrees(st.db,data,{rootFor:()=>root,missions:{read:()=>({plan,state:'planned'})}});
  const create=resourceId=>svc.create(ctx,{resourceId,missionId:'m',planVersion:1,planHash:plan.hash,allowDirtySource:false});
  const b=create('base'),c=create('candidate');assert.equal(b.state,'created');assert.equal(c.state,'created');
  const h=x=>createHash('sha256').update(x).digest('hex'),base=h('old\n'),next=h('new\n');
  const args=(w,sha256)=>({resourceId:w.resourceId,expectedManifestHash:w.manifestHash,path,sha256,baselineSha256:base,initial:true});
  assert.equal(svc.observePromotionVariant(ctx,args(b,base)).skillHash,base);
  assert.throws(()=>svc.observePromotionVariant(ctx,args(c,next)),{code:'TREATMENT_MISMATCH'});
  const {initial,...ref}=args(c,next);
  assert.throws(()=>svc.applyPromotionVariant(ctx,{...ref,content:'wrong'}),{code:'INTEGRITY_FAILED'});
  const seen=svc.applyPromotionVariant(ctx,{...ref,content:'new\n'});
  assert.deepEqual(svc.applyPromotionVariant(ctx,{...ref,content:'new\n'}),seen);assert.equal(seen.skillHash,next);
  assert.notEqual(seen.rootFingerprint,svc.observePromotionVariant(ctx,args(b,base)).rootFingerprint);
  writeFileSync(join(data,c.targetRel,'extra.txt'),'unauthorized');
  assert.throws(()=>svc.observePromotionVariant(ctx,args(c,next)),{code:'DIRTY_WORKTREE'});
  assert.equal(readFileSync(join(root,path),'utf8'),'old\n');
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('CLOSE-05: integration rejects contribution paths outside mission before creating a worktree',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-wt-scope-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 const st=openStore(join(data,'db'));
 try{
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');
  writeFileSync(join(root,'base.txt'),'baseline');git('add','.');git('commit','-m','baseline');
  const base=git('rev-parse','HEAD');const contributions=[];
  for(const [i,path] of ['a.txt','b.txt','outside.txt'].entries()){
   git('checkout','--detach',base);writeFileSync(join(root,path),'change');git('add',path);git('commit','-m',path);contributions.push({taskId:'t'+i,commit:git('rev-parse','HEAD')});
  }
  git('checkout','--detach',base);
  const plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit:base},tasks:[{id:'t0',dependsOn:[]},{id:'t1',dependsOn:['t0']},{id:'t2',dependsOn:['t1']}]};
  const user={kind:'local_user',principalId:'local-user',projectId:'p'};
  const svc=openManagedWorktrees(st.db,data,{rootFor:()=>root,missions:{read:()=>({plan,state:'planned',scope:{included:['a.txt','b.txt'],excluded:[]}})}});
  const req={resourceId:'outside',missionId:'m',planVersion:1,planHash:plan.hash,confirmTrustedCommits:true,contributions};
  assert.throws(()=>svc.createIntegration(user,req),{code:'SCOPE_DENIED'});
  assert.throws(()=>svc.read(user,'outside'),{code:'NOT_FOUND'});
  assert.equal(git('rev-parse','HEAD'),base);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
