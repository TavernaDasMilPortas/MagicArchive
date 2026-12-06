import {spawn} from 'node:child_process';
import {lstatSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {digest} from '../domain/commands.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const IMAGE=/^sha256:[a-f0-9]{64}$/;
const MAX=128*1024;
const BOOTSTRAP=String.raw`
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const root='/tmp/magicarchive-candidate';
 fs.mkdirSync(root,{mode:0o700});
 for(const f of input.files){
  const dst=path.resolve(root,f.path);
  if(!dst.startsWith(root+'/'))throw Error('path');
  fs.mkdirSync(path.dirname(dst),{recursive:true});
  fs.writeFileSync(dst,f.content,{flag:'wx',mode:0o400});
 }
 const mod=await import(pathToFileURL(path.join(root,input.entrypoint)).href);
 if(typeof mod.run!=='function')throw Error('run export required');
 const output=await mod.run(input.input);
 process.stdout.write(JSON.stringify(output));
})().catch(()=>{process.exitCode=1});
`;
const PROBE=String.raw`
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8').trim();
let rootWrite=false;
try{fs.writeFileSync('/magicarchive-probe','x',{flag:'wx'});rootWrite=true}catch{}
const status=read('/proc/self/status');
const net=fs.readdirSync('/sys/class/net').sort();
const [quota,period]=read('/sys/fs/cgroup/cpu.max').split(' ');
const memory=read('/sys/fs/cgroup/memory.max'),pids=read('/sys/fs/cgroup/pids.max');
process.stdout.write(JSON.stringify({uid:process.getuid(),rootWrite,network:net,capEff:status.match(/^CapEff:\s*(\w+)$/m)?.[1],noNewPrivs:status.match(/^NoNewPrivs:\s*(\d+)$/m)?.[1],seccomp:status.match(/^Seccomp:\s*(\d+)$/m)?.[1],memory,pids,quota,period,secretAbsent:!Object.keys(process.env).some(k=>/MAGICARCHIVE|TOKEN|SECRET|PASSWORD/i.test(k)),socketAbsent:!fs.existsSync('/var/run/docker.sock')}));
`;
export function schemaMatches(schema,v,depth=0){
 if(depth>8)return false;
 if(schema.type==='object'){
  if(!v||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype)return false;
  return Object.keys(v).every(k=>Object.hasOwn(schema.properties,k)&&schemaMatches(schema.properties[k],v[k],depth+1))&&schema.required.every(k=>Object.hasOwn(v,k));
 }
 if(schema.type==='array')return Array.isArray(v)&&v.length<=1024&&v.every(x=>schemaMatches(schema.items,x,depth+1));
 if(schema.type==='null')return v===null;
 if(schema.type==='integer')return Number.isSafeInteger(v);
 if(schema.type==='number')return typeof v==='number'&&Number.isFinite(v);
 if(schema.type==='string')return typeof v==='string'&&v.length<=32768;
 return schema.type==='boolean'&&typeof v==='boolean';
}
export function sandboxEligible(pkg){
 const m=pkg.manifest;
 if(m.runtime!=='node'||!m.entrypoint.endsWith('.mjs')||m.permissions.network||m.permissions.readPaths.length||m.permissions.writePaths.length||m.risk!=='R0')return false;
 return pkg.files.every(f=>/\.(?:mjs|js|cjs|json)$/.test(f.path))&&m.timeoutMs>=1000&&m.maxMemoryMiB>=64&&m.maxMemoryMiB<=512;
}
function runProcess(exe,args,opts){
 return new Promise(resolve=>{
  const child=spawn(exe,args,{...opts,stdio:['pipe','pipe','pipe']});
  let stdout=[],stderr=[],size=0,error=null,finished=false,grace=null;
  const finish=status=>{if(finished)return;finished=true;clearTimeout(timer);clearTimeout(grace);resolve({status,error,stdout:Buffer.concat(stdout).toString('utf8'),stderr:Buffer.concat(stderr).toString('utf8')})};
  const stop=code=>{if(error)return;error={code};try{child.kill()}catch{};grace=setTimeout(()=>{child.stdin?.destroy();child.stdout?.destroy();child.stderr?.destroy();child.unref();finish(null)},3000)};
  const timer=setTimeout(()=>stop('ETIMEDOUT'),opts.timeout);
  const append=(b,target)=>{size+=b.length;if(size>opts.maxBuffer){stop('OUTPUT_LIMIT');return}target.push(b)};
  child.stdout.on('data',b=>append(b,stdout));child.stderr.on('data',b=>append(b,stderr));
  child.stdin.on('error',()=>{});child.on('error',e=>{error={code:e.code??'SPAWN_ERROR'};finish(null)});
  child.on('close',code=>finish(code));child.stdin.end(opts.input??'');
 });
}
export function openRootlessSandbox({imageId,runner=runProcess,platform=process.platform,uid=process.getuid?.(),socketCheck=(p,u)=>{const st=lstatSync(p);return st.isSocket()&&st.uid===u}}={}){
 const unavailable=reason=>({status:'not_executed',reason,isolationVerified:false});
 const socket='/run/user/'+uid+'/docker.sock';
 if(platform!=='linux'||!Number.isSafeInteger(uid)||uid<=0||!IMAGE.test(imageId??''))return {probe:()=>unavailable('approved_rootless_linux_runtime_required'),execute:()=>unavailable('approved_rootless_linux_runtime_required')};
 try{if(!socketCheck(socket,uid))throw Error()}catch{return {probe:()=>unavailable('local_rootless_socket_unavailable'),execute:()=>unavailable('local_rootless_socket_unavailable')}}
 // Fixed local engine; never honor DOCKER_HOST, contexts, credential helpers
 // or remote endpoints supplied by the candidate. No mounts or host env.
 const invoke=async(args,{input,timeout=10000}={})=>{
  try{
   const result=await runner('/usr/bin/docker',['--host','unix://'+socket,...args],{input,encoding:'utf8',timeout,maxBuffer:MAX,shell:false,windowsHide:true,env:{PATH:'/usr/bin:/bin',HOME:'/nonexistent',DOCKER_CONFIG:'/nonexistent'},stdio:['pipe','pipe','pipe']});
   const out=String(result.stdout??''),err=String(result.stderr??'');
   return {ok:result.status===0&&!result.error,exitCode:Number.isInteger(result.status)?result.status:null,error:result.error?.code??null,out,stdoutHash:sha(out),stderrHash:sha(err)};
  }catch{return {ok:false,exitCode:null,error:'invoke_failed',out:'',stdoutHash:sha(''),stderrHash:sha('')}}
 };
 async function engine(){
  const info=await invoke(['info','--format','{{json .}}']);
  const image=await invoke(['image','inspect',imageId,'--format','{{json .}}']);
  try{
   const i=JSON.parse(info.out),im=JSON.parse(image.out);
   if(!info.ok||!image.ok||!i.SecurityOptions?.some(x=>x==='name=rootless')||String(i.CgroupVersion)!=='2'||i.MemoryLimit!==true||i.CpuCfsQuota!==true||i.PidsLimit!==true||im.Id!==imageId||im.Os!=='linux'||Object.keys(im.Config?.Volumes??{}).length)return null;
   return {engineVersion:i.ServerVersion??null,imageId,rootless:true,cgroupVersion:2};
  }catch{return null}
 }
 async function run(script,payload,limits){
  const name='magicarchive-trial-'+randomUUID();
  const args=['run','--rm','--pull=never','--name',name,'--interactive','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--user','65534:65534','--pids-limit=32','--cpus=1','--memory='+limits.memory+'m','--memory-swap='+limits.memory+'m','--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=16m,mode=1777','--workdir','/tmp','--entrypoint','node',imageId,'-e',script];
  const result=await invoke(args,{input:payload,timeout:limits.timeout});
  // --rm is best effort. On any ambiguous or failed exit, remove only this
  // randomly named job, then check that no matching container remains.
  let remaining=await invoke(['ps','-a','--filter','name=^/'+name+'
 }
 async function probe(memory=64){
  const identity=await engine();if(!identity)return unavailable('rootless_engine_image_or_limits_unavailable');
  const p=await run(PROBE,'',{memory,timeout:15000});
  if(!p.cleanup)return {status:'recovery_required',reason:'probe_cleanup_unconfirmed',isolationVerified:false};
  let a;try{a=JSON.parse(p.out)}catch{return unavailable('probe_output_invalid')}
  if(!p.ok||a.uid!==65534||a.rootWrite!==false||JSON.stringify(a.network)!=='["lo"]'||!/^0+$/.test(a.capEff??'')||a.noNewPrivs!=='1'||a.seccomp!=='2'||Number(a.memory)!==memory*1024*1024||Number(a.pids)!==32||!Number.isFinite(Number(a.quota))||Number(a.quota)<=0||Number(a.period)<=0||Number(a.quota)>Number(a.period)||a.secretAbsent!==true||a.socketAbsent!==true)return unavailable('runtime_controls_not_observed');
  const evidence={...identity,limits:{memoryMiB:memory,pids:32,cpus:1},probeHash:digest(a),probeStdoutHash:p.stdoutHash};
  return {status:'controls_observed',isolationVerified:true,evidence,environmentHash:digest(evidence)};
 }
 async function execute(pkg,input){
  if(!sandboxEligible(pkg)||!schemaMatches(pkg.manifest.inputSchema,input)||Buffer.byteLength(JSON.stringify(input))>32768)return unavailable('unsupported_package_or_input');
  const observed=await probe(pkg.manifest.maxMemoryMiB);
  if(!observed.isolationVerified)return observed;
  const result=await run(BOOTSTRAP,JSON.stringify({files:pkg.files.map(({path,content})=>({path,content})),entrypoint:pkg.manifest.entrypoint,input}),{memory:pkg.manifest.maxMemoryMiB,timeout:pkg.manifest.timeoutMs+3000});
  const evidence={...observed.evidence,environmentHash:observed.environmentHash,exitCode:result.exitCode,stdoutHash:result.stdoutHash,stderrHash:result.stderrHash};
  if(!result.cleanup)return {status:'recovery_required',reason:'candidate_cleanup_unconfirmed',isolationVerified:true,evidence};
  if(!result.ok)return {status:'failed',reason:'candidate_failed_or_timed_out',isolationVerified:true,evidence};
  let output;try{output=JSON.parse(result.out)}catch{return {status:'failed',reason:'invalid_output',isolationVerified:true,evidence}}
  if(!schemaMatches(pkg.manifest.outputSchema,output))return {status:'failed',reason:'output_schema_mismatch',isolationVerified:true,evidence};
  return {status:'observed',isolationVerified:true,evidence,output};
 }
 return {probe,execute};
}
,'--format','{{.Names}}']);
  if(!remaining.ok||remaining.out.trim()){
   await invoke(['rm','-f',name]);
   remaining=await invoke(['ps','-a','--filter','name=^/'+name+'
 }
 function probe(memory=64){
  const identity=engine();if(!identity)return unavailable('rootless_engine_image_or_limits_unavailable');
  const p=run(PROBE,'',{memory,timeout:15000});
  if(!p.cleanup)return {status:'recovery_required',reason:'probe_cleanup_unconfirmed',isolationVerified:false};
  let a;try{a=JSON.parse(p.out)}catch{return unavailable('probe_output_invalid')}
  if(!p.ok||a.uid!==65534||a.rootWrite!==false||JSON.stringify(a.network)!=='["lo"]'||!/^0+$/.test(a.capEff??'')||a.noNewPrivs!=='1'||a.seccomp!=='2'||Number(a.memory)!==memory*1024*1024||Number(a.pids)!==32||!Number.isFinite(Number(a.quota))||Number(a.quota)<=0||Number(a.period)<=0||Number(a.quota)>Number(a.period)||a.secretAbsent!==true||a.socketAbsent!==true)return unavailable('runtime_controls_not_observed');
  const evidence={...identity,limits:{memoryMiB:memory,pids:32,cpus:1},probeHash:digest(a),probeStdoutHash:p.stdoutHash};
  return {status:'controls_observed',isolationVerified:true,evidence,environmentHash:digest(evidence)};
 }
 function execute(pkg,input){
  if(!sandboxEligible(pkg)||!schemaMatches(pkg.manifest.inputSchema,input)||Buffer.byteLength(JSON.stringify(input))>32768)return unavailable('unsupported_package_or_input');
  const observed=probe(pkg.manifest.maxMemoryMiB);
  if(!observed.isolationVerified)return observed;
  const result=run(BOOTSTRAP,JSON.stringify({files:pkg.files.map(({path,content})=>({path,content})),entrypoint:pkg.manifest.entrypoint,input}),{memory:pkg.manifest.maxMemoryMiB,timeout:pkg.manifest.timeoutMs+3000});
  const evidence={...observed.evidence,environmentHash:observed.environmentHash,exitCode:result.exitCode,stdoutHash:result.stdoutHash,stderrHash:result.stderrHash};
  if(!result.cleanup)return {status:'recovery_required',reason:'candidate_cleanup_unconfirmed',isolationVerified:true,evidence};
  if(!result.ok)return {status:'failed',reason:'candidate_failed_or_timed_out',isolationVerified:true,evidence};
  let output;try{output=JSON.parse(result.out)}catch{return {status:'failed',reason:'invalid_output',isolationVerified:true,evidence}}
  if(!schemaMatches(pkg.manifest.outputSchema,output))return {status:'failed',reason:'output_schema_mismatch',isolationVerified:true,evidence};
  return {status:'observed',isolationVerified:true,evidence,output};
 }
 return {probe,execute};
}
,'--format','{{.Names}}']);
  }
  // Any unconfirmed termination of the client can race creation after cleanup.
  const cleanup=remaining.ok&&!remaining.out.trim()&&result.error===null;
  return {...result,cleanup};
 }
 function probe(memory=64){
  const identity=engine();if(!identity)return unavailable('rootless_engine_image_or_limits_unavailable');
  const p=run(PROBE,'',{memory,timeout:15000});
  if(!p.cleanup)return {status:'recovery_required',reason:'probe_cleanup_unconfirmed',isolationVerified:false};
  let a;try{a=JSON.parse(p.out)}catch{return unavailable('probe_output_invalid')}
  if(!p.ok||a.uid!==65534||a.rootWrite!==false||JSON.stringify(a.network)!=='["lo"]'||!/^0+$/.test(a.capEff??'')||a.noNewPrivs!=='1'||a.seccomp!=='2'||Number(a.memory)!==memory*1024*1024||Number(a.pids)!==32||!Number.isFinite(Number(a.quota))||Number(a.quota)<=0||Number(a.period)<=0||Number(a.quota)>Number(a.period)||a.secretAbsent!==true||a.socketAbsent!==true)return unavailable('runtime_controls_not_observed');
  const evidence={...identity,limits:{memoryMiB:memory,pids:32,cpus:1},probeHash:digest(a),probeStdoutHash:p.stdoutHash};
  return {status:'controls_observed',isolationVerified:true,evidence,environmentHash:digest(evidence)};
 }
 function execute(pkg,input){
  if(!sandboxEligible(pkg)||!schemaMatches(pkg.manifest.inputSchema,input)||Buffer.byteLength(JSON.stringify(input))>32768)return unavailable('unsupported_package_or_input');
  const observed=probe(pkg.manifest.maxMemoryMiB);
  if(!observed.isolationVerified)return observed;
  const result=run(BOOTSTRAP,JSON.stringify({files:pkg.files.map(({path,content})=>({path,content})),entrypoint:pkg.manifest.entrypoint,input}),{memory:pkg.manifest.maxMemoryMiB,timeout:pkg.manifest.timeoutMs+3000});
  const evidence={...observed.evidence,environmentHash:observed.environmentHash,exitCode:result.exitCode,stdoutHash:result.stdoutHash,stderrHash:result.stderrHash};
  if(!result.cleanup)return {status:'recovery_required',reason:'candidate_cleanup_unconfirmed',isolationVerified:true,evidence};
  if(!result.ok)return {status:'failed',reason:'candidate_failed_or_timed_out',isolationVerified:true,evidence};
  let output;try{output=JSON.parse(result.out)}catch{return {status:'failed',reason:'invalid_output',isolationVerified:true,evidence}}
  if(!schemaMatches(pkg.manifest.outputSchema,output))return {status:'failed',reason:'output_schema_mismatch',isolationVerified:true,evidence};
  return {status:'observed',isolationVerified:true,evidence,output};
 }
 return {probe,execute};
}
