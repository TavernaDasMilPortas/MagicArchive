// Local-user registration and revocable capability for the App's global discovery.
// No project token or fixed project binding is written into the global configuration.
import {existsSync,lstatSync,readFileSync,writeFileSync,realpathSync,unlinkSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {createHash,randomBytes,timingSafeEqual,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {ensureSafeDirectory,resolveSafeProjectPath,writeAtomicSafe} from '../packages/project-kit/safe-path.mjs';
import {validatePilotReceipt,readPilotJson} from './pilot-resume.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const KEY='magicarchive-pilot';
const hash=value=>createHash('sha256').update(value).digest('hex');
const defaultParent=()=>process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'MagicArchive-Pilots'):null;
function canonicalDir(path){const st=lstatSync(path);if(!st.isDirectory()||st.isSymbolicLink())throw Error('UNSAFE_DIRECTORY');return realpathSync.native(path);}
function hostFile(home,create=false){
 const root=canonicalDir(home),rel='.gemini/config/mcp_config.json';
 if(create)ensureSafeDirectory(root,'.gemini/config');
 return {root,rel,path:resolveSafeProjectPath(root,rel).fullPath};
}
function hostRead(path){
 if(!existsSync(path))return {raw:null,value:{}};
 const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>262144)throw Error('UNSAFE_HOST_CONFIG');
 const raw=readFileSync(path,'utf8');let value;
 try{value=raw.replace(/^\uFEFF/,'').trim()?JSON.parse(raw.replace(/^\uFEFF/,'')):{};}catch{throw Error('INVALID_HOST_CONFIG_JSON');}
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.hasOwn(value,'mcpServers')&&(!value.mcpServers||typeof value.mcpServers!=='object'||Array.isArray(value.mcpServers)))throw Error('INVALID_HOST_CONFIG_SHAPE');
 return {raw,value};
}
function receiptFile(parent){return resolveSafeProjectPath(parent,'app-mcp-install.json').fullPath;}
function same(a,b){return hash(JSON.stringify(a))===hash(JSON.stringify(b));}
function ensureRegistry(parent){return canonicalDir(parent);}
function privateJson(path,max=2*1024*1024){const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>max)throw Error('UNSAFE_APP_RECEIPT');return {raw:readFileSync(path,'utf8'),value:JSON.parse(readFileSync(path,'utf8'))};}
function validateRecord(r,target){if(r.schemaVersion!==1||r.target!==target.path||hash(r.original??'')!==r.originalHash||!/^[a-f0-9]{64}$/.test(r.managedHash??'')||!/^[a-f0-9]{64}$/.test(r.writtenHash??''))throw Error('APP_MCP_RECEIPT_MISMATCH');return r;}
function finishPending(parent,target){
 const pending=resolveSafeProjectPath(parent,'app-mcp-pending.json').fullPath;if(!existsSync(pending))return false;
 const {value:p}=privateJson(pending),receipt=receiptFile(parent);if(p.schemaVersion!==1||p.target!==target.path||hash(p.next)!==p.record.writtenHash||hash(p.before??'')!==p.beforeHash)throw Error('APP_MCP_PENDING_MISMATCH');validateRecord(p.record,target);
 const current=hostRead(target.path).raw,currentReceipt=existsSync(receipt)?privateJson(receipt).raw:null,nextReceipt=JSON.stringify(p.record);
 if(current!==p.before&&current!==p.next||currentReceipt!==p.previousReceipt&&currentReceipt!==nextReceipt)throw Error('APP_MCP_PENDING_CONFLICT: preserve backups and inspect local config');
 if(current!==p.next)writeAtomicSafe(target.root,target.rel,p.next);
 if(currentReceipt!==nextReceipt)writeAtomicSafe(parent,'app-mcp-install.json',nextReceipt);
 unlinkSync(pending);return true;
}
export function registerAppMcp({home=process.env.USERPROFILE,dataParent=defaultParent(),installRoot=core,confirm=false,upgradeVerified=false}={}){
 if(confirm!==true)throw Error('APP_MCP_EXPLICIT_OPT_IN_REQUIRED');
 const parent=ensureRegistry(dataParent),install=canonicalDir(installRoot),target=hostFile(home,true);
 finishPending(parent,target);
 const {raw,value}=hostRead(target.path);
 const managed={command:process.execPath,args:[join(install,'packages/mcp-server/pilot-app-bridge.mjs')],env:{MAGICARCHIVE_PILOT_DATA_PARENT:parent},tools:{get_foundation_status:{eager:true},get_catalog:{eager:true},get_companion_capabilities:{eager:true}}};
 const receipt=receiptFile(parent);
 const hasEntry=Object.hasOwn(value.mcpServers??{},KEY),prior=existsSync(receipt)?privateJson(receipt):null;
 if(hasEntry&&(!prior||hash(JSON.stringify(value.mcpServers[KEY]))!==prior.value.managedHash))throw Error('APP_MCP_EXISTING_ENTRY_CONFLICT: not an exact managed entry');
 if(prior)validateRecord(prior.value,target);
 if(hasEntry&&same(value.mcpServers[KEY],managed))return {registered:true,alreadyRegistered:true,legacyEntryPresent:Object.hasOwn(value.mcpServers??{},'magicarchive'),hostDiscovery:'not_tested'};
 if((hasEntry||prior)&&upgradeVerified!==true)throw Error('APP_MCP_UPGRADE_OPT_IN_REQUIRED: authorize replacement of the verified managed gateway');
 if(hasEntry){
   const previous=value.mcpServers[KEY];
   if(previous.command!==process.execPath||previous.args?.length!==1||typeof previous.args[0]!=='string'||!previous.args[0].replaceAll('\\','/').endsWith('/packages/mcp-server/pilot-app-bridge.mjs')||previous.env?.MAGICARCHIVE_PILOT_DATA_PARENT!==parent||Object.keys(previous.env).length!==1)throw Error('APP_MCP_OLD_BRIDGE_UNRECOGNIZED');
 }
 let baseline=raw;
 if(hasEntry){if(hash(raw)===prior.value.writtenHash)baseline=prior.value.original;else{const clean=structuredClone(value);delete clean.mcpServers[KEY];baseline=JSON.stringify(clean,null,2)+'\n';}}
 const next=JSON.stringify({...value,mcpServers:{...(value.mcpServers??{}),[KEY]:managed}},null,2)+'\n';
 const record={schemaVersion:1,target:target.path,managedHash:hash(JSON.stringify(managed)),writtenHash:hash(next),original:baseline,originalHash:hash(baseline??'')};
 if(prior){ensureSafeDirectory(parent,'app-mcp-history');writeFileSync(resolveSafeProjectPath(parent,'app-mcp-history/'+randomUUID()+'.json').fullPath,JSON.stringify({previousReceipt:prior.value,before:raw}),{flag:'wx',mode:0o600});}
 const pending={schemaVersion:1,target:target.path,before:raw,beforeHash:hash(raw??''),previousReceipt:prior?.raw??null,next,record};
 writeFileSync(resolveSafeProjectPath(parent,'app-mcp-pending.json').fullPath,JSON.stringify(pending),{flag:'wx',mode:0o600});
 finishPending(parent,target);
 return {registered:true,alreadyRegistered:false,upgraded:Boolean(prior),legacyEntryPresent:Object.hasOwn(value.mcpServers??{},'magicarchive'),hostDiscovery:'not_tested'};
}
export function restoreAppMcp({home=process.env.USERPROFILE,dataParent=defaultParent()}={}){
 const parent=ensureRegistry(dataParent),receipt=receiptFile(parent),target=hostFile(home);
 if(existsSync(resolveSafeProjectPath(parent,'app-mcp-pending.json').fullPath))throw Error('APP_MCP_PENDING: reconcile with explicit register before restore');
 const r=privateJson(receipt).value;
 if(r.schemaVersion!==1||r.target!==target.path||hash(r.original??'')!==r.originalHash)throw Error('APP_MCP_RECEIPT_MISMATCH');
 const {raw,value}=hostRead(target.path);
 if(!Object.hasOwn(value.mcpServers??{},KEY)||hash(JSON.stringify(value.mcpServers[KEY]))!==r.managedHash)throw Error('APP_MCP_ENTRY_CHANGED: no overwrite');
 if(hostRead(target.path).raw!==raw)throw Error('HOST_CONFIG_CHANGED');
 if(hash(raw)===r.writtenHash){
  if(r.original===null)unlinkSync(target.path);else writeAtomicSafe(target.root,target.rel,r.original);
 }else{
  delete value.mcpServers[KEY];writeAtomicSafe(target.root,target.rel,JSON.stringify(value,null,2)+'\n');
 }
 unlinkSync(receipt);return {restored:true};
}
function bindingPath(data){return resolveSafeProjectPath(data,'app-binding.json').fullPath;}
const persistentGrantName='app-persistent-grant.json';
function grantProof(p,c){return {schemaVersion:1,projectId:p.projectId,root:p.root,config:p.config,port:p.port,sourceCommit:p.package.sourceCommit,credentialFingerprint:hash('persistent-app-v1:'+c.token)};}
export function setPersistentAppGrant(receiptPath,{confirm=false,enabled=true,installRoot=core,dataParent=defaultParent(),verify}={}){
 if(confirm!==true||typeof enabled!=='boolean')throw Error('PERSISTENT_APP_EXPLICIT_OPT_IN_REQUIRED');
 const p=validatePilotReceipt(receiptPath,{installRoot,dataParent,verify}),c=readPilotJson(p.config);
 const path=resolveSafeProjectPath(p.data,persistentGrantName).fullPath;
 if(existsSync(path))readPilotJson(path);
 if(enabled)writeAtomicSafe(p.data,persistentGrantName,JSON.stringify(grantProof(p,c))+'\n');
 else if(existsSync(path))unlinkSync(path);
 return {enabled,projectId:p.projectId,receiptPath:join(p.data,'pilot-receipt.json'),installRoot,hostWorkspaceIdentity:'not_verified'};
}
export function resolvePersistentAppBinding(receiptPath,expectedProjectId,{installRoot=core,dataParent=defaultParent(),verify}={}){
 const p=validatePilotReceipt(receiptPath,{installRoot,dataParent,verify});
 if(expectedProjectId!==p.projectId)throw Error('PERSISTENT_APP_PROJECT_MISMATCH');
 const grant=readPilotJson(resolveSafeProjectPath(p.data,persistentGrantName,{allowMissingLeaf:false}).fullPath);
 if(!same(grant,grantProof(p,readPilotJson(p.config))))throw Error('PERSISTENT_APP_GRANT_STALE');
 return p;
}
export function issueAppBinding(receiptPath,{installRoot=core,dataParent=defaultParent(),verify,confirm=false,minutes=240,now=Date.now()}={}){
 if(confirm!==true)throw Error('APP_BINDING_EXPLICIT_OPT_IN_REQUIRED');
 if(!Number.isInteger(minutes)||minutes<1||minutes>480)throw Error('INVALID_BINDING_LIFETIME');
 const pilot=validatePilotReceipt(receiptPath,{installRoot,dataParent,verify});
 const secret=randomBytes(32).toString('hex'),expiresAt=now+minutes*60000;
 const key=basename(pilot.data)+'.'+secret;
 const file=bindingPath(pilot.data);
 if(existsSync(file))readPilotJson(file); // reject links, invalid receipts
 writeAtomicSafe(pilot.data,'app-binding.json',JSON.stringify({schemaVersion:1,projectId:pilot.projectId,sourceCommit:pilot.package.sourceCommit,secretHash:hash(secret),expiresAt})+'\n');
 // Prompt is deliberately outside the workspace. It contains a revocable pilot-only capability, never the Core credential.
 const promptPath=writeAtomicSafe(pilot.data,'APP-MCP-PROMPT.txt',
 'Open the exact disposable project in Antigravity. Use native MCP server magicarchive-pilot. For every tool call, pass workspaceBinding: "'+key+'". This is a temporary capability for this pilot only; never commit, share or use it in another project. First call get_companion_capabilities, get_catalog and get_foundation_status. Report project identity and transport, do not approve or materialize. If the workspace-native magicarchive already works, prefer it.\n');
 return {promptPath,expiresAt,projectId:pilot.projectId,hostDiscovery:'not_tested'};
}
export function resolveAppBinding(binding,{installRoot=core,dataParent=defaultParent(),verify,now=Date.now()}={}){
 if(typeof binding!=='string'||!/^pilot-[A-Za-z0-9]{6,64}\.[a-f0-9]{64}$/.test(binding))throw Error('WORKSPACE_BINDING_REQUIRED_OR_INVALID');
 const [id,secret]=binding.split('.'),parent=ensureRegistry(dataParent);
 const data=resolveSafeProjectPath(parent,id,{allowMissingLeaf:false}).fullPath;
 const rec=readPilotJson(bindingPath(data));
 if(rec.schemaVersion!==1||!Number.isSafeInteger(rec.expiresAt)||rec.expiresAt<=now||rec.expiresAt>now+480*60000||!(/^[a-f0-9]{64}$/).test(rec.secretHash??'')||!timingSafeEqual(Buffer.from(hash(secret),'hex'),Buffer.from(rec.secretHash,'hex')))throw Error('WORKSPACE_BINDING_EXPIRED_OR_INVALID');
 const pilot=validatePilotReceipt(join(data,'pilot-receipt.json'),{installRoot,dataParent:parent,verify});
 if(rec.projectId!==pilot.projectId||rec.sourceCommit!==pilot.package.sourceCommit)throw Error('WORKSPACE_BINDING_MISMATCH');
 return pilot;
}
export function revokeAppBinding(receiptPath,{installRoot=core,dataParent=defaultParent(),verify}={}){
 const p=validatePilotReceipt(receiptPath,{installRoot,dataParent,verify});
 for(const name of ['app-binding.json','APP-MCP-PROMPT.txt']){const file=resolveSafeProjectPath(p.data,name).fullPath;if(existsSync(file)){const st=lstatSync(file);if(!st.isFile()||st.nlink!==1||st.isSymbolicLink())throw Error('UNSAFE_BINDING_FILE');unlinkSync(file);}}
 return {revoked:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [mode,receipt,flag]=process.argv.slice(2);
  let result;
  if(mode==='register')result=registerAppMcp({confirm:receipt==='--confirm-app',upgradeVerified:flag==='--upgrade-verified'});
  else if(mode==='restore')result=restoreAppMcp();
  else if(mode==='issue')result=issueAppBinding(receipt,{confirm:flag==='--confirm-app'});
  else if(mode==='revoke')result=revokeAppBinding(receipt);
  else if(mode==='authorize-persistent'||mode==='revoke-persistent')result=setPersistentAppGrant(receipt,{enabled:mode==='authorize-persistent',confirm:flag==='--confirm-app'});
  else throw Error('Use register --confirm-app | issue RECEIPT --confirm-app | revoke RECEIPT | authorize-persistent RECEIPT --confirm-app | revoke-persistent RECEIPT --confirm-app | restore');
  console.log(JSON.stringify(result,null,2));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
