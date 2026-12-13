import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrateV35} from '../apps/local-service/migration-v35.mjs';
import {migrateV40} from '../apps/local-service/migration-v40.mjs';
import {openLearningCuration} from '../apps/local-service/services/learning-curation.mjs';
const ctx={projectId:'p1',kind:'local_user',principalId:'local-user'},agent={...ctx,kind:'project_agent',principalId:'agent:p1'};
const base={targetKind:'skill',epistemicStatus:'hypothesis',title:'Recurring issue',summary:'Hypothesis',rootCause:'A',evidenceRefs:[]};
test('N5.3: related learning, CAS, creator incorporation, replacement, archive and preserved history',()=>{
 const db=new DatabaseSync(':memory:');try{
  migrateV35(db);migrateV40(db);
  const c=openLearningCuration(db,{});
  const a=c.capture(agent,{...base,missionId:'m1'});
  const b=c.capture(agent,{...base,missionId:'m2',rootCause:'B'});
  const read=id=>c.read(ctx,id);
  const decision=(item,kind,extra={})=>({proposalId:item.proposalId,expectedRevision:item.revision,expectedRecordHash:item.recordHash,expectedRelatedHash:item.curationAssessment.relatedHash,decision:kind,reason:'Human curation',...extra});
  assert.equal(read(a.proposalId).curationAssessment.potentialConflictCount,1);
  const cmd=decision(read(a.proposalId),'incorporate');
  assert.throws(()=>c.review(agent,cmd),/Independent/);
  const accepted=c.review(ctx,cmd);assert.equal(accepted.state,'accepted_for_staging');assert.equal(accepted.validatedLearning,false);
  const latestB=read(b.proposalId);
  assert.throws(()=>c.review(ctx,decision(latestB,'replace',{replaces:{proposalId:a.proposalId,revision:a.revision,recordHash:a.recordHash}})),/exact reviewed/);
  const replaced=c.review(ctx,decision(latestB,'replace',{replaces:{proposalId:accepted.proposalId,revision:accepted.revision,recordHash:accepted.recordHash}}));
  assert.equal(replaced.decision.replaces.proposalId,a.proposalId);assert.equal(read(a.proposalId).state,'accepted_for_staging');
  const d=c.capture(agent,{...base,title:'Unrelated',missionId:'m3'});
  const archived=c.review(ctx,decision(read(d.proposalId),'archive'));assert.equal(archived.state,'archived');assert.equal(c.list(ctx,{state:'archived'}).totalCount,1);
  assert.equal(archived.promotionAuthorized,false);
 }finally{db.close()}
});

test('accepted proposal closes against an exact version without a new mission',()=>{
 const db=new DatabaseSync(':memory:');try{
  migrateV35(db);migrateV40(db);
  const evidence={entityId:'artist',version:2,packageHash:'a'.repeat(64)};
  const c=openLearningCuration(db,{history:{read:()=>({...evidence,snapshotHash:'b'.repeat(64)})}});
  const a=c.capture(agent,{...base,missionId:'m1'});
  const b=c.review(ctx,{proposalId:a.proposalId,expectedRevision:a.revision,expectedRecordHash:a.recordHash,decision:'accept_for_staging',reason:'Review'});
  const req={proposalId:b.proposalId,expectedRevision:b.revision,expectedRecordHash:b.recordHash,decision:'incorporated',reason:'Already handled',evidence};
  assert.throws(()=>c.review(agent,req));assert.throws(()=>c.review(ctx,{...req,evidence:{...evidence,packageHash:'c'.repeat(64)}}));
  const done=c.review(ctx,req);assert.equal(done.state,'incorporated');assert.equal(done.decision.evidence.packageHash,evidence.packageHash);
  assert.throws(()=>c.review(ctx,req));
 }finally{db.close()}
});
