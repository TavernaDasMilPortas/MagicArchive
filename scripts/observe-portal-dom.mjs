import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Synthetic MCP host, real browser rendering. No project, external service,
// administrative action or installed Antigravity is involved.
export async function observePortalDom({binary,html}){
 const host='<!doctype html><iframe id="native" style="width:100%;height:90vh"></iframe><script>const f=document.querySelector("iframe");const send=m=>f.contentWindow.postMessage({jsonrpc:"2.0",...m},"*");addEventListener("message",e=>{if(e.source!==f.contentWindow)return;const m=e.data;if(m?.method==="ui/initialize")send({id:m.id,result:{hostInfo:{name:"CI fixture"}}});if(m?.method==="ui/notifications/initialized")send({method:"ui/notifications/tool-result",params:{structuredContent:{projectId:null,scope:"read_only",stage:"not_started",surface:"open_arcane_desk",activation:{status:"unlinked",projectId:null},world:{exists:false,available:false}}}})});f.src="/portal"</script>';
 const srv=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(req.url==='/portal'?html:host)});
 srv.listen(0,'127.0.0.1');await once(srv,'listening');
 const url='http://127.0.0.1:'+srv.address().port+'/host',profile=mkdtempSync(join(tmpdir(),'ma-portal-smoke-'));
 let proc,ws,stderr='',seq=0;const pending=new Map();
 try{
  proc=spawn(binary,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--no-sandbox',...(process.platform==='linux'?['--disable-dev-shm-usage']:[]),'--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900',url],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  proc.stderr.on('data',x=>{stderr=(stderr+x.toString()).slice(-4000)});
  let spawnError=null;proc.on('error',e=>{spawnError=e});
  let endpoint;const end=Date.now()+30000;
  while(Date.now()<end&&!endpoint&&!spawnError&&proc.exitCode===null){
   try{const port=Number(readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);const list=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)}).then(r=>r.json());endpoint=list.find(t=>t.type==='page'&&t.url===url)?.webSocketDebuggerUrl}catch{}
   if(!endpoint)await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(endpoint,'Browser target missing: '+(spawnError?.message??stderr));
  ws=new WebSocket(endpoint);
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('CDP connection timed out')),5000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('CDP connection failed'))},{once:true})});
  ws.addEventListener('message',ev=>{const msg=JSON.parse(String(ev.data));const p=pending.get(msg.id);if(p){pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result)}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP '+method+' timeout'))},5000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}))});
  let state=null;const until=Date.now()+20000;
  while(Date.now()<until){
   try{const v=await call('Runtime.evaluate',{expression:'(()=>{const d=document.querySelector("#native")?.contentDocument;return {shell:!!d?.querySelector(".arcane-shell"),root:d?.querySelector("#ma-portal-root")?.getAttribute("data-ui-state"),onboarding:!!d?.querySelector("#onboarding-stage:not([hidden])"),ready:d?.readyState}})()',returnByValue:true});state=v.result?.value;if(state?.shell&&state?.root==='no_project'&&state?.onboarding)break}catch{}
   await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(state?.shell&&state?.root==='no_project'&&state?.onboarding,'Real portal DOM not initialized: '+JSON.stringify(state)+' '+stderr.slice(-500));
  return {executed:true,renderedPortalRoot:true,state:state.root,syntheticHost:true};
 }finally{
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('CDP closed'))}pending.clear();
  try{ws?.close()}catch{}
  if(proc&&proc.exitCode===null){if(process.platform==='win32'&&proc.pid)spawnSync('taskkill',['/PID',String(proc.pid),'/T','/F'],{windowsHide:true,timeout:10000});else proc.kill('SIGKILL')}
  srv.closeAllConnections?.();await new Promise(r=>srv.close(r));
  rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
 }
}
