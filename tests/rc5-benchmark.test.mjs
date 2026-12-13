import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRuns} from '../packages/project-kit/delegation/benchmark.mjs';
test('benchmark does not compare unrelated missions or invent costs',()=>{
 const hash='a'.repeat(64),metric=value=>({value,status:'observed'});
 const sample=(missionId,value)=>({strategy:'two',workloadHash:hash,baselineHash:hash,rubricHash:hash,
  report:{projectId:'p',missionId,orchestration:{peak:1},activity:{},verification:{},telemetry:{},time:{executingStateMs:metric(value)}}});
 const a=sample('a',12),b=sample('b',20);
 const r=compareRuns([a,b]);assert.equal(r.groups.length,6);
 assert.equal(r.groups[2].metrics.elapsedMs.median,16);assert.equal(r.groups[2].metrics.contextBytes.median,null);
 assert.equal(r.groups[2].metrics.peak.median,1);assert.equal(r.groups[4].runs,0);
 assert.throws(()=>compareRuns([a,a]));assert.throws(()=>compareRuns([a,{...b,baselineHash:'b'.repeat(64)}]));
});
