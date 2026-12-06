import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('Cross-wave integration: actual service, mission context, Codex, research, Unity and strategy remain scoped',{timeout:60000},async()=>{
 const data=mkdtempSync(join(tmpdir(),'ma-cross-wave-'));const root=join(data,'workspace'),other=join(data,'other');
 mkdirSync(join(data,'projects'));cpSync('fixtures/unity-project',root,{recursive:true});mkdirSync(other);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr)};
 git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('add','.');git('commit','-m','fixture baseline');
 const project='project-1234567890abcdef',p2='project-fedcba0987654321',token='a'.repeat(64),token2='b'.repeat(64);
 const net=createServer();net.listen(0,'127.0.0.1');await once(net,'listening');const port=net.address().port;await new Promise(r=>net.close(r));
 for(const [projectId,path,key] of [[project,root,token],[p2,other,token2]])writeFileSync(join(data,'projects',projectId+'.json'),JSON.stringify({data,root:path,projectId,token:key,port}));
 const proc=spawn(process.execPath,['apps/local-service/server.mjs'],{env:{...process.env,MAGICARCHIVE_DATA:data,MAGICARCHIVE_PORT:String(port)},stdio:['ignore','pipe','pipe']});let out='';proc.stdout.on('data',d=>out+=d);proc.stderr.on('data',d=>out+=d);
 try{
  for(let i=0;i<150&&!out.includes('http://');i++){if(proc.exitCode!==null)break;await delay(50)}
  assert(out.includes('http://'),out);
  const admin=readFileSync(join(data,'token'),'utf8').trim();
  const req=async(path,key=token,payload,options={})=>{const p=options.project??project;const res=await fetch('http://127.0.0.1:'+port+path+(path.includes('?')?'&':'?')+'project='+encodeURIComponent(p),{method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(options.key?{'Idempotency-Key':options.key}:{})},body:payload===undefined?undefined:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});return {status:res.status,body:await res.json()}};
  const pref={preferenceId:'audio',expectedRevision:0,type:'rule',subject:'audio',text:'Do not modify audio configuration without consultation',state:'active'};
  assert.equal((await req('/api/v1/codex',token,pref)).status,403);
  const saved=await req('/api/v1/codex',admin,pref);assert.equal(saved.status,200,JSON.stringify(saved.body));
  assert.equal((await req('/api/v1/codex',token2,undefined,{project:p2})).body.items.length,0);
  const created=await req('/api/v1/missions',token,{objective:'Inspect fixture',scope:{included:['Assets'],excluded:['Assets/Private']}},{key:'cross-create'});assert.equal(created.status,201,JSON.stringify(created.body));const mid=created.body.missionId;
  const planned=await req('/api/v1/missions/'+mid+'/plans',token,{expectedRevision:0,expectedVersion:0,reason:'Fixture plan',plan:{tasks:[{id:'t',title:'Inspect',weight:1,dependsOn:[],criteria:[{id:'c',type:'human',description:'Creator reviews report'}]}]}},{key:'cross-plan'});assert.equal(planned.status,200,JSON.stringify(planned.body));
  const pack=await req('/api/v1/context-pack',token,{paths:['Assets'],missionId:mid,maxBytes:24000});assert.equal(pack.status,200,JSON.stringify(pack.body));assert.equal(pack.body.pack.status,'ready',JSON.stringify(pack.body));assert(pack.body.pack.selected.some(x=>x.kind==='creator_context'&&x.mandatory));assert(pack.body.pack.selected.some(x=>x.kind==='mission_plan'));
  const verifyInput={paths:['Assets'],missionId:mid,maxBytes:24000,expectedPackHash:pack.body.pack.packHash};
  const verified=await req('/api/v1/context-pack/verify',token,verifyInput);assert.equal(verified.status,200,JSON.stringify(verified.body));assert.equal(verified.body.status,'matches_bounded_snapshot');assert.equal(verified.body.executionAuthorized,false);
  assert.equal((await req('/api/v1/context-pack/verify',token,{...verifyInput,expectedPackHash:'invalid'})).status,400);
  assert.equal((await req('/api/v1/context-pack/verify',token2,verifyInput,{project:p2})).status,404);
  assert.equal((await req('/api/v1/context-pack',token,{paths:['Assets/Private'],missionId:mid})).status,403);
  assert.equal((await req('/api/v1/context-pack',token2,{paths:['Assets'],missionId:mid},{project:p2})).status,404);
  const preview=await req('/api/v1/orchestration?missionId='+mid);assert.equal(preview.status,200,JSON.stringify(preview.body));assert.equal(preview.body.executionAuthorized,false);assert.equal(preview.body.strategy,'direct');
  const research={researchId:'r',question:'Review Unity docs',impact:3,units:1,validUntil:'2099-01-01'};
  assert.equal((await req('/api/v1/research',token,research)).status,201);
  assert.equal((await req('/api/v1/research/transition',token,{researchId:'r',expectedRevision:1,action:'reserve'})).status,403);
  const queue=await req('/api/v1/research');assert.equal(queue.body.items[0].state,'queued');assert.equal(queue.body.budget.accountQuota,null);
  const tf=(path,content)=>({path,content,sha256:createHash('sha256').update(content).digest('hex')});
  const schema={type:'object',properties:{},required:[],additionalProperties:false};
  const tool={expectedVersion:0,manifest:{toolId:'inspect-fixture',title:'Inspect',purpose:'Inspect fixture data',runtime:'node',entrypoint:'index.mjs',origin:'fixture',license:'MIT',dependencies:[],permissions:{readPaths:['Assets'],writePaths:[],network:false},risk:'R0',timeoutMs:1000,maxMemoryMiB:64,inputSchema:schema,outputSchema:schema,tests:['test.mjs']},files:[tf('index.mjs','export const inspect=()=>({});'),tf('test.mjs','export const marker=1;')]};
  const staged=await req('/api/v1/tool-forge',token,tool);assert.equal(staged.status,201,JSON.stringify(staged.body));assert.equal(staged.body.executionAuthorized,false);
  assert.equal((await req('/api/v1/tool-forge',token2,undefined,{project:p2})).body.items.length,0);
  assert.equal((await req('/api/v1/tool-forge/version?toolId=inspect-fixture&version=1',token2,undefined,{project:p2})).status,404);
  assert.equal((await req('/api/v1/tool-forge/source?toolId=inspect-fixture&version=1&path=index.mjs',token)).status,403);
  assert.equal((await req('/api/v1/tool-forge/source?toolId=inspect-fixture&version=1&path=index.mjs',admin)).status,200);
  assert.equal((await req('/api/v1/tool-forge/run',token,{})).status,404);
  const unity=await req('/api/v1/unity/inspect',token,{maxFiles:100,maxBytes:1000000});assert.equal(unity.status,200,JSON.stringify(unity.body));assert.equal(unity.body.editorVerified,false);
  const learning=await req('/api/v1/learning?missionId='+mid);assert.equal(learning.status,200);assert.equal(learning.body.items.length,0);
  assert.equal((await req('/api/v1/evaluations')).status,403);
  const disabled=await req('/api/v1/codex',admin,{...pref,expectedRevision:1,state:'disabled'});assert.equal(disabled.status,200);
  assert.equal((await req('/api/v1/context-pack/verify',token,verifyInput)).status,409);
  const next=await req('/api/v1/context-pack',token,{paths:['Assets'],missionId:mid,maxBytes:24000});assert.equal(next.status,200,JSON.stringify(next.body));assert(!next.body.pack.selected.some(x=>x.kind==='creator_context'));
  const afterDisable={...verifyInput,expectedPackHash:next.body.pack.packHash};
  const source=join(root,'Assets','Scripts','GoodComponent.cs');writeFileSync(source,readFileSync(source,'utf8')+'\n// external edit\n');
  assert.equal((await req('/api/v1/context-pack/verify',token,afterDisable)).status,409);
 }finally{
  if(proc.exitCode===null){proc.kill();await once(proc,'exit')}
  rmSync(data,{recursive:true,force:true});
 }
});
