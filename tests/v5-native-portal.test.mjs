import test from 'node:test';
import assert from 'node:assert/strict';
import {assertPortalSourceSafety} from '../scripts/check-portal-source.mjs';
import {portalTools,portalRead,portalSnapshot,PORTAL_URI} from '../packages/mcp-server/native-portal.mjs';
test('native portal registers real MCP App surfaces and only returns bounded, pinned read-only summaries',()=>{
 const id='project-0123456789abcdef',tools=portalTools(id);
 assert.equal(tools[0]._meta['com.google.antigravity/ui'].entrypoints[0].type,'global');
 assert.deepEqual(tools[1]._meta['com.google.antigravity/ui'].entrypoints.map(x=>x.type),['global','aux_pane']);
 const resource=portalRead(PORTAL_URI).contents[0];assert.equal(resource.mimeType,'text/html;profile=mcp-app');
 assert(resource.text.includes('ui/initialize'));assert(resource.text.includes('ui/notifications/tool-result'));assert(assertPortalSourceSafety().ok);assert.throws(()=>portalRead('file:///secret'),/UNKNOWN/);
 const called=[],call=(name,args)=>{called.push(name);assert.equal(args.expectedProjectId,id);return {content:[{type:'text',text:JSON.stringify(name==='get_catalog'?{agents:[{id:'mage',title:'Mage',secret:'private-sentinel'}]}:{projectId:id,stage:'composition',session:{proposal:{proposedSpecialists:[{id:'new',title:'New'}]},qualityReport:{semanticReview:{reviewedCount:2,requiredCount:3,limited:['x']}}},private:'private-sentinel'})}]};};
 const result=portalSnapshot({},id,call);assert.deepEqual(called,['get_catalog','get_foundation_status']);assert.equal(result.structuredContent.foundation.limited,1);assert.equal(result.structuredContent.proposalCount,1);assert(!JSON.stringify(result).includes('private-sentinel'));
 assert.throws(()=>portalSnapshot({expectedProjectId:'project-wrong'},id,call),/INVALID/);
 assert.throws(()=>portalSnapshot({approve:true},id,call),/INVALID/);
});

test('portal reports only locally verified loopback fallback and exposes paginated inspection UI',()=>{
 const id='project-0123456789abcdef',call=(name)=>({content:[{type:'text',text:JSON.stringify(name==='get_catalog'?{agents:[]}:{projectId:id,stage:'composition',session:{requiresV5Recomposition:true,proposal:{proposalVersion:2}}})}]});
 const s=portalSnapshot({},id,call,'open_arcane_foundation',{port:47841,sourceCommit:'a'.repeat(40),token:'private-canary'}).structuredContent;
 assert.equal(s.localDashboard.url,'http://127.0.0.1:47841/');assert.equal(s.foundation.requiresV5Recomposition,true);assert(!JSON.stringify(s).includes('private-canary'));
 assert.equal(portalSnapshot({},id,call,'open_arcane_foundation',{port:'https://evil.example'}).structuredContent.localDashboard,undefined);
 const html=portalRead(PORTAL_URI).contents[0].text;assert(html.includes('read_foundation_preview_artifact'));assert(html.includes('expectedPreviewHash'));assert(assertPortalSourceSafety().ok);
});
