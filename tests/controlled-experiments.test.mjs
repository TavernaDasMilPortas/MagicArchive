import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {openStore} from '../apps/local-service/store.mjs';
import {openManagedWorktrees} from '../apps/local-service/services/managed-worktrees.mjs';
import {openControlledExperiments} from '../apps/local-service/services/controlled-experiments.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
test('AC05/AC13: real separate Git baselines, declared skill treatment, fixed criteria and inconclusive product/host evidence',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-controlled-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 let st=openStore(join(data,'db'));
 try{
 git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');
 const skillPath='.agents/skills/example/SKILL.md';mkdirSync(join(root,'.agents/skills/example'),{recursive:true});writeFileSync(join(root,skillPath),'skill');writeFileSync(join(root,'result.txt'),'old');git('add','.');git('commit','-m','base');
 const commit=git('rev-parse','HEAD'),plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit},tasks:[{id:'t',criteria:[{id:'c',type:'technical',check:{kind:'file_sha256',path:'result.txt',sha256:sha('new')}}]}]};
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent',principalId:'agent:p'};
 const missions={read:()=>({plan,state:'planned'})},entityHistory={read:()=>({kind:'skill',state:'registered_review_only',entityId:'example',version:1,snapshotHash:'b'.repeat(64),files:[{path:skillPath,sha256:sha('skill')} ]})};
 const config={missions,worktrees:openManagedWorktrees(st.db,data,{rootFor:()=>root,missions}),entityHistory};
 let svc=openControlledExperiments(st.db,config);
 const input={experimentId:'e',missionId:'m',planVersion:1,planHash:plan.hash,kind:'skill',skill:{entityId:'example',version:1,snapshotHash:'b'.repeat(64)},objective:'Fix result',protocol:'Same request, fresh session',permissionProfile:'Same local permissions',hostVersion:'declared fixture'};
 assert.throws(()=>svc.prepare(agent,input),{code:'POLICY_DENIED'});
 let e=svc.prepare(user,input);const act=(action,arm,extra={})=>{e=svc.action(user,{experimentId:e.experimentId,expectedRevision:e.revision,action,...(arm?{arm}:{}),...extra});return e};
 act('materialize','control');act('materialize','treatment');
 const [c,t]=e.arms.map(a=>join(data,a.worktree.targetRel));
 assert.throws(()=>act('start','control'),{code:'TREATMENT_MISMATCH'});
 rmSync(join(c,skillPath));act('start','control');
 assert.throws(()=>act('start','treatment'),{code:'INVALID_TRANSITION'});
 act('record','control',{sessionId:null,confirmProtocol:true});
 act('start','treatment');writeFileSync(join(t,'result.txt'),'new');act('record','treatment',{sessionId:null,confirmProtocol:true});
 act('compare');assert.equal(e.report.status,'descriptive_inconclusive');assert.equal(e.report.metrics[0].matched,0);assert.equal(e.report.metrics[1].matched,1);assert.equal(e.report.ranking,null);assert.equal(e.report.promotionAuthorized,false);
 assert.throws(()=>svc.read({...user,projectId:'q'},'e'),{code:'NOT_FOUND'});
 const hash=e.experimentHash;st.close();st=openStore(join(data,'db'));svc=openControlledExperiments(st.db,{...config,worktrees:openManagedWorktrees(st.db,data,{rootFor:()=>root,missions})});assert.equal(svc.read(user,'e').experimentHash,hash);
 const product=svc.prepare(user,{...input,experimentId:'product',kind:'product',skill:null});assert.equal(product.kind,'product');assert.equal(product.promotionAuthorized,false);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
