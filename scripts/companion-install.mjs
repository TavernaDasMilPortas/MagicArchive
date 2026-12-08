import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,renameSync,rmSync,rmdirSync,writeFileSync} from 'node:fs';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensureSafeDirectory,resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
import {inspectCompanionMaterialization} from '../packages/diagnostics/capabilities.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const root=fileURLToPath(new URL('..',import.meta.url));
function pluginDigest(installRoot){
 const plugin=resolveSafeProjectPath(installRoot,'plugins/antigravity',{allowMissingLeaf:false}).fullPath;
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
 walk('');return {plugin,digest:hash(JSON.stringify(files))};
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
 const allow=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive','xdg_config_home','xdg_data_home','xdg_cache_home']);
 return Object.fromEntries(Object.entries(process.env).filter(([k])=>allow.has(k.toLowerCase())));
}
export function installCompanion({dataDir,installRoot=root,cliPath,runner=spawnSync,confirm=false,allowUpgrade=false,now=()=>new Date().toISOString()}={}){
 if(confirm!==true)throw Error('Explicit native Companion installation required');
 if(!dataDir||!cliPath||!isAbsolute(cliPath))throw Error('Explicit local data and CLI executable required');
 const cli=realpathSync.native(cliPath),st=lstatSync(cli);
 if(!st.isFile()||!/^(?:agy|agy\.exe)$/i.test(cli.split(/[\\/]/).at(-1)))throw Error('Native agy executable required; no shell wrappers');
 const materialized=inspectCompanionMaterialization({installRoot});
 if(materialized.state!=='materialized')throw Error('Incomplete packaged Companion');
 const pkg=pluginDigest(installRoot);
 const key=hash(cli);
 ensureSafeDirectory(dataDir,'companion');
 const lock=resolveSafeProjectPath(dataDir,'companion/'+key+'.lock').fullPath;
 // Exclusive lock is intentionally not reclaimed automatically after a crash.
 mkdirSync(lock);
 try{
  const run=(args,timeout=15000)=>{
   const result=runner(cli,args,{env:safeEnv(),cwd:installRoot,encoding:'utf8',timeout,maxBuffer:256*1024,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
   const out=String(result?.stdout??'')+'\n'+String(result?.stderr??'');
   return {ok:result?.status===0&&!result?.error,hash:hash(out),out};
  };
  const version=run(['--version']),cliVersion=version.ok?version.out.match(/\b\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?\b/)?.[0]:null;
  if(!cliVersion)throw Error('CLI version not observed; no install performed');
  const path=resolveSafeProjectPath(dataDir,'companion/'+key+'.json').fullPath,prior=inspectReceipt(dataDir,key);
  if(prior){
   const matchesCurrent=prior.state==='installed'&&prior.packageHash===pkg.digest&&prior.cliVersion===cliVersion;
   if(matchesCurrent){
    const list=run(['plugin','list']);
    return {state:'already_recorded',cliVersion,packageHash:pkg.digest,listStatus:list.ok?'observed':'unavailable',listHash:list.hash,hostDiscovery:'not_tested',invocation:'not_tested'};
   }
   if(!allowUpgrade||prior.state!=='installed'){
    throw Error('Companion receipt changed or ambiguous; review host manually before repair/update');
   }
  }
  const validation=run(['plugin','validate','--strict',pkg.plugin],30000);
  if(!validation.ok)throw Error('Native plugin validation failed; no install attempted');
  if(pluginDigest(installRoot).digest!==pkg.digest)throw Error('Companion changed after validation');
  const receipt={schemaVersion:1,packageHash:pkg.digest,cliVersion,validationHash:validation.hash,at:now(),state:'started'};
  writeReceipt(path,receipt);
  // A nonzero exit, timeout, interruption or package change is ambiguous:
  // the host could already have mutated. Preserve intent; do not retry blindly.
  const installation=run(['plugin','install',pkg.plugin],120000);
  const stable=pluginDigest(installRoot).digest===pkg.digest;
  const state=installation.ok&&stable?'installed':'ambiguous';
  writeReceipt(path,{...receipt,state,installHash:installation.hash,finishedAt:now()});
  if(state!=='installed')throw Error('Installation ambiguous; inspect host, no automatic retry');
  const list=run(['plugin','list']);
  return {state:'installation_recorded',cliVersion,packageHash:pkg.digest,listStatus:list.ok?'observed':'unavailable',listHash:list.hash,hostDiscovery:'not_tested',invocation:'not_tested'};
 }finally{rmdirSync(lock)}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const [dataDir,cliPath,flag]=process.argv.slice(2);
 try{console.log(JSON.stringify(installCompanion({dataDir,cliPath,confirm:flag==='--confirm'}),null,2))}
 catch(e){console.error('Companion install stopped: '+e.message);process.exitCode=1}
}
