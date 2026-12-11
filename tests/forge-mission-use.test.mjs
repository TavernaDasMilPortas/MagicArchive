import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {openStore} from '../apps/local-service/store.mjs';
import {openToolForge} from '../apps/local-service/services/tool-forge.mjs';
import {openForgeTrials} from '../apps/local-service/services/forge-trials.mjs';
import {openForgeMissionUse} from '../apps/local-service/services/forge-mission-use.mjs';
import {requireForgeExecutionIdle} from '../apps/local-service/services/forge-execution-fence.mjs';
import {digest} from '../packages/domain/commands.mjs';
test('P11: exact trial, one-use independent approval, two mission receipts and quarantine',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-forge-use-')),st=openStore(join(dir,'db'));
 try{
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent',principalId:'agent:p'};
 const schema={type:'object',properties:{n:{type:'integer'}},required:['n'],additionalProperties:false},file=(path,content)=>({path,content,sha256:createHash('sha256').update(content).digest('hex')});
 const forge=openToolForge(st.db),t=forge.stage(agent,{expectedVersion:0,manifest:{toolId:'pure',title:'Pure',purpose:'Add one',runtime:'node',entrypoint:'run.mjs',origin:'fixture',license:'MIT',dependencies:[],permissions:{readPaths:[],writePaths:[],network:false},risk:'R0',timeoutMs:1000,maxMemoryMiB:64,inputSchema:schema,outputSchema:schema,tests:['test.mjs']},files:[file('run.mjs','export const run=x=>({n:x.n+1});'),file('test.mjs','// fixture')]});
 const plan={version:1,hash:'a'.repeat(64),baseline:{status:'observed',commit:'b'.repeat(40)}},missions={read:()=>({plan,state:'planned'})};
 let calls=0;
 const sandboxFor=()=>({execute:async(_pkg,x,opts)=>{calls++;if(opts)assert.equal(opts.expectedEnvironmentHash,'env');return {status:'observed',isolationVerified:true,evidence:{environmentHash:'env'},output:{n:x.n+1}}}}),configFor=()=>({enabled:true});
 const trials=openForgeTrials(st.db,{forge,configFor,sandboxFor}),s=trials.prepare(user,{suiteId:'s',expectedVersion:0,toolId:'pure',toolVersion:1,expectedPackageHash:t.packageHash,cases:[{id:'d',split:'development',critical:false,input:{n:1},expected:{n:2}},{id:'h',split:'heldout',critical:true,input:{n:2},expected:{n:3}}]});
 const trial=await trials.run(user,{trialId:'t',suiteId:'s',suiteVersion:1,expectedSuiteHash:s.suiteHash,confirmLocalSandbox:true});assert.equal(trial.allCasesPassed,true);
 const svc=openForgeMissionUse(st.db,{forge,trials,missions,configFor,sandboxFor});
 const propose=(id,mid)=>svc.propose(agent,{useId:id,missionId:mid,planVersion:1,planHash:plan.hash,toolId:'pure',toolVersion:1,packageHash:t.packageHash,input:{n:9},purpose:'Use tool'});
 const review=x=>({useId:x.useId,expectedRevision:x.revision,expectedUseHash:x.useHash,trialId:trial.trialId,trialHash:trial.trialHash,confirmSourceLicenseAndInput:true,reason:'Reviewed source'});
 const execute=x=>({useId:x.useId,expectedRevision:x.revision,expectedUseHash:x.useHash});
 const one=propose('one','m1');
 assert.throws(()=>svc.review(agent,review(one)),{code:'POLICY_DENIED'});
 await assert.rejects(()=>svc.execute(user,execute(one)),{code:'REVISION_CONFLICT'});
 const a=svc.review(user,review(one));await assert.rejects(()=>svc.execute(agent,execute(a)),{code:'POLICY_DENIED'});
 // An unresolved promotion probe in another project fences direct service calls.
 const probe={projectId:'q',attemptId:'probe',state:'recovery_required'};
 st.db.prepare('INSERT INTO arsenal_promotion_attempts VALUES(?,?,?,?,?)').run('q','probe',probe.state,JSON.stringify(probe),digest(probe));
 assert.throws(()=>requireForgeExecutionIdle(st.db),{code:'RECOVERY_REQUIRED'});
 await assert.rejects(()=>svc.execute(user,execute(a)),{code:'RECOVERY_REQUIRED'});
 await assert.rejects(()=>trials.run(user,{trialId:'blocked',suiteId:'s',suiteVersion:1,expectedSuiteHash:s.suiteHash,confirmLocalSandbox:true}),{code:'RECOVERY_REQUIRED'});
 assert.equal(calls,2);assert.equal(svc.read(user,'one').state,'approved_once');
 st.db.prepare('DELETE FROM arsenal_promotion_attempts WHERE project_id=? AND attempt_id=?').run('q','probe');
 const first=await svc.execute(user,execute(a));assert.equal(first.state,'completed');assert.equal(first.result.output.n,10);
 assert.equal((await svc.execute(user,execute(a))).useHash,first.useHash);
 const second=await svc.execute(user,execute(svc.review(user,review(propose('two','m2')))));assert.equal(second.state,'completed');
 assert.equal(svc.reuse(agent,'pure',1,t.packageHash).distinctMissions,2);assert.equal(calls,4);
 const three=svc.review(user,review(propose('three','m3')));
 forge.setDisposition(user,{toolId:'pure',version:1,expectedPackageHash:t.packageHash,expectedRevision:0,action:'quarantine',reason:'regression'});
 await assert.rejects(()=>svc.execute(user,execute(three)),{code:'POLICY_DENIED'});
 assert.equal(calls,4);assert.throws(()=>svc.read({...agent,projectId:'q'},'one'),{code:'POLICY_DENIED'});assert.throws(()=>svc.read({...agent,projectId:'q',principalId:'agent:q'},'one'),{code:'NOT_FOUND'});
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
