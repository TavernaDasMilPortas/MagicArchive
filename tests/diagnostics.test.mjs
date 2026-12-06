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
  for(const p of ['scripts/observe.mjs','scripts/queue.mjs','skills/magicarchive-bootstrap/SKILL.md','skills/magicarchive-mission/SKILL.md','workflows/magicarchive-bootstrap.md'])put(installRoot,'plugins/antigravity/'+p,'fixture');
  put(installRoot,'plugins/antigravity/plugin.json',JSON.stringify({name:'magicarchive',version:'0.8.2'}));
  put(installRoot,'plugins/antigravity/hooks.json',JSON.stringify({'magicarchive-observer':{enabled:true,SessionStart:[]}}));
  put(installRoot,'packages/mcp-server/index.mjs','fixture');
  put(root,'.agents/mcp_config.json',JSON.stringify({mcpServers:{magicarchive:{command:'node',args:['C:/core/packages/mcp-server/index.mjs'],env:{MAGICARCHIVE_CONFIG:'private-sentinel'}},other:{env:{TOKEN:'private-sentinel'}}}}));
  const report=inspectCompanionMaterialization({root,installRoot});
  assert.equal(report.state,'materialized');assert.equal(report.workspaceMcp.status,'materialized');
  assert.equal(report.files.length,8);assert(report.files.every(x=>x.sha256?.length===64));
  assert(report.hosts.every(x=>x.discovery==='not_tested'&&x.invocation==='not_tested'));
  assert.equal(report.executionAuthorized,false);assert(!JSON.stringify(report).includes('private-sentinel'));
  put(installRoot,'plugins/antigravity/plugin.json','{');assert.equal(inspectCompanionMaterialization({root,installRoot}).state,'incomplete');
  put(root,'.agents/mcp_config.json','{}');assert.equal(inspectCompanionMaterialization({root,installRoot}).workspaceMcp.status,'invalid');
 }finally{rmSync(base,{recursive:true,force:true})}
});
