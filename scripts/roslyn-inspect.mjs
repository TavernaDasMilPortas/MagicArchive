import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,openSync,fstatSync,readSync,closeSync,realpathSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveSafeProjectPath,normalizeSafeRelPath} from '../packages/project-kit/safe-path.mjs';
import {assertShape,digest} from '../packages/domain/commands.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const worker=join(core,'packages/portal-unity/roslyn/bin/Release/net8.0/MagicArchive.Roslyn.dll');
const hash=b=>createHash('sha256').update(b).digest('hex');
function readBound(root,rel,max){
 const path=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath,st=lstatSync(path,{bigint:true});
 if(!st.isFile()||st.nlink!==1n||st.size>BigInt(max))throw Error('File outside context budget');
 const fd=openSync(path,'r');try{
  const a=fstatSync(fd,{bigint:true});
  if(a.dev!==st.dev||a.ino!==st.ino||a.size!==st.size)throw Error('Context file changed');
  const b=Buffer.alloc(Number(a.size)+1);let pos=0,n;
  while(pos<b.length&&(n=readSync(fd,b,pos,b.length-pos,null))>0)pos+=n;
  const z=fstatSync(fd,{bigint:true});
  if(pos!==Number(a.size)||a.mtimeNs!==z.mtimeNs||a.ctimeNs!==z.ctimeNs||a.size!==z.size)throw Error('Context file changed');
  return {path,bytes:b.subarray(0,pos),sha256:hash(b.subarray(0,pos))};
 }finally{closeSync(fd)}
}
export function prepareRoslynContext({root,editorRoot,manifest}){
 assertShape(manifest,['schemaVersion','origin','unityVersion','assemblyName','asmdef','sources','references','defines','languageVersion','allowUnsafe','unsupportedOptions','omitted'],['schemaVersion','origin','unityVersion','assemblyName','asmdef','sources','references','defines','languageVersion','allowUnsafe','unsupportedOptions','omitted']);
 if(manifest.schemaVersion!==1||!['unity_editor_export','explicit_local_context'].includes(manifest.origin)||typeof manifest.assemblyName!=='string'||! /^[A-Za-z0-9_.-]{1,200}$/.test(manifest.assemblyName)||typeof manifest.languageVersion!=='string'||! /^(?:\d{1,2}(?:\.\d)?|default|latest|latestmajor|preview)$/.test(manifest.languageVersion)||typeof manifest.allowUnsafe!=='boolean')throw Error('Invalid assembly context');
 if(manifest.unityVersion!==null&&(typeof manifest.unityVersion!=='string'||! /^\d+\.\d+\.\d+[abfp]\d+$/.test(manifest.unityVersion)))throw Error('Invalid Unity version');
 if(!Array.isArray(manifest.defines)||manifest.defines.length>512||manifest.defines.some(x=>typeof x!=='string'||! /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(x))||new Set(manifest.defines).size!==manifest.defines.length)throw Error('Invalid defines');
 if(!Array.isArray(manifest.sources)||manifest.sources.length<1||manifest.sources.length>1024||!Array.isArray(manifest.references)||manifest.references.length>256)throw Error('Context capacity exceeded');
 if(!Number.isSafeInteger(manifest.omitted)||manifest.omitted<0||typeof manifest.unsupportedOptions!=='boolean')throw Error('Explicit context limitations required');
 const project=realpathSync.native(root),editor=editorRoot?realpathSync.native(editorRoot):null;
 const files=[],gaps=[];let sourceBytes=0,referenceBytes=0,asmdefHash=null;
 const take=(root,path,max,scope)=>{
  const x=readBound(root,path,max);files.push({root,path,max,hash:x.sha256});
  return {path:scope==='editor'?'editor/'+path:path,absolutePath:x.path,sha256:x.sha256,bytes:x.bytes.length};
 };
 if(manifest.asmdef!==null&&manifest.asmdef!==''){
  const rel=normalizeSafeRelPath(manifest.asmdef);
  if(!/^(?:Assets|Packages|Library\/PackageCache)\/.+\.asmdef$/i.test(rel))throw Error('Unsafe asmdef path');
  const x=readBound(project,rel,256*1024);
  if(JSON.parse(x.bytes.toString('utf8').replace(/^\uFEFF/,'')).name!==manifest.assemblyName)throw Error('Assembly definition name mismatch');
  files.push({root:project,path:rel,max:256*1024,hash:x.sha256});asmdefHash=x.sha256;
 }
 const unique=new Set(),sources=[];
 for(const p of manifest.sources){
  const rel=normalizeSafeRelPath(p);
  if(!/^(?:Assets|Packages|Library\/PackageCache)\/.+\.cs$/i.test(rel)||unique.has(rel.toLowerCase()))throw Error('Invalid or duplicate source path');
  unique.add(rel.toLowerCase());
  let x;try{x=take(project,rel,1024*1024,'project')}catch{gaps.push({kind:'source',path:rel,reason:'unavailable'});continue}
  sourceBytes+=x.bytes;if(sourceBytes>16*1024*1024)throw Error('Source budget exceeded');sources.push(x);
 }
 if(!sources.length)throw Error('No readable source files');
 const refs=[],refIds=new Set();
 for(const x of manifest.references){
  assertShape(x,['root','path']);const p=normalizeSafeRelPath(x.path),id=x.root+':'+p.toLowerCase();
  if(!['project','editor'].includes(x.root)||!p.toLowerCase().endsWith('.dll')||refIds.has(id)||x.root==='project'&&!/^(?:Assets|Packages|Library\/(?:PackageCache|ScriptAssemblies))\/.+\.dll$/i.test(p))throw Error('Invalid or duplicate reference');
  refIds.add(id);
  const base=x.root==='editor'?editor:project;
  if(!base){gaps.push({kind:'reference',path:'editor/'+p,reason:'editor_root_not_supplied'});continue}
  let v;try{v=take(base,p,32*1024*1024,x.root)}catch{gaps.push({kind:'reference',path:x.root+'/'+p,reason:'unavailable'});continue}
  referenceBytes+=v.bytes;if(referenceBytes>128*1024*1024)throw Error('Reference budget exceeded');refs.push(v);
 }
 const strip=({bytes,...x})=>x;
 const request={assemblyName:manifest.assemblyName,languageVersion:manifest.languageVersion,allowUnsafe:manifest.allowUnsafe,defines:manifest.defines,sources:sources.map(strip),references:refs.map(strip)};
 const evidence={origin:manifest.origin,unityVersion:manifest.unityVersion,assemblyName:manifest.assemblyName,asmdefHash,languageVersion:manifest.languageVersion,allowUnsafe:manifest.allowUnsafe,defines:[...manifest.defines],sourceManifest:sources.map(({path,sha256,bytes})=>({path,sha256,bytes})),referenceManifest:refs.map(({path,sha256,bytes})=>({path,sha256,bytes})),gaps,omittedByExporter:manifest.omitted,unsupportedOptions:manifest.unsupportedOptions};
 return {request,evidence,verify:()=>files.every(f=>{try{return readBound(f.root,f.path,f.max).sha256===f.hash}catch{return false}})};
}
export function inspectRoslyn({root,editorRoot,manifest,runner=spawnSync,workerPath=worker}){
 const context=prepareRoslynContext({root,editorRoot,manifest});
 const notExecuted=reason=>({status:'not_executed',reason,evidence:context.evidence,unityCompilationVerified:false});
 if(!existsSync(workerPath))return notExecuted('build_trusted_roslyn_worker_first');
 const allow=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive','dotnet_root']);
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>allow.has(k.toLowerCase()))),DOTNET_CLI_TELEMETRY_OPTOUT:'1',DOTNET_NOLOGO:'1'};
 const x=runner('dotnet',[workerPath],{cwd:core,env,shell:false,windowsHide:true,input:JSON.stringify(context.request),encoding:'utf8',timeout:60000,maxBuffer:12*1024*1024});
 if(x.status!==0||x.error)return notExecuted('worker_unavailable_or_failed');
 let result;try{result=JSON.parse(x.stdout)}catch{return notExecuted('invalid_worker_output')}
 if(result?.assemblyName!==context.request.assemblyName||result.sourceCount!==context.request.sources.length||result.referenceCount!==context.request.references.length||result.unityCompilationVerified!==false||!Number.isSafeInteger(result.errorCount)||result.errorCount<0||typeof result.truncated!=='boolean'||!Array.isArray(result.types)||!Array.isArray(result.edges))return notExecuted('worker_binding_mismatch');
 if(!context.verify())return notExecuted('context_changed_during_analysis');
 const incomplete=context.evidence.gaps.length>0||context.evidence.omittedByExporter>0||context.evidence.unsupportedOptions||result.errorCount>0||result.truncated||result.unresolvedNameCount>0;
 const report={status:incomplete?'partial_semantic_analysis':'bounded_semantic_analysis',evidence:context.evidence,result,unityCompilationVerified:false,limitations:['One explicitly supplied assembly context; no Unity compile, source generators, analyzers, response files or code execution.','Editor export is a local declaration, not independently attested host evidence; local references and symbols may be private.','No OS isolation or automatic context/promotion authority.']};
 return {...report,reportHash:digest(report)};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const [root,manifestPath,editorRoot]=process.argv.slice(2);
 try{
  if(!root||!manifestPath)throw Error('Usage: node scripts/roslyn-inspect.mjs <project-root> <context.json> [editor-contents-root]');
  const st=lstatSync(manifestPath);if(!st.isFile()||st.nlink!==1||st.size>2*1024*1024)throw Error('Invalid manifest');
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8').replace(/^\uFEFF/,''));
  const result=inspectRoslyn({root,editorRoot,manifest});console.log(JSON.stringify(result,null,2));if(result.status==='not_executed')process.exitCode=2;
 }catch{console.error('Roslyn context invalid or unavailable; see docs/roslyn-context.md');process.exitCode=1}
}
