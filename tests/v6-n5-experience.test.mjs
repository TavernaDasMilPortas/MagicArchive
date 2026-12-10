import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrateV35} from '../apps/local-service/migration-v35.mjs';
import {migrateV40} from '../apps/local-service/migration-v40.mjs';
import {openLearningCuration} from '../apps/local-service/services/learning-curation.mjs';
const ctx={projectId:'p1',kind:'local_user',principalId:'local-user'};
const agent={...ctx,kind:'project_agent',principalId:'agent:p1'};
const base={missionId:'m1',targetKind:'skill',epistemicStatus:'fact',title:'Observed issue',summary:'Observed outcome',evidenceRefs:['e1']};
test('N5.2: exact replay, mission-specific evidence, claim status, CAS and tamper',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  migrateV35(db);migrateV40(db);
  const c=openLearningCuration(db,{learning:{resolveEvidence:(_ctx,m,e)=>m==='m1'&&e==='e1'?{evidenceId:e,missionId:m,sourceHash:'a'.repeat(64)}:null}});
  const first=c.capture(agent,base);assert.equal(first.knowledgeState,'reported_observation');assert.equal(first.evidenceAssessment.binding,'bound_observation_receipts');assert.equal(first.validatedLearning,false);
  assert.equal(c.capture(agent,base).proposalId,first.proposalId);
  const second=c.capture(agent,{...base,missionId:'m2'});assert.notEqual(second.proposalId,first.proposalId);assert.equal(second.evidenceAssessment.binding,'reported_unverified');
  assert.equal(c.list(ctx,{missionId:'m2'}).totalCount,1);
  const third=c.capture(agent,{...base,evidenceRefs:['e2']});assert.notEqual(third.proposalId,first.proposalId);
  const restated=c.capture(agent,{...base,summary:'Different account of same observation'});assert.equal(restated.proposalId,first.proposalId);assert.equal(restated.revision,2);assert.equal(restated.provenance.restatements.length,1);
  assert.throws(()=>c.review(ctx,{proposalId:first.proposalId,expectedRevision:1,expectedRecordHash:first.recordHash,decision:'accept_for_staging',reason:'stale'}),/revision changed/);
  const keyed=c.capture(agent,{...base,idempotencyKey:'key-1'});assert.equal(c.capture(agent,{...base,idempotencyKey:'key-1'}).proposalId,keyed.proposalId);assert.throws(()=>c.capture(agent,{...base,idempotencyKey:'key-1',summary:'changed'}),/idempotency key/i);
  const accepted=c.review(ctx,{proposalId:restated.proposalId,expectedRevision:restated.revision,expectedRecordHash:restated.recordHash,decision:'accept_for_staging',reason:'stage only'});assert.equal(accepted.validatedLearning,false);
  assert.equal(c.trace(ctx,accepted.proposalId).sourceCurrent,false);
  assert.equal(c.list({...ctx,projectId:'p2'}).totalCount,0);
  db.prepare('UPDATE learning_experience_proposals SET summary=? WHERE project_id=? AND proposal_id=?').run('tampered','p1',accepted.proposalId);
  assert.throws(()=>c.read(ctx,accepted.proposalId),/record changed/);
 }finally{db.close()}
});
