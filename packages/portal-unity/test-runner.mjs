import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join,relative} from 'node:path';
import {resolveSafeProjectPath} from '../project-kit/safe-path.mjs';
import {acquireManagedUnityExecution} from './execution-lock.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const MAX_REPORT=8*1024*1024,MAX_OUTPUT=1024*1024;
const env=()=>{
 const allowed=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive','xdg_config_home','xdg_data_home','xdg_cache_home']);
 return {...Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toLowerCase()))),UNITY_NON_INTERACTIVE:'1',UNITY_NO_PAGER:'1',UNITY_NO_UPDATE_CHECK:'1',UNITY_NO_CRASH_REPORT:'1'};
};
function attrs(s){
 const result=Object.create(null);
 const re=/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
 let pos=0;
 while(pos<s.length){
  if(!s.slice(pos).trim())break;
  re.lastIndex=pos;const m=re.exec(s);
  if(!m||Object.hasOwn(result,m[1]))throw Error('Invalid XML attributes');
  result[m[1]]=m[2]??m[3];pos=re.lastIndex;
 }
 return result;
}
// Narrow, fail-closed NUnit 3 summary reader. No DTD, entity resolution,
// external files or raw test names/logs returned. Unknown formats are not proofs.
export function readNUnitSummary(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length>MAX_REPORT||!bytes.length)throw Error('Invalid report size');
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');
 const counts={Passed:0,Failed:0,Skipped:0,Inconclusive:0};
 const stack=[];let root=null,closed=false,pos=0,tags=0;
 while(pos<xml.length){
  const i=xml.indexOf('<',pos);
  const end=i<0?xml.length:i;
  if(!stack.length&&xml.slice(pos,end).trim())throw Error('Unexpected XML text');
  if(i<0)break;
  if(xml.startsWith('<!--',i)){const e=xml.indexOf('-->',i+4);if(e<0)throw Error('Unclosed comment');pos=e+3;continue}
  if(xml.startsWith('<![CDATA[',i)){const e=xml.indexOf(']]>',i+9);if(!stack.length||e<0)throw Error('Invalid CDATA');pos=e+3;continue}
  if(xml.startsWith('<?xml ',i)&&!root&&i===0){const e=xml.indexOf('?>',i+6);if(e<0)throw Error('Invalid declaration');pos=e+2;continue}
  if(xml[i+1]==='!'||xml[i+1]==='?')throw Error('Unsupported XML declaration');
  let e=i+1,quote=null;
  for(;e<xml.length;e++){const c=xml[e];if(quote){if(c===quote)quote=null}else if(c==='"'||c==="'")quote=c;else if(c==='>')break;else if(c==='<')throw Error('Malformed XML')}
  if(e===xml.length||++tags>200000)throw Error('XML incomplete or too complex');
  const tag=xml.slice(i+1,e);pos=e+1;
  if(tag.startsWith('/')){
   const name=tag.slice(1).trim();if(stack.pop()!==name)throw Error('Unbalanced XML');if(!stack.length)closed=true;continue;
  }
  const self=/\/\s*$/.test(tag),body=self?tag.replace(/\/\s*$/,''):tag;
  const m=body.match(/^([A-Za-z_][\w:.-]*)([\s\S]*)$/);if(!m)throw Error('Unknown XML tag');
  const name=m[1],a=attrs(m[2]);
  if(!stack.length){if(root||closed||name!=='test-run')throw Error('NUnit test-run required');root=a}
  if(name==='test-case'){if(!stack.includes('test-suite')||!Object.hasOwn(counts,a.result))throw Error('Unknown NUnit case result');counts[a.result]++}
  if(!self){if(stack.length>=64)throw Error('XML nesting limit');stack.push(name)}else if(!stack.length)closed=true;
 }
 if(!root||!closed||stack.length)throw Error('Incomplete NUnit report');
 const num=k=>{const v=root[k];if(!/^\d{1,7}$/.test(v??''))throw Error('Missing NUnit summary count');return Number(v)};
 const result={total:num('total'),passed:num('passed'),failed:num('failed'),skipped:num('skipped'),inconclusive:num('inconclusive')};
 if(result.total!==Object.values(counts).reduce((x,y)=>x+y,0)||result.passed!==counts.Passed||result.failed!==counts.Failed||result.skipped!==counts.Skipped||result.inconclusive!==counts.Inconclusive)throw Error('NUnit counts contradict case evidence');
 if(!['Passed','Failed','Skipped','Inconclusive'].includes(root.result))throw Error('Unknown NUnit verdict');
 if(root.result==='Passed'&&result.failed||root.result==='Failed'&&!result.failed)throw Error('NUnit verdict contradicts cases');
 return {...result,verdict:root.result};
}
function processRun(args,{cwd,timeoutMs}){
 return new Promise(resolve=>{
  const child=spawn('unity',args,{cwd,env:env(),shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let output=[],stderr=[],size=0,timedOut=false,overflow=false,done=false,grace=null;
  const finish=x=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(grace);resolve(x)};
  const terminate=()=>{try{child.kill()}catch{};if(!grace)grace=setTimeout(()=>{child.stdout?.destroy();child.stderr?.destroy();child.unref();finish({exitCode:null,error:'termination_unconfirmed',stdout:Buffer.concat(output),stderr:Buffer.concat(stderr),uncertain:true})},5000)};
  const timer=setTimeout(()=>{timedOut=true;terminate()},timeoutMs);
  const consume=(chunk,arr)=>{size+=chunk.length;if(size>MAX_OUTPUT){overflow=true;terminate();return}arr.push(chunk)};
  child.stdout?.on('data',b=>consume(b,output));child.stderr?.on('data',b=>consume(b,stderr));
  child.on('error',()=>finish({exitCode:null,error:'process_error',stdout:Buffer.concat(output),stderr:Buffer.concat(stderr),uncertain:true}));
  child.on('close',(code,signal)=>finish({exitCode:code,error:timedOut?'timeout':overflow?'output_limit':signal?'signal':null,stdout:Buffer.concat(output),stderr:Buffer.concat(stderr),uncertain:timedOut||overflow||!!signal||code===14}));
 });
}
export async function runUnityTests({root,reportPath,mode,timeoutSeconds},{probe=spawnSync,execute=processRun}={}){
 if(!['EditMode','PlayMode'].includes(mode)||!Number.isInteger(timeoutSeconds)||timeoutSeconds<30||timeoutSeconds>900)throw Error('Invalid test mode or timeout');
 const notExecuted=reason=>({status:'not_executed',reason,uncertain:false,report:null,executionAuthorized:false});
 const canonical=realpathSync.native(root);
 const safe=rel=>resolveSafeProjectPath(canonical,rel,{allowMissingLeaf:false}).fullPath;
 let editorVersion;
 try{
  const p=safe('ProjectSettings/ProjectVersion.txt'),s=lstatSync(p);
  if(!s.isFile()||s.nlink!==1||s.size>16384)return notExecuted('project_version_unavailable');
  editorVersion=readFileSync(p,'utf8').match(/^m_EditorVersion:\s*(\d+\.\d+\.\d+[abfp]\d+)\s*$/m)?.[1];
  const manifest=safe('Packages/manifest.json'),ms=lstatSync(manifest);
  if(!ms.isFile()||ms.nlink!==1||ms.size>1048576||!Object.hasOwn(JSON.parse(readFileSync(manifest,'utf8')).dependencies??{},'com.unity.test-framework'))return notExecuted('test_framework_not_declared');
 }catch{return notExecuted('unity_project_metadata_unavailable')}
 if(!editorVersion||existsSync(join(canonical,'Temp','UnityLockfile')))return notExecuted('editor_version_or_lock');
 if(existsSync(reportPath))return notExecuted('report_path_already_exists');
 const run=args=>probe('unity',args,{cwd:canonical,env:env(),encoding:'utf8',timeout:8000,maxBuffer:256*1024,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
 const v=run(['--version']),h=run(['test','--help']);
 const cliVersion=v?.status===0&&!v.error?String(v.stdout).match(/\b\d+\.\d+\.\d+(?:[-+][\w.-]+)?\b/)?.[0]:null;
 const help=String(h?.stdout??'')+'\n'+String(h?.stderr??'');
 if(!cliVersion||h?.status!==0||h.error||!['--mode','--output','--editor-version','--timeout','--format'].every(f=>new RegExp('(?:^|[\\s,])'+f+'(?:[\\s,=<]|$)','m').test(help)))return notExecuted('required_cli_flags_unobserved');
 if(existsSync(join(canonical,'Temp','UnityLockfile')))return notExecuted('editor_lock_detected');
 const args=['test',canonical,'--mode',mode,'--output',reportPath,'--editor-version',editorVersion,'--timeout',String(timeoutSeconds),'--format','json'];
 // The real CLI and Editor bridge share one OS-user cooperative lock.
 // Injected test executors do not launch Unity and use no machine lock.
 const guard=execute===processRun?acquireManagedUnityExecution({root:canonical}):null;
 if(guard&&!guard.acquired)return notExecuted(guard.reason);
 const startedAt=Date.now();
 let proc;
 try{proc=await execute(args,{cwd:canonical,timeoutMs:(timeoutSeconds+30)*1000})}
 catch(err){/* Unknown child lifetime: retain the lock. */throw err}
 if(guard&&!proc.error&&!proc.uncertain&&!existsSync(join(canonical,'Temp','UnityLockfile')))guard.release();
 const evidence={cliVersion,editorVersion,mode,exitCode:proc.exitCode,stdoutHash:sha(proc.stdout??''),stderrHash:sha(proc.stderr??''),argsHash:sha(JSON.stringify(args)),helpHash:sha(help)};
 const bad=(reason,uncertain=false)=>({status:'infrastructure_error',reason,uncertain,evidence,report:null});
 if(proc.error||proc.uncertain)return bad(proc.error??'process_uncertain',true);
 if(existsSync(join(canonical,'Temp','UnityLockfile')))return bad('editor_lock_after_test',true);
 let bytes,summary;
 try{
  const s=lstatSync(reportPath);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>MAX_REPORT||s.mtimeMs<startedAt-2000)throw Error('Invalid or stale report');
  bytes=readFileSync(reportPath);if(bytes.length!==s.size)throw Error('Changed report');
  summary=readNUnitSummary(bytes);
 }catch{return bad('missing_or_invalid_nunit_report')}
 const report={sha256:sha(bytes),bytes:bytes.length,summary};
 let envelope;try{envelope=JSON.parse(Buffer.from(proc.stdout??'').toString('utf8'))}catch{return {...bad('invalid_cli_envelope'),report}}
 if(envelope?.command!=='test'||typeof envelope.success!=='boolean'||!Array.isArray(envelope.errors))return {...bad('invalid_cli_envelope'),report};
 if(proc.exitCode===8&&envelope.success===false&&envelope.errors.some(e=>e?.code==='TESTS_FAILED')&&summary.failed>0&&summary.verdict==='Failed')return {status:'failed',reason:'tests_failed',uncertain:false,evidence,report};
 if(proc.exitCode===0&&envelope.success===true&&!envelope.errors.length&&summary.total>0&&summary.passed===summary.total&&summary.verdict==='Passed')return {status:'passed',reason:'all_reported_cases_passed',uncertain:false,evidence,report};
 if(proc.exitCode===0&&envelope.success===true&&!envelope.errors.length&&!summary.failed)return {status:'not_executed',reason:'empty_or_incomplete_suite',uncertain:false,evidence,report};
 return {...bad('cli_and_report_verdict_mismatch'),report};
}
