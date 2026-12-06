// Synthetic fixtures only: explicit review records keep materialization tests on the public gate.
import {approveFoundationProposal as approve,getFoundationStatus,reviseFoundationProposal} from '../../packages/project-kit/foundation/ritual.mjs';
export function fixtureReviews(proposal){return proposal.proposedSpecialists.map(s=>({entityId:s.id,status:'limited',summary:'Synthetic fixture inspection of '+s.title,scenarios:['Exercise materialization, preservation and rollback for '+s.paths.join(', ')],gaps:['Synthetic fixture has no host/runtime proof; acceptance here is restricted to filesystem lifecycle.']}));}
export function approveReviewedFixture(db,id,opts={}){
 let session=getFoundationStatus(db,id).session;
 if(opts.expectedProposalHash&&opts.expectedProposalHash!==session.proposal.proposalHash)return approve(db,id,opts);
 if(opts.expectedVersion!==undefined&&opts.expectedVersion!==session.proposal.proposalVersion)return approve(db,id,opts);
 if(!session.qualityReport?.semanticReview?.complete){
  const file=session.discovery.systems.flatMap(s=>s.sampleFiles??s.files??[])[0]??'fixture:empty';
  session=reviseFoundationProposal(db,id,session.projectRoot,{baseProposalHash:session.proposal.proposalHash,summary:'Review synthetic fixture lifecycle coverage',evidenceRefs:[file],semanticReviews:fixtureReviews(session.proposal)});
  opts={...opts,...(opts.expectedProposalHash?{expectedProposalHash:session.proposal.proposalHash}:{}),...(opts.expectedVersion!==undefined?{expectedVersion:session.proposal.proposalVersion}:{})};
 }
 return approve(db,id,opts);
}
