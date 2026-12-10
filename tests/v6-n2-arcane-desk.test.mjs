import test from 'node:test';
import assert from 'node:assert/strict';
import {buildArcaneDesk} from '../apps/local-service/services/arcane-desk.mjs';
import {portalSnapshot,portalSnapshotAsync,portalTools} from '../packages/mcp-server/native-portal.mjs';
const projectId='project-0123456789abcdef';
const sources={
 missions:()=>({items:[{missionId:'m1',objective:'Revisão',state:'executing'},{missionId:'m2',objective:'Outra missão',state:'blocked'}],nextCursor:'m2'}),
 resume:()=>({mission:{plan:{tasks:[{id:'t1'}]}},acceptedTaskIds:['t1'],blockingTaskIds:[],authorityBlockedTaskIds:[],baselineChanged:false}),
 missionAttention:id=>({questions:{items:[{questionId:'q-'+id,question:'Pergunta '+id,state:'open',blocking:true,taskId:'t1'}]},intents:{items:[{intentId:'i-'+id,taskId:'t1',state:'pending',decisionNonce:'SECRET'}]}}),
 council:()=>({items:[]}),learning:()=>({items:[]}),catalog:()=>({agents:[{id:'mage',title:'Mago',token:'SECRET'}]}),tools:()=>({items:[]}),foundation:()=>({stage:'composition',session:{proposal:{proposalHash:'a'.repeat(64)},qualityReport:{foundationSummary:{eligibleForApproval:true}}}}),unity:()=>({status:'not_verified'}),guardians:()=>[],knowledge:()=>[{id:'k',title:'Revisão histórica',content:'SECRET'}]
};
test('Desk prioritizes and deduplicates real records across every mission on page, not only focus',()=>{
 const v=buildArcaneDesk({projectId},sources,{query:'revisao'});
 assert.equal(v.projectId,projectId);assert.equal(v.scope,'read_only');assert.equal(v.attention.partial,false);
 assert.equal(v.attention.truncated,true);assert.equal(v.attention.items[0].kind,'question');
 assert(v.attention.items.some(x=>x.id==='i-m2'));assert(v.attention.items.some(x=>x.id==='q-m2'));
 assert(v.search.items.some(x=>x.id==='m1'));assert(v.search.items.some(x=>x.id==='k'));
 assert(!JSON.stringify(v).includes('SECRET'));assert.equal(v.focus.acceptedTaskIds.length,1);
});
test('Unavailable source is not falsely empty or accepted',()=>{
 const v=buildArcaneDesk({projectId},{...sources,council:()=>{throw Error('private-canary')},missionAttention:()=>{throw Error('private-canary')}});
 assert.equal(v.council.available,false);assert.equal(v.attention.partial,true);assert(!JSON.stringify(v).includes('private-canary'));
});
test('Inline projection uses the mission/task scope and does not approve',async()=>{
 const payloads={get_catalog:{agents:[]},get_foundation_status:{projectId,stage:'completed'},list_missions:{items:[]},list_open_questions:[],resume_mission:{mission:{projectId,missionId:'m1',objective:'Example',planVersion:1,plan:{tasks:[{id:'t1',title:'A',criteria:[]},{id:'t2',title:'B',criteria:[]}]}},baselineChanged:false},list_mission_results:{items:[]},list_mission_answers:{items:[]}};
 const call=(name,args)=>{assert.equal(args.expectedProjectId,projectId);if(name==='resume_mission')assert.equal(args.missionId,'m1');return {content:[{text:JSON.stringify(payloads[name]??{})}]}};
 const args={missionId:'m1',taskId:'t2'};
 const sync=portalSnapshot(args,projectId,call,'open_arcane_decision').structuredContent;
 const asyncResult=(await portalSnapshotAsync(args,projectId,async(...a)=>call(...a),'open_arcane_decision')).structuredContent;
 for(const d of [sync,asyncResult]){assert.equal(d.presentation,'inline');assert.equal(d.focusedTaskId,'t2');assert.deepEqual(d.selectedMission.tasks.map(t=>t.id),['t2']);assert.equal(d.scope,'read_only');}
 assert.throws(()=>portalSnapshot({...args,taskId:'missing'},projectId,call,'open_arcane_decision'),/TASK_UNAVAILABLE/);
 assert.throws(()=>portalSnapshot({...args,expectedProjectId:'wrong'},projectId,call,'open_arcane_decision'),/INVALID/);
 assert.equal(portalTools(projectId).find(t=>t.name==='open_arcane_decision')._meta['com.google.antigravity/ui'].entrypoints[0].type,'inline');
});

test('N3 Guild and Council dossiers expose only allowlisted facts and pending ascensions',()=>{
 const v=buildArcaneDesk({projectId},{...sources,
  catalog:()=>({agents:[{id:'mage',title:'Mago',definition:{artifactKind:'agent_definition',version:2,ownershipPaths:['Assets/Combat'],secret:'SECRET'},projection:{hostDiscoveryStatus:'materialized_only'}}]}),
  temporaryMages:()=>[{temporaryId:'temp-a',state:'ascension_proposed',missionId:'m1',genealogy:{parentDefinitionId:'mage'},ascensionProposal:{targetPermanentId:'mage-new',secret:'SECRET'}}],
  council:()=>({items:[{requestId:'c1',tier:'technical',question:'Revisar',state:'open',opinions:[{secret:'SECRET'}],divergences:[],revision:2}]})
 });
 assert.equal(v.guild.items.length,2);
 assert(v.guild.items[0].facts.some(f=>f.value==='materialized_only'));
 assert(v.guild.items[1].facts.some(f=>f.value==='mage-new'));
 assert(v.attention.items.some(x=>x.id==='temp-a'));
 assert(v.council.items[0].facts.some(f=>f.value==='technical'));
 assert(!JSON.stringify(v).includes('SECRET'));
 const partial=buildArcaneDesk({projectId},{...sources,temporaryMages:()=>{throw Error('SECRET')}});
 assert.equal(partial.guild.partial,true);
 assert.equal(partial.attention.partial,true);
});
