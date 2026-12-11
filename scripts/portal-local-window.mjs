import {spawn} from 'node:child_process';
import {existsSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
const windows=new Map();
export async function openPortalLocalWindow({installRoot,dataDir,projectId,section,intentId=null,rootPath=null,action=null,proposalHash=null}={}){
 if(!['maintenance','transfer','advanced','intent','consent'].includes(section))throw Error('INVALID_LOCAL_WINDOW');
 if(!/^project-[a-f0-9]{16}$/.test(projectId??'')||!installRoot||!dataDir)throw Error('INVALID_LOCAL_WINDOW_BINDING');
 if(section==='intent'&&!/^intent-[a-f0-9-]{36}$/.test(intentId??''))throw Error('INVALID_INTENT_BINDING');
 if(section==='consent'&&(!rootPath||!['activate_project','approve_foundation','materialize_foundation','open_repair','revoke_project'].includes(action)||proposalHash!==null&&!/^[a-f0-9]{64}$/.test(proposalHash)))throw Error('INVALID_CONSENT_BINDING');
 if(process.platform!=='win32')return {launched:false,reason:'non_windows'};
 if(process.env.MAGICARCHIVE_NO_GUI_SPAWN==='1'||process.env.NODE_TEST_CONTEXT)return {launched:false,reason:'test_suppressed'};
 const runtime=resolve(installRoot),data=resolve(dataDir),exe=[join(runtime,'MagicArchive-Setup.exe'),join(runtime,'..','MagicArchive-Setup.exe'),join(data,'..','runtime','MagicArchive-Setup.exe')].find(p=>{try{return existsSync(p)&&lstatSync(p).isFile()&&!lstatSync(p).isSymbolicLink()}catch{return false}});
 if(!exe)return {launched:false,reason:'setup_unavailable'};
 const key=[data,section,section==='advanced'||section==='intent'||section==='consent'?projectId:'',intentId??'',action??'',proposalHash??''].join(':');
 if(windows.has(key))return {launched:true,reason:'window_already_requested'};
 if(windows.size>=6)return {launched:false,reason:'too_many_windows'};
 const args=[section==='transfer'?'--library-transfer':section==='advanced'?'--advanced-workbench':section==='intent'?'--human-intent':section==='consent'?'--consent':'--maintenance-center','--target',runtime,'--data',data];
 if(['advanced','intent','consent'].includes(section))args.push('--project-id',projectId);
 if(section==='intent')args.push('--intent-id',intentId);
 if(section==='consent')args.push('--project',resolve(rootPath),'--action',action,...(proposalHash?['--proposal-hash',proposalHash]:[]));
 try{
  const child=spawn(exe,args,{detached:true,stdio:'ignore',windowsHide:false,shell:false});windows.set(key,child);child.once('exit',()=>windows.delete(key));
  const launched=await new Promise(done=>{child.once('spawn',()=>done(true));child.once('error',()=>{windows.delete(key);done(false)});});
  if(launched)child.unref();return {launched,reason:launched?'window_requested_not_confirmed':'gui_spawn_failed'};
 }catch{return {launched:false,reason:'gui_spawn_failed'}}
}
