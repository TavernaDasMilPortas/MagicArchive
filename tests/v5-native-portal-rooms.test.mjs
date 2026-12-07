import test from 'node:test';
import assert from 'node:assert/strict';
import {portalSnapshot,portalTools,portalRead,PORTAL_URI} from '../packages/mcp-server/native-portal.mjs';
test('portal rooms read only project-bound records and retain unavailable state',()=>{
 const id='project-0123456789abcdef';
 const payloads={get_catalog:{agents:[]},get_foundation_status:{projectId:id},get_arcane_world_layout:{projectId:id,exists:true,revision:2,layout:{tiles:{a:{x:1,y:2,kind:'floor',floorSprite:'floor.wood.oak'}},rooms:[{roomId:'r',title:'Room',x:1,y:2,width:2,height:2}]}},list_missions:{items:[{missionId:'m',objective:'Task',state:'planned',token:'SECRET'}]},list_learning_curation:{items:[{proposalId:'p',state:'awaiting_review'}]},get_entity_genealogy:{nodes:[{id:'x',entityId:'mage',version:2,depth:1}],edges:[{}]},list_engineering_tools:{items:[{toolId:'t',version:1,state:'staged',executionAuthorized:true}]}};
 const call=(name,args)=>{assert.equal(args.expectedProjectId,id);assert(Object.hasOwn(payloads,name));return {content:[{text:JSON.stringify(payloads[name])}]}};
 const open=surface=>portalSnapshot({},id,call,surface).structuredContent;
 assert.equal(portalTools(id).length,5);const html=portalRead(PORTAL_URI).contents[0].text;assert(html.includes('data:image/png;base64,'));assert(html.includes('drawMap'));assert.equal(open('open_arcane_library').world.tiles[0].x,1);assert.equal(open('open_arcane_missions').missions.items[0].id,'m');assert(!JSON.stringify(open('open_arcane_missions')).includes('SECRET'));assert.equal(open('open_arcane_academy').genealogy.edgeCount,1);assert.equal(open('open_arcane_forge').tools.items[0].executionAuthorized,false);
 delete payloads.list_missions;assert.equal(open('open_arcane_missions').missions.available,false);
});
