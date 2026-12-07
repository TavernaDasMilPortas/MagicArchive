import {createHash,randomBytes} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,relative,isAbsolute,resolve,sep,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensureSafeDirectory,resolveSafeProjectPath,writeAtomicSafe} from '../packages/project-kit/safe-path.mjs';
import {verifyPortable} from './release/verify-portable.mjs';
import {validatePilotReceipt} from './pilot-resume.mjs';
import {inspectOrphanLock,archiveOrphanLock} from './service-lock.mjs';
import {withPilotContinuity} from './pilot-continuity.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const within=(a,b)=>{const r=relative(a,b);return r===''||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
function realDir(p){const s=lstatSync(p);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Explicit nonsymlink directory required');return realpathSync.native(p)}
export function preparePilot({projectRoot,dataParent,port=47841,confirmDisposable=false,replaceVerifiedPilot=false,transferAcervo=false,installRoot=core,verify=verifyPortable}={}){
 if(confirmDisposable!==true)throw Error('Confirm an isolated, persistent test workspace; never use the official production project');
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid pilot port');
 const packageProof=verify(installRoot);
 const root=realDir(projectRoot),parent=realDir(dataParent),install=realDir(installRoot);
 if(within(root,parent)||within(parent,root)||within(root,install)||within(install,root)||within(install,parent)||within(parent,install))throw Error('Project, pilot data and distribution roots must be separate');
 const production=process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'MagicArchive'):null;
 if(production&&[root,parent].some(p=>within(production,p)||within(p,production)))throw Error('Production MagicArchive storage cannot be used');
 const mcpPath=resolveSafeProjectPath(root,'.agents/mcp_config.json').fullPath;
 let existing={},prior=null,previousPilot=null,orphanRecovery=null;
 if(existsSync(mcpPath)){
  const st=lstatSync(mcpPath);if(!st.isFile()||st.nlink!==1||st.size>256*1024)throw Error('Unsafe workspace MCP config');
  prior=readFileSync(mcpPath,'utf8');
  existing=JSON.parse(prior.replace(/^\uFEFF/,''));
  if(!existing||Array.isArray(existing)||typeof existing!=='object'||existing.mcpServers&&(!existing.mcpServers||typeof existing.mcpServers!=='object'||Array.isArray(existing.mcpServers)))throw Error('Invalid existing MCP config');
  if(Object.hasOwn(existing.mcpServers??{},'magicarchive')){
   if(replaceVerifiedPilot!==true)throw Error('Workspace already contains a MagicArchive MCP entry; use a clean copy or explicitly authorize replacement of a verified old pilot');
   const old=existing.mcpServers.magicarchive;
   if(typeof old?.args?.[0]!=='string'||old.args.length!==1||typeof old.env?.MAGICARCHIVE_CONFIG!=='string')throw Error('OLD_PILOT_ENTRY_UNRECOGNIZED');
   const oldInstall=dirname(dirname(dirname(old.args[0]))),oldReceipt=join(dirname(dirname(old.env.MAGICARCHIVE_CONFIG)),'pilot-receipt.json');
   previousPilot=validatePilotReceipt(oldReceipt,{installRoot:oldInstall,dataParent:parent,verify});
   if(previousPilot.root!==root||previousPilot.config!==old.env.MAGICARCHIVE_CONFIG)throw Error('OLD_PILOT_SCOPE_MISMATCH');
   if(existsSync(resolveSafeProjectPath(previousPilot.data,'service.lock').fullPath)){
    const proof=inspectOrphanLock(previousPilot.data);
    if(!proof.canArchive)throw Error('OLD_PILOT_SERVICE_LOCK: '+(proof.reason??proof.status??'unknown')+'; close the old service normally or inspect recovery. No process stopped.');
    // Explicit verified replacement already authorizes preserving a dead owner's lock.
    orphanRecovery=archiveOrphanLock(previousPilot.data,{expectedHash:proof.hash,confirm:true});
    if(existsSync(resolveSafeProjectPath(previousPilot.data,'service.lock').fullPath))throw Error('OLD_PILOT_SERVICE_LOCK: owner restarted; retry only after normal shutdown');
   }
  }
 }
 const data=mkdtempSync(join(parent,'pilot-')),id='project-'+createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16);
 mkdirSync(join(data,'projects'),{mode:0o700});
 const config=join(data,'projects',id+'.json'),token=randomBytes(32).toString('hex');
 const record={projectId:id,root,data,port,token,pilot:true,sourceCommit:packageProof.sourceCommit,allowUnityBatchmode:false};
 writeFileSync(config,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
 const entry={command:process.execPath,args:[join(install,'packages/mcp-server/index.mjs')],cwd:root,env:{MAGICARCHIVE_CONFIG:config},tools:{get_catalog:{eager:true},get_foundation_status:{eager:true},get_companion_capabilities:{eager:true}}};
 const result={schemaVersion:1,projectId:id,data,config,port,package:packageProof,workspaceMcp:'pending',globalPluginInstalled:false,productionDataTouched:false,hostDiscovery:'not_tested',workspaceBackup:prior===null?null:{path:'workspace-mcp-before.json',sha256:createHash('sha256').update(prior).digest('hex')},...(previousPilot?{previousPilot:{data:previousPilot.data,sourceCommit:previousPilot.package.sourceCommit,projectId:previousPilot.projectId,...(orphanRecovery?{orphanRecovery}:{})}}:{})};
 if(prior!==null)writeFileSync(join(data,'workspace-mcp-before.json'),prior,{flag:'wx',mode:0o600});
 const receipt=join(data,'pilot-receipt.json');
 writeFileSync(receipt,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
 const activate=report=>{
 if(report)result.continuity={scope:report.scope,complete:report.complete,report:'continuity-report.json',credentialsTransferred:false};
 // Preserve prior config and all unrelated MCP entries; no global host change.
 ensureSafeDirectory(root,'.agents');
 const latest=existsSync(mcpPath)?readFileSync(resolveSafeProjectPath(root,'.agents/mcp_config.json',{allowMissingLeaf:false}).fullPath,'utf8'):null;
 if(latest!==prior)throw Error('Workspace MCP config changed; pilot data preserved, no overwrite');
 // Backup lives in isolated pilot storage, not a Git-tracked workspace; no stale backup-name collisions.
 writeAtomicSafe(root,'.agents/mcp_config.json',JSON.stringify({...existing,mcpServers:{...(existing.mcpServers??{}),magicarchive:entry}},null,2)+'\n');
 result.workspaceMcp='materialized_not_discovered';
 writeFileSync(receipt,JSON.stringify(result,null,2),{mode:0o600});
 return result;
 };
 if(transferAcervo){if(!previousPilot)throw Error('CONTINUITY_PREVIOUS_PILOT_REQUIRED');return withPilotContinuity(previousPilot,data,id,activate);}
 return activate(null);
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const [projectRoot,dataParent,port,flag,...options]=process.argv.slice(2);
 try{console.log(JSON.stringify(preparePilot({projectRoot,dataParent,port:Number(port),confirmDisposable:flag==='--confirm-disposable',replaceVerifiedPilot:options.includes('--replace-verified-pilot'),transferAcervo:options.includes('--transfer-acervo')}),null,2))}catch(e){console.error('Pilot stopped: '+e.message);process.exitCode=1}
}
