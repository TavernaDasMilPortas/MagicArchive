import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeImpact,rankSpecialists} from '../packages/project-kit/context/impact.mjs';
import {buildContextPack,verifyContextPack} from '../packages/project-kit/context/select.mjs';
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

test('E07/E10: manifest binds selected content, project and mission; stale or malformed claims fail closed',()=>{
 const impact=analyzeImpact(report,['src/base/x.cs']);
 const opts={report,impact,projectId:'p1',mission:{missionId:'m1',scope:{included:['src'],excluded:[]},plan:{version:1,tasks:[]}}};
 const first=buildContextPack(opts);
 assert.deepEqual(first.sourceManifest,first.selected.map(({id,kind,version,hash,bytes,reason,mandatory})=>({id,kind,version,hash,bytes,reason,mandatory})));
 assert.equal(verifyContextPack(buildContextPack(opts),first.packHash).status,'matches_bounded_snapshot');
 assert.equal(verifyContextPack(first,first.packHash).executionAuthorized,false);
 assert.throws(()=>verifyContextPack(buildContextPack({...opts,projectId:'p2'}),first.packHash),{code:'CONTEXT_STALE'});
 assert.throws(()=>verifyContextPack(buildContextPack({...opts,mission:{...opts.mission,plan:{version:2,tasks:[]}}}),first.packHash),{code:'CONTEXT_STALE'});
 assert.throws(()=>verifyContextPack(first,'bad'),{code:'INVALID_INPUT'});
 const blocked=buildContextPack({...opts,maxBytes:512,activeContracts:[{id:'large',text:'x'.repeat(1000)}]});
 assert.equal(verifyContextPack(blocked,blocked.packHash).packStatus,'CONTEXT_BUDGET_INSUFFICIENT');
});

test('E08: imported builders rank by scope; reference-only skills never rank as delegates',()=>{
 const impact=analyzeImpact(report,['src/base/x.cs']);
 const ranked=rankSpecialists({agents:[{id:'builder',role:'builder',paths:['src/base']},{id:'reference',family:'artifice',entityKind:'skill_only',paths:['src/base']},{id:'reference2',role:'builder',executionMode:'skill_reference_only',paths:['src/base']}]},impact);
 assert.deepEqual(ranked.candidates.map(a=>a.id),['builder']);
});
