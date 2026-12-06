import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeImpact,rankSpecialists} from '../packages/project-kit/context/impact.mjs';
import {buildContextPack} from '../packages/project-kit/context/select.mjs';
const systems=['base','child','ui','unknown'].map(id=>({id,name:id,rootPath:'src/'+id,files:['src/'+id+'/x.cs'],keySymbols:[],sampleFiles:['src/'+id+'/x.cs'],dependencies:[],investigationState:'complete'}));
const report={systems,git:{headCommit:'a'.repeat(40)},inventory:{files:[]},completeness:{truncated:false},dependencyGraph:{edges:[{from:'child',to:'base',kind:'inheritance',confidence:'observed_structural',evidenceIds:['ev1']},{from:'ui',to:'child',kind:'static_code_dependency',confidence:'confirmed_semantic',evidenceIds:['ev2']},{from:'unknown',to:'base',kind:'inferred_unconfirmed',confidence:'heuristic_unconfirmed'}]},evidenceIndex:{investigationState:'complete',evidences:[{id:'ev1',path:'src/base/x.cs',details:{systemId:'base'},summary:'Base class'}],contractCandidates:[{id:'candidate',systemId:'base',path:'src/base/x.cs'}]},risksAndGaps:[]};
test('E06/E08: impact follows reverse dependencies transitively, retains ambiguity and ranks specialists',()=>{
 const i=analyzeImpact(report,['src/base/x.cs']);assert.deepEqual(i.affected.map(s=>s.systemId),['base','child','ui']);assert.equal(i.uncertain.length,1);assert.equal(i.coverage,'partial');assert.equal(i.risk,'R2');
 const r=rankSpecialists({agents:[{id:'b',title:'B',role:'specialist',paths:['src/base'],systems:['base']},{id:'a',title:'A',role:'specialist',paths:['src/base'],systems:['base']},{id:'u',role:'specialist',paths:['src/unknown']}]},i);assert.deepEqual(r.candidates.map(x=>x.id),['a','b']);
 assert.equal(analyzeImpact(report,['Assets/Scenes/Test.unity']).risk,'R3');assert.throws(()=>analyzeImpact(report,['../outside']));
});
test('E07: mandatory plan and contracts never silently dropped; exact byte budget and reproducible pack',()=>{
 const impact=analyzeImpact(report,['src/base/x.cs']),mission={missionId:'m',plan:{version:1,tasks:[{title:'x'.repeat(700)}]}};
 const blocked=buildContextPack({report,impact,mission,maxBytes:512});assert.equal(blocked.status,'CONTEXT_BUDGET_INSUFFICIENT');assert.equal(blocked.selected.length,0);
 const activeContracts=[{id:'c',invariant:'required'}];
 const pack=buildContextPack({report,impact,mission,activeContracts,maxBytes:2400});assert.equal(pack.status,'ready');assert(pack.selected.some(x=>x.kind==='active_contract'));assert(pack.selected.some(x=>x.kind==='mission_plan'));assert(pack.bytesUsed<=2400);assert.equal(pack.bytesUsed,Buffer.byteLength(JSON.stringify(pack.selected)));assert.equal(pack.packHash,buildContextPack({report,impact,mission,activeContracts,maxBytes:2400}).packHash);
 const changed={...report,inventory:{files:[{path:'src/base/x.cs',sha256:'changed'}]}};assert.notEqual(analyzeImpact(changed,['src/base/x.cs']).indexRevision,impact.indexRevision);
});
