import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {openStore} from '../apps/local-service/store.mjs';
import {openManagedWorktrees} from '../apps/local-service/services/managed-worktrees.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
test('O09: real merge of three dependent contributions, fixed criteria and CAS local review branch; source intact',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-integration-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 let st=openStore(join(data,'db'));
 try{
 git('init','-b','main');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');
 for(const id of ['a','b','c'])writeFileSync(join(root,id+'.txt'),'baseline');
 git('add','.');git('commit','-m','baseline');const base=git('rev-parse','HEAD');
 const contributions=['a','b','c'].map(taskId=>{git('switch','--detach',base);writeFileSync(join(root,taskId+'.txt'),'new-'+taskId);git('add','.');git('commit','-m',taskId);return {taskId,commit:git('rev-parse','HEAD')}});
 git('switch','main');
 const plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit:base},tasks:['a','b','c'].map((id,i)=>({id,dependsOn:i?['a','b'][i-1].split(','):[],criteria:[{id:'fixed-'+id,type:'technical',check:{kind:'file_sha256',path:id+'.txt',sha256:sha('new-'+id)}}]}))};
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent',principalId:'agent:p'},missions={read:()=>({plan,state:'planned',scope:{included:['a.txt','b.txt','c.txt'],excluded:[]}})};
 const config={rootFor:()=>root,missions};let svc=openManagedWorktrees(st.db,data,config);
 const req={resourceId:'integration',missionId:'mission',planVersion:1,planHash:plan.hash,contributions,confirmTrustedCommits:true};
 assert.throws(()=>svc.createIntegration(agent,req),{code:'POLICY_DENIED'});
 assert.throws(()=>svc.createIntegration(user,{...req,contributions:[contributions[1],contributions[0],contributions[2]]}),{code:'INVALID_DAG'});
 const w=svc.createIntegration(user,req);assert.equal(w.state,'created',JSON.stringify(w));assert.notEqual(w.commit,base);assert.equal(w.baseCommit,base);assert.equal(svc.createIntegration(user,req).manifestHash,w.manifestHash);
 const target=join(data,w.targetRel);for(const id of ['a','b','c']){assert.equal(readFileSync(join(target,id+'.txt'),'utf8'),'new-'+id);assert.equal(readFileSync(join(root,id+'.txt'),'utf8'),'baseline')}
 const observed=svc.observe(user,{resourceId:w.resourceId,expectedManifestHash:w.manifestHash});assert(observed.criteria.every(c=>c.status==='matched'));assert.equal(observed.acceptanceAuthorized,false);
 const publish={resourceId:w.resourceId,expectedRevision:w.revision,expectedManifestHash:w.manifestHash,expectedObservationHash:observed.observationHash,confirmCreateLocalReviewBranch:true};
 assert.throws(()=>svc.publishIntegrationReview(agent,publish),{code:'POLICY_DENIED'});
 writeFileSync(join(target,'a.txt'),'human');assert.throws(()=>svc.publishIntegrationReview(user,publish),{code:'STALE_BASELINE'});writeFileSync(join(target,'a.txt'),'new-a');
 const done=svc.publishIntegrationReview(user,publish);assert.equal(done.state,'created',JSON.stringify(done));assert.equal(done.mergeIntoSourceAuthorized,false);assert.equal(git('rev-parse',done.publishedReviewRef),w.commit);assert.equal(git('rev-parse','HEAD'),base);assert.equal(git('symbolic-ref','--short','HEAD'),'main');
 assert.equal(svc.publishIntegrationReview(user,publish).manifestHash,done.manifestHash);
 st.close();st=openStore(join(data,'db'));svc=openManagedWorktrees(st.db,data,config);assert.equal(svc.read(user,'integration').manifestHash,done.manifestHash);
 // Conflicting independent contributions are not silently resolved.
 git('switch','--detach',base);writeFileSync(join(root,'a.txt'),'conflict');git('add','.');git('commit','-m','conflicting');const conflict=git('rev-parse','HEAD');git('switch','main');
 const failed=svc.createIntegration(user,{...req,resourceId:'conflict',contributions:[contributions[0],{taskId:'b',commit:conflict},contributions[2]]});
 assert.equal(failed.state,'recovery_required');assert.equal(svc.hasUnsettled(),true);assert.equal(git('rev-parse','HEAD'),base);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
