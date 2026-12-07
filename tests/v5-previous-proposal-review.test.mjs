import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {initializePreviousProposalReview,inspectPreviousProposalReview,reconcilePreviousProposal,previousProposalSummary,assertPreviousProposalReview} from '../packages/project-kit/foundation/previous-proposal-review.mjs';
test('V5 old review is not inherited: exact archived record and current evidence, CAS, explicit approval hash',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE foundation_learning_archives(project_id TEXT,archive_id TEXT,body TEXT)');
  const old={entityId:'old',status:'reviewed',summary:'Historic'};
  db.prepare('INSERT INTO foundation_learning_archives VALUES(?,?,?)').run('p','a',JSON.stringify({archiveId:'a',previousSession:{proposal:{proposalHash:'v4',semanticReviewRecords:[old]}}}));
  const s={projectId:'p',stage:'composition',previousProposalArchiveId:'a',proposal:{proposalHash:'v5',semanticReviewRecords:[{entityId:'new',status:'reviewed',evidenceHashes:{'a.cs':'hash'}}]}};
  s.previousProposalReview=initializePreviousProposalReview(db,s);
  assert.equal(previousProposalSummary(s).complete,false);
  assert.throws(()=>assertPreviousProposalReview(db,s,undefined),/REQUIRED/);
  const p=inspectPreviousProposalReview(db,s);
  const input={expectedProposalHash:p.proposalHash,expectedArchiveHash:p.archiveHash,expectedReviewHash:p.reviewHash,reviews:[{entityId:'old',recordHash:p.items[0].recordHash,disposition:'integrated',reason:'Compared evidence',targetEntityId:'new',targetRecordHash:p.currentTargets[0].recordHash}]};
  assert.throws(()=>reconcilePreviousProposal(db,s,{...input,expectedReviewHash:'bad'}),/CHANGED/);
  assert.throws(()=>reconcilePreviousProposal(db,s,{...input,reviews:[{...input.reviews[0],targetRecordHash:'bad'}]}),/NOT_REVIEWED/);
  s.previousProposalReview=reconcilePreviousProposal(db,s,input);
  const summary=previousProposalSummary(s);assert.equal(summary.complete,true);assert.equal(summary.integrated,1);
  assert.throws(()=>assertPreviousProposalReview(db,s,p.reviewHash),/REQUIRED/);
  assert.doesNotThrow(()=>assertPreviousProposalReview(db,s,summary.reviewHash));
  assert.throws(()=>assertPreviousProposalReview(db,{...s,proposal:{...s.proposal,proposalHash:'v6'}},summary.reviewHash),/REQUIRED/);
  db.prepare('UPDATE foundation_learning_archives SET body=?').run(JSON.stringify({archiveId:'a',previousSession:{proposal:{semanticReviewRecords:[]}}}));
  assert.throws(()=>assertPreviousProposalReview(db,s,summary.reviewHash),/ARCHIVE_CHANGED/);
 }finally{db.close();}
});
