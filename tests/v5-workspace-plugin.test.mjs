import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,cpSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {preparePilot} from '../scripts/pilot.mjs';
import {setPersistentAppGrant} from '../scripts/pilot-app-mcp.mjs';
import {installWorkspacePlugin} from '../scripts/pilot-install-plugin.mjs';
import {resolveObserverBinding} from '../plugins/antigravity/scripts/observe.mjs';
test('workspace plugin pins exact authorized receipt, validates before publishing, preserves prior tree and refuses unapproved changes',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-v5-plugin-')),root=join(base,'project'),dataParent=join(base,'data'),installRoot=join(base,'dist');
 const verify=()=>({sourceCommit:'a'.repeat(40),version:'0.8.2'});
 try{
  for(const d of [root,dataParent,installRoot])mkdirSync(d);
  mkdirSync(join(installRoot,'plugins'));cpSync(fileURLToPath(new URL('../plugins/antigravity',import.meta.url)),join(installRoot,'plugins/antigravity'),{recursive:true});
  const p=preparePilot({projectRoot:root,dataParent,installRoot,confirmDisposable:true,verify});
  const receipt=join(p.data,'pilot-receipt.json'),dest=join(root,'.agents/plugins/magicarchive');
  const opts={installRoot,dataParent,verify,confirm:true,validate:stage=>{const e=JSON.parse(readFileSync(join(stage,'mcp_config.json'),'utf8')).mcpServers.persistent;assert.equal(e.env.MAGICARCHIVE_PERSISTENT_RECEIPT,receipt);assert(!e.variables);assert.equal(e.cwd,realpathSync.native(root));assert(!JSON.stringify(e).includes(JSON.parse(readFileSync(p.config,'utf8')).token));const skill=readFileSync(join(stage,'skills/magicarchive-bootstrap/SKILL.md'),'utf8');assert(skill.includes(p.projectId));assert(!skill.includes(JSON.parse(readFileSync(p.config,'utf8')).token));}};
  assert.throws(()=>installWorkspacePlugin(receipt,opts),/ENOENT|required path/i);
  setPersistentAppGrant(receipt,{installRoot,dataParent,verify,confirm:true});
  assert.throws(()=>installWorkspacePlugin(receipt,{...opts,validate:()=>{throw Error('strict failed')}}),/strict failed/);assert(!existsSync(dest));
  const first=installWorkspacePlugin(receipt,opts);assert.equal(first.strictValidation,'passed');assert.equal(first.hostDiscovery,'not_tested');assert(installWorkspacePlugin(receipt,opts).unchanged);
  const bound=join(dest,'scripts/observer-binding.json');assert.equal(resolveObserverBinding(bound,{workspacePaths:[root]}).projectId,p.projectId);assert(!readFileSync(bound,'utf8').includes(JSON.parse(readFileSync(p.config,'utf8')).token));assert.throws(()=>resolveObserverBinding(bound,{workspacePaths:[installRoot]}),/workspace mismatch/);
  writeFileSync(join(dest,'user-edit.txt'),'keep');
  assert.throws(()=>installWorkspacePlugin(receipt,opts),/PLUGIN_EXISTING_DIFFERS/);
  const next=installWorkspacePlugin(receipt,{...opts,replaceExisting:true});assert.equal(readFileSync(join(next.backupPath,'user-edit.txt'),'utf8'),'keep');assert(!existsSync(join(dest,'user-edit.txt')));
  setPersistentAppGrant(receipt,{installRoot,dataParent,verify,confirm:true,enabled:false});assert.throws(()=>resolveObserverBinding(bound,{workspacePaths:[root]}));
 }finally{rmSync(base,{recursive:true,force:true});}
});
