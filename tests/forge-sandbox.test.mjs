import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openRootlessSandbox} from '../packages/tool-forge/rootless-sandbox.mjs';
import {openToolForge} from '../apps/local-service/services/tool-forge.mjs';
import {openForgeTrials} from '../apps/local-service/services/forge-trials.mjs';
import {openStore} from '../apps/local-service/store.mjs';
const imageId='sha256:'+'a'.repeat(64),file=(path,content)=>({path,content,sha256:createHash('sha256').update(content).digest('hex')});
const schema={type:'object',properties:{n:{type:'integer'}},required:['n'],additionalProperties:false};
const input={expectedVersion:0,manifest:{toolId:'pure',title:'Pure',purpose:'Add one',runtime:'node',entrypoint:'run.mjs',origin:'fixture',license:'MIT',dependencies:[],permissions:{readPaths:[],writePaths:[],network:false},risk:'R0',timeoutMs:1000,maxMemoryMiB:64,inputSchema:schema,outputSchema:schema,tests:['test.mjs']},files:[file('run.mjs','export const run=x=>({n:x.n+1});'),file('test.mjs','// fixture')]};
test('P10: fixed rootless controls, local image, no mounts or host env, unavailable Windows',async()=>{
 const calls=[];
 const runner=(exe,args,opts)=>{calls.push(args);assert.equal(exe,'/usr/bin/docker');assert.equal(opts.shell,false);assert.equal(args[1],'unix:///run/user/1000/docker.sock');
  const cmd=args[2];let out={};
  if(cmd==='ps')return {status:0,stdout:''};
  if(cmd==='info')out={SecurityOptions:['name=rootless'],CgroupVersion:'2',MemoryLimit:true,CpuCfsQuota:true,PidsLimit:true,ServerVersion:'fixture'};
  else if(cmd==='image')out={Id:imageId,Os:'linux',Config:{Volumes:null}};
  else if(cmd==='run'){assert(args.includes('--network=none'));assert(args.includes('--read-only'));assert(args.includes('--pull=never'));assert(args.includes('--cap-drop=ALL'));assert(!args.includes('--mount'));assert(!args.includes('-v'));assert(!Object.hasOwn(opts.env,'MAGICARCHIVE_TOKEN'));
   out=opts.input?{n:2}:{uid:65534,rootWrite:false,network:['lo'],capEff:'0000',noNewPrivs:'1',seccomp:'2',memory:'67108864',pids:'32',quota:'100000',period:'100000',secretAbsent:true,socketAbsent:true};
  }return {status:0,stdout:JSON.stringify(out)};
 };
 const s=openRootlessSandbox({imageId,runner,platform:'linux',uid:1000,socketCheck:()=>true});
 assert.equal((await s.probe()).status,'controls_observed');
 const pkg={manifest:input.manifest,files:input.files};
 assert.equal((await s.execute(pkg,{n:1})).status,'observed');assert(calls.some(a=>a.includes('--pids-limit=32')));
 assert.equal((await openRootlessSandbox({imageId,runner,platform:'win32'}).probe()).status,'not_executed');
 assert.equal((await s.execute({...pkg,manifest:{...pkg.manifest,permissions:{readPaths:['Assets'],writePaths:[],network:false}}},{n:1})).status,'not_executed');
});
test('P10: private immutable suites, exact expected results and no auto-promotion',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-forge-trials-'));let st=openStore(join(dir,'db'));
 try{
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent',principalId:'agent:p'};
 let forge=openToolForge(st.db),tool=forge.stage(agent,input),calls=0;
 const opts={forge,configFor:()=>({enabled:true}),sandboxFor:()=>({execute:(_pkg,x)=>{calls++;return {status:'observed',isolationVerified:true,evidence:{environmentHash:'fixture'},output:{n:x.n+1}}}})};
 let trials=openForgeTrials(st.db,opts);
 const req={suiteId:'s',expectedVersion:0,toolId:tool.toolId,toolVersion:1,expectedPackageHash:tool.packageHash,cases:[{id:'d',split:'development',critical:false,input:{n:1},expected:{n:2}},{id:'h',split:'heldout',critical:true,input:{n:4},expected:{n:99}}]};
 assert.throws(()=>trials.prepare(agent,req),{code:'POLICY_DENIED'});
 const s=trials.prepare(user,req);assert.deepEqual(trials.prepare(user,req),s);
 const run={trialId:'t',suiteId:s.suiteId,suiteVersion:s.version,expectedSuiteHash:s.suiteHash,confirmLocalSandbox:true};
 await assert.rejects(()=>trials.run(agent,run),{code:'POLICY_DENIED'});
 const result=await trials.run(user,run);assert.equal(result.allCasesPassed,false);assert.equal(result.cases[1].passed,false);assert.equal(result.promotionAuthorized,false);assert.equal(calls,2);
 assert.equal((await trials.run(user,run)).trialHash,result.trialHash);assert.equal(calls,2);
 assert.throws(()=>trials.read({...user,projectId:'q'},'t'),{code:'NOT_FOUND'});assert.throws(()=>trials.list(agent),{code:'POLICY_DENIED'});
 assert(!JSON.stringify(result).includes('"expected"'));assert.equal(forge.read(agent,'pure',1).executionAuthorized,false);
 st.close();st=openStore(join(dir,'db'));forge=openToolForge(st.db);trials=openForgeTrials(st.db,{...opts,forge});assert.equal(trials.read(user,'t').trialHash,result.trialHash);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('N7.A.06: observed output without isolation environment cannot pass a reserved suite',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-forge-env-')),st=openStore(join(dir,'db'));
 try{
  const user={projectId:'p',kind:'local_user',principalId:'local-user'},forge=openToolForge(st.db),tool=forge.stage(user,input);
  const trials=openForgeTrials(st.db,{forge,configFor:()=>({enabled:true}),sandboxFor:()=>({execute:async(_pkg,x)=>({status:'observed',isolationVerified:true,evidence:{},output:{n:x.n+1}})})});
  const s=trials.prepare(user,{suiteId:'s',expectedVersion:0,toolId:'pure',toolVersion:1,expectedPackageHash:tool.packageHash,cases:[{id:'d',split:'development',critical:false,input:{n:1},expected:{n:2}},{id:'h',split:'heldout',critical:true,input:{n:2},expected:{n:3}}]});
  const t=await trials.run(user,{trialId:'t',suiteId:'s',suiteVersion:1,expectedSuiteHash:s.suiteHash,confirmLocalSandbox:true});
  assert.equal(t.allCasesPassed,false);assert.equal(t.status,'not_executed');assert.equal(t.cases[0].passed,false);
  assert.throws(()=>trials.verifyReceipt('p','t',t.trialHash),{code:'POLICY_DENIED'});
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
