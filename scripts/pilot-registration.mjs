import {readFileSync,writeFileSync,lstatSync,existsSync,realpathSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const digest=s=>createHash('sha256').update(s).digest('hex');
const entry=fileURLToPath(new URL('../packages/mcp-server/index.mjs',import.meta.url));
function readConfig(path){const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>262144)throw Error('UNSAFE_CONFIG');const raw=readFileSync(path,'utf8');let value;try{value=raw.trim()?JSON.parse(raw):{};}catch{throw Error('INVALID_CONFIG_JSON');}if(!value||typeof value!=='object'||Array.isArray(value)||value.mcpServers&&(typeof value.mcpServers!=='object'||Array.isArray(value.mcpServers)))throw Error('INVALID_CONFIG_SHAPE');return {raw,value};}
// Explicit local action only. Never called by preparePilot or by any MCP tool.
export function registerTemporaryDiagnostic({hostConfig,pilotConfig,receiptPath,confirmTemporary=false,ttlMinutes=15}={}){
 if(confirmTemporary!==true)throw Error('TEMPORARY_OPT_IN_REQUIRED');
 if(!Number.isInteger(ttlMinutes)||ttlMinutes<1||ttlMinutes>60)throw Error('INVALID_EXPIRY');
 const target=resolve(hostConfig);if(realpathSync(dirname(target))!==dirname(target))throw Error('CONFIG_PARENT_LINK');
 const {raw,value}=readConfig(target);const {value:pilot}=readConfig(pilotConfig);
 if(!pilot.pilot||!pilot.projectId||!pilot.token)throw Error('ISOLATED_PILOT_REQUIRED');
 const key='magicarchive-diagnostic';if(Object.hasOwn(value.mcpServers??{},key))throw Error('DIAGNOSTIC_ENTRY_EXISTS');
 const expiresAt=Date.now()+ttlMinutes*60000;
 const managed={command:process.execPath,args:[entry],env:{MAGICARCHIVE_CONFIG:resolve(pilotConfig),MAGICARCHIVE_DIAGNOSTIC_UNTIL:String(expiresAt)},enabledTools:['get_catalog','get_companion_capabilities','get_foundation_status']};
 const next=JSON.stringify({...value,mcpServers:{...(value.mcpServers??{}),[key]:managed}},null,2)+'\n';
 const receipt={schemaVersion:1,target,key,original:raw,originalHash:digest(raw),managedHash:digest(JSON.stringify(managed)),writtenHash:digest(next),expiresAt,projectId:pilot.projectId};
 writeFileSync(receiptPath,JSON.stringify(receipt),{flag:'wx',mode:0o600});
 if(readConfig(target).raw!==raw)throw Error('CONFIG_CAS_CONFLICT');
 writeFileSync(target,next);return {projectId:pilot.projectId,expiresAt,mode:'read_only_diagnostic',hostDiscovery:'not_tested'};
}
export function restoreTemporaryDiagnostic(receiptPath){
 const {value:r}=readConfig(receiptPath);const {raw,value}=readConfig(r.target);
 if(digest(JSON.stringify(value.mcpServers?.[r.key]))!==r.managedHash)throw Error('MANAGED_ENTRY_CHANGED');
 let next;
 if(digest(raw)===r.writtenHash)next=r.original;
 else{delete value.mcpServers[r.key];next=JSON.stringify(value,null,2)+'\n';}
 if(readConfig(r.target).raw!==raw)throw Error('CONFIG_CAS_CONFLICT');
 writeFileSync(r.target,next);return {restored:true,byteExact:next===r.original};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [mode,a,b,c,flag]=process.argv.slice(2);const result=mode==='restore'?restoreTemporaryDiagnostic(a):mode==='register'?registerTemporaryDiagnostic({hostConfig:a,pilotConfig:b,receiptPath:c,confirmTemporary:flag==='--confirm-temporary'}):(()=>{throw Error('Use register HOST_CONFIG PILOT_CONFIG RECEIPT --confirm-temporary or restore RECEIPT');})();console.log(JSON.stringify(result,null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
