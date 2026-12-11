import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {waitForCdpEndpoint,createCdpSession} from './test-support/cdp-session.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// Synthetic MCP host, real browser rendering. No project, external service,
// administrative action or installed Antigravity is involved.
export async function observePortalDom({binary,html}){
 const host='<!doctype html><iframe id="native" style="width:100%;height:90vh"></iframe><script>const f=document.querySelector("iframe");const send=m=>f.contentWindow.postMessage({jsonrpc:"2.0",...m},"*");addEventListener("message",e=>{if(e.source!==f.contentWindow)return;const m=e.data;if(m?.method==="ui/initialize")send({id:m.id,result:{hostInfo:{name:"CI fixture"}}});if(m?.method==="ui/notifications/initialized")send({method:"ui/notifications/tool-result",params:{structuredContent:{projectId:null,scope:"read_only",stage:"not_started",surface:"open_arcane_desk",activation:{status:"unlinked",projectId:null},world:{exists:false,available:false}}}})});f.src="/portal"</script>';
 const requests={host:0,portal:0};
 const srv=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');if(req.url==='/portal'){requests.portal++;res.end(html);}else if(req.url==='/host'){requests.host++;res.end(host);}else{res.statusCode=404;res.end();}});
 srv.listen(0,'127.0.0.1');await once(srv,'listening');
 const url='http://127.0.0.1:'+srv.address().port+'/host',profile=mkdtempSync(join(tmpdir(),'ma-portal-smoke-'));
 let proc,session,stderr='',state=null;const pageErrors=[];
 try{
  proc=spawn(binary,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding','--no-sandbox',...(process.platform==='linux'?['--disable-dev-shm-usage']:[]),'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  proc.stderr.on('data',x=>{stderr=(stderr+x.toString()).slice(-4000)});
  proc.on('error',e=>{stderr=(stderr+' '+e.message).slice(-4000)});
  const endpoint=await waitForCdpEndpoint({profileDir:profile,process:proc,timeoutMs:45000});
  const response=await fetch(endpoint+'/json/new?about:blank',{method:'PUT',signal:AbortSignal.timeout(5000)});
  assert.equal(response.ok,true,'Failed creating isolated smoke target');
  const target=await response.json();
  assert.ok(target.type==='page'&&target.webSocketDebuggerUrl,'Invalid smoke target');
  session=createCdpSession(new WebSocket(target.webSocketDebuggerUrl),{timeoutMs:10000,onEvent:m=>{
   if(m.method==='Runtime.exceptionThrown')pageErrors.push(m.params?.exceptionDetails?.text??'exception');
  }});
  await session.ready;
  await session.send('Runtime.enable');
  await session.send('Page.enable');
  const nav=await session.send('Page.navigate',{url});
  assert.equal(nav.errorText,undefined,'Smoke navigation failed');
  const until=Date.now()+45000;
  while(Date.now()<until){
   const v=await session.send('Runtime.evaluate',{expression:'(()=>{const f=document.querySelector("#native"),d=f?.contentDocument;return {host:location.href,iframe:f?.src,frameLocation:d?.location?.href,hostReady:document.readyState,frameReady:d?.readyState,shell:!!d?.querySelector(".arcane-shell"),root:d?.querySelector("#ma-portal-root")?.getAttribute("data-ui-state"),onboarding:!!d?.querySelector("#onboarding-stage:not([hidden])")}})()',returnByValue:true});
   if(v.exceptionDetails)throw Error('Portal DOM evaluation failed: '+v.exceptionDetails.text);
   state=v.result?.value;
   if(state?.host===url&&state?.frameLocation===new URL('/portal',url).href&&state?.shell&&state?.root==='no_project'&&state?.onboarding)break;
   await new Promise(r=>setTimeout(r,100));
  }
  assert.ok(requests.host>0&&requests.portal>0&&state?.host===url&&state?.frameLocation===new URL('/portal',url).href&&state?.shell&&state?.root==='no_project'&&state?.onboarding,'Real portal DOM not initialized: '+JSON.stringify({state,requests,pageErrors})+' '+stderr.slice(-1000));
  assert.deepEqual(pageErrors,[],'Unexpected portal runtime exceptions');
  return {executed:true,renderedPortalRoot:true,state:state.root,syntheticHost:true};
 }finally{
  session?.close();
  if(proc&&proc.exitCode===null){if(process.platform==='win32'&&proc.pid)spawnSync('taskkill',['/PID',String(proc.pid),'/T','/F'],{windowsHide:true,timeout:10000});else proc.kill('SIGKILL')}
  srv.closeAllConnections?.();await new Promise(r=>srv.close(r));
  rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
 }
}
