import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,cpSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {installCompanion} from '../scripts/companion-install.mjs';
function fixture(fn){
 const base=mkdtempSync(join(tmpdir(),'ma-install-')),dataDir=join(base,'data'),installRoot=join(base,'core'),cliPath=join(base,process.platform==='win32'?'agy.exe':'agy');
 try{
 mkdirSync(dataDir);mkdirSync(installRoot);
 cpSync('plugins/antigravity',join(installRoot,'plugins/antigravity'),{recursive:true});
 const mcp=join(installRoot,'packages/mcp-server/index.mjs');mkdirSync(dirname(mcp),{recursive:true});writeFileSync(mcp,'fixture');writeFileSync(join(dirname(mcp),'pilot-app-bridge.mjs'),'fixture');
 writeFileSync(cliPath,'fixture');
 fn({dataDir,installRoot,cliPath,confirm:true});
 }finally{rmSync(base,{recursive:true,force:true})}
}
test('A02: native install once per observed CLI path and package, no discovery assertion',()=>fixture(opts=>{
 const calls=[];const runner=(_cli,args,options)=>{calls.push(args);assert.equal(options.shell,false);return {status:0,stdout:args[0]==='--version'?'agy 1.2.3':'private-output'}};
 const first=installCompanion({...opts,runner}),second=installCompanion({...opts,runner});
 assert.equal(first.state,'installation_recorded');assert.equal(second.state,'already_recorded');
 assert.equal(first.hostDiscovery,'not_tested');assert.equal(second.invocation,'not_tested');
 assert.equal(calls.filter(a=>a[1]==='install').length,1);
 assert(!JSON.stringify(first).includes('private-output'));
 writeFileSync(join(opts.installRoot,'plugins/antigravity/assets/logo.svg'),'changed');
 assert.throws(()=>installCompanion({...opts,runner}),/receipt changed/);
 assert.equal(calls.filter(a=>a[1]==='install').length,1);
}));
test('A02: denied authorization, failed validation, ambiguous effects and exclusive lock',()=>fixture(opts=>{
 let installs=0,validate=true;
 const runner=(_cli,args)=>{if(args[0]==='--version')return {status:0,stdout:'1.2.3'};if(args[1]==='validate')return {status:validate?0:1};if(args[1]==='install'){installs++;return {status:null,error:{code:'ETIMEDOUT'}}}return {status:0}};
 assert.throws(()=>installCompanion({...opts,confirm:false,runner}),/Explicit/);
 validate=false;assert.throws(()=>installCompanion({...opts,runner}),/validation failed/);assert.equal(installs,0);
 validate=true;assert.throws(()=>installCompanion({...opts,runner}),/ambiguous/);assert.equal(installs,1);
 assert.throws(()=>installCompanion({...opts,runner}),/receipt changed or ambiguous/);assert.equal(installs,1);
 const dir=join(opts.dataDir,'companion'),name=readdirSync(dir).find(s=>s.endsWith('.json'));mkdirSync(join(dir,name.replace(/\.json$/,'.lock')));
 assert.throws(()=>installCompanion({...opts,runner}),/EEXIST/);assert.equal(installs,1);
}));
