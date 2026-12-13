import assert from 'node:assert/strict';
import test from 'node:test';
import {observedIntervals} from '../apps/local-service/services/orchestration-stats.mjs';
test('overlap requires separate verified specialists and excludes time between runs',()=>{
 const run=(specialistId,start,end)=>({specialistId,start,end,state:'completed',hostExecutionVerified:true});
 assert.equal(observedIntervals([]).peak,null);
 assert.deepEqual(observedIntervals([run('x',1,5),run('x',2,4),run('y',4,7),run('z',9,10),{...run('q',0,30),hostExecutionVerified:false}]),
 {peak:2,samples:4,specialists:3,processMs:10,coveredMs:7,overlapMs:1});
});
