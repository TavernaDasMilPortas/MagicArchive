import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openFoundationJobs} from '../apps/local-service/services/foundation-jobs.mjs';
import {startOrResumeFoundation,getFoundationStatus} from '../packages/project-kit/foundation/ritual.mjs';
test('Durable Foundation worker: idempotency, isolation, dry run, atomic publication and interruption',async()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-job-')),data=mkdtempSync(join(tmpdir(),'ma-job-data-')),dbFile=join(data,'events.sqlite');
 const db=new DatabaseSync(dbFile);
 try{
  applyMigrations(db);mkdirSync(join(root,'src'));writeFileSync(join(root,'src','a.ts'),'export class A {}');writeFileSync(join(root,'src','b.ts'),'export class B {}');
  const {session}=startOrResumeFoundation(db,data,'p',root);const baseline=session.proposal.proposalHash;
  const jobs=openFoundationJobs(db,{dbFile,rootFor:p=>p==='p'?root:null});
  const revision={baseProposalHash:baseline,summary:'Record fixture decision',evidenceRefs:['src/a.ts'],designDecisions:[{summary:'Separate fixture concerns'}],dryRun:true};
  const queued=jobs.submit('p',{requestKey:'dry-1',revision});assert.equal(queued.state,'queued');assert.equal(jobs.submit('p',{requestKey:'dry-1',revision}).jobId,queued.jobId);
  assert.throws(()=>jobs.submit('p',{requestKey:'dry-1',revision:{...revision,summary:'changed'}}),/different input/);
  assert.throws(()=>jobs.get('other',queued.jobId),/not found/);assert.throws(()=>jobs.submit('p',{requestKey:'dry-2',revision}),/already queued/);
  await jobs.workOnce();const dry=jobs.get('p',queued.jobId,true);assert.equal(dry.state,'completed',JSON.stringify(dry.error));assert.equal(dry.receipt.status,'validated_not_persisted');assert.equal(dry.result.preview.previewHash,dry.receipt.previewHash);assert.equal(getFoundationStatus(db,'p').session.proposal.proposalHash,baseline);
  const apply=jobs.submit('p',{requestKey:'apply-1',revision:{...revision,dryRun:false}});await jobs.workOnce();const done=jobs.get('p',apply.jobId,true);assert.equal(done.state,'completed',JSON.stringify(done.error));assert.equal(done.receipt.status,'applied');assert.equal(getFoundationStatus(db,'p').session.proposal.proposalHash,done.receipt.proposalHash);
  const current={...revision,baseProposalHash:done.receipt.proposalHash};const cancel=jobs.submit('p',{requestKey:'cancel',revision:current});assert.equal(jobs.cancel('p',cancel.jobId).state,'cancelled');
  const interrupted=jobs.submit('p',{requestKey:'crash',revision:current});db.prepare("UPDATE foundation_revision_jobs SET state='running' WHERE job_id=?").run(interrupted.jobId);assert.equal(jobs.recoverInterrupted(),1);assert.equal(jobs.get('p',interrupted.jobId).state,'interrupted');assert.equal(getFoundationStatus(db,'p').session.proposal.proposalHash,done.receipt.proposalHash);
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
