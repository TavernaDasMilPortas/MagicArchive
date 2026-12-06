// Native stdio MCP server, safe to discover from the global App configuration.
// The global entry does not identify a project. Every call must carry an explicit,
// short-lived capability issued by the local user for a verified isolated pilot.
import {createInterface} from 'node:readline';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defs} from './definitions.mjs';
import {resolveAppBinding} from '../../scripts/pilot-app-mcp.mjs';
const install=fileURLToPath(new URL('../..',import.meta.url));
const version=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version;
const instructions='Native MagicArchive pilot gateway. Obtain the temporary workspaceBinding from the local-user APP-MCP-PROMPT.txt for the current disposable project; include it in EVERY tool call. Never infer a binding, reuse one across projects, or share it. No project is accessible without a valid binding. This is capability-based authorization, not verified host workspace identity. All original tool restrictions apply. For new V4 Foundation, begin_foundation_guidance with requireGuildPlan:true; review root summaries, submit_foundation_guidance, prepare_foundation_guild_plan, submit_foundation_guild_plan with complete evidenced ownership, then propose_foundation with the current guidanceId and guidanceHash.';
export function bridgeTools(){return Object.entries(defs).map(([name,[schema,description]])=>({name,description,inputSchema:{...schema,properties:{...schema.properties,workspaceBinding:{type:'string',description:'Temporary capability from the local user for this exact disposable pilot.'}},required:[...schema.required,'workspaceBinding']}}));}
export function bridgeCall(name,args,{dataParent=process.env.MAGICARCHIVE_PILOT_DATA_PARENT,installRoot=install,verify,runner=spawnSync}={}){
 if(!Object.hasOwn(defs,name))throw Error('UNKNOWN_TOOL');
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('INVALID_ARGUMENTS');
 const {workspaceBinding,...params}=args;
 let pilot;
 try{pilot=resolveAppBinding(workspaceBinding,{installRoot,dataParent,verify});}catch{throw Error('WORKSPACE_BINDING_INVALID_OR_EXPIRED: use the current pilot prompt from the installer');}
 const env={...process.env,MAGICARCHIVE_CONFIG:pilot.config};delete env.MAGICARCHIVE_DIAGNOSTIC_UNTIL;
 const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:params}})+'\n';
 if(Buffer.byteLength(input)>1024*1024)throw Error('REQUEST_TOO_LARGE');
 const proc=runner(process.execPath,[join(installRoot,'packages/mcp-server/index.mjs')],{cwd:pilot.root,env,input,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,windowsHide:true,shell:false});
 if(proc.status!==0)throw Error('PILOT_MCP_UNAVAILABLE');
 let msg;try{msg=JSON.parse(proc.stdout.trim());}catch{throw Error('PILOT_MCP_INVALID_RESPONSE');}
 if(msg.error||msg.result?.isError)throw Error(msg.result?.content?.[0]?.text??'PILOT_TOOL_FAILED');
 if(name==='get_companion_capabilities'){
  const value=JSON.parse(msg.result.content[0].text);
  msg.result.content[0].text=JSON.stringify({...value,transport:'native_mcp_capability_bridge',boundProjectId:pilot.projectId,hostWorkspaceIdentity:'not_verified'});
 }
 return msg.result;
}
async function dispatch(m){
 if(m.id===undefined)return;
 let result;
 try{
  switch(m.method){
   case 'initialize': result={protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(m.params?.protocolVersion)?m.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'magicarchive-pilot',version},instructions};break;
   case 'ping':result={};break;
   case 'tools/list':result={tools:bridgeTools()};break;
   case 'tools/call':try{result=bridgeCall(m.params?.name,m.params?.arguments);}catch(e){result={isError:true,content:[{type:'text',text:e.message}]};}break;
   default:return {jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}};
  }
  return {jsonrpc:'2.0',id:m.id,result};
 }catch{return {jsonrpc:'2.0',id:m.id,error:{code:-32603,message:'Bridge request failed'}};}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const rl=createInterface({input:process.stdin,crlfDelay:Infinity});
 for await(const line of rl){try{const response=await dispatch(JSON.parse(line));if(response)process.stdout.write(JSON.stringify(response)+'\n');}catch{process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}})+'\n');}}
}
