import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,renameSync,rmSync,rmdirSync,writeFileSync,cpSync} from 'node:fs';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensureSafeDirectory,resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
import {inspectCompanionMaterialization} from '../packages/diagnostics/capabilities.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const root=fileURLToPath(new URL('..',import.meta.url));
function redactSecrets(text){
 return String(text??'')
  .replace(/Bearer\s+[A-Za-z0-9._-]+/gi,'Bearer [REDACTED]')
  .replace(/\b[a-f0-9]{64}\b/gi,'[REDACTED_HEX64]');
}
function parsePluginList(out){
 try{
  const trimmed=String(out??'').trim();
  const idx=trimmed.indexOf('[');
  if(idx<0)return null;
  const arr=JSON.parse(trimmed.slice(idx));
  return Array.isArray(arr)?arr:null;
 }catch{return null;}
}
function pluginTree(plugin){
 let total=0;const files=[];
 function walk(rel){
  const path=rel?resolveSafeProjectPath(plugin,rel,{allowMissingLeaf:false}).fullPath:plugin;
  const st=lstatSync(path);
  if(st.isSymbolicLink())throw Error('Companion symlink rejected');
  if(st.isDirectory()){for(const name of readdirSync(path).sort())walk(rel?rel+'/'+name:name);return}
  if(!st.isFile()||st.nlink!==1||st.size>2*1024*1024||files.length>=256||(total+=st.size)>8*1024*1024)throw Error('Companion inventory exceeds bounds');
  const bytes=readFileSync(path);if(bytes.length!==st.size)throw Error('Companion changed');
  files.push([rel,hash(bytes)]);
 }
 walk('');return {plugin,files,digest:hash(JSON.stringify(files))};
}
function pluginDigest(installRoot){return pluginTree(resolveSafeProjectPath(installRoot,'plugins/antigravity',{allowMissingLeaf:false}).fullPath);}

