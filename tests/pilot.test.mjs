import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,readdirSync,realpathSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {verifyPortable} from '../scripts/release/verify-portable.mjs';
import {validatePilotReceipt} from '../scripts/pilot-resume.mjs';
import {foundationTerminal} from '../scripts/pilot-foundation.mjs';
import {preparePilot} from '../scripts/pilot.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('RC pilot: verify exact package bytes, separate data, preserve unrelated workspace settings, deny overwrite',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-pilot-')),root=join(base,'project'),core=join(base,'core'),parent=join(base,'pilots');
 try{
 for(const dir of [root,core,parent])mkdirSync(dir);
 const manifest={schemaVersion:1,version:'0.8.2',buildMode:'candidate',publication:{state:'blocked'},trackedClean:true,sourceCommit:'a'.repeat(40)};
 const files={'package.json':'{"version":"0.8.2"}','RELEASE_MANIFEST.json':JSON.stringify(manifest),'apps/local-service/server.mjs':'fixture','apps/dashboard/dist/index.html':'fixture','packages/mcp-server/index.mjs':'fixture','scripts/pilot.mjs':'fixture'};
 for(const [p,v] of Object.entries(files)){mkdirSync(dirname(join(core,p)),{recursive:true});writeFileSync(join(core,p),v)}
 writeFileSync(join(core,'SHA256SUMS.txt'),Object.entries(files).map(([p,v])=>hash(v)+'  '+p).join('\n')+'\n');
 assert.equal(verifyPortable(core).sourceCommit,manifest.sourceCommit);
 writeFileSync(join(core,'extra'),'x');assert.throws(()=>verifyPortable(core),/Unexpected/);rmSync(join(core,'extra'));
 writeFileSync(join(core,'package.json'),'{}');assert.throws(()=>verifyPortable(core),/hash mismatch/);writeFileSync(join(core,'package.json'),files['package.json']);
 mkdirSync(join(root,'.agents'));const cfg=join(root,'.agents/mcp_config.json');writeFileSync(cfg,'{"mcpServers":{"other":{"command":"keep"}}}');
 const opts={projectRoot:root,dataParent:parent,installRoot:core,port:47841};
 assert.throws(()=>preparePilot(opts),/Confirm/);
 const p=preparePilot({...opts,confirmDisposable:true});
 const projectConfig=JSON.parse(readFileSync(p.config,'utf8')),workspace=JSON.parse(readFileSync(cfg,'utf8'));
 assert.equal(projectConfig.allowUnityBatchmode,false);assert.equal(projectConfig.pilot,true);assert.equal(projectConfig.data,p.data);
 assert.equal(workspace.mcpServers.other.command,'keep');assert.equal(workspace.mcpServers.magicarchive.env.MAGICARCHIVE_CONFIG,p.config);
 const receipt=join(p.data,'pilot-receipt.json');const resumeOptions={installRoot:core,dataParent:parent};
 assert.equal(validatePilotReceipt(receipt,resumeOptions).config,p.config);
 assert.throws(()=>validatePilotReceipt(receipt,{...resumeOptions,verify:()=>({sourceCommit:'b'.repeat(40)})}),/MISMATCH/);
 assert.throws(()=>foundationTerminal({name:'materialize_foundation',cwd:root,...resumeOptions}),/DENIED/);
 const result=foundationTerminal({name:'get_foundation_status',cwd:root,...resumeOptions,runner:(exe,args,opts)=>{assert.equal(opts.cwd,realpathSync.native(root));assert.equal(opts.env.MAGICARCHIVE_CONFIG,p.config);return {status:0,stdout:JSON.stringify({result:{content:[{text:'{"stage":"not_started"}'}]}})}}});
 assert.equal(result.transport,'local_terminal_stdio');assert.equal(result.result.stage,'not_started');
 assert.throws(()=>foundationTerminal({name:'get_foundation_status',cwd:parent,...resumeOptions}));
 const saved=readFileSync(cfg,'utf8');workspace.mcpServers.magicarchive.env.MAGICARCHIVE_CONFIG=join(parent,'invalid.json');writeFileSync(cfg,JSON.stringify(workspace));
 assert.throws(()=>validatePilotReceipt(receipt,resumeOptions),/ENTRY_CHANGED/);writeFileSync(cfg,saved);
 assert.equal(p.globalPluginInstalled,false);assert(!JSON.stringify(p).includes(projectConfig.token));
 assert.throws(()=>preparePilot({...opts,confirmDisposable:true}),/already contains/);assert.equal(readdirSync(parent).length,1);
 assert.throws(()=>preparePilot({...opts,dataParent:root,confirmDisposable:true}),/separate/);
 }finally{rmSync(base,{recursive:true,force:true})}
});
