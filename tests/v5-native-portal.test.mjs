import test from 'node:test';
import assert from 'node:assert/strict';
import {portalTools,portalRead,portalSnapshot,PORTAL_URI} from '../packages/mcp-server/native-portal.mjs';
test('native portal registers real MCP App surfaces and only returns bounded, pinned read-only summaries',()=>{
 const id='project-0123456789abcdef',tools=portalTools(id);
 assert.equal(tools[0]._meta['com.google.antigravity/ui'].entrypoints[0].type,'global');
 assert.equal(tools[1]._meta['com.google.antigravity/ui'].entrypoints[0].type,'aux_pane');
 const resource=portalRead(PORTAL_URI).contents[0];assert.equal(resource.mimeType,'text/html;profile=mcp-app');
 assert(resource.text.includes('ui/initialize'));assert(resource.text.includes('ui/notifications/tool-result'));assert(!resource.text.includes('innerHTML'));assert.throws(()=>portalRead('file:///secret'),/UNKNOWN/);
 const called=[],call=(name,args)=>{called.push(name);assert.equal(args.expectedProjectId,id);return {content:[{type:'text',text:JSON.stringify(name==='get_catalog'?{agents:[{id:'mage',title:'Mage',secret:'private-sentinel'}]}:{projectId:id,stage:'composition',session:{proposal:{proposedSpecialists:[{id:'new',title:'New'}]},qualityReport:{semanticReview:{reviewedCount:2,requiredCount:3,limited:['x']}}},private:'private-sentinel'})}]};};
 const result=portalSnapshot({},id,call);assert.deepEqual(called,['get_catalog','get_foundation_status']);assert.equal(result.structuredContent.foundation.limited,1);assert.equal(result.structuredContent.proposalCount,1);assert(!JSON.stringify(result).includes('private-sentinel'));
 assert.throws(()=>portalSnapshot({expectedProjectId:'project-wrong'},id,call),/INVALID/);
 assert.throws(()=>portalSnapshot({approve:true},id,call),/INVALID/);
});
