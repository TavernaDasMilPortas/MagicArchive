import test from 'node:test';
import assert from 'node:assert/strict';
import {openGraduationProjection} from '../apps/local-service/services/graduation-projection.mjs';
import {promotionPaths,promotionBundle} from '../packages/project-kit/academy/promotion-paths.mjs';
import {normalizeSuite} from '../packages/project-kit/academy/evaluations.mjs';
const ctx={kind:'local_user',principalId:'local-user',projectId:'p'},h='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
test('N5.5: graduation is a live gate projection, not activation',()=>{
 let stale=false;
 const baseline={entityId:'mage',version:1,snapshotHash:b,packageHash:h},candidate={entityId:'mage',version:2,snapshotHash:c,packageHash:c,kind:'custom_agent'};
 const gate={gateId:'g',gateHash:h,revision:4,state:'behavior_reviewed_human_attested',spec:{baseline,candidate},remainingBlockers:[],evidence:{comparison:{}},behavior:{receiptHash:b,record:{authority:'human_attested_observation_with_core_variant_hashes'}}};
 const svc=openGraduationProjection({history:{read:(_ctx,_id,v)=>v===1?baseline:candidate},promotionGate:{read:()=>gate,requireInstall:()=>{if(stale)throw Object.assign(Error('stale'),{code:'REVISION_CONFLICT'})}}});
 const read=()=>svc.read(ctx,{gateId:'g',expectedGateHash:h});
 assert.equal(read().eligibleForLocalInstall,true);assert.equal(read().graduated,false);assert.equal(read().independenceVerified,false);assert.equal(read().hostInvocationVerified,false);
 stale=true;assert.equal(read().eligibleForLocalInstall,false);assert(read().blockers.includes('REVISION_CONFLICT'));
 assert.throws(()=>svc.read({...ctx,kind:'project_agent'},{gateId:'g',expectedGateHash:h}),{code:'POLICY_DENIED'});
});
test('N5.5: native and dossier evaluation bundles are exact, R4 denied and duplicate heldout check rejected',()=>{
 for(const [kind,id] of [['custom_agent','mage'],['dossier','dossier-combat']]){
  const paths=promotionPaths(kind,id);assert.equal(promotionBundle(kind,id,paths.map(path=>({path,sha256:h,baselineSha256:b}))).length,paths.length);
  assert.throws(()=>promotionBundle(kind,id,paths.map(path=>({path:path+'.other',sha256:h,baselineSha256:b}))),{code:'SCOPE_DENIED'});
 }
 assert.throws(()=>promotionPaths('rule','mage'),{code:'POLICY_DENIED'});
 const spec={suiteId:'s',entityId:'mage',description:'same check',cases:[{id:'a',path:'a.md',split:'development',critical:true,check:'not_contains',expected:'x'},{id:'b',path:'a.md',split:'heldout',critical:true,check:'not_contains',expected:'x'}]};
 assert.throws(()=>normalizeSuite(spec),/Duplicate static check/);
});
