import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {startOrResumeFoundation,buildFoundationPreview,decideFoundationProposal,approveFoundationProposal,reviseFoundationProposal,getFoundationStatus} from '../packages/project-kit/foundation/ritual.mjs';
test('creator defer/reject decisions preserve proposal, block agent changes and require hash-bound reopening',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-decision-')),data=mkdtempSync(join(tmpdir(),'ma-decision-data-')),db=new DatabaseSync(':memory:');
 try{
 applyMigrations(db);mkdirSync(join(root,'src'));writeFileSync(join(root,'src','a.ts'),'export class A {}');writeFileSync(join(root,'src','b.ts'),'export class B {}');
 const {session}=startOrResumeFoundation(db,data,'p',root),p=buildFoundationPreview(root,session);
 const opts={expectedProposalHash:p.proposalHash,expectedPreviewHash:p.previewHash,expectedDecisionRevision:0,decision:'defer',reason:'Review manually'};
 const next=decideFoundationProposal(db,'p',root,opts);
 assert.equal(next.proposal.proposalHash,p.proposalHash);assert.equal(next.approval,null);assert.equal(buildFoundationPreview(root,next).previewHash,p.previewHash);
 assert.throws(()=>approveFoundationProposal(db,'p',{}),/HUMAN_DECISION_PENDING/);
 assert.throws(()=>reviseFoundationProposal(db,'p',root,{baseProposalHash:p.proposalHash,summary:'change',evidenceRefs:['src/a.ts']}),/HUMAN_DECISION_PENDING/);
 assert.throws(()=>decideFoundationProposal(db,'p',root,opts),/changed/);
 const reopened=decideFoundationProposal(db,'p',root,{...opts,decision:'reopen',expectedDecisionRevision:1});
 assert.equal(reopened.decisionHistory.length,2);assert.equal(getFoundationStatus(db,'p').session.humanDecision.decision,'reopen');
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
