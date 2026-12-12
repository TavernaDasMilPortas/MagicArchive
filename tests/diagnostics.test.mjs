import test from 'node:test';
import assert from 'node:assert/strict';
import {probeCommand,probeCapabilities} from '../packages/diagnostics/capabilities.mjs';

test('T-A05: probe distinguishes absent, failed, timeout and advertised capabilities without inference',()=>{
 const commands=[];
 const runner=(name,args,opts)=>{commands.push([name,...args]);assert.equal(opts.shell,false);
 if(name==='agy')return {error:{code:'ENOENT'}};
 if(name==='gh')return {error:{code:'ETIMEDOUT'}};
 if(name==='unity'&&args[0]==='--help')return {status:1};
 return {status:0,stdout:args[0]==='--version'?name+' 1.3.0':'worktree status plugin --output-format',stderr:''};
 };
 const report=probeCapabilities({runner});
 assert.equal(report.executables.agy.localStatus,'absent');
 assert.equal(report.executables.gh.localStatus,'timeout');
 assert.equal(report.executables.unity.version,'1.3.0');
 assert.equal(report.executables.unity.helpStatus,'failed');
 assert.equal(report.executables.unity.operationsStatus,'not_tested');
 assert.deepEqual(report.executables.git.advertised,['status','worktree']);
 assert(commands.every(x=>x.length===2&&['--version','--help'].includes(x[1])));
 assert.throws(()=>probeCommand('arbitrary-script',{runner}),/Unknown diagnostic executable/);
});

test('M01: packaged Companion and workspace binding never imply host discovery',async()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');const {join,dirname}=await import('node:path');
 const {inspectCompanionMaterialization}=await import('../packages/diagnostics/capabilities.mjs');
 const base=mkdtempSync(join(tmpdir(),'ma-companion-')),root=join(base,'workspace'),installRoot=join(base,'core');
 const put=(r,p,s)=>{const path=join(r,p);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,s)};
 try{
  mkdirSync(root);mkdirSync(installRoot);
  assert.equal(inspectCompanionMaterialization({root,installRoot}).state,'incomplete');
  for(const p of ['scripts/observe.mjs','scripts/queue.mjs','scripts/persistent-mcp.mjs','scripts/companion-binding.mjs','skills/magicarchive-bootstrap/SKILL.md','skills/magicarchive-mission/SKILL.md'])put(installRoot,'plugins/antigravity/'+p,'fixture');
  put(installRoot,'plugins/antigravity/mcp_config.json',JSON.stringify({mcpServers:{persistent:{command:'node',args:['${PLUGIN_ROOT}/scripts/persistent-mcp.mjs']}}}));
  put(installRoot,'packages/mcp-server/pilot-app-bridge.mjs','fixture');
  put(installRoot,'plugins/antigravity/plugin.json',JSON.stringify({name:'magicarchive',version:'0.8.2'}));
  put(installRoot,'plugins/antigravity/hooks.json',JSON.stringify({'magicarchive-observer':{enabled:true,SessionStart:[]}}));
  put(installRoot,'packages/mcp-server/index.mjs','fixture');
  put(root,'.agents/mcp_config.json',JSON.stringify({mcpServers:{magicarchive:{command:'node',args:['C:/core/packages/mcp-server/index.mjs'],env:{MAGICARCHIVE_CONFIG:'private-sentinel'}},other:{env:{TOKEN:'private-sentinel'}}}}));
  const report=inspectCompanionMaterialization({root,installRoot});
  assert.equal(report.state,'materialized');assert.equal(report.workspaceMcp.status,'materialized');
  assert.deepEqual(report.files.map(x=>x.id).sort(),['manifest','hooks','observer','queue','bootstrap_skill','mission_skill','persistent_mcp_config','persistent_launcher','companion_binding','persistent_runtime_bridge','mcp_server'].sort());
  assert(report.files.every(x=>x.status==='materialized'&&x.sha256?.length===64));
  // RC1's missing path must be rejected, even if all other files exist.
  put(installRoot,'plugins/antigravity/mcp_config.json',JSON.stringify({mcpServers:{persistent:{command:'node',args:['${PLUGIN_ROOT}/packages/mcp-server/pilot-app-bridge.mjs']}}}));
  assert.equal(inspectCompanionMaterialization({root,installRoot}).state,'incomplete');
  put(installRoot,'plugins/antigravity/mcp_config.json',JSON.stringify({mcpServers:{persistent:{command:'node',args:['${PLUGIN_ROOT}/scripts/persistent-mcp.mjs']}}}));
  assert(report.hosts.every(x=>x.discovery==='not_tested'&&x.invocation==='not_tested'));
  assert.equal(report.executionAuthorized,false);assert(!JSON.stringify(report).includes('private-sentinel'));
  put(installRoot,'plugins/antigravity/plugin.json','{');assert.equal(inspectCompanionMaterialization({root,installRoot}).state,'incomplete');
  put(root,'.agents/mcp_config.json','{}');assert.equal(inspectCompanionMaterialization({root,installRoot}).workspaceMcp.status,'invalid');
 }finally{rmSync(base,{recursive:true,force:true})}
});


test('N7.A.10 A05: partial help, failed host probe and unavailable help remain distinct',()=>{
 const runner=(name,args)=>name==='agy'?args[0]==='--version'?{status:0,stdout:'agy 1.5.27'}:{status:0,stdout:'agents --agent --model; notworktree plugin-helper'}:{error:{code:'ENOENT'}};
 const report=probeCapabilities({runner});
 assert.equal(report.executables.agy.helpCoverage,'partial_known_vocabulary');
 assert.deepEqual(report.executables.agy.advertised,['agents','--agent','--model']);
 assert.equal(report.hostCompatibility.runtimeExecutionVerified,false);
 const timed=probeCapabilities({runner:()=>({error:{code:'ETIMEDOUT'}})});
 assert.equal(timed.hostCompatibility.status,'host_probe_unavailable');
 assert.equal(timed.executables.agy.helpCoverage,'not_tested');
 const noHelp=probeCapabilities({runner:(_,args)=>args[0]==='--version'?{status:0,stdout:'1.5.27'}:{status:1}});
 assert.equal(noHelp.hostCompatibility.status,'host_help_unavailable');
 assert.equal(noHelp.hostCompatibility.compatible,false);
 assert.equal(noHelp.executables.agy.helpCoverage,'unavailable');
});
