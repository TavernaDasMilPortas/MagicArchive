// Documented Antigravity headless transport, with no live invocation at import.
import {spawn} from 'node:child_process';
import {lstatSync,realpathSync} from 'node:fs';
import {delimiter,isAbsolute,join} from 'node:path';
import {digest,fail} from '../domain/commands.mjs';
const safeName=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(v);
export function findAgyExecutable(env=process.env){
 const names=process.platform==='win32'?['agy.exe']:['agy'];
 for(const dir of String(env.PATH??'').split(delimiter)){
  if(!dir||!isAbsolute(dir))continue;
  for(const name of names)try{const path=realpathSync.native(join(dir,name));const st=lstatSync(path);if(st.isFile()&&!st.isSymbolicLink())return path}catch{}
 }
 return null;
}
export function runBoundedProcess(executable,args,{cwd,signal,timeoutMs=120000,maxBytes=1024*1024}={}){
 if(!isAbsolute(executable)||!isAbsolute(cwd))return Promise.reject(Error('Absolute executable and workspace required'));
 return new Promise((resolve,reject)=>{
  let settled=false,out=[],err=[],size=0,forced=null,killTimer=null;
  if(signal?.aborted){reject(Error('Cancelled before launch'));return}
  const allowed=new Set(['path','home','userprofile','appdata','localappdata','temp','tmp','tmpdir','systemroot','windir','comspec','lang','lc_all','xdg_config_home','xdg_cache_home','xdg_data_home']);
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toLowerCase())));
  const child=spawn(executable,args,{cwd,env,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const stop=reason=>{if(!forced&&!settled){forced=reason;try{child.kill()}catch{}killTimer=setTimeout(()=>{if(!settled)try{child.kill('SIGKILL')}catch{}},2000)}};
  const onAbort=()=>stop('cancelled');
  signal?.addEventListener('abort',onAbort,{once:true});
  const timer=setTimeout(()=>stop('timeout'),timeoutMs);
  if(signal?.aborted)onAbort();
  function finish(e,result){if(settled)return;settled=true;clearTimeout(timer);if(killTimer)clearTimeout(killTimer);signal?.removeEventListener('abort',onAbort);e?reject(e):resolve(result)}
  const collect=target=>chunk=>{size+=chunk.length;if(size>maxBytes){stop('output_limit');return}target.push(chunk)};
  child.stdout.on('data',collect(out));child.stderr.on('data',collect(err));
  child.on('error',e=>finish(e));
  child.on('close',(code,exitSignal)=>finish(null,{code,exitSignal,forced,stdout:Buffer.concat(out).toString('utf8'),stderr:Buffer.concat(err).toString('utf8')}));
 });
}
// Positive evidence only: prose containing an identifier is not discovery.
export function listingContains(stdout,kind,id){
 if(typeof stdout!=='string'||!['agents','models'].includes(kind))return false;
 const text=stdout.trim();
 if(text.startsWith('[')||text.startsWith('{')){
  try{
   const data=JSON.parse(text);
   if(!Array.isArray(data)&&(data.error||data.success===false||data.status&&data.status!=='SUCCESS'))return false;
   const rows=Array.isArray(data)?data:data[kind];
   return Array.isArray(rows)&&rows.some(x=>typeof x==='string'?x===id:x&&typeof x==='object'&&!x.error&&x.available!==false&&(x.id??x.name)===id);
  }catch{return false}
 }
 return text.split(/\r?\n/).some(line=>line.trim()===id);
}
export async function invokeDocumentedAgy({executable,workspace,agentName,prompt,signal,runner=runBoundedProcess,modelId=null,effort=null,onInvocation=()=>{}}={}){
 if(!safeName(agentName)||typeof prompt!=='string'||!prompt.trim()||prompt.length>24000)fail('INVALID_INPUT','Bounded agent and prompt required');
 if(modelId!==null&&!/^[a-zA-Z0-9._-]{1,100}$/.test(modelId))fail('INVALID_INPUT','Invalid model identifier');
 if(effort!==null&&!['low','medium','high','xhigh','max'].includes(effort))fail('INVALID_INPUT','Invalid reasoning effort');
 const run=(args,timeoutMs)=>runner(executable,args,{cwd:workspace,signal,timeoutMs,maxBytes:1024*1024});
 const version=await run(['--version'],15000);
 if(version.code!==0||version.forced)fail('CAPABILITY_UNAVAILABLE','Antigravity CLI version unavailable',503);
 const hostVersion=version.stdout.match(/\b\d+\.\d+\.\d+\b/)?.[0];
 if(!hostVersion)fail('CAPABILITY_UNAVAILABLE','Unknown CLI version format',503);
 const discovery=await run(['agents'],20000);
 // Listing evidence is exact-name bounded, not an arbitrary caller assertion.
 if(discovery.code!==0||discovery.forced||!listingContains(discovery.stdout,'agents',agentName))fail('CAPABILITY_UNAVAILABLE','Custom Agent not observed in CLI discovery',503);
 if(modelId!==null){
  const models=await run(['models'],20000);
  if(models.code!==0||models.forced||!listingContains(models.stdout,'models',modelId))fail('CAPABILITY_UNAVAILABLE','Requested model not observed',503);
 }
 if(signal?.aborted)fail('POLICY_DENIED','Cancelled before model invocation',403);
 const args=['-p',prompt,'--agent',agentName,'--mode','plan','--output-format','json',...(modelId?['--model',modelId]:[]),...(effort?['--effort',effort]:[])];
 // Core rechecks its authorization after the potentially slow discovery probes.
 onInvocation();
 if(signal?.aborted)fail('POLICY_DENIED','Cancelled before model invocation',403);
 const result=await run(args,120000);
 if(result.forced||result.code!==0) return {state:'recovery_required',reason:result.forced==='cancelled'?'local_process_stopped_host_effect_unverified':result.forced??'host_exit_nonzero',hostVersion,hostExecutionVerified:false};
 let envelope;try{envelope=JSON.parse(result.stdout)}catch{return {state:'recovery_required',reason:'host_output_unrecognized',hostVersion,hostExecutionVerified:false}}
 if(envelope.status!=='SUCCESS'||typeof envelope.conversation_id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(envelope.conversation_id)||typeof envelope.response!=='string'||!envelope.response.trim())return {state:'recovery_required',reason:'host_completion_unverified',hostVersion,hostExecutionVerified:false};
 return {state:'completed',hostVersion,agentName,externalRunRef:envelope.conversation_id,promptDigest:digest(prompt),discoveryDigest:digest(discovery.stdout),summaryDigest:digest(envelope.response),response:envelope.response.slice(0,12000),responseTruncated:envelope.response.length>12000,modelRequested:modelId,effortRequested:effort,observedModel:null,hostExecutionVerified:runner===runBoundedProcess,provenance:runner===runBoundedProcess?'core_owned_cli_process':'deterministic_fixture'};
}
