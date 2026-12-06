import {spawn} from 'node:child_process';
import {readFileSync,existsSync,lstatSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const entry=fileURLToPath(new URL('../packages/mcp-server/index.mjs',import.meta.url));
// Never log raw config, process stderr, tool payloads or the administrative URL.
export async function diagnosePilot(configPath,{timeoutMs=10000}={}){
 const result={schemaVersion:1,checkedAt:new Date().toISOString(),node:process.version,configuration:'not_checked',stdio:'not_run',coreCalls:{},hostDiscovery:'not_tested',entityActivation:'not_tested',errors:[]};
 let config;
 try{const stat=lstatSync(configPath);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>262144)throw Error();const raw=readFileSync(configPath,'utf8');if(!raw.trim()){result.errors.push('CONFIG_EMPTY');return result;}config=JSON.parse(raw);if(!config.root||!config.projectId||!config.token)throw Error();result.configuration='parsed';result.projectId=config.projectId;if(!existsSync(config.root)){result.errors.push('PROJECT_ROOT_MISSING');return result;}}
 catch{result.errors.push('CONFIG_INVALID_OR_UNAVAILABLE');return result;}
 const child=spawn(process.execPath,[entry],{cwd:realpathSync(config.root),env:{...process.env,MAGICARCHIVE_CONFIG:resolve(configPath)},stdio:['pipe','pipe','pipe']});
 const pending=new Map();let sequence=0,buffer='';
 child.stderr.on('data',()=>{});
 child.stdout.on('data',data=>{buffer+=data;if(buffer.length>2*1024*1024){child.kill();return;}let end;while((end=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);try{const message=JSON.parse(line);pending.get(message.id)?.(message);}catch{}}});
 const request=(method,params)=>new Promise((accept,reject)=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);reject(Error('TIMEOUT'));},timeoutMs);pending.set(id,message=>{clearTimeout(timer);pending.delete(id);message.error||message.result?.isError?reject(Error('MCP_CALL_FAILED')):accept(message.result);});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');});
 child.on('error',()=>{result.errors.push('MCP_PROCESS_UNAVAILABLE');});
 try{await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'magicarchive-self-test',version:'1'}});child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');const list=await request('tools/list',{});result.stdio='passed';result.toolCount=list.tools.length;
 for(const name of ['get_catalog','get_companion_capabilities','get_foundation_status']){try{await request('tools/call',{name,arguments:{}});result.coreCalls[name]='passed';}catch{result.coreCalls[name]='failed';result.errors.push('CORE_CALL_FAILED:'+name);}}
 }catch{result.errors.push('STDIO_HANDSHAKE_FAILED');}finally{child.kill();}
 result.passed=result.stdio==='passed'&&Object.values(result.coreCalls).length===3&&Object.values(result.coreCalls).every(s=>s==='passed');
 return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const report=await diagnosePilot(process.argv[2]);console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
}
