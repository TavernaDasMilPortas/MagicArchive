// Native stdio MCP server, safe to discover from the global App configuration.
// The global entry does not identify a project. Every call must carry an explicit,
// short-lived capability issued by the local user for a verified isolated pilot.
import {createInterface} from 'node:readline';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defs} from './definitions.mjs';
import {resolveAppBinding,resolvePersistentAppBinding} from '../../scripts/pilot-app-mcp.mjs';
import {readPilotJson} from '../../scripts/pilot-resume.mjs';
import {portalTools,portalResource,portalRead,portalSnapshot,PORTAL_TOOL_NAMES} from './native-portal.mjs';
const install=fileURLToPath(new URL('../..',import.meta.url));
const version=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version;
const instructions='Native MagicArchive pilot gateway. Obtain the temporary workspaceBinding from the local-user APP-MCP-PROMPT.txt for the current disposable project; include it in EVERY tool call. Never infer a binding, reuse one across projects, or share it. No project is accessible without a valid binding. This is capability-based authorization, not verified host workspace identity. All original tool restrictions apply. For new V5 Foundation, begin_foundation_guidance with requireGuildPlan:true and requireQualityRubric:true; review root summaries, submit_foundation_guidance, prepare_foundation_guild_plan, submit_foundation_guild_plan with complete evidenced ownership, then propose_foundation with the current guidanceId and guidanceHash.';
function publicPinnedProject(receipt,{installRoot=install,dataParent=process.env.MAGICARCHIVE_PILOT_DATA_PARENT,verify}={}){
 if(!receipt)return null;
 try{
  const r=readPilotJson(receipt),id=r.projectId;
  return resolvePersistentAppBinding(receipt,id,{installRoot,dataParent,verify}).projectId;
 }catch{return null;}
}
export function bridgeTools(persistentReceipt=process.env.MAGICARCHIVE_PERSISTENT_RECEIPT,opts={}){
 const key=persistentReceipt?'expectedProjectId':'workspaceBinding';
 const pinned=publicPinnedProject(persistentReceipt,opts);
 const descriptionForBinding=persistentReceipt?(pinned?'Public locally authorized project ID: '+pinned+'. Include this exact value after confirming the open workspace. Not a credential or proof of host workspace identity.':'Public project ID unavailable: renew local authorization, do not guess.'):'Temporary capability from the local user for this exact disposable pilot.';
 const selector={type:'string',description:descriptionForBinding,...(pinned?{enum:[pinned],examples:[pinned]}:{})};
 return [...Object.entries(defs).map(([name,[schema,description]])=>({name,description,inputSchema:{...schema,properties:{...schema.properties,[key]:selector},required:[...schema.required,key]}})),...(pinned?portalTools(pinned):[])];
}
export function bridgeCall(name,args,{dataParent=process.env.MAGICARCHIVE_PILOT_DATA_PARENT,installRoot=install,verify,runner=spawnSync,persistentReceipt=process.env.MAGICARCHIVE_PERSISTENT_RECEIPT}={}){
 if(PORTAL_TOOL_NAMES.includes(name)){
  const opts={dataParent,installRoot,verify,runner,persistentReceipt};
  const pinned=publicPinnedProject(persistentReceipt,opts);
  if(!pinned)throw Error('PERSISTENT_APP_BINDING_INVALID');
  const verified=resolvePersistentAppBinding(persistentReceipt,pinned,{installRoot,dataParent,verify});
  return portalSnapshot(args,pinned,(tool,params)=>bridgeCall(tool,params,opts),name,{port:verified.port,sourceCommit:verified.package.sourceCommit});
 }
 if(!Object.hasOwn(defs,name))throw Error('UNKNOWN_TOOL');
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('INVALID_ARGUMENTS');
 const {workspaceBinding,expectedProjectId,...params}=args;
 let pilot;
 try{
   if(persistentReceipt){if(workspaceBinding!==undefined)throw Error('Unexpected temporary binding');pilot=resolvePersistentAppBinding(persistentReceipt,expectedProjectId,{installRoot,dataParent,verify});}
   else{if(expectedProjectId!==undefined)throw Error('Unexpected persistent selector');pilot=resolveAppBinding(workspaceBinding,{installRoot,dataParent,verify});}
 }catch{throw Error(persistentReceipt?'PERSISTENT_APP_BINDING_INVALID: verify local authorization and the pinned project ID':'WORKSPACE_BINDING_INVALID_OR_EXPIRED: use the current pilot prompt from the installer');}
 const env={...process.env,MAGICARCHIVE_CONFIG:pilot.config};delete env.MAGICARCHIVE_DIAGNOSTIC_UNTIL;
 if(persistentReceipt)env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE='1';
 const input=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:params}})+'\n';
 if(Buffer.byteLength(input)>1024*1024)throw Error('REQUEST_TOO_LARGE');
 const proc=runner(process.execPath,[join(installRoot,'packages/mcp-server/index.mjs')],{cwd:pilot.root,env,input,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,windowsHide:true,shell:false});
 if(proc.status!==0)throw Error('PILOT_MCP_UNAVAILABLE');
 let msg;try{msg=JSON.parse(proc.stdout.trim());}catch{throw Error('PILOT_MCP_INVALID_RESPONSE');}
 if(msg.error||msg.result?.isError)throw Error(msg.result?.content?.[0]?.text??'PILOT_TOOL_FAILED');
 if(name==='get_companion_capabilities'){
  const value=JSON.parse(msg.result.content[0].text);
  msg.result.content[0].text=JSON.stringify({...value,transport:persistentReceipt?'native_mcp_persistent_project_bridge':'native_mcp_capability_bridge',boundProjectId:pilot.projectId,hostWorkspaceIdentity:'not_verified'});
 }
 return msg.result;
}
function initializeInstructions(){
 const receipt=process.env.MAGICARCHIVE_PERSISTENT_RECEIPT;
 if(!receipt)return instructions;
 // No secret or filesystem path is placed in the model context.
 const projectId=publicPinnedProject(receipt);
 if(!projectId)return 'Persistent MagicArchive plugin is not authorized or the package changed. Ask the local user to renew authorization in the installer. Do not guess another project or use any token.';
 return 'MagicArchive persistent MCP, explicitly pinned to '+projectId+'. Include expectedProjectId: "'+projectId+'" on every call (public identifier, not a credential). This server cannot attest the current host workspace. Confirm the actual open project with the user before work; never use for another project. No tokens in chat. V4 Foundation: begin_foundation_guidance requireGuildPlan:true; persist scope, advance_foundation_investigation as needed, prepare and submit_foundation_guild_plan, compose, then revise. Approval and materialization stay local.';
}
async function dispatch(m){
 if(m.id===undefined)return;
 let result;
 try{
  switch(m.method){
   case 'initialize': result={protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(m.params?.protocolVersion)?m.params.protocolVersion:'2025-06-18',capabilities:{tools:{},...(process.env.MAGICARCHIVE_PERSISTENT_RECEIPT?{resources:{}}:{})},serverInfo:{name:process.env.MAGICARCHIVE_PERSISTENT_RECEIPT?'magicarchive-persistent':'magicarchive-pilot',version},instructions:initializeInstructions()};break;
   case 'ping':result={};break;
   case 'tools/list':result={tools:bridgeTools()};break;
   case 'resources/list':result={resources:publicPinnedProject(process.env.MAGICARCHIVE_PERSISTENT_RECEIPT)?[portalResource()]:[]};break;
   case 'resources/read':if(!publicPinnedProject(process.env.MAGICARCHIVE_PERSISTENT_RECEIPT))throw Error('PERSISTENT_APP_BINDING_INVALID');result=portalRead(m.params?.uri);break;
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
