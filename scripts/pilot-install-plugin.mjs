import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,readdirSync,readFileSync,mkdirSync,writeFileSync,renameSync,rmSync,realpathSync} from 'node:fs';
import {join,resolve,dirname,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {ensureSafeDirectory,resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
import {validatePilotReceipt} from './pilot-resume.mjs';
import {resolvePersistentAppBinding} from './pilot-app-mcp.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
const relDest='.agents/plugins/magicarchive';
function tree(root){
 const rows=[];let bytes=0,entries=0;
 const walk=(prefix='')=>{
  const directory=prefix?resolveSafeProjectPath(root,prefix,{allowMissingLeaf:false}).fullPath:root;
  const ds=lstatSync(directory);if(!ds.isDirectory()||ds.isSymbolicLink())throw Error('PLUGIN_UNSAFE_DIRECTORY');
  for(const d of readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   if(++entries>2048)throw Error('PLUGIN_TOO_MANY_ENTRIES');
   const rel=prefix?prefix+'/'+d.name:d.name,full=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath;
   const st=lstatSync(full);
   if(st.isSymbolicLink())throw Error('PLUGIN_LINK_BLOCKED');
   if(st.isDirectory()){walk(rel);continue;}
   if(!st.isFile()||st.nlink!==1||st.size>8*1024*1024||bytes+st.size>32*1024*1024)throw Error('PLUGIN_UNSAFE_FILE');
   const body=readFileSync(full);bytes+=body.length;
   rows.push({rel,body,hash:digest(body)});
  }
 };
 walk();return rows.sort((a,b)=>a.rel.localeCompare(b.rel));
}
const treeHash=rows=>digest(JSON.stringify(rows.map(({rel,hash})=>[rel,hash])));
export function installWorkspacePlugin(receiptPath,{confirm=false,replaceExisting=false,installRoot=core,dataParent,verify,validate}={}){
 if(confirm!==true)throw Error('PLUGIN_EXPLICIT_LOCAL_OPT_IN_REQUIRED');
 if(typeof validate!=='function')throw Error('PLUGIN_STRICT_VALIDATOR_REQUIRED');
 const pilot=validatePilotReceipt(receiptPath,{installRoot,dataParent,verify});
 resolvePersistentAppBinding(receiptPath,pilot.projectId,{installRoot,dataParent,verify});
 const source=resolveSafeProjectPath(installRoot,'plugins/antigravity',{allowMissingLeaf:false}).fullPath;
 const rows=tree(source),manifest=JSON.parse(rows.find(r=>r.rel==='plugin.json')?.body??'null');
 if(manifest?.name!=='magicarchive')throw Error('PLUGIN_MANIFEST_MISMATCH');
 const cfg=rows.find(r=>r.rel==='mcp_config.json');
 if(!cfg)throw Error('PLUGIN_MCP_CONFIG_MISSING');
 const original=JSON.parse(cfg.body),server=original.mcpServers?.persistent;
 if(!server||Object.keys(original.mcpServers).length!==1)throw Error('PLUGIN_MCP_CONFIG_MISMATCH');
 // This is a per-workspace generated config, not the reusable distribution.
 // No credentials in config, no user variables to enter, no global mutation.
 const {variables,...entry}=server;
 cfg.body=Buffer.from(JSON.stringify({mcpServers:{persistent:{...entry,command:process.execPath,args:[join(realpathSync.native(installRoot),'packages/mcp-server/pilot-app-bridge.mjs')],cwd:pilot.root,env:{MAGICARCHIVE_PERSISTENT_RECEIPT:join(pilot.data,'pilot-receipt.json')}}}},null,2)+'\n');
 cfg.hash=digest(cfg.body);
 // Per-workspace observer binding carries paths and a public ID only.
 const observer=Buffer.from(JSON.stringify({schemaVersion:1,projectId:pilot.projectId,root:pilot.root,data:pilot.data,config:pilot.config,sourceCommit:pilot.package.sourceCommit})+'\n');
 if(rows.some(r=>r.rel==='scripts/observer-binding.json'))throw Error('PLUGIN_SOURCE_ALREADY_BOUND');
 rows.push({rel:'scripts/observer-binding.json',body:observer,hash:digest(observer)});rows.sort((a,b)=>a.rel.localeCompare(b.rel));
 // Some hosts omit initialize instructions. Bind the public selector in both
 // shipped skills as an explicit prompt hint, never a credential or new grant.
 for(const row of rows.filter(r=>/^skills\/magicarchive-(bootstrap|mission)\/SKILL\.md$/.test(r.rel))){
  row.body=Buffer.concat([row.body,Buffer.from('\n## Projeto vinculado localmente\nEste plugin foi configurado para o identificador público `'+pilot.projectId+'`. Confirme que o workspace aberto corresponde ao projeto autorizado antes de usar `magicarchive_persistent`. Inclua `expectedProjectId: "'+pilot.projectId+'"` em todas as chamadas. Isso não é uma credencial e não comprova a identidade do workspace pelo host. Não use tokens temporários como fallback.\n')]);
  row.hash=digest(row.body);
 }
 const expected=treeHash(rows);
 const dest=resolveSafeProjectPath(pilot.root,relDest).fullPath;
 const existing=existsSync(dest)?treeHash(tree(dest)):null;
 if(existing&&existing!==expected&&!replaceExisting)throw Error('PLUGIN_EXISTING_DIFFERS: explicit replacement with backup required; no files changed');
 ensureSafeDirectory(pilot.root,'.agents/plugins');
 const nonce=randomUUID(),guard=resolveSafeProjectPath(pilot.root,'.agents/.magicarchive-plugin-install.lock').fullPath;
 writeFileSync(guard,nonce,{flag:'wx',mode:0o600});
 const stage=resolveSafeProjectPath(pilot.root,'.agents/.magicarchive-plugin-stage-'+nonce).fullPath;
 let backup=null;
 try{
  mkdirSync(stage);
  for(const {rel,body} of rows){
   const destFile=resolveSafeProjectPath(stage,rel).fullPath;
   mkdirSync(dirname(destFile),{recursive:true});writeFileSync(destFile,body,{flag:'wx'});
  }
  validate(stage);
  if(treeHash(tree(stage))!==expected)throw Error('PLUGIN_CHANGED_DURING_VALIDATION');
  // Cooperative fencing and revalidation: do not overwrite an unreviewed tree.
  resolvePersistentAppBinding(receiptPath,pilot.projectId,{installRoot,dataParent,verify});
  resolveSafeProjectPath(pilot.root,relDest);
  const current=existsSync(dest)?treeHash(tree(dest)):null;
  if(current!==existing)throw Error('PLUGIN_EXISTING_CHANGED: no replacement performed');
  if(current===expected)return {installed:true,unchanged:true,projectId:pilot.projectId,pluginPath:dest,hostDiscovery:'not_tested'};
  if(current){
   backup=resolveSafeProjectPath(pilot.root,'.agents/.magicarchive-plugin-backup-'+nonce).fullPath;
   renameSync(dest,backup);
  }
  try{if(existsSync(dest))throw Error('PLUGIN_DESTINATION_APPEARED');renameSync(stage,dest);}
  catch(e){if(backup&&!existsSync(dest))renameSync(backup,dest);throw e;}
  return {installed:true,unchanged:false,projectId:pilot.projectId,pluginPath:dest,backupPath:backup,strictValidation:'passed',hostDiscovery:'not_tested'};
 }finally{
  // Only clean our own generated stage and lock; never delete prior plugin bytes.
  if(existsSync(stage))rmSync(stage,{recursive:true,force:true});
  if(existsSync(guard)&&readFileSync(guard,'utf8')===nonce)rmSync(guard);
 }
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 try{
  const [receipt,validator,...flags]=process.argv.slice(2);
  if(!validator||!isAbsolute(validator)||!existsSync(validator)||!/^(?:agy|agy\.exe)$/i.test(realpathSync.native(validator).split(/[\\/]/).at(-1)))throw Error('AGY_EXECUTABLE_REQUIRED: install the official Antigravity CLI or use manual strict validation');
  const result=installWorkspacePlugin(receipt,{confirm:flags.includes('--confirm-local'),replaceExisting:flags.includes('--replace-existing'),validate:stage=>{
   const allowed=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive','xdg_config_home','xdg_data_home','xdg_cache_home']);
   const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toLowerCase())));
   const r=spawnSync(validator,['plugin','validate','--strict',stage],{env,encoding:'utf8',timeout:60000,maxBuffer:1024*1024,windowsHide:true,shell:false});
   if(r.error||r.status!==0)throw Error('PLUGIN_STRICT_VALIDATION_FAILED: exit '+String(r.status??r.error?.code??'unknown')+'; use agy plugin validate --strict for local diagnostics');
  }});
  console.log(JSON.stringify(result));
 }catch(e){console.error(e.message);process.exitCode=1}
}
