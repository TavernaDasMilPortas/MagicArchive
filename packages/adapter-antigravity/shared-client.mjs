import {request} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {X509Certificate} from 'node:crypto';
import {lstatSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {ensureSafeDirectory,resolveSafeProjectPath} from '../project-kit/safe-path.mjs';
import {readPortableProjectIdentity} from '../project-kit/project-identity.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hex=/^[a-f0-9]{64}$/;
export const SHARED_METHODS=new Set(['get_companion_capabilities','get_foundation_status','list_missions','read_mission','resume_mission','list_mission_results','list_learning','classify_learning','create_mission','revise_mission_plan','bind_mission_session','open_mission_question','list_mission_answers','acknowledge_mission_answer']);
export function validateSharedDescriptor(d){
 if(!d||d.schemaVersion!==1||!uuid.test(d.projectUuid??'')||!uuid.test(d.deviceId??'')||!hex.test(d.secret??'')||typeof d.certificate!=='string'||d.certificate.length>32000||!hex.test(d.fingerprint??'')||!['read','coordinate'].includes(d.permission))throw Error('INVALID_SHARED_DESCRIPTOR');
 const u=new URL(d.endpoint);
 if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/v1/shared'||u.search||u.hash||!u.port)throw Error('INVALID_SHARED_ENDPOINT');
 const cert=new X509Certificate(d.certificate);
 if(cert.fingerprint256.replaceAll(':','').toLowerCase()!==d.fingerprint)throw Error('SHARED_CERTIFICATE_MISMATCH');
 return d;
}
function peerPath(projectId){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(projectId))throw Error('INVALID_PROJECT_ID');
 return 'shared-peers/'+projectId+'.json';
}
export function sharedPeerExists(data,projectId){
 if(!data)return false;
 return existsSync(resolveSafeProjectPath(data,peerPath(projectId)).fullPath);
}
// Windows DPAPI binds the descriptor to the current OS user; credentials
// never appear in process arguments, chat, Git or Core logs.
function protect(text,decode=false){
 const action=decode?'Unprotect':'Protect';
 const script="$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::"+action+"($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($r))";
 return Buffer.from(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:Buffer.from(text).toString('base64'),encoding:'utf8',windowsHide:true,timeout:15000,stdio:['pipe','pipe','ignore']}),'base64');
}
function identityMatches(root,d){
 if(readPortableProjectIdentity(root)?.projectUuid!==d.projectUuid)throw Error('SHARED_PROJECT_IDENTITY_MISMATCH');
}
export function importSharedPeer(data,projectId,root,d,{confirm=false}={}){
 if(confirm!==true)throw Error('LOCAL_CONFIRMATION_REQUIRED');
 validateSharedDescriptor(d);identityMatches(root,d);
 ensureSafeDirectory(data,'shared-peers');
 const {fullPath}=resolveSafeProjectPath(data,peerPath(projectId));
 const raw=JSON.stringify(d),envelope=process.platform==='win32'?{storage:'dpapi-current-user',value:protect(raw).toString('base64')}:{storage:'private-file',value:raw};
 writeFileSync(fullPath,JSON.stringify(envelope)+'\n',{flag:'wx',mode:0o600});
 return {projectUuid:d.projectUuid,deviceId:d.deviceId,permission:d.permission,endpoint:d.endpoint,storage:envelope.storage};
}
export function readSharedPeer(data,projectId,root){
 if(!sharedPeerExists(data,projectId))return null;
 const {fullPath}=resolveSafeProjectPath(data,peerPath(projectId)),st=lstatSync(fullPath);
 if(!st.isFile()||st.nlink!==1||st.size>256000||(process.platform!=='win32'&&(st.mode&0o077)))throw Error('UNSAFE_SHARED_PEER_FILE');
 const env=JSON.parse(readFileSync(fullPath,'utf8'));
 const d=validateSharedDescriptor(JSON.parse(env.storage==='dpapi-current-user'&&process.platform==='win32'?protect(Buffer.from(env.value,'base64'),true).toString('utf8'):env.storage==='private-file'&&process.platform!=='win32'?env.value:(()=>{throw Error('SHARED_PEER_STORAGE_MISMATCH')})()));
 identityMatches(root,d);return d;
}
export function requestShared(d,method,params={}){
 validateSharedDescriptor(d);
 if(!SHARED_METHODS.has(method))throw Error('SHARED_METHOD_NOT_ALLOWED');
 const payload=JSON.stringify({projectUuid:d.projectUuid,method,params});
 if(Buffer.byteLength(payload)>256000)throw Error('SHARED_REQUEST_TOO_LARGE');
 return new Promise((resolve,reject)=>{
  const req=request(d.endpoint,{method:'POST',agent:false,ca:d.certificate,minVersion:'TLSv1.2',rejectUnauthorized:true,
    checkServerIdentity:(host,cert)=>checkServerIdentity(host,cert)??(cert.fingerprint256?.replaceAll(':','').toLowerCase()===d.fingerprint?undefined:Error('SHARED_CERTIFICATE_MISMATCH')),
    headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),Authorization:'Device '+d.deviceId+'.'+d.secret}},res=>{
    const chunks=[];let size=0;res.on('data',c=>{size+=c.length;if(size>4*1024*1024){req.destroy(Error('SHARED_RESPONSE_TOO_LARGE'));return;}chunks.push(c);});
    res.on('error',()=>reject(Error('SHARED_AUTHORITY_UNAVAILABLE')));
    res.on('end',()=>{try{const j=JSON.parse(Buffer.concat(chunks));if(res.statusCode!==200){reject(Error('SHARED_'+(typeof j.code==='string'&&/^[A-Z_]+$/.test(j.code)?j.code:'REQUEST_DENIED')));return;}resolve(j.result);}catch{reject(Error('SHARED_INVALID_RESPONSE'));}});
  });
  const timeout=setTimeout(()=>req.destroy(Error('SHARED_TIMEOUT')),15000);
  req.on('close',()=>clearTimeout(timeout));req.on('error',()=>reject(Error('SHARED_AUTHORITY_UNAVAILABLE: no local fallback')));req.end(payload);
 });
}
