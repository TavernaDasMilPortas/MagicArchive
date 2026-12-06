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
