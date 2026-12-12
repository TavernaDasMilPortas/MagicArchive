import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {openMissions} from '../apps/local-service/services/missions.mjs';
test('Core stop rejects agent/wrong identity and drains local verified idle service', {timeout:60000},async()=>{
 const data=mkdtempSync(join(tmpdir(),'ma-stop-')),root=join(data,'workspace'),id='project-0123456789abcdef',token='b'.repeat(64);
 mkdirSync(root);mkdirSync(join(data,'projects'));
 const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(r=>socket.close(r));
 const config=join(data,'projects',id+'.json');writeFileSync(config,JSON.stringify({data,root,projectId:id,token,port,pilot:true,sourceCommit:'a'.repeat(40),allowUnityBatchmode:false}));
 const child=spawn(process.execPath,['apps/local-service/server.mjs'],{env:{...process.env,MAGICARCHIVE_DATA:data,MAGICARCHIVE_CONFIG:config,MAGICARCHIVE_PORT:String(port)},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',x=>{output+=x});child.stderr.on('data',x=>{output+=x});
 const exit=once(child,'close');
 try{
  for(let i=0;i<300&&!output.includes('http://');i++){assert.equal(child.exitCode,null);await delay(100);}
  assert(output.includes('http://'));
  const admin=readFileSync(join(data,'token'),'utf8').trim(),lock=JSON.parse(readFileSync(join(data,'service.lock'),'utf8'));
  const req=(key,bootId)=>fetch('http://127.0.0.1:'+port+'/api/service/stop',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({expectedBootId:bootId,projectId:id}),signal:AbortSignal.timeout(5000)});
  assert.equal((await req(token,lock.bootId)).status,403);assert.equal((await req(admin,'wrong')).status,409);
  const db=new DatabaseSync(join(data,'events.sqlite'));
  try{
   const missions=openMissions(db,{baselineFor:()=>({gitHead:'a'.repeat(40),status:'observed',commit:'a'.repeat(40),dirtyDigest:'b'.repeat(64)}),inspectFile:()=>({exists:false})});
   const mission=missions.create({kind:'local_user',principalId:'local-user',projectId:id},{objective:'Durable maintenance test',scope:{included:['Assets'],excluded:[]}},'stop-fixture');
   db.prepare("UPDATE missions SET state='executing' WHERE project_id=? AND mission_id=?").run(id,mission.missionId);
   const installer=()=>fetch('http://127.0.0.1:'+port+'/api/service/stop',{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({expectedBootId:lock.bootId,reason:'installer_upgrade'}),signal:AbortSignal.timeout(5000)});
   const refused=await installer();assert.equal(refused.status,409);assert.ok((await refused.json()).blockers.includes('executing_mission'));
   const cliStop=spawnSync(process.execPath,['scripts/setup-runtime.mjs','maintenance','--action','stop','--target',process.cwd(),'--data',data],{encoding:'utf8',timeout:30000,windowsHide:true,env:{...process.env}});
   assert.equal(cliStop.status,1,cliStop.stderr);assert.match(cliStop.stderr,/executing_mission/);assert.doesNotMatch(cliStop.stderr,/UV_HANDLE_CLOSING/);
   db.prepare("UPDATE missions SET state='blocked' WHERE project_id=? AND mission_id=?").run(id,mission.missionId);
   assert.equal((await req(admin,lock.bootId)).status,409,'Legacy pilot stop stays strict');
   let accepted=await installer(),receipt=await accepted.json();
   for(let i=0;i<10&&accepted.status===409&&receipt.retryable===true;i++){await delay(150);accepted=await installer();receipt=await accepted.json();}
   assert.equal(accepted.status,202,JSON.stringify(receipt));assert.equal(receipt.mode,'cooperative_drain');assert.equal(receipt.durablePendingPreserved,true);
  }finally{db.close();}
  const [code]=await exit;assert.equal(code,0);assert(!existsSync(join(data,'service.lock')));assert(existsSync(join(data,'events.sqlite')));
  const reopened=new DatabaseSync(join(data,'events.sqlite'),{readOnly:true});try{assert.equal(reopened.prepare('SELECT state FROM missions WHERE project_id=?').get(id).state,'blocked');}finally{reopened.close();}
 }finally{if(child.exitCode===null&&child.signalCode===null)child.kill();await exit.catch(()=>{});rmSync(data,{recursive:true,force:true});}
});
