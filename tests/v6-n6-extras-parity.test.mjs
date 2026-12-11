import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {advancedCatalog,prepareAdvanced,runAdvanced} from '../scripts/advanced-local.mjs';
import {openPortalLocalWindow} from '../scripts/portal-local-window.mjs';
import {authorizeMutation,mutationRule,readRule} from '../apps/local-service/services/http-authority.mjs';
const projectId='project-0123456789abcdef';
const agent={admin:false,project:projectId},user={admin:true};
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('N6.13/14: extras use project authority; launcher is creator-only and unknown routes deny',()=>{
 assert.equal(readRule('/api/v1/portal/extras').role,'project_scoped');
 assert.equal(mutationRule('POST','/api/v1/portal/extras-action').role,'project_scoped');
 assert.equal(mutationRule('POST','/api/v1/portal/local-window').role,'local_user');
 assert.throws(()=>authorizeMutation(agent,'POST','/api/v1/portal/local-window'),{code:'POLICY_DENIED'});
 assert.equal(authorizeMutation(user,'POST','/api/v1/portal/local-window').role,'local_user');
 assert.throws(()=>authorizeMutation(user,'POST','/api/v1/portal/execute'),{code:'NOT_FOUND'});
});
test('N6.13: fixed advanced catalog is unique, scoped and cannot inject route or unrecognized fields',()=>{
 const catalog=advancedCatalog();assert(catalog.length>=40);assert.equal(new Set(catalog.map(a=>a.id)).size,catalog.length);
 const args={projectId,action:'codex.put',values:{preferenceId:'sample',expectedRevision:0,type:'preference',subject:'test',text:'example',state:'active'}};
 const a=prepareAdvanced(args);
 assert.equal(a.binding.path,'/api/v1/codex?project='+projectId);assert.equal(a.mutation,true);
 assert.equal(a.previewHash,prepareAdvanced(args).previewHash);
 assert.notEqual(a.previewHash,prepareAdvanced({...args,values:{...args.values,expectedRevision:1}}).previewHash);
 assert.throws(()=>prepareAdvanced({...args,projectId:'../other'}),/INVALID_PROJECT/);
 assert.throws(()=>prepareAdvanced({...args,action:'http://example.com'}),/INVALID_ADVANCED_ACTION/);
 assert.throws(()=>prepareAdvanced({...args,values:{...args.values,token:'x'}}),/INVALID_ADVANCED_FIELDS/);
 assert.throws(()=>prepareAdvanced({projectId,action:'operations.read',values:{operationId:'../other'}}),/Campo inválido/);
});
test('N6.13: unconfirmed or changed preview is rejected before accessing local runtime',async()=>{
 const args={projectId,action:'identity.initialize',values:{},dataDir:'nonexistent-fixture'};
 await assert.rejects(runAdvanced(args),/EXACT_LOCAL_CONFIRMATION_REQUIRED/);
 await assert.rejects(runAdvanced({...args,localConfirmed:true,expectedPreviewHash:'0'.repeat(64)}),/EXACT_LOCAL_CONFIRMATION_REQUIRED/);
});
test('N6.14: launcher rejects invalid project, command and consent binding without spawning',async()=>{
 const base={projectId,installRoot:'fixture',dataDir:'fixture'};
 await assert.rejects(openPortalLocalWindow({...base,section:'shell'}),/INVALID_LOCAL_WINDOW/);
 await assert.rejects(openPortalLocalWindow({...base,projectId:'other',section:'advanced'}),/INVALID_LOCAL_WINDOW_BINDING/);
 await assert.rejects(openPortalLocalWindow({...base,section:'intent',intentId:'bad'}),/INVALID_INTENT_BINDING/);
 await assert.rejects(openPortalLocalWindow({...base,section:'consent',rootPath:'fixture',action:'execute'}),/INVALID_CONSENT_BINDING/);
});
test('N6.16: each App portal dispatch has a local HTTP consumer; structural check, not behavioral parity',()=>{
 const bridge=source('packages/mcp-server/pilot-app-bridge.mjs'),transport=source('apps/dashboard/src/transport/index.ts');
 const names=[...bridge.matchAll(/case '(portal_[^']+)'/g)].map(m=>m[1]);
 assert(names.length>=20);
 for(const name of names)assert(transport.includes("'"+name+"'"),'Missing local HTTP consumer: '+name);
});
