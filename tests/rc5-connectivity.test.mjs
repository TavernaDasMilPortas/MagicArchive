import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ensureActivatedCoreReady} from '../packages/mcp-server/pilot-app-bridge.mjs';
import {portalSnapshotAsync} from '../packages/mcp-server/portal-projection.mjs';
import {companionProof} from '../scripts/pilot-workspace-autostart.mjs';
import {computeRuntimeFingerprint,registerGlobalAntigravityMcp} from '../scripts/setup-runtime.mjs';

const projectId='project-0123456789abcdef';
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'rc5-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('six simultaneous readers share one proof, reject mismatches and recover after rotation',async t=>{
  const dataDir=temp(t),installRoot=realpathSync.native('.'),config=join(dataDir,'config.json');
  const port=47831,sourceCommit='test',token='ab'.repeat(32);
  const settings={projectId,port,sourceCommit,token};
  const lock=join(dataDir,'service.lock');
  const save=bootId=>writeFileSync(lock,JSON.stringify({bootId,pid:process.pid,port}));
  writeFileSync(config,JSON.stringify(settings));
  save('A');
  let proofs=0,health=0,mode='ok',bootId='A';
  const runtimeFingerprint=computeRuntimeFingerprint(installRoot);
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.includes('local-proof')){
      assert.equal(options.headers,undefined);
      proofs++;
      if(mode==='timeout'){mode='ok';throw new DOMException('timeout','TimeoutError');}
      if(mode==='denied')return new Response(null,{status:403});
      if(mode==='changed')save('B');
      return Response.json({proof:companionProof(token,{nonce:new URL(url).searchParams.get('nonce'),projectId,sourceCommit,port,bootId})});
    }
    health++;
    assert.equal(options.headers.Authorization,'Bearer '+token);
    return Response.json({identityVerified:true,bootId,installRoot,runtimeFingerprint:mode==='wrong'?'old':runtimeFingerprint});
  });
  const check=()=>ensureActivatedCoreReady({installRoot,config,dataDir,port});
  assert.ok((await Promise.all(Array.from({length:6},check))).every(r=>r.ok));
  assert.deepEqual([proofs,health],[1,1]);
  mode='changed';assert.equal((await check()).error,'CORE_IDENTITY_CHANGED');
  assert.equal(health,1);
  bootId='B';mode='timeout';assert.ok((await check()).ok);
  assert.equal(proofs,4);
  mode='wrong';assert.equal((await check()).error,'CORE_IDENTITY_UNVERIFIED');
  mode='denied';assert.equal((await check()).error,'CORE_AUTH_FAILED');
  mode='ok';writeFileSync(config,JSON.stringify({...settings,token:'bc'.repeat(32)}));
  assert.equal((await check()).error,'CORE_IDENTITY_UNVERIFIED');
  assert.equal(health,3);
});

test('plugin preference backs up exact global registration and refuses custom edits',t=>{
  const homeDir=temp(t),dataDir=join(homeDir,'data');
  const opts={homeDir,dataDir,runtimeDir:'.'};
  const {configPath}=registerGlobalAntigravityMcp(opts);
  const before=readFileSync(configPath,'utf8');
  const prefer=()=>registerGlobalAntigravityMcp({...opts,preferPlugin:true});
  assert.equal(readFileSync(prefer().backupPath,'utf8'),before);
  assert.equal(prefer().mode,'plugin');
  const custom=JSON.parse(before);
  custom.mcpServers.magicarchive.timeoutSeconds=300;
  writeFileSync(configPath,JSON.stringify(custom));
  assert.equal(prefer().verified,false);
  assert.deepEqual(JSON.parse(readFileSync(configPath)),custom);
});

test('missing optional sources preserve the actual foundation stage',async()=>{
  const result=await portalSnapshotAsync({expectedProjectId:projectId},projectId,async name=>{
    if(name!=='get_foundation_status')throw Error('down');
    return {content:[{text:JSON.stringify({projectId,session:{stage:'completed'},stage:'completed'})}]};
  },'open_arcane_desk',{});
  assert.equal(result.structuredContent.stage,'completed');
  assert.deepEqual(result.structuredContent.missingSources,['catalog','specialists']);
});

test('one host handshake after interruption, without replaying a failed operation',async()=>{
  const {McpAppTransport}=await import('../apps/dashboard/src/transport/index.ts');
  const sent=[];
  let receive;
  const parent={postMessage(message){
    if(message.id===undefined)return;
    sent.push(message.params?.name??message.method);
    const reply=message.params?.name==='mutate'?{error:{message:'lost'}}:{result:{}};
    queueMicrotask(()=>receive({source:parent,data:{id:message.id,jsonrpc:'2.0',...reply}}));
  }};
  const targetWindow={parent,addEventListener(_,fn){receive=fn},removeEventListener(){}};
  const transport=new McpAppTransport({targetWindow});
  try{
    await transport.initialize();
    await assert.rejects(transport.callTool('mutate'),/lost/);
    await Promise.all([transport.callTool('readA'),transport.callTool('readB')]);
    assert.deepEqual(sent,['ui/initialize','mutate','ui/initialize','readA','readB']);
    assert.equal(transport.state,'ready');
  }finally{transport.dispose();}
});
