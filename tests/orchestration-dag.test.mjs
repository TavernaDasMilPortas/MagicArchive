import test from 'node:test';
import assert from 'node:assert/strict';
import {planStrategy,guardMissionLease} from '../packages/project-kit/delegation/strategy.mjs';
const plan={version:1,hash:'p',tasks:[{id:'producer',title:'Producer',weight:.5,dependsOn:[],criteria:[{id:'c'}]},{id:'consumer',title:'Consumer',weight:.5,dependsOn:['producer'],criteria:[{id:'d'}]}]};
const resume={mission:{missionId:'m',revision:1,state:'executing',plan,scope:{included:['Assets'],excluded:['Assets/a.prefab.meta']}},baselineChanged:false,blockingTaskIds:[]};
test('O01/O02/O08: deterministic strategy, no fake acceptance or parallelism',()=>{
 const p=planStrategy(resume);assert.equal(p.strategy,'sequential');assert.equal(p.executionAuthorized,false);assert.equal(p.tasks[1].state,'awaiting_independent_predecessor_acceptance');assert.deepEqual(planStrategy(resume),p);
 const matched=planStrategy(resume,[{planVersion:1,taskId:'producer',criterionId:'c',accepted:true,resultId:'r'}]);assert.equal(matched.tasks[0].state,'technical_matches_pending_review');assert.equal(matched.tasks[1].state,'awaiting_independent_predecessor_acceptance');
 assert.equal(planStrategy({...resume,baselineChanged:true}).strategy,'investigate');assert.equal(planStrategy({...resume,blockingTaskIds:['consumer']}).strategy,'council');
 assert.equal(planStrategy(resume,[],[{planVersion:1,taskId:'producer',correctionCount:2,state:'failed'}]).strategy,'replan');
 assert.equal(planStrategy({...resume,mission:{...resume.mission,plan:{...plan,tasks:[plan.tasks[0]]}}}).strategy,'direct');
});
test('O04/M07: durable cooperative reservation respects plan, blockers, compound scope and closed write gate',()=>{
 const c={planVersion:1,taskId:'producer',paths:['Assets/a.cs'],readScope:['Assets/a.cs'],writeScope:[]};
 assert.equal(guardMissionLease(resume,c,planStrategy(resume)),true);
 for(const bad of [{...c,writeScope:undefined},{...c,readScope:undefined},{...c,planVersion:2},{...c,taskId:'consumer'},{...c,paths:['Assets/a.prefab']},{...c,paths:['../private']},{...c,writeScope:['Assets/a.cs']}])assert.throws(()=>guardMissionLease(resume,bad,planStrategy(resume)));
 const blocked={...resume,blockingTaskIds:['producer']};assert.throws(()=>guardMissionLease(blocked,c,planStrategy(blocked)),/awaiting_decision/);
 assert.throws(()=>guardMissionLease({...resume,baselineChanged:true},c,planStrategy(resume)),/baseline/);
});
