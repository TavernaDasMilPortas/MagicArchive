import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('T-A06/A08/F12: real HTTP/MCP broker, scoped idempotency, malformed nested input and v2 spoof denied',{timeout:25000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-operations-http-'));
 const data=join(dir,'data');mkdirSync(join(data,'projects'),{recursive:true});
 const net=createServer();net.listen(0,'127.0.0.1');await once(net,'listening');const port=net.address().port;await new Promise(r=>net.close(r));
 const a='project-1234567890abcdef',b='project-fedcba0987654321',tokenA='a'.repeat(64),tokenB='b'.repeat(64);
 for(const [id,token] of [[a,tokenA],[b,tokenB]]){
  const root=join(dir,id);mkdirSync(root);writeFileSync(join(root,'A.txt'),id);
  writeFileSync(join(data,'projects',id+'.json'),JSON.stringify({projectId:id,root,token,port,data}));
 }
 const config=join(data,'projects',a+'.json');
 const env={...process.env,MAGICARCHIVE_DATA:data,MAGICARCHIVE_PORT:String(port),MAGICARCHIVE_CONFIG:config,MAGICARCHIVE_UPDATE_BOOT:''};
 const proc=spawn(process.execPath,['apps/local-service/server.mjs'],{env,stdio:['ignore','pipe','pipe']});
 let out='';proc.stdout.on('data',v=>out+=v);proc.stderr.on('data',v=>out+=v);
 try{
  for(let i=0;i<100&&!out.includes('http://');i++)await delay(50);assert(out.includes('http://'),out);
  const request=async(path,token,body,key)=>{const response=await fetch('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(4000)});return {status:response.status,body:await response.json()}};
  const url='/api/v1/operations?project='+a,command={kind:'workspace.inspect',input:{paths:['A.txt']}};
  const bad=await request(url,tokenA,{...command,input:{paths:[{}]}},'bad');assert.equal(bad.status,400);assert.equal(bad.body.error.code,'INVALID_INPUT');
  const requestDenied=await request(url,tokenB,command,'bad-scope');assert.equal(requestDenied.status,403);assert.equal(requestDenied.body.error.code,'SCOPE_DENIED');
  const initial=await request(url,tokenA,command,'same');assert.equal(initial.status,202);
  const jobId=initial.body.operationId;
  assert.equal((await request(url,tokenA,command,'same')).body.operationId,jobId);
  const collision=await request(url,tokenA,{kind:'workspace.inspect',input:{paths:['B.txt']}},'same');assert.equal(collision.status,409);
  assert.equal((await request('/api/v1/operations/'+jobId+'?project='+b,tokenB)).status,404);
  const spoof=await request('/api/events',tokenA,{schemaVersion:2,eventId:'fake',eventType:'operation.completed',projectId:a,source:'agent',payload:{state:'completed'}});assert.equal(spoof.status,403);
  const m=spawn(process.execPath,['packages/mcp-server/index.mjs'],{env,stdio:['pipe','pipe','pipe']});let replies='';
  m.stdout.on('data',v=>replies+=v);
  m.stdin.end(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'inspect_workspace',arguments:{paths:['A.txt'],idempotencyKey:'same'}}})+'\n');
  await once(m,'close');
  const reply=JSON.parse(replies.trim());assert.equal(reply.result.isError,undefined,replies);
  assert.equal(JSON.parse(reply.result.content[0].text).operationId,jobId);
  let done;for(let i=0;i<50;i++){done=await request('/api/v1/operations/'+jobId+'?project='+a,tokenA);if(done.body.status==='completed')break;await delay(100)}
  assert.equal(done.body.status,'completed',JSON.stringify(done.body));assert.equal(done.body.result.files.length,1);
  assert.equal((await request(url,tokenA)).body.items.length,1);
  const history=await request('/api/history?project='+a,tokenA);
  assert.deepEqual(history.body.filter(e=>e.operationId===jobId).map(e=>e.eventType),['operation.requested','operation.started','operation.completed']);
  const other=await request('/api/history?project='+b,tokenB);assert.equal(other.body.length,0);
 }finally{proc.kill();await once(proc,'close').catch(()=>{});rmSync(dir,{recursive:true,force:true})}
});
