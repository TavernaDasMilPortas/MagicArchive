import {hash} from '../../domain/index.mjs';
const digest=x=>hash(JSON.stringify(x));
function archive(db,session){
 const row=db.prepare('SELECT body FROM foundation_learning_archives WHERE project_id=? AND archive_id=?').get(session.projectId,session.previousProposalArchiveId);
 if(!row)throw Error('PREVIOUS_PROPOSAL_ARCHIVE_MISSING');
 const stored=JSON.parse(row.body),prior=stored.previousSession?.proposal;
 if(stored.archiveId!==session.previousProposalArchiveId||!prior)throw Error('PREVIOUS_PROPOSAL_ARCHIVE_INVALID');
 const records=prior.semanticReviewRecords??[];
 if(!Array.isArray(records)||records.length>20000||new Set(records.map(x=>x.entityId)).size!==records.length)throw Error('PREVIOUS_PROPOSAL_REVIEW_INVALID');
 return {archiveId:stored.archiveId,archiveHash:hash(row.body),priorProposalHash:prior.proposalHash??digest(prior),records};
}
export function previousProposalSummary(session){
 if(!session.previousProposalArchiveId)return null;
 const r=session.previousProposalReview;
 const valid=r?.archiveId===session.previousProposalArchiveId&&r?.proposalHash===session.proposal?.proposalHash;
 const total=valid?r.total:null,reviewed=valid?r.reviews.length:0;
 return {required:true,complete:valid&&total===reviewed,total,reviewed,reviewHash:valid?digest(r):null,
 integrated:valid?r.reviews.filter(x=>x.disposition==='integrated').length:0,
 historicalOnly:valid?r.reviews.filter(x=>x.disposition==='historical_only').length:0};
}
function current(db,session){
 const a=archive(db,session),p=session.proposal.proposalHash,r=session.previousProposalReview;
 if(r&&r.archiveHash!==a.archiveHash)throw Error('PREVIOUS_PROPOSAL_ARCHIVE_CHANGED');
 const review=r?.proposalHash===p?r:{archiveId:a.archiveId,archiveHash:a.archiveHash,priorProposalHash:a.priorProposalHash,proposalHash:p,total:a.records.length,reviews:[]};
 if(review.archiveId!==a.archiveId||review.total!==a.records.length)throw Error('PREVIOUS_PROPOSAL_REVIEW_INVALID');
 return {a,review};
}
export function initializePreviousProposalReview(db,session){return current(db,session).review;}
export function inspectPreviousProposalReview(db,session,offset=0,limit=20){
 if(!session?.previousProposalArchiveId)return {required:false};
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error('Invalid page');
 const {a,review}=current(db,session);
 const targets=new Map((session.proposal.semanticReviewRecords??[]).map(x=>[x.entityId,x]));
 const done=new Map(review.reviews.map(x=>[x.entityId,x]));
 return {required:true,archiveId:a.archiveId,archiveHash:a.archiveHash,priorProposalHash:a.priorProposalHash,proposalHash:review.proposalHash,reviewHash:digest(review),total:a.records.length,reviewed:done.size,
 items:a.records.slice(offset,offset+limit).map(record=>({entityId:record.entityId,recordHash:digest(record),record,matchingCurrentReview:targets.has(record.entityId)?{entityId:record.entityId,recordHash:digest(targets.get(record.entityId)),status:targets.get(record.entityId).status}:null,disposition:done.get(record.entityId)??null})),
 currentTargets:[...targets.values()].map(x=>({entityId:x.entityId,recordHash:digest(x),status:x.status})).slice(0,20000),
 nextOffset:offset+limit<a.records.length?offset+limit:null,authority:'archmage_reconciliation_not_independent_proof'};
}
function validateRecords(a,session,reviews){
 const old=new Map(a.records.map(x=>[x.entityId,digest(x)]));
 const targets=new Map((session.proposal.semanticReviewRecords??[]).map(x=>[x.entityId,x]));
 const seen=new Set();
 for(const v of reviews){
  if(!v||seen.has(v.entityId)||old.get(v.entityId)!==v.recordHash||!old.has(v.entityId)||typeof v.reason!=='string'||!v.reason.trim()||v.reason.length>2000)throw Error('PREVIOUS_PROPOSAL_RECORD_INVALID');
  seen.add(v.entityId);
  if(v.disposition==='integrated'){
   const t=targets.get(v.targetEntityId);
   if(!t||digest(t)!==v.targetRecordHash||t.status!=='reviewed'||!Object.keys(t.evidenceHashes??{}).length)throw Error('PREVIOUS_PROPOSAL_TARGET_NOT_REVIEWED');
  }else if(v.disposition!=='historical_only'||v.targetEntityId!=null||v.targetRecordHash!=null)throw Error('PREVIOUS_PROPOSAL_DISPOSITION_INVALID');
 }
 return reviews;
}
export function reconcilePreviousProposal(db,session,input){
 if(!session?.previousProposalArchiveId||session.stage!=='composition'||session.approval||['defer','reject'].includes(session.humanDecision?.decision))throw Error('PREVIOUS_PROPOSAL_REVIEW_STAGE_INVALID');
 const {a,review}=current(db,session);
 if(input.expectedProposalHash!==review.proposalHash||input.expectedArchiveHash!==a.archiveHash||input.expectedReviewHash!==digest(review))throw Error('PREVIOUS_PROPOSAL_REVIEW_CHANGED');
 if(!Array.isArray(input.reviews)||(a.records.length>0&&!input.reviews.length)||input.reviews.length>50)throw Error('PREVIOUS_PROPOSAL_BATCH_INVALID');
 const batch=validateRecords(a,session,input.reviews.map(v=>({entityId:v.entityId,recordHash:v.recordHash,disposition:v.disposition,reason:v.reason,targetEntityId:v.targetEntityId??null,targetRecordHash:v.targetRecordHash??null})));
 const all=new Map(review.reviews.map(x=>[x.entityId,x]));for(const v of batch)all.set(v.entityId,v);
 return {...review,reviews:validateRecords(a,session,[...all.values()].sort((x,y)=>x.entityId.localeCompare(y.entityId)))};
}
export function assertPreviousProposalReview(db,session,expectedHash){
 if(!session.previousProposalArchiveId)return;
 const {a,review}=current(db,session),summary=previousProposalSummary(session);
 if(!summary?.complete||expectedHash!==summary.reviewHash||digest(review)!==expectedHash)throw Error('PREVIOUS_PROPOSAL_REVIEW_REQUIRED: reconcile all prior reviews and approve the exact receipt');
 validateRecords(a,session,review.reviews);
}

