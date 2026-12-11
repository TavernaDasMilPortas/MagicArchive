import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForCdpEndpoint,createCdpSession} from '../scripts/test-support/cdp-session.mjs';
test('N7.A.12: CDP readiness uses isolated profile, bounded polling and rejects exited browsers',async()=>{
 let clock=0,calls=0;
 const child={exitCode:null,signalCode:null};
 const options={profileDir:'fixture',process:child,timeoutMs:500,now:()=>clock,delay:async ms=>{clock+=ms},read:()=>{if(++calls<3)throw Error('not ready');return '12345\n/devtools/browser/x'},fetcher:async url=>{assert.equal(url,'http://127.0.0.1:12345/json/version');return {ok:true,json:async()=>({webSocketDebuggerUrl:'ws://127.0.0.1:12345/devtools/browser/x'})}}};
 assert.equal(await waitForCdpEndpoint(options),'http://127.0.0.1:12345');
 await assert.rejects(waitForCdpEndpoint({...options,process:{exitCode:1,signalCode:null}}),/exited/);
 clock=0;
 await assert.rejects(waitForCdpEndpoint({...options,read:()=>'-1'}),/readiness timeout/);
});
test('N7.A.12: CDP commands settle on response, timeout or close without replay',async()=>{
 class Socket extends EventTarget{
  readyState=1;sent=[];
  send(s){this.sent.push(JSON.parse(s));}
  close(){this.dispatchEvent(new Event('close'));}
  respond(msg){const ev=new Event('message');Object.defineProperty(ev,'data',{value:JSON.stringify(msg)});this.dispatchEvent(ev);}
 }
 const ws=new Socket(),session=createCdpSession(ws,{timeoutMs:35});
 await session.ready;
 const first=session.send('Runtime.enable');await Promise.resolve();ws.respond({id:1,result:{ok:true}});assert.deepEqual(await first,{ok:true});
 await assert.rejects(session.send('Runtime.evaluate'),/command timeout/);
 assert.equal(ws.sent.length,2);
 const last=session.send('Page.enable');await Promise.resolve();ws.close();await assert.rejects(last,/closed/);
 assert.equal(ws.sent.length,3);session.close();
});
