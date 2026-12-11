import test from 'node:test';
import assert from 'node:assert/strict';
import {openLearning} from '../apps/local-service/services/learning.mjs';
test('N7.A.07: learning rejects mismatched actors before consulting storage',()=>{
 const learning=openLearning({prepare(){throw Error('storage must not be accessed')}});
 const actors=[{kind:'project_agent',projectId:'p',principalId:'agent:q'},{kind:'local_user',projectId:'p',principalId:'agent:p'},{kind:'project_agent',projectId:'p'}];
 for(const ctx of actors){
  for(const run of [()=>learning.list(ctx),()=>learning.recurrence(ctx),()=>learning.classify(ctx),()=>learning.resolveEvidence(ctx,'m','e'),()=>learning.resolveProposal(ctx,{sourceId:'s',proposalId:'a'.repeat(64),sourceHash:'b'.repeat(64)})])assert.throws(run,{code:'POLICY_DENIED'});
 }
});
