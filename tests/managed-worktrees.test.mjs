import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {openStore} from '../apps/local-service/store.mjs';
import {openManagedWorktrees} from '../apps/local-service/services/managed-worktrees.mjs';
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
  assert.equal(created.state,'created',JSON.stringify(created));assert.equal(created.sourceWasDirty,true);assert.equal(created.executionAuthorized,false);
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
