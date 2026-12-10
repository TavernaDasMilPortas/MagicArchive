import {createServer} from 'node:https';
import {randomBytes,randomUUID,createHash,timingSafeEqual,X509Certificate} from 'node:crypto';
import {lstatSync,readFileSync,existsSync} from 'node:fs';
import {isIP} from 'node:net';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
import {assertShape,fail} from '../../../packages/domain/commands.mjs';
import {SHARED_METHODS,validateSharedDescriptor} from '../../../packages/adapter-antigravity/shared-client.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const publicDevice=r=>({deviceId:r.device_id,projectUuid:r.project_uuid,label:r.label,permission:r.permission,revision:r.revision,createdAt:r.created_at,revokedAt:r.revoked_at});
export function openSharedAuthority(db,{identityFor,missions,learning,foundationFor,isPaused=()=>false,epochFor=()=>null}){
 const currentEpoch=()=>epochFor();
 const credentialHash=(secret,epoch)=>epoch?epoch+':'+hash('magicarchive-device-v1:'+epoch+':'+secret):hash(secret);
 const epochMatches=(r,epoch)=>epoch?r.secret_hash.startsWith(epoch+':'):/^[a-f0-9]{64}$/.test(r.secret_hash);
 const visible=r=>({...publicDevice(r),revokedAt:r.revoked_at??(epochMatches(r,currentEpoch())?null:'invalidated_by_restore')});
 const byId=db.prepare('SELECT * FROM shared_devices WHERE device_id=?');
 const list=db.prepare('SELECT * FROM shared_devices WHERE project_id=? ORDER BY created_at');
 function bound(p){const i=identityFor(p);if(i?.state!=='bound')fail('PROJECT_IDENTITY_UNBOUND','Bind portable identity first',409);return i.identity.projectUuid;}
 function issue(p,{label,permission='read',confirm,endpoint,certificate}){
  if(confirm!==true||typeof label!=='string'||!label.trim()||label.length>120||!['read','coordinate'].includes(permission))fail('INVALID_INPUT','Explicit device authorization required');
  const projectUuid=bound(p),deviceId=randomUUID(),secret=randomBytes(32).toString('hex'),fingerprint=new X509Certificate(certificate).fingerprint256.replaceAll(':','').toLowerCase();
  const descriptor=validateSharedDescriptor({schemaVersion:1,projectUuid,deviceId,secret,permission,endpoint,certificate,fingerprint});
  db.prepare('INSERT INTO shared_devices(device_id,project_id,project_uuid,label,permission,secret_hash,created_at) VALUES(?,?,?,?,?,?,?)').run(deviceId,p,projectUuid,label.trim(),permission,credentialHash(secret,currentEpoch()),new Date().toISOString());
  return descriptor;
 }
 function revoke(p,{deviceId,expectedRevision,confirm}){
  if(confirm!==true||!Number.isSafeInteger(expectedRevision))fail('INVALID_INPUT','Explicit revocation required');
  const result=db.prepare('UPDATE shared_devices SET revoked_at=?,revision=revision+1 WHERE project_id=? AND device_id=? AND revision=? AND revoked_at IS NULL').run(new Date().toISOString(),p,deviceId,expectedRevision);
  if(result.changes!==1)fail('REVISION_CONFLICT','Device changed or missing',409);
  return visible(byId.get(deviceId));
 }
 function dispatch(auth,body){
  const match=/^Device ([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(auth??'');
  if(!match)fail('UNAUTHORIZED','Invalid device',401);
  const r=byId.get(match[1]);
  const epoch=currentEpoch();
  if(!r||r.revoked_at||!epochMatches(r,epoch)||!timingSafeEqual(Buffer.from(r.secret_hash),Buffer.from(credentialHash(match[2],epoch))))fail('UNAUTHORIZED','Invalid device',401);
  assertShape(body,['projectUuid','method','params']);
  if(body.projectUuid!==r.project_uuid||bound(r.project_id)!==r.project_uuid)fail('SCOPE_DENIED','Project identity mismatch',403);
  if(isPaused())fail('RECOVERY_REQUIRED','Authority maintenance',503,true);
  const {method,params:a}=body;
  if(!SHARED_METHODS.has(method)||!a||typeof a!=='object'||Array.isArray(a))fail('POLICY_DENIED','Unsupported shared method',403);
  const ctx={kind:'remote_device',principalId:'device:'+r.device_id,projectId:r.project_id};
  const readCtx={kind:'project_agent',projectId:r.project_id,principalId:'agent:'+r.project_id};
  const page={...(a.limit!==undefined?{limit:a.limit}:{}),...(a.cursor!==undefined?{cursor:a.cursor}:{})};
  switch(method){
   case 'get_companion_capabilities':return {mode:'shared_coordination',projectUuid:r.project_uuid,deviceId:r.device_id,permission:r.permission,hostDiscovery:'not_tested',remoteExecution:false,offlineWrites:false};
   case 'get_foundation_status':return foundationFor(r.project_id);
   case 'list_missions':return missions.list(ctx,page);
   case 'read_mission':return missions.read(ctx,a.missionId);
   case 'resume_mission':{const v=missions.resume(readCtx,a.missionId);return {...v,authorityBaseline:v.liveBaseline,liveBaseline:null,baselineChanged:true,remoteExecution:false,limitations:[...v.limitations,'Authority workspace is not the device clone; remote execution and ownership remain blocked.']};}
   case 'list_mission_results':return {items:missions.results(ctx,a.missionId)};
   case 'list_mission_answers':return missions.questions(ctx,a.missionId,page);
   case 'list_learning':return learning.list(readCtx,{...page,...(a.missionId?{missionId:a.missionId}:{})});
   case 'classify_learning':return learning.classify(readCtx,{...page,...(a.missionId?{missionId:a.missionId}:{})});
  }
  if(r.permission!=='coordinate')fail('POLICY_DENIED','Read-only device',403);
  const {missionId,questionId,idempotencyKey,...input}=a;
  switch(method){
   case 'create_mission':return missions.create(ctx,input,idempotencyKey);
   case 'revise_mission_plan':return missions.revise(ctx,missionId,input,idempotencyKey);
   case 'bind_mission_session':return missions.bind(ctx,missionId,input,idempotencyKey);
   case 'open_mission_question':return missions.openQuestion(ctx,a.question,idempotencyKey);
   case 'acknowledge_mission_answer':return missions.acknowledgeQuestion(ctx,questionId,input,idempotencyKey);
   default:fail('POLICY_DENIED','Unsupported mutation',403);
  }
 }
 return {issue,revoke,dispatch,list:p=>list.all(p).map(visible)};
}
function boundedRead(data,path,max){
 const {fullPath}=resolveSafeProjectPath(data,path,{allowMissingLeaf:false}),st=lstatSync(fullPath);
 if(!st.isFile()||st.nlink!==1||st.size>max)throw Error('UNSAFE_SHARED_CONFIG');
 return readFileSync(fullPath,'utf8');
}
export function readSharedListenerConfig(data){
 if(!existsSync(resolveSafeProjectPath(data,'shared-authority.json').fullPath))return null;
 const c=JSON.parse(boundedRead(data,'shared-authority.json',16000));
 if(c.enabled!==true)return null;
 if(!isIP(c.bind)||['0.0.0.0','::'].includes(c.bind)||!Number.isInteger(c.port)||c.port<1024||c.port>65535)throw Error('EXPLICIT_SHARED_BIND_REQUIRED');
 const endpoint=new URL(c.endpoint);
 if(endpoint.protocol!=='https:'||endpoint.pathname!=='/v1/shared'||Number(endpoint.port)!==c.port||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('INVALID_SHARED_ENDPOINT');
 return {bind:c.bind,port:c.port,endpoint:endpoint.href,certificate:boundedRead(data,'shared-authority-cert.pem',32000),key:boundedRead(data,'shared-authority-key.pem',32000)};
}
export function createSharedListener(authority,{certificate,key,onStart=()=>{},onFinish=()=>{}}){
 const server=createServer({cert:certificate,key,minVersion:'TLSv1.2',requestTimeout:10000,headersTimeout:8000,maxHeaderSize:8192},async(req,res)=>{
  onStart();
  const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
  try{
   if(req.method!=='POST'||req.url!=='/v1/shared'){send(404,{code:'NOT_FOUND'});return;}
   if(req.headers.origin||!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')){send(403,{code:'POLICY_DENIED'});return;}
   const chunks=[];let bytes=0;
   for await(const c of req){bytes+=c.length;if(bytes>256000){req.destroy();return;}chunks.push(c);}
   const result=authority.dispatch(req.headers.authorization,JSON.parse(Buffer.concat(chunks).toString('utf8')));
   const serialized=JSON.stringify({result});if(Buffer.byteLength(serialized)>4*1024*1024){send(413,{code:'RESPONSE_TOO_LARGE'});return;}
   send(200,{result});
  }catch(e){const code=typeof e.code==='string'&&/^[A-Z_]+$/.test(e.code)?e.code:'REQUEST_DENIED';if(!res.headersSent&&!res.destroyed)send(Number.isInteger(e.status)&&e.status>=400&&e.status<=599?e.status:400,{code});}
  finally{onFinish();}
 });
 server.maxConnections=16;return server;
}
