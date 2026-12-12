import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,cpSync,existsSync,rmSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {prepareBoundCompanion,verifyInstalledCompanion,installCompanion} from './companion-install.mjs';

export function verifyCompanionPackage(runtimeDir){
 const runtime=realpathSync.native(resolve(runtimeDir));
 const root=mkdtempSync(join(tmpdir(),'ma-rc2-plugin-'));
 try{
  const data=join(root,'Biblioteca de teste'),home=join(root,'host'),workspace=join(root,'projeto'),unrelated=join(root,'other cwd'),cli=join(root,process.platform==='win32'?'agy.exe':'agy');
  for(const p of [data,home,workspace,unrelated])mkdirSync(p);
  writeFileSync(cli,'fixture CLI; never executed');
  const dest=join(home,'.gemini','config','plugins','magicarchive');mkdirSync(resolve(dest,'..'),{recursive:true});
  let installs=0;
  const runner=(_cli,args)=>{
   if(args[0]==='--version')return {status:0,stdout:'agy 1.5.27'};
   if(args[1]==='install'){installs++;if(existsSync(dest))rmSync(dest,{recursive:true,force:true});cpSync(args[2],dest,{recursive:true});return {status:0,stdout:'installed'};}
   if(args[1]==='list'&&args[2]==='--json')return {status:0,stdout:JSON.stringify(existsSync(dest)?[{name:'magicarchive',enabled:true,path:dest}]:[])};
   return {status:0,stdout:'ok'};
  };
  const opts={installRoot:runtime,dataDir:data,homeDir:home,cliPath:cli,runner,confirm:true,allowUpgrade:true};
  const first=installCompanion(opts);
  assert.equal(first.installedPayloadVerified,true);
  const pkg=prepareBoundCompanion({installRoot:runtime,dataDir:data});
  assert.ok(verifyInstalledCompanion(pkg,dest));
  assert.equal(installCompanion(opts).state,'already_recorded');assert.equal(installs,1);
  assert.ok(!existsSync(join(dest,'packages')),'Runtime must not be duplicated in installed plugin');
  const actual=JSON.parse(readFileSync(join(dest,'mcp_config.json'),'utf8')).mcpServers.persistent;
  assert.deepEqual(actual,pkg.config.mcpServers.persistent);
  assert.equal(actual.env.MAGICARCHIVE_DATA,realpathSync.native(data));
  assert.equal(actual.env.MAGICARCHIVE_PLUGIN_DATA,realpathSync.native(data));
  assert.equal(realpathSync.native(actual.args[0]),realpathSync.native(join(runtime,'packages','mcp-server','pilot-app-bridge.mjs')));
  const env={...process.env,...actual.env};delete env.NODE_TEST_CONTEXT;
  const requestObjects=[
   {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']},'com.google.antigravity/ui':{entrypoints:['global','aux_pane']}}},clientInfo:{name:'Antigravity',version:'1.0.0'}}},
   {jsonrpc:'2.0',method:'notifications/initialized'},
   {jsonrpc:'2.0',id:2,method:'tools/list'},
   {jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'get_project_activation',arguments:{workspaceRoot:workspace}}},
   {jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'get_foundation_status',arguments:{expectedProjectId:'project-0000000000000000'}}}
  ];
  const encode=rows=>rows.map(x=>JSON.stringify(x)).join('\n')+'\n';
  const requests=encode(requestObjects);
  function checkBridge(command,args,extraEnv=env,textOnly=false){
   const input=textOnly?encode([{...requestObjects[0],params:{protocolVersion:'2025-06-18',clientInfo:{name:'Antigravity',version:'1.0.0'},capabilities:{}}},...requestObjects.slice(1),
    {jsonrpc:'2.0',id:5,method:'resources/list'},
    {jsonrpc:'2.0',id:6,method:'tools/call',params:{name:'open_arcane_library',arguments:{workspaceRoot:workspace}}}]):requests;
   const p=spawnSync(command,args,{cwd:unrelated,env:extraEnv,input,encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024,windowsHide:true});
   assert.equal(p.status,0,p.error?.message??p.stderr);
   const replies=p.stdout.trim().split(/\r?\n/).map(JSON.parse);
   const get=id=>replies.find(x=>x.id===id);
   assert.equal(get(1)?.result?.serverInfo?.name,'magicarchive');
   const names=get(2)?.result?.tools?.map(t=>t.name)??[];
   for(const name of ['get_project_activation','request_project_consent','get_foundation_status'])assert.ok(names.includes(name),'Missing '+name);
   if(textOnly){
    assert.equal(get(1).result._meta.magicarchiveDiscovery.discoveryState,'ready_mcp_text_only');
    assert.equal(get(1).result._meta.magicarchiveDiscovery.hostVersionVerified,false);
    assert.equal(get(1).result.capabilities.resources,undefined);
    assert.ok(!names.includes('open_arcane_library'));
    assert.deepEqual(get(5).result.resources,[]);
    assert.equal(get(6).result.isError,true);
   }else {
    assert.ok(names.includes('open_arcane_library'));
    const library=get(2).result.tools.find(t=>t.name==='open_arcane_library');
    assert.deepEqual(library._meta['com.google.antigravity/ui'].entrypoints.map(x=>x.type),['global','aux_pane']);
   }
   const activation=get(3)?.result;assert.ok(activation&&!activation.isError);
   assert.match(JSON.stringify(activation),/unregistered/);
   assert.equal(get(4)?.result?.isError,true,'Unknown project must be refused');
   assert.equal(existsSync(join(data,'events.sqlite')),false,'Read-only fixture must not initialize library');
  }
  checkBridge(actual.command,actual.args);
  checkBridge(actual.command,actual.args,env,true);
  checkBridge(process.execPath,[join(dest,'scripts','persistent-mcp.mjs')],{...env,MAGICARCHIVE_DATA:join(root,'wrong-data'),MAGICARCHIVE_PLUGIN_DATA:join(root,'wrong-data'),MAGICARCHIVE_PERSISTENT_RECEIPT:'invalid',MAGICARCHIVE_PILOT_DATA_PARENT:'invalid'});
  const pid='project-0123456789abcdef';mkdirSync(join(data,'projects'));
  writeFileSync(join(data,'projects',pid+'.json'),JSON.stringify({projectId:pid,root:workspace}));
  const hook=spawnSync(process.execPath,[join(dest,'scripts','observe.mjs')],{cwd:unrelated,env:{...env,MAGICARCHIVE_DATA:join(root,'wrong-data'),MAGICARCHIVE_PLUGIN_DATA:join(root,'wrong-data')},input:JSON.stringify({hookEventName:'SessionStart',conversationId:'ci-rc2',workspacePaths:[workspace]}),encoding:'utf8',timeout:10000,windowsHide:true});
  assert.equal(hook.status,0,hook.stderr);
  assert.ok(readdirSync(join(data,'queue')).length>0,'Bound hook did not write to Core queue');
  assert.equal(existsSync(join(root,'wrong-data')),false);
  writeFileSync(join(dest,'mcp_config.json'),'{}');
  assert.equal(verifyInstalledCompanion(pkg,dest),false);
  assert.equal(installCompanion(opts).installedPayloadVerified,true);assert.equal(installs,2);
  const unbound=spawnSync(process.execPath,[join(runtime,'plugins','antigravity','scripts','persistent-mcp.mjs')],{cwd:unrelated,env,input:requests,encoding:'utf8',timeout:10000,windowsHide:true});
  assert.notEqual(unbound.status,0);assert.match(unbound.stderr,/not bound/);
  return {ok:true,syntheticHostCopy:true,realStdio:true,realObserver:true,installedBytesVerified:true,repairVerified:true,hostDiscovery:'not_tested',runtimeDuplicated:false};
 }finally{rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 console.log(JSON.stringify(verifyCompanionPackage(process.argv[2]??fileURLToPath(new URL('..',import.meta.url)))));
}
