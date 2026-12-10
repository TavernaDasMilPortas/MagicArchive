import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openHumanIntents} from '../apps/local-service/services/human-intents.mjs';
import {openTemporaryMages} from '../apps/local-service/services/temporary-mages.mjs';
import {openCouncil} from '../apps/local-service/services/council.mjs';
const projectId='project-2222333344445555';
const agent={projectId,kind:'project_agent',principalId:'agent:'+projectId};
const user={projectId,kind:'local_user',principalId:'local-user'};
function fixture(){
 const db=new DatabaseSync(':memory:');applyMigrations(db);
 const mission={missionId:'m1',revision:1,planVersion:1,state:'executing',plan:{hash:'a'.repeat(64),tasks:[{id:'t1'}]}};
 const missions={resume:()=>({mission,baselineChanged:false,liveBaseline:{hash:'b'.repeat(64)}})};
 const temporaryMages=openTemporaryMages(db);
 const council=openCouncil(db,{validateMission:()=>mission,resolveEvidence:(_,__,refs)=>refs.filter(x=>x==='verified')});
 const intents=openHumanIntents(db,{missions,temporaryMages,council});
 return {db,mission,temporaryMages,council,intents};
}
const decide=(f,i,choice='approve',actor=user)=>{const v=f.intents.readForDecision(user,i.intentId);return f.intents.decide(actor,{intentId:v.intentId,expectedRevision:v.revision,previewHash:v.previewHash,decisionNonce:v.decisionNonce,decision:choice})};
function councilInput(f,id='c1'){
 const c=f.council.openRequest(agent,{requestId:id,tier:'technical',missionId:'m1',taskId:'t1',requesterId:'mage-a',question:'Review current evidence',blocking:true});
 return {operationKind:'council.resolve',targetId:c.requestId,targetRevision:c.revision,reason:'Review evidence',outcome:'resolved',decision:'Accept advisory finding',criteriaUsed:['evidence'],evidenceRefs:['verified'],idempotencyKey:'request-'+id};
}
test('N3 council: request cannot resolve; authenticated decision is atomic, evidence-bound and advisory',()=>{
 const f=fixture();try{
 const input=councilInput(f),i=f.intents.request(agent,input);
 assert.equal(i.decisionNonce,undefined);assert.equal(i.state,'pending');
 assert.equal(f.council.readRequest(agent,'c1').state,'open');
 assert.throws(()=>decide(f,i,'approve',agent),{code:'POLICY_DENIED'});
 f.db.exec("CREATE TRIGGER fail_intent BEFORE UPDATE ON human_intents BEGIN SELECT RAISE(ABORT,'forced failure'); END");
 assert.throws(()=>decide(f,i),/forced failure/);
 assert.equal(f.council.readRequest(agent,'c1').state,'open');
 f.db.exec('DROP TRIGGER fail_intent');
 const result=decide(f,i);
 assert.equal(result.receipt.kind,'canonical_council_resolution');
 assert.equal(result.receipt.executionAuthorized,false);
 assert.equal(f.council.readRequest(agent,'c1').resolution.acceptanceAuthorized,false);
 }finally{f.db.close()}
});
test('N3 council: stale target or mission cannot be approved; decline is non-mutating',()=>{
 const f=fixture();try{
 const input=councilInput(f),i=f.intents.request(agent,input);
 f.mission.revision++;
 assert.throws(()=>decide(f,i),{code:'REVISION_CONFLICT'});
 assert.equal(decide(f,i,'decline').state,'declined');
 const invalid=f.intents.request(agent,{...input,idempotencyKey:'bad-evidence',evidenceRefs:['forged']});
 assert.throws(()=>decide(f,invalid),{code:'INSUFFICIENT_EVIDENCE'});
 assert.equal(f.council.readRequest(agent,'c1').state,'open');
 }finally{f.db.close()}
});
test('N3 ascension: approved proposal preserves genealogy and is not activation',()=>{
 const f=fixture();try{
 const t=f.temporaryMages.spawn(agent,{missionId:'m1',paths:['Assets/Combat'],budget:{maxTasks:2,maxRuns:2},reason:'Bounded specialist'});
 f.temporaryMages.recordExperience(agent,{temporaryId:t.temporaryId,summary:'Evidence',evidenceRefs:['e1']});
 const proposal=f.temporaryMages.proposeAscension(agent,{temporaryId:t.temporaryId,expectedRevision:t.revision,targetPermanentId:'mage-combat',reason:'Preserved experience',evidenceRefs:['e1']});
 const i=f.intents.request(agent,{operationKind:'mage.ascension.approve',targetId:t.temporaryId,targetRevision:proposal.revision,reason:'Approve proposal only',idempotencyKey:'ascend'});
 assert.equal(i.preview.targetPermanentId,'mage-combat');
 assert.equal(f.intents.pendingDomain(agent).items.length,1);
 const result=decide(f,i);
 assert.equal(result.receipt.kind,'canonical_ascension_approval');
 const record=f.temporaryMages.read(agent,t.temporaryId);
 assert.equal(record.state,'ascension_approved');
 assert.equal(record.promotionAuthorized,false);
 assert.equal(record.experiences.length,1);
 const activation=f.intents.request(agent,{operationKind:'mage.ascension.activate',targetId:t.temporaryId,targetRevision:record.revision,reason:'Activate scoped definition',idempotencyKey:'activate'});
 assert.equal(activation.preview.activationPreview.hostMaterialized,false);
 assert.equal(f.temporaryMages.permanentDefinitions(agent).length,0);
 assert.throws(()=>decide(f,activation,'approve',agent),{code:'POLICY_DENIED'});
 const activated=decide(f,activation);
 assert.equal(activated.receipt.kind,'canonical_ascension_activation');
 const permanent=f.temporaryMages.permanentDefinitions(agent);
 assert.equal(permanent.length,1);assert.equal(permanent[0].id,'mage-combat');
 assert.deepEqual(permanent[0].paths,['Assets/Combat']);
 const active=f.temporaryMages.read(agent,t.temporaryId);
 assert.equal(active.hostInvocationVerified,false);
 const rollback=f.intents.request(agent,{operationKind:'mage.ascension.rollback',targetId:t.temporaryId,targetRevision:active.revision,reason:'Retire definition',idempotencyKey:'rollback'});
 assert.equal(decide(f,rollback).receipt.kind,'canonical_ascension_rollback');
 assert.equal(f.temporaryMages.permanentDefinitions(agent).length,0);
 assert.equal(f.temporaryMages.read(agent,t.temporaryId).experiences.length,1);
 }finally{f.db.close()}
});
