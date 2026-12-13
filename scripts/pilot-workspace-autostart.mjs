import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {existsSync,realpathSync,unlinkSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {readPilotJson,validatePilotReceipt} from './pilot-resume.mjs';
import {resolveSafeProjectPath,writeAtomicSafe} from '../packages/project-kit/safe-path.mjs';
import {readLiveServiceLock,inspectOrphanLock,archiveOrphanLock} from './service-lock.mjs';
import {selectPilotPort} from './pilot-port.mjs';
const install=fileURLToPath(new URL('..',import.meta.url));
const grantName='workspace-autostart.json';
const sha=s=>createHash('sha256').update(s).digest('hex');
const tokenFingerprint=c=>sha('magicarchive-autostart-v1:'+c.token);
export function companionProof(token,{nonce,projectId,sourceCommit,port,bootId}){
 return createHmac('sha256',Buffer.from(token,'hex')).update(JSON.stringify(['magicarchive-local-core-v1',nonce,projectId,sourceCommit,port,bootId])).digest('hex');
}
function validateGrant(p,c,g){
 if(!g||g.schemaVersion!==1||g.enabled!==true||g.projectId!==p.projectId||g.root!==p.root||g.sourceCommit!==p.package.sourceCommit||g.port!==p.port||g.tokenFingerprint!==tokenFingerprint(c))throw Error('WORKSPACE_AUTOSTART_GRANT_STALE');
}
export function setWorkspaceAutostart(receiptPath,{confirm=false,enabled=true,...opts}={}){
 if(confirm!==true||typeof enabled!=='boolean')throw Error('LOCAL_USER_CONFIRMATION_REQUIRED');
 const p=validatePilotReceipt(receiptPath,opts),c=readPilotJson(p.config);
 const path=resolveSafeProjectPath(p.data,grantName).fullPath;
 if(existsSync(path))readPilotJson(path);
 if(enabled)writeAtomicSafe(p.data,grantName,JSON.stringify({schemaVersion:1,enabled:true,projectId:p.projectId,root:p.root,sourceCommit:p.package.sourceCommit,port:p.port,tokenFingerprint:tokenFingerprint(c)})+'\n');
 else if(existsSync(path))unlinkSync(path);
 return {enabled,projectId:p.projectId,hostDiscovery:'not_tested'};
}
export async function verifyLocalPilotCore(c,lock,{fetcher=fetch,onFailure=()=>{}}={}){
 if(!lock||!['live','live_identity_unverified'].includes(lock.status)||lock.port!==c.port||typeof lock.bootId!=='string')return false;
 const nonce=randomBytes(32).toString('hex');
 try{
   const r=await fetcher('http://127.0.0.1:'+c.port+'/api/companion/local-proof?project='+encodeURIComponent(c.projectId)+'&nonce='+nonce,{redirect:'error',signal:AbortSignal.timeout(1200)});
   if(!r.ok){onFailure([401,403].includes(r.status)?'CORE_AUTH_FAILED':r.status>=500?'CORE_TEMPORARY':'CORE_IDENTITY_UNVERIFIED');return false;}
   const j=await r.json(),expected=companionProof(c.token,{nonce,projectId:c.projectId,sourceCommit:c.sourceCommit,port:c.port,bootId:lock.bootId});
   return typeof j.proof==='string'&&/^[a-f0-9]{64}$/.test(j.proof)&&timingSafeEqual(Buffer.from(j.proof,'hex'),Buffer.from(expected,'hex'));
 }catch(e){onFailure(e.name==='TimeoutError'?'CORE_TIMEOUT':e.cause?.code==='ECONNREFUSED'?'CORE_UNREACHABLE':'CORE_IDENTITY_UNVERIFIED');return false;}
}
// Only an explicitly authorized, verified disposable pilot can launch its
// own local process. No global workspace guessing and no foreign process kill.
export async function ensureWorkspacePilotCore(configPath,c,{cwd=process.cwd(),installRoot=install,verify,fetcher=fetch,spawnProcess=spawn,readLock=readLiveServiceLock,wait=delay,probePort=selectPilotPort}={}){
 const requireVerified=process.env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE==='1';
 if(c.pilot!==true||!c.data){if(requireVerified)throw Error('VERIFIED_PILOT_REQUIRED');return {mode:'legacy_manual'};}
 const hasGrant=existsSync(resolveSafeProjectPath(c.data,grantName).fullPath);
 if(!hasGrant&&!requireVerified)return {mode:'legacy_manual'};
 if(realpathSync.native(cwd)!==realpathSync.native(c.root))throw Error('WORKSPACE_AUTOSTART_SCOPE_MISMATCH');
 const p=validatePilotReceipt(join(c.data,'pilot-receipt.json'),{installRoot,dataParent:dirname(c.data),verify});
 if(realpathSync.native(configPath)!==realpathSync.native(p.config))throw Error('WORKSPACE_AUTOSTART_CONFIG_MISMATCH');
 if(hasGrant){const grant=readPilotJson(resolveSafeProjectPath(p.data,grantName,{allowMissingLeaf:false}).fullPath);validateGrant(p,c,grant);}
 let lock=readLock(p.data);
 if(lock){
   if(await verifyLocalPilotCore(c,lock,{fetcher}))return {mode:'verified_reuse'};
   const orphan=hasGrant?inspectOrphanLock(p.data):null;
   if(orphan?.canArchive){archiveOrphanLock(p.data,{expectedHash:orphan.hash,confirm:true});lock=readLock(p.data);}
   if(lock)throw Error('WORKSPACE_AUTOSTART_EXISTING_INSTANCE_UNVERIFIED: inspect the lock; no process terminated');
 }
 // No bearer credential is transmitted until the new process demonstrates
 // possession of the project secret, via a fresh challenge.
 if(!hasGrant)throw Error('VERIFIED_CORE_OFFLINE: start the pilot or grant local autostart');
 await probePort(p.port,{allowAlternative:false});
 const child=spawnProcess(process.execPath,[join(installRoot,'apps/local-service/server.mjs')],{
   cwd:installRoot,env:{...process.env,MAGICARCHIVE_DATA:p.data,MAGICARCHIVE_PORT:String(p.port),MAGICARCHIVE_CONFIG:p.config},detached:true,stdio:'ignore',windowsHide:true,shell:false
 });
 let error=false;child.on('error',()=>{error=true});child.unref();
 for(let i=0;i<60;i++){
   if(error)break;
   lock=readLock(p.data);
   if(await verifyLocalPilotCore(c,lock,{fetcher}))return {mode:'verified_started'};
   if(lock?.status==='recovery_required')break;
   await wait(250);
 }
 throw Error('WORKSPACE_AUTOSTART_CORE_NOT_VERIFIED: inspect the service lock and port; data preserved');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [action,receipt,flag]=process.argv.slice(2);
  if(!['enable','disable'].includes(action))throw Error('Use enable|disable RECEIPT --confirm-local');
  console.log(JSON.stringify(setWorkspaceAutostart(receipt,{enabled:action==='enable',confirm:flag==='--confirm-local'})));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
