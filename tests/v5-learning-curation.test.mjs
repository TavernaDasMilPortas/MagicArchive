import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrateV35} from '../apps/local-service/migration-v35.mjs';
import {openLearningCuration} from '../apps/local-service/services/learning-curation.mjs';
const ctx={kind:'local_user',principalId:'local-user',projectId:'project-0000000000000001'};
const agent={...ctx,kind:'project_agent',principalId:'agent:'+ctx.projectId};
const source={sourceId:'receipt-1',sourceHash:'a'.repeat(64),proposalId:'b'.repeat(64)};
test('accepted Forge lead links exact tool version only; CAS, stale source and permissions fail closed',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  migrateV35(db);let changed=false;
  const learning={resolveProposal:()=>({proposal:{...source,destination:'forge',reason:changed?'Changed classification':'Repeated signal'},observation:{experienceId:source.sourceId,sourceHash:source.sourceHash,evidenceId:'e1',missionId:'m1',planVersion:1,baselineDigest:'c'.repeat(64)}})};
  const forge={read:()=>({toolId:'tool1',version:1,packageHash:'d'.repeat(64),state:'staged_review_only'})};
  const c=openLearningCuration(db,{learning,forge});const first=c.capture(agent,source);
  const decision={proposalId:source.proposalId,expectedRevision:1,expectedRecordHash:first.recordHash,decision:'accept_for_staging',reason:'Independent review'};
  assert.throws(()=>c.review(agent,decision),/Independent/);
  changed=true;assert.throws(()=>c.review(ctx,decision),/Classification changed/);changed=false;
  const accepted=c.review(ctx,decision);assert.equal(accepted.state,'accepted_for_staging');
  const input={proposalId:source.proposalId,expectedRevision:2,expectedRecordHash:accepted.recordHash,tool:{toolId:'tool1',version:1,packageHash:'d'.repeat(64)},reason:'Traceable candidate'};
  assert.throws(()=>c.linkTool(agent,input),/Independent/);assert.throws(()=>c.linkTool(ctx,{...input,tool:{...input.tool,packageHash:'e'.repeat(64)}}),/Exact staged/);
  const linked=c.linkTool(ctx,input);assert.equal(linked.state,'tool_linked');assert.equal(linked.candidate.measuredSavings,null);assert.equal(linked.promotionAuthorized,false);assert.throws(()=>c.linkTool(ctx,input),/revision changed/);
  assert.equal(c.list(ctx).items.length,1);assert.equal(c.list({...ctx,projectId:'other'}).items.length,0);
 }finally{db.close();}
});

test('curation trace resolves exact Forge evidence without promoting or inferring savings',()=>{
 const db=new DatabaseSync(':memory:');try{migrateV35(db);
 const learning={resolveProposal:()=>({proposal:{...source,destination:'forge',reason:'Repeated signal'},observation:{experienceId:source.sourceId,sourceHash:source.sourceHash,evidenceId:'e1',missionId:'m1',planVersion:1,baselineDigest:'c'.repeat(64)}})};
 let state='staged_review_only';const forge={read:()=>({toolId:'tool1',version:1,packageHash:'d'.repeat(64),state})};
 const forgeUses={reuse:()=>({successfulUses:1,distinctMissions:1,receipts:[{useId:'u1',missionId:'m2',useHash:'e'.repeat(64),private:'canary'}]})};
 const c=openLearningCuration(db,{learning,forge,forgeUses}),first=c.capture(agent,source),accepted=c.review(ctx,{proposalId:source.proposalId,expectedRevision:1,expectedRecordHash:first.recordHash,decision:'accept_for_staging',reason:'Review'});
 c.linkTool(ctx,{proposalId:source.proposalId,expectedRevision:2,expectedRecordHash:accepted.recordHash,tool:{toolId:'tool1',version:1,packageHash:'d'.repeat(64)},reason:'Link'});
 assert.throws(()=>c.trace(agent,source.proposalId),/Independent/);const trace=c.trace(ctx,source.proposalId);assert(trace.sourceCurrent);assert.equal(trace.observedUses.distinctMissions,1);assert.equal(trace.measuredSavings,null);assert.equal(trace.promotionAuthorized,false);assert(!JSON.stringify(trace).includes('canary'));state='quarantined';assert.equal(c.trace(ctx,source.proposalId).candidate.state,'quarantined');
 }finally{db.close()}
});
