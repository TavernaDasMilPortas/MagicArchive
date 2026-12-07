import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {preparePilot} from '../scripts/pilot.mjs';
import {setPersistentAppGrant,resolvePersistentAppBinding} from '../scripts/pilot-app-mcp.mjs';
import {bridgeTools,bridgeCall} from '../packages/mcp-server/pilot-app-bridge.mjs';
test('persistent plugin requires local grant, pins one pilot, never requires token argument, and revokes',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'ma-v4-plugin-')),root=join(tmp,'root'),dataParent=join(tmp,'data'),installRoot=join(tmp,'install');
 for(const p of [root,dataParent,installRoot])mkdirSync(p);
 const verify=()=>({sourceCommit:'a'.repeat(40)}),opts={installRoot,dataParent,verify};
 try{
 const p=preparePilot({...opts,projectRoot:root,confirmDisposable:true}),receipt=join(p.data,'pilot-receipt.json');
 assert.throws(()=>resolvePersistentAppBinding(receipt,p.projectId,opts));
 assert.throws(()=>setPersistentAppGrant(receipt,opts),/OPT_IN/);
 setPersistentAppGrant(receipt,{...opts,confirm:true});
 assert.equal(resolvePersistentAppBinding(receipt,p.projectId,opts).projectId,p.projectId);
 assert.throws(()=>resolvePersistentAppBinding(receipt,'project-wrong',opts),/MISMATCH/);
 const schema=bridgeTools(receipt,opts).find(t=>t.name==='get_companion_capabilities').inputSchema;
 assert(schema.required.includes('expectedProjectId'));assert(!schema.properties.workspaceBinding);assert.deepEqual(schema.properties.expectedProjectId.enum,[p.projectId]);
 let spawned=false;
 const runner=(exe,args,options)=>{spawned=true;assert.equal(options.env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE,'1');const msg=JSON.parse(options.input);assert.deepEqual(msg.params.arguments,{});return {status:0,stdout:JSON.stringify({result:{content:[{type:'text',text:'{}'}]}})};};
 const result=bridgeCall('get_companion_capabilities',{expectedProjectId:p.projectId},{...opts,persistentReceipt:receipt,runner});
 assert(spawned);assert.equal(JSON.parse(result.content[0].text).transport,'native_mcp_persistent_project_bridge');
 setPersistentAppGrant(receipt,{...opts,confirm:true,enabled:false});
 assert.equal(bridgeTools(receipt,opts).find(t=>t.name==='get_catalog').inputSchema.properties.expectedProjectId.enum,undefined);
 assert.throws(()=>bridgeCall('get_companion_capabilities',{expectedProjectId:p.projectId},{...opts,persistentReceipt:receipt,runner}),/INVALID/);
 }finally{rmSync(tmp,{recursive:true,force:true});}
});
