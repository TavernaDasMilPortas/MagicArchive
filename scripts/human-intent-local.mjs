// Imported only by the trusted desktop installer. No standalone CLI auto-approval.
// The existing local OS account/admin-token boundary is not a sandbox against
// arbitrary code already executing as that same account.
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readLiveServiceLock} from './service-lock.mjs';
import {computeRuntimeFingerprint} from './setup-runtime.mjs';
import {verifyLocalPilotCore} from './pilot-workspace-autostart.mjs';
const runtime=realpathSync.native(fileURLToPath(new URL('..',import.meta.url)));
function safeFile(path,max){
 const st=lstatSync(path);
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>max)throw Error('UNSAFE_LOCAL_AUTHORITY_FILE');
 return readFileSync(path,'utf8');
}
export async function localHumanIntent({dataDir,projectId,intentId,decision=null,previewHash,expectedRevision,decisionNonce,privateInput=null}={}){
 if(!/^project-[a-f0-9]{16}$/.test(projectId??'')||!/^intent-[a-f0-9-]{36}$/.test(intentId??''))throw Error('INVALID_INTENT_BINDING');
 if(decision!==null&&(!['approve','decline'].includes(decision)||!/^[a-f0-9]{64}$/.test(previewHash??'')||!/^[a-f0-9]{64}$/.test(decisionNonce??'')||!Number.isSafeInteger(expectedRevision)||expectedRevision<1))throw Error('INVALID_INTENT_DECISION');
 const data=realpathSync.native(resolve(dataDir));
 const cfg=JSON.parse(safeFile(join(data,'projects',projectId+'.json'),65536));
 const lock=readLiveServiceLock(data);
 if(cfg.projectId!==projectId||typeof cfg.root!=='string'||!lock||lock.status!=='live'||lock.demo||!Number.isInteger(lock.port)||lock.port<1||lock.port>65535||(cfg.port??47831)!==lock.port||typeof lock.bootId!=='string')throw Error('CORE_IDENTITY_UNVERIFIED');
 if(!await verifyLocalPilotCore({...cfg,port:lock.port,sourceCommit:cfg.sourceCommit??'activated'},lock))throw Error('CORE_IDENTITY_UNVERIFIED');
 const token=safeFile(join(data,'token'),256).trim();
 if(!/^[a-f0-9]{64}$/.test(token))throw Error('LOCAL_AUTHORITY_UNAVAILABLE');
 const base='http://127.0.0.1:'+lock.port;
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const health=await fetch(base+'/api/health/fast',{headers,redirect:'error',signal:AbortSignal.timeout(5000)}).then(x=>x.json());
 if(!health.ok||health.identityVerified!==true||health.bootId!==lock.bootId||health.runtimeFingerprint!==computeRuntimeFingerprint(runtime)||realpathSync.native(health.installRoot)!==runtime||health.schemaVersion<42)throw Error('CORE_IDENTITY_UNVERIFIED');
 const q='?project='+encodeURIComponent(projectId);
 const result=await fetch(base+'/api/v1/human-intents'+(decision?'/decide'+q:q+'&decisionPreview=1&intentId='+encodeURIComponent(intentId)),{headers,method:decision?'POST':'GET',...(decision?{body:JSON.stringify({intentId,expectedRevision,previewHash,decision,decisionNonce})}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});
 const body=await result.json();
 if(!result.ok||body.projectId!==projectId||body.intentId!==intentId)throw Error('LOCAL_INTENT_FAILED');
 if(body.state==='approved'&&['canonical_contribution_authorization','canonical_integration_authorization','canonical_expedition_control'].includes(body.receipt?.kind)&&decision==='approve'){
  const applied=await fetch(base+'/api/v1/human-intents/apply-contribution'+q,{headers,method:'POST',body:JSON.stringify({intentId}),redirect:'error',signal:AbortSignal.timeout(360000)});
  const effect=await applied.json();
  return {...body,effect:applied.ok?effect:{state:'approved_not_applied',code:effect.error?.code??'APPLY_FAILED'}};
 }
 if(body.state==='approved'&&['canonical_native_run_authorization','canonical_native_cancel_authorization','canonical_native_reconcile_authorization'].includes(body.receipt?.kind)&&decision==='approve'){
  const applied=await fetch(base+'/api/v1/human-intents/apply-native'+q,{headers,method:'POST',body:JSON.stringify({intentId}),redirect:'error',signal:AbortSignal.timeout(15000)});
  const effect=await applied.json();
  return {...body,effect:applied.ok?effect:{state:'approved_not_started',code:effect.error?.code??'APPLY_FAILED'}};
 }
 if(body.state==='approved'&&body.receipt?.kind==='canonical_learning_authorization'&&decision==='approve'){
  const applied=await fetch(base+'/api/v1/human-intents/apply-learning'+q,{headers,method:'POST',body:JSON.stringify({intentId,...(privateInput!==null?{privateInput}:{})}),redirect:'error',signal:AbortSignal.timeout(360000)});const effect=await applied.json();return {...body,effect:applied.ok?effect:{state:'recovery_required',code:effect.error?.code??'APPLY_FAILED'}};
 }
 if(body.state==='approved'&&body.receipt?.kind==='canonical_foundation_authorization'&&decision==='approve'){
  const applied=await fetch(base+'/api/v1/human-intents/apply-foundation'+q,{headers,method:'POST',body:JSON.stringify({intentId}),redirect:'error',signal:AbortSignal.timeout(30000)});const effect=await applied.json();return {...body,effect:applied.ok?effect:{state:'approved_not_applied',code:effect.error?.code??'APPLY_FAILED'}};
 }
 if(body.state==='approved'&&body.receipt?.kind==='canonical_projection_authorization'&&decision==='approve'){
  const applied=await fetch(base+'/api/v1/human-intents/apply-projection'+q,{headers,method:'POST',body:JSON.stringify({intentId}),redirect:'error',signal:AbortSignal.timeout(15000)});
  const effect=await applied.json();
  return {...body,effect:applied.ok?{state:effect.state,materializationId:effect.materializationId,hostDiscoveryStatus:effect.hostDiscoveryStatus}:{state:'recovery_required',code:effect.error?.code??'APPLY_FAILED'}};
 }
 return body;
}
