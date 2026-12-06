import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {resolve,dirname,join,relative,isAbsolute,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
import {verifyPortable} from './release/verify-portable.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const within=(a,b)=>{const r=relative(a,b);return r===''||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
function dir(path){const s=lstatSync(path);if(!s.isDirectory()||s.isSymbolicLink())throw Error('PILOT_UNSAFE_DIRECTORY');return realpathSync.native(path);}
export function readPilotJson(path){const st=lstatSync(path);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>262144)throw Error('PILOT_UNSAFE_FILE');return JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));}
export function validatePilotReceipt(receiptPath,{installRoot=core,dataParent=process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'MagicArchive-Pilots'):null,verify=verifyPortable}={}){
 if(!dataParent)throw Error('PILOT_DATA_PARENT_REQUIRED');
 const parent=dir(dataParent),install=dir(installRoot),data=dir(dirname(resolve(receiptPath)));
 if(dirname(data)!==parent||!/^pilot-[A-Za-z0-9]+$/.test(data.split(sep).at(-1))||resolve(receiptPath)!==join(data,'pilot-receipt.json'))throw Error('PILOT_RECEIPT_OUTSIDE_STORAGE');
 const proof=verify(install),r=readPilotJson(receiptPath);
 if(r.schemaVersion!==1||r.workspaceMcp!=='materialized_not_discovered'||r.data!==data||r.package?.sourceCommit!==proof.sourceCommit||r.productionDataTouched!==false||r.globalPluginInstalled!==false||!/^project-[a-f0-9]{16}$/.test(r.projectId??''))throw Error('PILOT_RECEIPT_MISMATCH');
 const config=resolveSafeProjectPath(data,'projects/'+r.projectId+'.json',{allowMissingLeaf:false}).fullPath;
 if(config!==r.config)throw Error('PILOT_CONFIG_PATH_MISMATCH');
 const c=readPilotJson(config),root=dir(c.root);
 if(c.pilot!==true||c.allowUnityBatchmode!==false||c.root!==root||c.data!==data||c.sourceCommit!==proof.sourceCommit||c.projectId!==r.projectId||c.port!==r.port||!Number.isInteger(c.port)||c.port<1024||c.port>65535||!(/^[0-9a-f]{64}$/).test(c.token??'')||r.projectId!=='project-'+createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16))throw Error('PILOT_CONFIG_MISMATCH');
 if(within(root,parent)||within(parent,root)||within(root,install)||within(install,root)||within(parent,install)||within(install,parent))throw Error('PILOT_ROOTS_NOT_SEPARATE');
 const prod=process.env.LOCALAPPDATA?resolve(process.env.LOCALAPPDATA,'MagicArchive'):null;
 if(prod&&[parent,root,install].some(p=>within(prod,p)||within(p,prod)))throw Error('PILOT_PRODUCTION_STORAGE');
 const entry=readPilotJson(resolveSafeProjectPath(root,'.agents/mcp_config.json',{allowMissingLeaf:false}).fullPath).mcpServers?.magicarchive;
 if(!entry||entry.command!==process.execPath||entry.args?.length!==1||entry.args[0]!==join(install,'packages/mcp-server/index.mjs')||entry.env?.MAGICARCHIVE_CONFIG!==config||Object.keys(entry.env).length!==1||(entry.cwd!==undefined&&entry.cwd!==root))throw Error('PILOT_WORKSPACE_ENTRY_CHANGED');
 return {schemaVersion:1,projectId:r.projectId,data,config,root,port:r.port,package:proof,workspaceMcp:r.workspaceMcp,hostDiscovery:'not_tested'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{console.log(JSON.stringify(validatePilotReceipt(process.argv[2]),null,2));}catch(e){console.error('Pilot resume rejected: '+e.message);process.exitCode=1;}}
