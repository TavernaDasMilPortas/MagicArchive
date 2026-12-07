// Explicit local terminal fallback, not native host discovery or delegation.
// All requests still go through the real project's MCP/Core authorization.
import {spawnSync} from 'node:child_process';
import {readFileSync,realpathSync,lstatSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validatePilotReceipt,readPilotJson} from './pilot-resume.mjs';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
const core=fileURLToPath(new URL('..',import.meta.url));
const allowed=new Set(['get_catalog','get_companion_capabilities','get_foundation_status','discover_project','begin_foundation_guidance','get_foundation_guidance','submit_foundation_guidance','advance_foundation_investigation','prepare_foundation_guild_plan','submit_foundation_guild_plan','propose_foundation','get_architecture_map','get_foundation_quality','get_foundation_preview','read_foundation_preview_artifact','get_regeneration_plan','plan_foundation_regeneration','read_regeneration_learning','review_regeneration_learning','list_learning_events','read_previous_foundation_review','reconcile_previous_foundation_review','list_learning_archives','read_learning_archive','revise_foundation_proposal','queue_foundation_revision','get_foundation_revision_job','cancel_foundation_revision_job']);
export function foundationTerminal({name,args={},cwd=process.cwd(),installRoot=core,dataParent,verify,runner=spawnSync}={}){
 if(name!=='list_tools'&&!allowed.has(name))throw Error('FOUNDATION_TERMINAL_TOOL_DENIED');
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('FOUNDATION_TERMINAL_ARGS_INVALID');
 const root=realpathSync.native(cwd),entry=readPilotJson(resolveSafeProjectPath(root,'.agents/mcp_config.json',{allowMissingLeaf:false}).fullPath).mcpServers?.magicarchive;
 if(!entry?.env?.MAGICARCHIVE_CONFIG)throw Error('PILOT_WORKSPACE_ENTRY_MISSING');
 const receipt=join(dirname(dirname(entry.env.MAGICARCHIVE_CONFIG)),'pilot-receipt.json');
 const p=validatePilotReceipt(receipt,{installRoot,dataParent,verify});
 if(p.root!==root||p.config!==entry.env.MAGICARCHIVE_CONFIG)throw Error('PILOT_WORKSPACE_BINDING_MISMATCH');
 const env={...process.env,MAGICARCHIVE_CONFIG:p.config};delete env.MAGICARCHIVE_DIAGNOSTIC_UNTIL;
 const input=JSON.stringify(name==='list_tools'?{jsonrpc:'2.0',id:1,method:'tools/list',params:{}}:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})+'\n';
 if(Buffer.byteLength(input)>512000)throw Error('FOUNDATION_TERMINAL_INPUT_LIMIT');
 const child=runner(process.execPath,[join(installRoot,'packages/mcp-server/index.mjs')],{cwd:root,env,input,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024,windowsHide:true,shell:false});
 if(child.status!==0)throw Error('FOUNDATION_TERMINAL_MCP_FAILED');
 const response=JSON.parse(child.stdout.trim());if(response.error||response.result?.isError)throw Error(response.result?.content?.[0]?.text??'MCP request failed');
 return {transport:'local_terminal_stdio',hostDiscovery:'not_tested',tool:name,result:name==='list_tools'?{tools:response.result.tools.filter(t=>allowed.has(t.name))}:JSON.parse(response.result.content[0].text)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [name,json,...rest]=process.argv.slice(2);if(rest.length)throw Error('Use TOOL [JSON] or TOOL - (JSON on stdin)');let raw=json==='-'?readFileSync(0,'utf8'):json??'{}';if(Buffer.byteLength(raw)>512000)throw Error('FOUNDATION_TERMINAL_INPUT_LIMIT');console.log(JSON.stringify(foundationTerminal({name,args:JSON.parse(raw.replace(/^\uFEFF/,''))}),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
