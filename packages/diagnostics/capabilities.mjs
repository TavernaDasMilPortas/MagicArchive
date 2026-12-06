import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const VERSION = /\b(\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?)\b/;
const KNOWN = {
 git: ['status','worktree'],
 agy: ['plugin','skills','mcp','--output-format','--version'],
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
 if(v.status!=='verified')return {executable:name,localStatus:v.status,version:null,helpStatus:'not_tested',advertised:[],operationsStatus:'not_tested'};
 const version=v.output.match(VERSION)?.[1]??null;
 const help=run(['--help']);
 const advertised=help.status==='verified'?KNOWN[name].filter(k=>help.output.toLowerCase().includes(k.toLowerCase())):[];
 return {executable:name,localStatus:'verified',version,helpStatus:help.status,advertised,operationsStatus:'not_tested'};
}
function parseJson(path){try{if(!existsSync(path)||statSync(path).size>1024*1024)return null;return JSON.parse(readFileSync(path,'utf8'));}catch{return null;}}
function packageVersion(pkg){return typeof pkg?.version==='string'&&/^[\w.+-]{1,64}$/.test(pkg.version)?pkg.version:null;}
export function probeCapabilities({ root, installRoot, runner=spawnSync }={}) {
 const cmds=Object.fromEntries(Object.keys(KNOWN).map(name=>[name,probeCommand(name,{runner})]));
 const core=installRoot?parseJson(join(installRoot,'package.json')):null;
 const companion=installRoot?parseJson(join(installRoot,'plugins/antigravity/plugin.json')):null;
 const upm=installRoot?parseJson(join(installRoot,'integrations/unity/com.taverna.magicarchive.editor/package.json')):null;
 const unityManifest=root?parseJson(join(root,'Packages/manifest.json')):null;
 let editorVersion=null;
 try{const p=join(root,'ProjectSettings/ProjectVersion.txt');if(statSync(p).size<=16384){const m=readFileSync(p,'utf8').match(/^m_EditorVersion:\s*([\w.+-]{1,64})/m);editorVersion=m?.[1]??null}}catch{}
 const version=process.versions.node.split('.').map(Number);
 return {
  schemaVersion:1, platform:process.platform, node:{version:process.versions.node,compatible:version[0]>22||version[0]===22&&version[1]>=13},
  executables:cmds,
  installation:{coreVersion:packageVersion(core),companionVersion:packageVersion(companion),upmVersion:packageVersion(upm),hostDiscovery:'not_tested'},
  project:{unityManifestFound:!!unityManifest,editorVersion,editorVersionSource:editorVersion?'project_file':null,upmDeclared:unityManifest?Object.hasOwn(unityManifest.dependencies??{},'com.taverna.magicarchive.editor'):null},
  limitations:['Version/help only; no real Antigravity invocation, quota query, editor operation or plugin discovery performed.','Help text is an advertisement, not a working capability or permission.','Windows shell wrappers may be reported unavailable; no shell fallback is used.']
 };
}
