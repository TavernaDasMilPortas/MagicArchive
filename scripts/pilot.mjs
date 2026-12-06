import {createHash,randomBytes} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,relative,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensureSafeDirectory,resolveSafeProjectPath,writeAtomicSafe} from '../packages/project-kit/safe-path.mjs';
import {verifyPortable} from './release/verify-portable.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const within=(a,b)=>{const r=relative(a,b);return r===''||!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
function realDir(p){const s=lstatSync(p);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Explicit nonsymlink directory required');return realpathSync.native(p)}
export function preparePilot({projectRoot,dataParent,port=47841,confirmDisposable=false,installRoot=core,verify=verifyPortable}={}){
 if(confirmDisposable!==true)throw Error('Confirm that the workspace is disposable; never use the official project');
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid pilot port');
 const packageProof=verify(installRoot);
 const root=realDir(projectRoot),parent=realDir(dataParent),install=realDir(installRoot);
 if(within(root,parent)||within(parent,root)||within(root,install)||within(install,root)||within(install,parent)||within(parent,install))throw Error('Project, pilot data and distribution roots must be separate');
 const production=process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'MagicArchive'):null;
 if(production&&[root,parent].some(p=>within(production,p)||within(p,production)))throw Error('Production MagicArchive storage cannot be used');
 const mcpPath=resolveSafeProjectPath(root,'.agents/mcp_config.json').fullPath;
 let existing={},prior=null;
 if(existsSync(mcpPath)){
  const st=lstatSync(mcpPath);if(!st.isFile()||st.nlink!==1||st.size>256*1024)throw Error('Unsafe workspace MCP config');
  prior=readFileSync(mcpPath,'utf8');
  existing=JSON.parse(prior.replace(/^\uFEFF/,''));
  if(!existing||Array.isArray(existing)||typeof existing!=='object'||existing.mcpServers&&(!existing.mcpServers||typeof existing.mcpServers!=='object'||Array.isArray(existing.mcpServers)))throw Error('Invalid existing MCP config');
  if(Object.hasOwn(existing.mcpServers??{},'magicarchive'))throw Error('Workspace already contains a MagicArchive MCP entry; use a clean disposable project, never overwrite it');
 }
 const data=mkdtempSync(join(parent,'pilot-')),id='project-'+createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0,16);
 mkdirSync(join(data,'projects'),{mode:0o700});
 const config=join(data,'projects',id+'.json'),token=randomBytes(32).toString('hex');
 const record={projectId:id,root,data,port,token,pilot:true,sourceCommit:packageProof.sourceCommit,allowUnityBatchmode:false};
 writeFileSync(config,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
 const entry={command:process.execPath,args:[join(install,'packages/mcp-server/index.mjs')],cwd:root,env:{MAGICARCHIVE_CONFIG:config},tools:{get_catalog:{eager:true},get_foundation_status:{eager:true},get_companion_capabilities:{eager:true}}};
 const result={schemaVersion:1,projectId:id,data,config,port,package:packageProof,workspaceMcp:'pending',globalPluginInstalled:false,productionDataTouched:false,hostDiscovery:'not_tested'};
 const receipt=join(data,'pilot-receipt.json');
 writeFileSync(receipt,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
 // Preserve prior config and all unrelated MCP entries; no global host change.
 ensureSafeDirectory(root,'.agents');
 const latest=existsSync(mcpPath)?readFileSync(resolveSafeProjectPath(root,'.agents/mcp_config.json',{allowMissingLeaf:false}).fullPath,'utf8'):null;
 if(latest!==prior)throw Error('Workspace MCP config changed; pilot data preserved, no overwrite');
 if(prior!==null)writeFileSync(resolveSafeProjectPath(root,'.agents/mcp_config.json.magicarchive-pilot.bak').fullPath,prior,{flag:'wx',mode:0o600});
 writeAtomicSafe(root,'.agents/mcp_config.json',JSON.stringify({...existing,mcpServers:{...(existing.mcpServers??{}),magicarchive:entry}},null,2)+'\n');
 result.workspaceMcp='materialized_not_discovered';
 writeFileSync(receipt,JSON.stringify(result,null,2),{mode:0o600});
 return result;
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const [projectRoot,dataParent,port,flag]=process.argv.slice(2);
 try{console.log(JSON.stringify(preparePilot({projectRoot,dataParent,port:Number(port),confirmDisposable:flag==='--confirm-disposable'}),null,2))}catch(e){console.error('Pilot stopped: '+e.message);process.exitCode=1}
}
