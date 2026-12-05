import test from 'node:test';import assert from 'node:assert/strict';import {compareEvals} from '../scripts/compare-evals.mjs';
const base={entityId:'mage',entityHash:'a'.repeat(64),environment:'fixture-1',cases:[{id:'a',split:'heldout',passed:false,critical:false,evidenceRefs:['run-a'],contextBytes:40},{id:'b',split:'development',passed:true,critical:true,evidenceRefs:['run-b'],contextBytes:20}]};
const next=()=>({...base,entityHash:'b'.repeat(64),cases:base.cases.map(c=>({...c,passed:true}))});
test('held-out improvement without critical regressions is eligible for review, not automatic approval',()=>{assert.equal(compareEvals(base,next()).eligibleForHumanReview,true)});
test('critical regression prevents promotion and changed evaluation cases are rejected',()=>{const n=next();n.cases[1].passed=false;assert.equal(compareEvals(base,n).eligibleForHumanReview,false);n.cases[0].split='development';assert.throws(()=>compareEvals(base,n),/criteria/);});
