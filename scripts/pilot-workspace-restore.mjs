// Explicit rollback of the exact managed workspace entry. Never copies/deletes pilot DBs.
import {existsSync,readFileSync,lstatSync,unlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {validatePilotReceipt,readPilotJson} from './pilot-resume.mjs';
import {resolveSafeProjectPath,writeAtomicSafe} from '../packages/project-kit/safe-path.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export function restorePilotWorkspace(receiptPath,opts={}){
 if(opts.confirm!==true)throw Error('WORKSPACE_RESTORE_EXPLICIT_OPT_IN_REQUIRED');
 const p=validatePilotReceipt(receiptPath,opts),r=readPilotJson(receiptPath);
 if(existsSync(resolveSafeProjectPath(p.data,'service.lock').fullPath))throw Error('Close the current pilot service before restoring the workspace entry');
 const rel='.agents/mcp_config.json',full=resolveSafeProjectPath(p.root,rel,{allowMissingLeaf:false}).fullPath;
 const raw=readFileSync(full,'utf8'),live=readPilotJson(full);
 let prior=null;
 if(r.workspaceBackup){
  if(r.workspaceBackup.path!=='workspace-mcp-before.json')throw Error('Invalid workspace backup');
  const path=resolveSafeProjectPath(p.data,r.workspaceBackup.path,{allowMissingLeaf:false}).fullPath,st=lstatSync(path);
  if(!st.isFile()||st.nlink!==1||st.size>262144)throw Error('Unsafe workspace backup');
  const original=readFileSync(path,'utf8');if(hash(original)!==r.workspaceBackup.sha256)throw Error('Workspace backup hash mismatch');
  prior=JSON.parse(original.replace(/^\uFEFF/,''));
 }
 const old=prior?.mcpServers?.magicarchive;
 if(old)live.mcpServers.magicarchive=old;else delete live.mcpServers.magicarchive;
 if(readFileSync(full,'utf8')!==raw)throw Error('Workspace config changed; no restore');
 if(!prior&&Object.keys(live.mcpServers??{}).length===0&&Object.keys(live).every(k=>k==='mcpServers'))unlinkSync(full);
 else writeAtomicSafe(p.root,rel,JSON.stringify(live,null,2)+'\n');
 return {restored:true,previousPilotRestored:Boolean(old),pilotDataPreserved:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(restorePilotWorkspace(process.argv[2],{confirm:process.argv[3]==='--confirm-restore'}),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
