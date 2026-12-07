import {readFileSync,lstatSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {validatePilotReceipt,readPilotJson} from './pilot-resume.mjs';
import {verifyLocalPilotCore} from './pilot-workspace-autostart.mjs';
import {readLiveServiceLock} from './service-lock.mjs';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
export async function stopVerifiedPilot(receipt,{confirm=false,fetcher=fetch,wait=delay,installRoot=fileURLToPath(new URL('..',import.meta.url)),dataParent,verify}={}){
 if(confirm!==true)throw Error('LOCAL_USER_CONFIRMATION_REQUIRED');
 const p=validatePilotReceipt(receipt,{installRoot,dataParent,verify}),c=readPilotJson(p.config),lock=readLiveServiceLock(p.data);
 if(!lock)return {stopped:true,alreadyStopped:true,projectId:p.projectId};
 if(!await verifyLocalPilotCore(c,lock,{fetcher}))throw Error('CORE_NOT_VERIFIED: no process stopped');
 const path=resolveSafeProjectPath(p.data,'token',{allowMissingLeaf:false}).fullPath,st=lstatSync(path);
 if(!st.isFile()||st.nlink!==1||st.size>128)throw Error('ADMIN_TOKEN_UNAVAILABLE');
 const token=readFileSync(path,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(token))throw Error('ADMIN_TOKEN_INVALID');
 const r=await fetcher('http://127.0.0.1:'+p.port+'/api/service/stop',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({expectedBootId:lock.bootId,projectId:p.projectId}),signal:AbortSignal.timeout(5000)});
 if(r.status!==202)throw Error('CORE_STOP_DENIED: active work, shared authority, incompatible package or another request; no process terminated');
 for(let i=0;i<100;i++){const current=readLiveServiceLock(p.data);if(!current)return {stopped:true,projectId:p.projectId};if(current.bootId!==lock.bootId)throw Error('CORE_OWNER_CHANGED: inspect new instance');await wait(300);}
 return {stopped:false,accepted:true,projectId:p.projectId,reason:'drain_not_confirmed'};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){try{const result=await stopVerifiedPilot(process.argv[2],{confirm:process.argv.includes('--confirm-local')});console.log(JSON.stringify(result));if(!result.stopped)process.exitCode=1;}catch(e){console.error(e.message);process.exitCode=1;}}
