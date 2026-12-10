import {spawnSync} from 'node:child_process';
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {digest,fail} from '../domain/commands.mjs';
import {resolveSafeProjectPath} from '../project-kit/safe-path.mjs';
import {auditUnityMetaPairing,evaluateUnityVerificationState} from './coordination.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const VERSION=/\b(\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?)\b/;
const cliNames=new Set(['command','commands','pipeline','recompile','test','status','job']);
const editorNames=new Set(['editor status','editor.status','editor playmode','editor.playmode','test run','test.run','test status','test.status','recompile','recompile_status','run_tests','test_status','capture','screenshot','profiler','profiler start','profiler stop']);
function envForProbe(){
 // Never inherit MagicArchive credentials or Unity overrides that can trigger
 // install/cloud mutations. Local PATH remains a cooperative trust boundary.
 const allowed=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','xdg_config_home','xdg_data_home','xdg_cache_home','programfiles','programfiles(x86)','programdata','systemdrive']);
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toLowerCase())));
 return {...env,UNITY_NON_INTERACTIVE:'1',UNITY_NO_PAGER:'1',UNITY_NO_UPDATE_CHECK:'1',UNITY_NO_CRASH_REPORT:'1'};
}
function run(runner,root,args){
 try{
  const r=runner('unity',args,{cwd:root,env:envForProbe(),encoding:'utf8',timeout:8000,maxBuffer:2*1024*1024,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  const stdout=String(r?.stdout??''),stderr=String(r?.stderr??'');
  const evidence={exitCode:Number.isInteger(r?.status)?r.status:null,stdoutHash:sha(stdout),stderrHash:sha(stderr),stdoutBytes:Buffer.byteLength(stdout),stderrBytes:Buffer.byteLength(stderr)};
  if(r?.error)return {status:r.error.code==='ENOENT'?'absent':r.error.code==='ETIMEDOUT'?'timeout':'failed',evidence,stdout:''};
  return {status:r.status===0?'observed':'failed',evidence,stdout};
 }catch{return {status:'failed',evidence:null,stdout:''}}
}
function envelope(value,command){
 if(!value||typeof value!=='object'||value.command!==command||typeof value.success!=='boolean'||!Array.isArray(value.errors??[])||!Object.hasOwn(value,'data'))return null;
 return value;
}
function namesFromData(data,allowed){
 // Accept only explicitly named command records in known collection shapes.
 // Unknown JSON layouts remain unavailable rather than guessed from text.
 const rows=Array.isArray(data)?data:Array.isArray(data?.commands)?data.commands:Array.isArray(data?.tools)?data.tools:null;
 if(!rows||rows.length>5000)return {status:'schema_unrecognized',names:[]};
 const names=new Set();
 for(const row of rows){
  if(!row||typeof row!=='object')continue;
  const name=typeof row.name==='string'?row.name:typeof row.command==='string'?row.command:null;
  if(allowed.has(name))names.add(name);
 }
 return {status:'parsed_allowlist_subset',names:[...names].sort()};
}
function readManifest(r,command,allowed){
 if(r.status!=='observed')return {status:r.status,names:[],evidence:r.evidence};
 try{const obj=envelope(JSON.parse(r.stdout),command);if(!obj||obj.success!==true||(obj.errors??[]).length)return {status:'schema_unrecognized',names:[],evidence:r.evidence};return {...namesFromData(obj.data,allowed),evidence:r.evidence}}catch{return {status:'schema_unrecognized',names:[],evidence:r.evidence}}
}
function projectIdentity(root){
 const canonical=realpathSync(root),st=lstatSync(canonical);
 if(!st.isDirectory())throw Error('Invalid project root');
 let editorVersion=null,pipelineDeclared=false,versionHash=null,packageHash=null;
 function read(rel,max){const {fullPath}=resolveSafeProjectPath(canonical,rel,{allowMissingLeaf:false}),s=lstatSync(fullPath);if(!s.isFile()||s.nlink!==1||s.size>max)throw Error('Unsupported file');return readFileSync(fullPath,'utf8')}
 try{const v=read('ProjectSettings/ProjectVersion.txt',16384);versionHash=sha(v);editorVersion=v.match(/^m_EditorVersion:\s*([\w.+-]{1,64})/m)?.[1]??null}catch{}
 try{const m=read('Packages/manifest.json',1024*1024);packageHash=sha(m);pipelineDeclared=Object.keys(JSON.parse(m).dependencies??{}).some(k=>k==='com.unity.pipeline')}catch{}
 return {root:canonical,rootFingerprint:digest({root:canonical,dev:st.dev,ino:st.ino}),editorVersion,pipelineDeclared,versionHash,packageHash};
}
export function portalProjectFingerprint(root){const {root:_,...identity}=projectIdentity(root);return digest(identity)}
export function probeUnityPortal(root,{runner=spawnSync,now=()=>new Date().toISOString()}={}){
 const identity=projectIdentity(root),projectFingerprint=portalProjectFingerprint(root);
 const v=run(runner,identity.root,['--version']),version=v.status==='observed'?v.stdout.match(VERSION)?.[1]??null:null;
 const notTested={status:'not_tested',names:[],evidence:null};
 let cli=notTested,editor=notTested,helpEvidence=[];
 if(version){
  const h=run(runner,identity.root,['--help']);
  const helpNames=[...cliNames].filter(n=>new RegExp('(?:^|\\s)'+n+'(?:\\s|$)','m').test(h.stdout));
  helpEvidence.push({command:'--help',status:h.status,observedNames:h.status==='observed'?helpNames:[],evidence:h.evidence});
  if(h.status==='observed'&&helpNames.includes('commands'))cli=readManifest(run(runner,identity.root,['commands','--format','json']),'commands',cliNames);
  if(identity.editorVersion&&h.status==='observed'&&helpNames.includes('command'))editor=readManifest(run(runner,identity.root,['command','--project-path',identity.root,'--format','json']),'command',editorNames);
  for(const op of ['recompile','test'].filter(n=>cli.names.includes(n))){
   const x=run(runner,identity.root,[op,'--help']);
   const flags=['--project-path','--format','--json','--mode','--test-mode','--results','--output','--timeout','--editor-version'].filter(k=>x.status==='observed'&&new RegExp('(?:^|[\\s,])'+k+'(?:[\\s,=<]|$)','m').test(x.stdout));
   helpEvidence.push({command:op,status:x.status,flags,evidence:x.evidence});
  }
 }
 const observedAt=now(),report={schemaVersion:1,adapterVersion:'unity-cli-discovery-v1',observedAt,expiresAt:new Date(Date.parse(observedAt)+15*60000).toISOString(),projectFingerprint,project:{editorVersion:identity.editorVersion,pipelineDeclared:identity.pipelineDeclared},cliVersion:version,versionProbe:{status:v.status,evidence:v.evidence},cliManifest:cli,editorManifest:editor,helpEvidence,operationsVerified:false,executionAuthorized:false,limitations:['Only documented version, help and discovery commands; no compile, tests, capture or profiler executed.','Command manifests are allowlisted summaries, not proof of command behavior. Raw output not retained; hashes refer to original bounded streams.','CLI binary resolved from local PATH; no OS isolation proof. Unknown command envelope fails closed.']};
 if(portalProjectFingerprint(root)!==projectFingerprint)fail('REVISION_CONFLICT','Unity project metadata changed during probe',409);
 return {...report,reportHash:digest(report)};
}
export function planUnityOperation(report,operation,currentFingerprint,{now=()=>new Date().toISOString(),explicitFallback=false}={}){
 if(!['compile','editmode','playmode','capture','profile'].includes(operation))fail('INVALID_INPUT','Unknown semantic Unity operation');
 const {reportHash,...body}=report;
 if(digest(body)!==reportHash||report.projectFingerprint!==currentFingerprint||Date.parse(report.expiresAt)<=Date.parse(now()))return {operation,state:'stale_or_invalid_capability_snapshot',executionAuthorized:false,selected:null};
 const name=operation==='compile'?'recompile':['editmode','playmode'].includes(operation)?'test':null;
 const help=report.helpEvidence.find(x=>x.command===name);
 const available=name&&report.cliManifest.names.includes(name)&&help?.status==='observed'&&(help.flags??[]).some(x=>x==='--format'||x==='--json');
 const editorConnected=report.editorManifest.status==='parsed_allowlist_subset'&&report.editorManifest.names.length>0;
 const selected=available?{backend:'unity_cli',command:name,observedHelpFlags:help.flags,mode:operation==='compile'?null:operation,requiresExplicitProjectBinding:true}:explicitFallback&&operation==='compile'?{backend:'legacy_upm_batch_compile',requiresLocalAuthorization:true}:null;
 return {operation,selected,state:selected?'review_required':'not_executed',executionAuthorized:false,editorConnected,reportHash,limitations:['CLI-first preview only. No raw arguments accepted.','Verify target Editor clean/idle, actual command schema, authorization and receipt before dispatch.','Legacy fallback is explicit and compilation-only; no fallback after ambiguous CLI execution.']};
}

export function getUnityPortalReadiness(root,{runner=spawnSync,now=()=>new Date().toISOString(),editorStatus=null}={}){
 const canonical=realpathSync(root);
 const hasProjectVersion=existsSync(join(canonical,'ProjectSettings','ProjectVersion.txt'));
 const hasAssets=existsSync(join(canonical,'Assets'));
 if(!hasProjectVersion&&!hasAssets){
  return {schemaVersion:1,isUnityProject:false,status:'not_a_unity_project',editorConnected:false,editorVerified:false,staticAvailable:false,actions:{staticInspect:'unavailable',staticAudit:'unavailable',compile:'unavailable',editmode:'unavailable',playmode:'unavailable'},limitations:['Workspace is missing Unity Assets/ and ProjectSettings/ProjectVersion.txt.']};
 }
 const probe=probeUnityPortal(canonical,{runner,now});
 const lockfilePresent=existsSync(join(canonical,'Temp','UnityLockfile'));
 const editorConnected=editorStatus?.editorConnected===true||(probe.editorManifest.status==='parsed_allowlist_subset'&&probe.editorManifest.names.length>0);
 const compilePlan=planUnityOperation(probe,'compile',probe.projectFingerprint,{now,explicitFallback:false});
 const editPlan=planUnityOperation(probe,'editmode',probe.projectFingerprint,{now,explicitFallback:false});
 const playPlan=planUnityOperation(probe,'playmode',probe.projectFingerprint,{now,explicitFallback:false});
 const staticAudit=hasAssets?auditUnityMetaPairing(canonical,{maxFiles:2000}):null;
 const verification=evaluateUnityVerificationState({editorConnected,compileSucceeded:editorStatus?.compileSucceeded??null,domainReloadSettled:editorStatus?.domainReloadSettled??null,staticAudit});
 const actionState=plan=>lockfilePresent?'blocked_editor_lockfile':plan.state==='review_required'?'ready_for_authorized_dispatch':editorConnected?'cli_capability_unobserved':'unity_editor_unavailable';
 return {
  schemaVersion:1,
  isUnityProject:true,
  status:editorConnected?'editor_connected':probe.versionProbe.status==='observed'?'cli_discovered_editor_offline':'unity_editor_unavailable',
  editorVersion:probe.project.editorVersion,
  cliVersion:probe.cliVersion,
  lockfilePresent,
  editorConnected,
  editorVerified:verification.editorVerified,
  verificationStatus:verification.verificationStatus,
  staticAvailable:hasAssets,
  staticHealthy:staticAudit?.healthy??null,
  probeHash:probe.reportHash,
  actions:{
   staticInspect:hasAssets?'available_static_only':'unavailable',
   staticAudit:hasAssets?'available_static_only':'unavailable',
   compile:actionState(compilePlan),
   editmode:actionState(editPlan),
   playmode:actionState(playPlan)
  },
  limitations:[...probe.limitations,verification.fallbackNotice].filter(Boolean)
 };
}
