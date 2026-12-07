import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {readPilotJson,validatePilotReceipt} from './pilot-resume.mjs';
import {verifyLocalPilotCore} from './pilot-workspace-autostart.mjs';
import {readLiveServiceLock,inspectOrphanLock,archiveOrphanLock} from './service-lock.mjs';
const install=fileURLToPath(new URL('..',import.meta.url));
export async function pilotServiceState(receipt,{installRoot=install,dataParent,verify,recover=false,fetcher}={}){
 const p=validatePilotReceipt(receipt,{installRoot,dataParent,verify}),c=readPilotJson(p.config);
 let lock=readLiveServiceLock(p.data);
 if(!lock)return {mode:'start_required',projectId:p.projectId,port:p.port};
 if(await verifyLocalPilotCore(c,lock,{fetcher}))return {mode:'verified_reuse',projectId:p.projectId,port:p.port};
 if(recover===true){
  const proof=inspectOrphanLock(p.data);
  if(proof.canArchive){
   const recovered=archiveOrphanLock(p.data,{expectedHash:proof.hash,confirm:true});
   if(readLiveServiceLock(p.data))throw Error('PILOT_LOCK_CHANGED');
   return {mode:'start_required',projectId:p.projectId,port:p.port,recovered};
  }
 }
 throw Error('PILOT_EXISTING_INSTANCE_UNVERIFIED: close the verified old service or inspect recovery; no process stopped');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(await pilotServiceState(process.argv[2],{recover:process.argv.includes('--recover-dead-owner')})));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
