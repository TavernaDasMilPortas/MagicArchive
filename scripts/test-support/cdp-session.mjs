import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

export async function waitForCdpEndpoint({profileDir,process:child,timeoutMs=45000,read=readFileSync,fetcher=fetch,now=Date.now,delay=sleep}){
 const deadline=now()+timeoutMs;
 let last='DevToolsActivePort not available';
 while(now()<deadline){
  if(child.exitCode!==null||child.signalCode!==null)throw Error('Chromium exited before CDP readiness');
  try{
   const port=Number(read(join(profileDir,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);
   if(Number.isInteger(port)&&port>0&&port<=65535){
    const endpoint='http://127.0.0.1:'+port;
    const response=await fetcher(endpoint+'/json/version',{signal:AbortSignal.timeout(Math.max(1,Math.min(1500,deadline-now())))});
    if(response.ok&&(await response.json()).webSocketDebuggerUrl)return endpoint;
    last='CDP version endpoint not ready';
   }else last='Invalid DevToolsActivePort';
  }catch{last='CDP port or version endpoint not ready';}
  await delay(Math.max(0,Math.min(100,deadline-now())));
 }
 throw Error('Chromium CDP readiness timeout: '+last);
}

export function createCdpSession(ws,{timeoutMs=10000,onEvent=()=>{}}={}){
 let nextId=0,closed=false,openTimer,resolveOpen,rejectOpen;
 const pending=new Map();
 const ready=new Promise((res,rej)=>{resolveOpen=res;rejectOpen=rej;});
 const fail=err=>{
  if(closed)return;
  closed=true;clearTimeout(openTimer);rejectOpen(err);
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(err);}
  pending.clear();
 };
 const opened=()=>{clearTimeout(openTimer);resolveOpen();};
 openTimer=setTimeout(()=>{fail(Error('CDP connection timeout'));try{ws.close()}catch{}},timeoutMs);
 ws.addEventListener('open',opened,{once:true});
 ws.addEventListener('error',()=>fail(Error('CDP connection error')));
 ws.addEventListener('close',()=>fail(Error('CDP connection closed')));
 ws.addEventListener('message',ev=>{
  let msg;try{msg=JSON.parse(String(ev.data))}catch{fail(Error('Invalid CDP message'));return}
  if(msg.id&&pending.has(msg.id)){
   const p=pending.get(msg.id);pending.delete(msg.id);clearTimeout(p.timer);
   if(msg.error)p.reject(Error(msg.error.message||'CDP command failed'));else p.resolve(msg.result);
  }else if(msg.method)onEvent(msg);
 });
 if(ws.readyState===1)opened();
 async function send(method,params={}){
  await ready;if(closed)throw Error('CDP connection closed');
  const id=++nextId;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP command timeout: '+method));},timeoutMs);
   pending.set(id,{resolve,reject,timer});
   try{ws.send(JSON.stringify({id,method,params}));}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
  });
 }
 return {ready,send,close(){fail(Error('CDP session closed'));try{ws.close()}catch{}}};
}
