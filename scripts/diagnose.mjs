import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {probeCapabilities} from '../packages/diagnostics/capabilities.mjs';
const installRoot=fileURLToPath(new URL('..',import.meta.url));
const path=process.env.MAGICARCHIVE_CONFIG;
const configPresent=!!path&&existsSync(path);
let config=null;
try{if(configPresent)config=JSON.parse(readFileSync(path,'utf8'));}catch{}
const report={...probeCapabilities({root:typeof config?.root==='string'?config.root:undefined,installRoot}),config:configPresent,service:false,mcp:false,host:'unverified',realSession:'pending'};
if(!process.argv.includes('--capabilities-only')){
 try{
  if(!config)throw Error('Set MAGICARCHIVE_CONFIG to a valid project config');
  const token=config.token;
  const port=Number(config.port??47831);
  if(!Number.isInteger(port)||port<1||port>65535||typeof token!=='string')throw Error('Invalid service configuration');
  const r=await fetch('http://127.0.0.1:'+port+'/api/status',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(2000)});
  report.service=r.ok;
  if(r.ok){const d=await fetch('http://127.0.0.1:'+port+'/api/diagnostics?project='+encodeURIComponent(config.projectId),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(2000)});
   if(d.ok){const observed=await d.json();report.realSession=observed.correlation?.sharedSessionIds?.length?'shared session ID observed; verify actual host manually':'pending';}
  }
  const p=spawnSync(process.execPath,[join(installRoot,'packages/mcp-server/index.mjs')],{input:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}})+'\n'+JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list'})+'\n',encoding:'utf8',timeout:5000,maxBuffer:256*1024,windowsHide:true});
  const lines=String(p.stdout??'').trim().split('\n').filter(Boolean).map(JSON.parse);
  report.mcp=p.status===0&&lines.some(x=>x.id===2&&x.result?.tools?.length>0);
 }catch{report.error='Service/MCP diagnostic incomplete; check project configuration and local service.';}
 if(!report.config||!report.service||!report.mcp)process.exitCode=1;
}
console.log(JSON.stringify(report,null,2));
