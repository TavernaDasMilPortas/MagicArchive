import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, lstatSync, openSync, closeSync, fstatSync, readSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolveSafeProjectPath } from '../project-kit/safe-path.mjs';
import { join } from 'node:path';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const COMPANION_FILES = [
 ['manifest','plugins/antigravity/plugin.json','manifest'],
 ['hooks','plugins/antigravity/hooks.json','hooks'],
 ['observer','plugins/antigravity/scripts/observe.mjs','text'],
 ['queue','plugins/antigravity/scripts/queue.mjs','text'],
 ['bootstrap_skill','plugins/antigravity/skills/magicarchive-bootstrap/SKILL.md','text'],
 ['mission_skill','plugins/antigravity/skills/magicarchive-mission/SKILL.md','text'],
 ['persistent_mcp_config','plugins/antigravity/mcp_config.json','mcp_template'],
 ['persistent_launcher','plugins/antigravity/scripts/persistent-mcp.mjs','text'],
 ['companion_binding','plugins/antigravity/scripts/companion-binding.mjs','text'],
 ['persistent_runtime_bridge','packages/mcp-server/pilot-app-bridge.mjs','text'],
 ['mcp_server','packages/mcp-server/index.mjs','text']
];
function boundedEvidence(root,rel,validate){
 if(!root)return {status:'not_tested',sha256:null,bytes:null};
 let fd;
 try{
  const {fullPath}=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false});
  const st=lstatSync(fullPath,{bigint:true});
  if(!st.isFile()||st.nlink!==1n||st.size<1n||st.size>1048576n)return {status:'unsupported',sha256:null,bytes:null};
  fd=openSync(fullPath,'r');const opened=fstatSync(fd,{bigint:true});
  if(opened.dev!==st.dev||opened.ino!==st.ino||opened.size!==st.size)return {status:'changed',sha256:null,bytes:null};
  const bytes=Buffer.alloc(Number(st.size)+1);let pos=0,n;
  while(pos<bytes.length&&(n=readSync(fd,bytes,pos,bytes.length-pos,null))>0)pos+=n;
  const after=fstatSync(fd,{bigint:true});
  if(pos!==Number(st.size)||after.size!==st.size||after.mtimeNs!==st.mtimeNs||after.ctimeNs!==st.ctimeNs)return {status:'changed',sha256:null,bytes:null};
  const b=bytes.subarray(0,pos);
  let valid=false;try{valid=validate(new TextDecoder('utf-8',{fatal:true}).decode(b))===true}catch{}
  return {status:valid?'materialized':'invalid',sha256:sha(b),bytes:pos};
 }catch(e){return {status:e.code==='ENOENT'?'missing':'unavailable',sha256:null,bytes:null}}
 finally{if(fd!==undefined)closeSync(fd)}
}
export function inspectCompanionMaterialization({root,installRoot}={}){
 const files=COMPANION_FILES.map(([id,rel,kind])=>({id,...boundedEvidence(installRoot,rel,s=>{
  if(kind==='manifest'){const p=JSON.parse(s);return p?.name==='magicarchive'&&packageVersion(p)!==null}
  if(kind==='mcp_template'){const p=JSON.parse(s),e=p?.mcpServers?.persistent;return Object.keys(p.mcpServers??{}).length===1&&e?.command==='node'&&JSON.stringify(e.args)===JSON.stringify(['${PLUGIN_ROOT}/scripts/persistent-mcp.mjs'])}
  if(kind==='hooks'){const p=JSON.parse(s);return p?.['magicarchive-observer']?.enabled===true&&Array.isArray(p['magicarchive-observer'].SessionStart)}
  return s.trim().length>0;
 })}));
 // Do not return a hash of user-owned MCP configuration, which may contain credentials.
 const workspace=boundedEvidence(root,'.agents/mcp_config.json',s=>{
  const e=JSON.parse(s)?.mcpServers?.magicarchive;
  return typeof e?.command==='string'&&Array.isArray(e.args)&&e.args.some(x=>typeof x==='string'&&/(?:^|[\\\\/])packages[\\\\/]mcp-server[\\\\/]index\.mjs$/.test(x))&&typeof e.env?.MAGICARCHIVE_CONFIG==='string';
 });
 const state=files.every(x=>x.status==='materialized')?'materialized':files.every(x=>x.status==='not_tested')?'not_tested':'incomplete';
 return {state,files,workspaceMcp:{status:workspace.status},hosts:['app','cli','ide'].map(variant=>({variant,discovery:'not_tested',invocation:'not_tested'})),executionAuthorized:false,limitations:['Packaged files and workspace configuration are not host discovery, installation receipts, or working invocation.','Workspace MCP content and hashes are omitted; source inspection is bounded and cooperative, not OS isolation.']};
}
const VERSION = /\b(\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?)\b/;
const KNOWN = {
 git: ['status','worktree'],
 agy: ['plugin','skills','mcp','agent','agents','models','usage','acp','--agent','--model','--effort','--mode','--sandbox','--output-format','--json-schema','--version'],
 unity: ['test','recompile','commands','command','pipeline','list','project','--format','--json','--version'],
 gh: ['release','auth']
};
// These are only documented/expected operations, not capabilities certified by version probes.
// Do not invoke slash commands, prompts, agent sessions or project mutations during diagnosis.
export function probeCommand(name, { runner = spawnSync } = {}) {
 if (!Object.hasOwn(KNOWN,name)) throw Error('Unknown diagnostic executable');
 const run = args => {
  try {
   const result = runner(name,args,{encoding:'utf8',timeout:4000,maxBuffer:256*1024,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
   if(result?.error)return {status:result.error.code==='ENOENT'?'absent':result.error.code==='ETIMEDOUT'?'timeout':'failed'};
   if(result?.status!==0)return {status:'failed',exitCode:Number.isInteger(result?.status)?result.status:null};
   return {status:'verified',output:String(result.stdout??'')+'\n'+String(result.stderr??'')};
  }catch{return {status:'failed'};}
 };
 const v=run(['--version']);
 if(v.status!=='verified')return {executable:name,localStatus:v.status,version:null,helpStatus:'not_tested',helpCoverage:'not_tested',advertised:[],operationsStatus:'not_tested'};
 const version=v.output.match(VERSION)?.[1]??null;
 const help=run(['--help']);
 const tokens=new Set(help.status==='verified'?(help.output.toLowerCase().match(/(?:--)?[a-z][a-z0-9-]*/g)??[]):[]);
 const advertised=KNOWN[name].filter(k=>tokens.has(k.toLowerCase()));
 const helpCoverage=help.status!=='verified'?'unavailable':advertised.length===0?'no_known_operations':advertised.length===KNOWN[name].length?'complete_known_vocabulary':'partial_known_vocabulary';
 return {executable:name,localStatus:'verified',version,helpStatus:help.status,helpCoverage,advertised,operationsStatus:'not_tested'};
}
function parseJson(path){try{if(!existsSync(path)||statSync(path).size>1024*1024)return null;return JSON.parse(readFileSync(path,'utf8'));}catch{return null;}}
function packageVersion(pkg){return typeof pkg?.version==='string'&&/^[\w.+-]{1,64}$/.test(pkg.version)?pkg.version:null;}
function parseSemver(v){
 if(typeof v!=='string')return null;
 const m=v.match(/^(\d+)\.(\d+)\.(\d+)/);
 return m?{major:Number(m[1]),minor:Number(m[2]),patch:Number(m[3])}:null;
}
export function evaluateHostCompatibility({node,executables,installation}={}){
 const reasons=[];
 const agy=executables?.agy??null;
 const coreVersion=installation?.coreVersion??null;
 const companionVersion=installation?.companionVersion??null;
 if(node&&!node.compatible)reasons.push('Node.js >= 22.13 is required');
 if(!agy||agy.localStatus==='absent')reasons.push('Antigravity CLI (agy) not found in PATH');
 else if(agy.localStatus!=='verified')reasons.push(`Antigravity CLI probe status is "${agy.localStatus}"`);
 const parsedHost=parseSemver(agy?.version);
 if(agy?.localStatus==='verified'&&(!parsedHost||parsedHost.major<1))reasons.push(`Incompatible agy CLI version: ${agy.version??'unknown'} (requires >= 1.0.0)`);
 if(coreVersion&&companionVersion&&coreVersion!==companionVersion)reasons.push(`Core (${coreVersion}) and Companion (${companionVersion}) versions differ`);
 let status='compatible_cli_help_only';
 if(node&&!node.compatible)status='node_incompatible';
 else if(!agy||agy.localStatus==='absent')status='host_absent';
 else if(agy.localStatus!=='verified')status='host_probe_unavailable';
 else if(!parsedHost||parsedHost.major<1)status='incompatible_version';
 else if(coreVersion&&companionVersion&&coreVersion!==companionVersion)status='version_mismatch';
 else if(agy.helpStatus!==undefined&&agy.helpStatus!=='verified'){status='host_help_unavailable';reasons.push('Antigravity CLI help unavailable; operation vocabulary not observed');}
 return {
  status,
  compatible:status==='compatible_cli_help_only',
  hostVersion:agy?.version??null,
  coreVersion,
  companionVersion,
  runtimeExecutionVerified:false,
  reasons
 };
}
export function probeCapabilities({ root, installRoot, runner=spawnSync }={}) {
 const cmds=Object.fromEntries(Object.keys(KNOWN).map(name=>[name,probeCommand(name,{runner})]));
 const core=installRoot?parseJson(join(installRoot,'package.json')):null;
 const companion=installRoot?parseJson(join(installRoot,'plugins/antigravity/plugin.json')):null;
 const upm=installRoot?parseJson(join(installRoot,'integrations/unity/com.taverna.magicarchive.editor/package.json')):null;
 const unityManifest=root?parseJson(join(root,'Packages/manifest.json')):null;
 let editorVersion=null;
 try{const p=join(root,'ProjectSettings/ProjectVersion.txt');if(statSync(p).size<=16384){const m=readFileSync(p,'utf8').match(/^m_EditorVersion:\s*([\w.+-]{1,64})/m);editorVersion=m?.[1]??null}}catch{}
 const version=process.versions.node.split('.').map(Number);
 const nodeInfo={version:process.versions.node,compatible:version[0]>22||version[0]===22&&version[1]>=13};
 const installation={coreVersion:packageVersion(core),companionVersion:packageVersion(companion),upmVersion:packageVersion(upm),hostDiscovery:'not_tested'};
 return {
  schemaVersion:1, platform:process.platform, node:nodeInfo,
  executables:cmds,
  companionMaterialization:inspectCompanionMaterialization({root,installRoot}),
  installation,
  hostCompatibility:evaluateHostCompatibility({node:nodeInfo,executables:cmds,installation}),
  project:{unityManifestFound:!!unityManifest,editorVersion,editorVersionSource:editorVersion?'project_file':null,upmDeclared:unityManifest?Object.hasOwn(unityManifest.dependencies??{},'com.taverna.magicarchive.editor'):null},
  limitations:['Version/help only; no real Antigravity invocation, quota query, editor operation or plugin discovery performed.','Help text is an advertisement, not a working capability or permission.','Windows shell wrappers may be reported unavailable; no shell fallback is used.']
 };
}