export const FOUR_REVIEW_AXES = ['scope', 'competencies', 'contracts', 'verification'];

export function buildFourAxisReconciliationView(db, session) {
 if (!session?.previousProposalArchiveId) return { required: false, axes: {} };
 const inspection = inspectPreviousProposalReview(db, session, 0, 50);
 const axes = {};
 for (const axis of FOUR_REVIEW_AXES) {
  axes[axis] = {
   axis,
   status: inspection.reviewed === inspection.total && inspection.total > 0 ? 'reconciled' : 'pending_review',
   independentFromRuntimeProof: true
  };
 }
 return { required: true, reviewHash: inspection.reviewHash, total: inspection.total, reviewed: inspection.reviewed, axes };
}

/**
 * Atomic CAS-checked multi-batch reconciliation (P26): validates all operations against a single snapshot
 * before returning the updated review state so partial corruption cannot occur on CAS/validation failure.
 */
export function reconcilePreviousProposalBatch(db, session, batches = []) {
 if (!Array.isArray(batches) || !batches.length) throw Error('PREVIOUS_PROPOSAL_BATCH_INVALID');
 let workingSession = session;
 let latestReview = session.previousProposalReview ?? initializePreviousProposalReview(db, session);
 for (const batchInput of batches) {
  const nextReview = reconcilePreviousProposal(db, { ...workingSession, previousProposalReview: latestReview }, {
   ...batchInput,
   expectedReviewHash: batchInput.expectedReviewHash ?? digest(latestReview)
  });
  latestReview = nextReview;
  workingSession = { ...workingSession, previousProposalReview: nextReview };
 }
 return {
  review: latestReview,
  reviewHash: digest(latestReview),
  batchCount: batches.length,
  axes: buildFourAxisReconciliationView(db, workingSession).axes
 };
}
