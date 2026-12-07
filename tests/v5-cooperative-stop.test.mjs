import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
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
  const accepted=await req(admin,lock.bootId);assert.equal(accepted.status,202);assert.equal((await accepted.json()).mode,'cooperative_drain');
  const [code]=await exit;assert.equal(code,0);assert(!existsSync(join(data,'service.lock')));assert(existsSync(join(data,'events.sqlite')));
 }finally{if(child.exitCode===null&&child.signalCode===null)child.kill();await exit.catch(()=>{});rmSync(data,{recursive:true,force:true});}
});