// Stable private local plugin package: do not modify the verified distribution.
export function prepareBoundCompanion({installRoot,dataDir}){
 const runtime=realpathSync.native(resolve(installRoot));
 const data=realpathSync.native(resolve(dataDir));
 const src=pluginDigest(runtime);
 const bridge=resolveSafeProjectPath(runtime,'packages/mcp-server/pilot-app-bridge.mjs',{allowMissingLeaf:false}).fullPath;
 if(!lstatSync(bridge).isFile())throw Error('COMPANION_BRIDGE_MISSING');
 const template=JSON.parse(readFileSync(join(src.plugin,'mcp_config.json'),'utf8'));
 const entry=template.mcpServers?.persistent;
 if(!entry||Object.keys(template.mcpServers).length!==1||entry.command!=='node'||JSON.stringify(entry.args)!==JSON.stringify(['${PLUGIN_ROOT}/scripts/persistent-mcp.mjs']))throw Error('COMPANION_TEMPLATE_INVALID');
 const binding={schemaVersion:1,runtimeDir:runtime,dataDir:data};
 const config={mcpServers:{persistent:{...entry,command:process.execPath,args:[bridge],env:{MAGICARCHIVE_PLUGIN_ROOT:runtime,MAGICARCHIVE_DATA:data,MAGICARCHIVE_PLUGIN_DATA:data,MAGICARCHIVE_PERSISTENT_RECEIPT:'',MAGICARCHIVE_PILOT_DATA_PARENT:''}}}};
 const configText=JSON.stringify(config,null,2)+'\n',bindingText=JSON.stringify(binding,null,2)+'\n';
 const expected=src.files.filter(([p])=>p!=='mcp_config.json');
 if(expected.some(([p])=>p==='scripts/companion-binding.json'))throw Error('COMPANION_SOURCE_ALREADY_BOUND');
 expected.push(['mcp_config.json',hash(configText)],['scripts/companion-binding.json',hash(bindingText)]);
 expected.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const digest=hash(JSON.stringify(expected));
 ensureSafeDirectory(data,'companion/packages');
 const rel='companion/packages/'+digest,folder=resolveSafeProjectPath(data,rel).fullPath;
 const plugin=join(folder,'magicarchive');
 const verify=p=>{
  const got=pluginTree(p).files.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  if(JSON.stringify(got)!==JSON.stringify(expected))throw Error('BOUND_COMPANION_CONTENT_MISMATCH');
 };
 if(existsSync(folder)){verify(plugin);return {plugin,digest,files:expected,config,binding};}
 const temp=resolveSafeProjectPath(data,rel+'.'+randomUUID()+'.stage').fullPath;
 mkdirSync(temp);
 try{
  const dest=join(temp,'magicarchive');
  cpSync(src.plugin,dest,{recursive:true,errorOnExist:true,force:false});
  writeFileSync(join(dest,'mcp_config.json'),configText,{mode:0o600});
  writeFileSync(join(dest,'scripts','companion-binding.json'),bindingText,{flag:'wx',mode:0o600});
  verify(dest);
  if(pluginDigest(runtime).digest!==src.digest)throw Error('Companion source changed during binding');
  if(!existsSync(folder))renameSync(temp,folder);
  verify(plugin);
  return {plugin,digest,files:expected,config,binding};
 }finally{rmSync(temp,{recursive:true,force:true});}
}
export function verifyInstalledCompanion(pkg,installedPath){
 if(typeof installedPath!=='string'||!isAbsolute(installedPath))return false;
 try{
  const target=realpathSync.native(installedPath);
  if(lstatSync(installedPath).isSymbolicLink())return false;
  for(const [rel,digest] of pkg.files){
   const f=resolveSafeProjectPath(target,rel,{allowMissingLeaf:false}).fullPath,st=lstatSync(f);
   if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>2*1024*1024||hash(readFileSync(f))!==digest)return false;
  }
  return true;
 }catch{return false;}
}
function observeFile(p){
 if(!existsSync(p))return null;
 const st=lstatSync(p);if(!st.isFile()||st.nlink!==1||st.size>16384)throw Error('Invalid Companion receipt');
 const b=JSON.parse(readFileSync(p,'utf8'));
 if(b.schemaVersion!==1||!['started','installed','ambiguous'].includes(b.state)||!/^[a-f0-9]{64}$/.test(b.packageHash??'')||typeof b.cliVersion!=='string'||typeof b.at!=='string')throw Error('Invalid Companion receipt');
 return b;
}
function writeReceipt(path,b){
 const temp=path+'.'+randomUUID()+'.tmp';
 writeFileSync(temp,JSON.stringify(b,null,2)+'\n',{flag:'wx',mode:0o600});
 try{renameSync(temp,path)}finally{rmSync(temp,{force:true})}
}
function inspectReceipt(dataDir,key){
 const p=resolveSafeProjectPath(dataDir,'companion/'+key+'.json').fullPath;
 return observeFile(p);
}
function safeEnv(){
 const allow=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','homedrive','homepath','os','processor_architecture','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive','xdg_config_home','xdg_data_home','xdg_cache_home']);
 return Object.fromEntries(Object.entries(process.env).filter(([k])=>allow.has(k.toLowerCase())));
}
export function inspectCompanionState({dataDir,cliPath,runner=spawnSync}={}){
 const cli=cliPath?realpathSync.native(cliPath):null;
 const key=cli?hash(cli):null;
 const receiptPath=dataDir&&key?resolveSafeProjectPath(dataDir,'companion/'+key+'.json').fullPath:null;
 const lockPath=dataDir&&key?resolveSafeProjectPath(dataDir,'companion/'+key+'.lock').fullPath:null;
 let prior=null;
 try{prior=receiptPath?observeFile(receiptPath):null;}catch{}
 let hostPluginInstalled=false,hostPluginEnabled=null,hostPluginVersion=null,hostPluginPath=null,hostListOk=false;
 if(cli&&existsSync(cli)){
  const r=runner(cli,['plugin','list','--json'],{env:safeEnv(),encoding:'utf8',timeout:15000,maxBuffer:256*1024,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  if(r?.status===0&&!r?.error){
   const list=parsePluginList(r.stdout);
   if(list){
    hostListOk=true;
    const found=list.find(x=>x?.name==='magicarchive');
    if(found){
     hostPluginInstalled=true;
     hostPluginEnabled=found.enabled===undefined?true:Boolean(found.enabled);
     hostPluginVersion=typeof found.version==='string'?found.version:null;
     hostPluginPath=typeof found.path==='string'?found.path:null;
    }
   }
  }
 }
 return {
  receiptState:prior?.state??null,
  receiptPath:receiptPath&&existsSync(receiptPath)?receiptPath:null,
  lockPresent:Boolean(lockPath&&existsSync(lockPath)),
  lastDiagnostic:prior?.diagnostic??null,
  lastExitCode:prior?.exitCode??null,
  lastErrorCode:prior?.errorCode??null,
  hostListOk,
  hostPluginInstalled,
  hostPluginEnabled,
  hostPluginVersion,
  hostPluginPath,
  hostDiscovery:'not_tested'
 };
}
export function installCompanion({dataDir,installRoot=root,cliPath,runner=spawnSync,confirm=false,allowUpgrade=false,recoverAmbiguous=false,homeDir=process.env.USERPROFILE||process.env.HOME||null,now=()=>new Date().toISOString()}={}){
 if(confirm!==true)throw Error('Explicit native Companion installation required');
 if(!dataDir||!cliPath||!isAbsolute(cliPath))throw Error('Explicit local data and CLI executable required');
 const cli=realpathSync.native(cliPath),st=lstatSync(cli);
 if(!st.isFile()||!/^(?:agy|agy\.exe)$/i.test(cli.split(/[\\/]/).at(-1)))throw Error('Native agy executable required; no shell wrappers');
 const materialized=inspectCompanionMaterialization({installRoot});
 if(materialized.state!=='materialized')throw Error('Incomplete packaged Companion');
 const key=hash(cli);
 ensureSafeDirectory(dataDir,'companion');
 const lock=resolveSafeProjectPath(dataDir,'companion/'+key+'.lock').fullPath;
 // Exclusive lock is intentionally not reclaimed automatically after a crash.
 mkdirSync(lock);
 try{
  const pkg=prepareBoundCompanion({installRoot,dataDir});
  const run=(args,timeout=15000)=>{
   const result=runner(cli,args,{env:safeEnv(),cwd:installRoot,encoding:'utf8',timeout,maxBuffer:256*1024,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
   const out=String(result?.stdout??'')+'\n'+String(result?.stderr??'');
   return {ok:result?.status===0&&!result?.error,status:result?.status??null,errorCode:result?.error?.code??null,hash:hash(out),out};
  };
  const inspectInstalled=()=>{
   const json=run(['plugin','list','--json']);
   const parsed=json.ok?parsePluginList(json.out):null;
   const entry=parsed?.find(p=>p?.name==='magicarchive')??null;
   const path=entry&&typeof entry.path==='string'&&isAbsolute(entry.path)?entry.path:homeDir?join(resolve(homeDir),'.gemini','config','plugins','magicarchive'):null;
   return {list:json,entry,path,verified:verifyInstalledCompanion(pkg,path)};
  };
  const version=run(['--version']),cliVersion=version.ok?version.out.match(/\b\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?\b/)?.[0]:null;
  if(!cliVersion)throw Error('CLI version not observed; no install performed');
  const path=resolveSafeProjectPath(dataDir,'companion/'+key+'.json').fullPath,prior=inspectReceipt(dataDir,key);
  if(prior){
   const matchesCurrent=prior.state==='installed'&&prior.packageHash===pkg.digest&&prior.cliVersion===cliVersion;
   if(matchesCurrent){
    const installed=inspectInstalled();
    if(installed.verified||!allowUpgrade)return {state:'already_recorded',cliVersion,packageHash:pkg.digest,listStatus:installed.list.ok?'observed':'unavailable',listHash:installed.list.hash,pluginRegistered:Boolean(installed.entry),pluginEnabled:installed.entry?.enabled??null,installedPayloadVerified:installed.verified,hostDiscovery:'not_tested',invocation:'not_tested'};
   }
   const isAmbiguousPrior=prior.state==='ambiguous'||prior.state==='started';
   if(isAmbiguousPrior){
    if(!recoverAmbiguous){
     const err=Error('Companion receipt changed or ambiguous; review host manually before repair/update');
     err.code='COMPANION_RECEIPT_AMBIGUOUS';
     err.receiptPath=path;
     err.diagnostic=prior.diagnostic??null;
     throw err;
    }
    const archivedPath=`${path}.recovered-${Date.now()}-${randomUUID().slice(0,8)}`;
    renameSync(path,archivedPath);
    const listJson=run(['plugin','list','--json']);
    const parsed=listJson.ok?parsePluginList(listJson.out):null;
    if(parsed?.some(p=>p?.name==='magicarchive')){
     run(['plugin','uninstall','magicarchive'],30000);
    }
   }else if(!allowUpgrade){
    const err=Error('Companion receipt changed or ambiguous; review host manually before repair/update');
    err.code='COMPANION_RECEIPT_CHANGED';
    err.receiptPath=path;
    throw err;
   }
  }
  const validation=run(['plugin','validate','--strict',pkg.plugin],30000);
  if(!validation.ok){
   const diag=redactSecrets(validation.out).trim().slice(0,600);
   const err=Error('Native plugin validation failed; no install attempted'+(diag?' — '+diag.slice(0,240):''));
   err.code='COMPANION_VALIDATION_FAILED';
   err.diagnostic=diag||null;
   throw err;
  }
  if(prepareBoundCompanion({installRoot,dataDir}).digest!==pkg.digest)throw Error('Companion changed after validation');
  const receipt={schemaVersion:1,packageHash:pkg.digest,cliVersion,validationHash:validation.hash,at:now(),state:'started'};
  if(prior?.state==='installed'&&existsSync(path))writeFileSync(path+'.prior-'+randomUUID()+'.json',readFileSync(path),{flag:'wx',mode:0o600});
  writeReceipt(path,receipt);
  // A nonzero exit, timeout, interruption or package change is ambiguous:
  // the host could already have mutated. Preserve intent; do not retry blindly.
  const installation=run(['plugin','install',pkg.plugin],120000);
  let stable=false;try{stable=prepareBoundCompanion({installRoot,dataDir}).digest===pkg.digest;}catch{}
  const state=installation.ok&&stable?'installed':'ambiguous';
  const diag=state==='installed'?null:(redactSecrets(installation.out).trim().slice(0,600)||(installation.errorCode?`CLI error: ${installation.errorCode}`:''));
  writeReceipt(path,{...receipt,state,installHash:installation.hash,finishedAt:now(),...(state!=='installed'?{exitCode:installation.status,errorCode:installation.errorCode,diagnostic:diag}:{})});
  if(state!=='installed'){
   const err=Error('Installation ambiguous; inspect host, no automatic retry'+(diag?' — '+diag.slice(0,240):''));
   err.code='COMPANION_INSTALL_AMBIGUOUS';
   err.exitCode=installation.status;
   err.errorCode=installation.errorCode;
   err.diagnostic=diag||null;
   err.receiptPath=path;
   throw err;
  }
  const installed=inspectInstalled();
  const registeredEntry=installed.entry;
  const pluginRegistered=Boolean(registeredEntry);
  const pluginEnabled=registeredEntry?(registeredEntry.enabled===undefined?true:Boolean(registeredEntry.enabled)):null;
  const list=installed.list.ok?installed.list:run(['plugin','list']);
  return {state:'installation_recorded',cliVersion,packageHash:pkg.digest,listStatus:list.ok?'observed':'unavailable',listHash:list.hash,pluginRegistered,pluginEnabled,installedPayloadVerified:installed.verified,hostDiscovery:'not_tested',invocation:'not_tested'};
 }finally{rmdirSync(lock)}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const [dataDir,cliPath,flag]=process.argv.slice(2);
 try{console.log(JSON.stringify(installCompanion({dataDir,cliPath,confirm:flag==='--confirm'}),null,2))}
 catch(e){console.error('Companion install stopped: '+e.message);process.exitCode=1}
}
