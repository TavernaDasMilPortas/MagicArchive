import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {hashValue,identifier,shortText} from '../../../packages/domain/missions.mjs';
import {getFoundationStatus,buildFoundationPreview,approveFoundationProposal,confirmFoundationActivation,decideFoundationProposal,readPreviousFoundationReview} from '../../../packages/project-kit/foundation/ritual.mjs';
import {evaluateFoundationQuality} from '../../../packages/project-kit/foundation/quality-gates.mjs';
import {readIncrementalEvolution,previewIncrementalEvolution,applyIncrementalEvolution,rollbackIncrementalEvolution,rejectIncrementalEvolution} from '../../../packages/project-kit/foundation/incremental-evolution.mjs';
import {authorizeFoundationJob} from './foundation-job-authority.mjs';
import {requireCoreAction,corePolicyVersion,corePolicyDigest} from './policy.mjs';

// Both native broker and legacy local-user route use the same exact byte fence.
export function verifyFoundationMaterializedBytes(s,inspection,ctx){
 const materialization=s?.materialization,defs=materialization?.materializedDefinitions??[];
 if(!defs.length)fail('REVISION_CONFLICT','Materialized definitions required',409);
 const expected=new Map(Object.entries(materialization.managedFileHashes??{}).filter(([,h])=>typeof h==='string'));
 for(const def of defs.filter(d=>['rule','skill'].includes(d.targetKind))){
  const path=def.targetKind==='rule'?(def.rulePath??def.skillPath):def.skillPath;
  const exact=def.targetKind==='rule'?'.agents/rules/'+def.id+'.md':'.agents/skills/'+def.id+'/SKILL.md';
  if(path!==exact)fail('REVISION_CONFLICT','Materialized artifact path missing or invalid',409);
  // Older retained skills used the actual file hash as packageHash; installed
  // packages have their file hash recorded in managedFileHashes.
  const hash=def.artifactHash??expected.get(path)??(def.targetKind==='skill'?def.packageHash:null);
  if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||expected.has(path)&&expected.get(path)!==hash)fail('REVISION_CONFLICT','Materialized artifact hash missing or changed',409);
  expected.set(path,hash);
 }
 const managed=[...expected],binding=inspection.bind(ctx);
 if(!managed.length)fail('REVISION_CONFLICT','No materialized files to verify',409);
 for(let i=0;i<managed.length;i+=16){const part=managed.slice(i,i+16),observed=inspection.run(inspection.validate({paths:part.map(([p])=>p)}),{...ctx,binding});if(observed.complete!==true||observed.files.length!==part.length||new Set(observed.files.map(f=>f.path)).size!==part.length||observed.files.some(f=>part.find(([p])=>p===f.path)?.[1]!==f.sha256))fail('REVISION_CONFLICT','Materialized bytes changed',409);}
 return managed;
}

export function openFoundationWorkbench(db,{rootFor,guidance,jobs,inspection}){
 const principal=ctx=>{if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Registered project principal required',403);return identifier(ctx.projectId)};
 const session=p=>getFoundationStatus(db,p,{recover:false}).session;
 const root=p=>{const r=rootFor(p);if(!r)fail('NOT_FOUND','Workspace unavailable',404);return r};
 const selection=s=>({approvedSpecialists:s.approval.approvedSpecialists,approvedDossiers:s.approval.approvedDossiers,approvedDecrees:s.approval.approvedDecrees,reconciliationDecisions:s.approval.reconciliationDecisions??{}});
 function read(ctx,{offset=0,limit=20}={}){
  const p=principal(ctx);if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>30)fail('INVALID_INPUT','Invalid workbench page');
  const s=session(p),g=guidance.get(p,{compact:true,cursor:offset,limit,maxBytes:20000}),full=guidance.get(p),systems=full.guildPlanning?.systems??[],required=s?.materialization?.materializedDefinitions??[];
  return {projectId:p,stage:s?.stage??'not_started',sessionId:s?.sessionId??null,proposalHash:s?.proposal?.proposalHash??null,proposalVersion:s?.proposal?.proposalVersion??null,guidance:g,guildPlanning:{systems:systems.slice(offset,offset+limit),existingCandidates:(full.guildPlanning?.existingCandidates??[]).slice(0,30),nextOffset:offset+limit<systems.length?offset+limit:null},jobs:jobs.listJobs(p,{limit:10}),approval:s?.approval?{proposalHash:s.approval.proposalHash,previewHash:s.approval.previewHash}:null,activation:{required:required.slice(offset,offset+limit).map(x=>({id:x.id,version:x.version,packageHash:x.packageHash??null,targetKind:x.targetKind})),count:required.length,nextOffset:offset+limit<required.length?offset+limit:null,offset,confirmedCount:s?.activation?.confirmedCount??0,authority:'human_report_not_native_host_proof'},humanDecision:s?.humanDecision??null,decisionRevision:s?.decisionHistory?.at(-1)?.revision??s?.humanDecision?.revision??0,previousReview:s?.previousProposalArchiveId?readPreviousFoundationReview(db,p,offset,limit):null};
 }
 function preview(ctx,a){
  if(a.operationKind.startsWith('foundation.evolution.')){
   const p=principal(ctx),v=assertShape(a.foundationInput,['expectedHash','expectedPreviewHash','selectedStrategy'],['expectedHash']);hashValue(v.expectedHash);
   if(jobs.hasActive(p))fail('FOUNDATION_JOB_ACTIVE','Foundation job is active',409);
   const rec=readIncrementalEvolution(db,p,a.targetId);if(rec.revision!==a.targetRevision||rec.proposalHash!==v.expectedHash)fail('REVISION_CONFLICT','Evolution changed',409);
   const op=a.operationKind;let proof;
   if(op==='foundation.evolution.apply'){proof=previewIncrementalEvolution(db,p,root(p),{evolutionId:a.targetId,expectedHash:v.expectedHash,selectedStrategy:v.selectedStrategy});if(proof.previewHash!==v.expectedPreviewHash)fail('REVISION_CONFLICT','Exact evolution preview required',409);}
   else if(op==='foundation.evolution.rollback'){if(!['applied','proposed'].includes(rec.state)||!['applied','prepared','rolling_back','rollback_conflict'].includes(rec.journalState))fail('INVALID_TRANSITION','Recoverable evolution required',422);proof={evolutionId:rec.evolutionId,proposalHash:rec.proposalHash,state:rec.state,journalState:rec.journalState,files:rec.appliedFiles??[],policy:'rollback only if exact bytes; no intervening edits overwritten'};}
   else if(op==='foundation.evolution.reject'){if(rec.state!=='proposed'||['prepared','rolling_back','rollback_conflict'].includes(rec.journalState))fail('INVALID_TRANSITION','Reject only untouched proposed evolution',422);proof={evolutionId:rec.evolutionId,proposalHash:rec.proposalHash,targetPaths:rec.targetPaths,state:rec.state};}
   else fail('POLICY_DENIED','Unsupported evolution decision',403);
   return {operationKind:op,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(proof),foundationInput:v,foundation:proof,reason:a.reason,missionId:null,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest};
  }
  const p=principal(ctx),s=session(p),r=root(p),v=assertShape(a.foundationInput,['proposalHash','previewHash','selection','previousReviewHash','confirmations','decision','decisionRevision'],['proposalHash']);
  hashValue(v.proposalHash);if(v.previewHash!==undefined)hashValue(v.previewHash);
  if(jobs.hasActive(p))fail('FOUNDATION_JOB_ACTIVE','Inspect active job before decision',409);
  if(!s||s.sessionId!==a.targetId||s.proposal?.proposalVersion!==a.targetRevision||s.proposal.proposalHash!==v.proposalHash)fail('REVISION_CONFLICT','Foundation version changed',409);
  if(guidance.get(p).exists&&guidance.get(p).state!=='composed')fail('GUIDANCE_IN_PROGRESS','Complete guided scope first',409);
  const kind=a.operationKind;let proof;
  if(kind==='foundation.approve'||kind==='foundation.materialize'){
   if(kind==='foundation.approve'&&!['composition','approval','rolled_back'].includes(s.stage))fail('INVALID_TRANSITION','Proposal not reviewable',422);
   if(kind==='foundation.materialize'&&(s.stage!=='approval'||s.approval?.proposalHash!==v.proposalHash||s.approval.previewHash!==v.previewHash))fail('REVISION_CONFLICT','Exact approved Foundation required',409);
   const sel=kind==='foundation.materialize'?selection(s):v.selection??{},pr=buildFoundationPreview(r,s,sel);
   if(pr.previewHash!==v.previewHash||pr.conflicts.length)fail('REVISION_CONFLICT','Exact conflict-free preview required',409);
   if(!evaluateFoundationQuality(r,s).foundationSummary.eligibleForApproval)fail('QUALITY_GATE_BLOCKED','Complete semantic and deterministic review',422);
   proof={previewHash:pr.previewHash,files:pr.files.map(f=>({path:f.relativePath,action:f.action,baseHash:f.baseHash??null,nextHash:f.nextHash??null})),selection:sel,approvalHash:kind==='foundation.materialize'?digest(s.approval):null};
  }else if(kind==='foundation.decision'){
   if(!['composition','approval','rolled_back'].includes(s.stage)||!['request_changes','defer','reject','reopen'].includes(v.decision))fail('INVALID_TRANSITION','Foundation decision unavailable',422);
   const revision=s.decisionHistory?.at(-1)?.revision??s.humanDecision?.revision??0,pr=buildFoundationPreview(r,s);
   if(revision!==v.decisionRevision||pr.previewHash!==v.previewHash)fail('REVISION_CONFLICT','Review exact current proposal decision',409);
   if(v.decision==='reopen'&&!['request_changes','defer','reject'].includes(s.humanDecision?.decision))fail('INVALID_TRANSITION','Prior blocking decision required',422);
   proof={proposalHash:v.proposalHash,previewHash:pr.previewHash,decision:v.decision,decisionRevision:revision};
  }else if(kind==='foundation.activate'){
   if(!['activation','awaiting_host_discovery','partially_confirmed'].includes(s.stage)||s.materialization?.proposalHash!==v.proposalHash||!Array.isArray(v.confirmations)||!v.confirmations.length||v.confirmations.length>100)fail('INVALID_TRANSITION','Materialization and observed host definitions required',422);
   const defs=s.materialization.materializedDefinitions??[];
   for(const c of v.confirmations){assertShape(c,['id','evidence','hostType']);identifier(c.id);shortText(c.evidence,1000);if(!['skill','subagent','primary_agent_role','rule'].includes(c.hostType)||!defs.some(d=>d.id===c.id))fail('INVALID_INPUT','Invalid observed definition');const def=defs.find(d=>d.id===c.id);if(['skill','subagent','primary_agent_role','rule'].includes(def.targetKind)&&def.targetKind!==c.hostType)fail('HOST_TYPE_MISMATCH','Confirmation must match the materialized artifact',422);}
   if(new Set(v.confirmations.map(c=>c.id)).size!==v.confirmations.length)fail('INVALID_INPUT','Duplicate definition');
   const managed=verifyFoundationMaterializedBytes(s,inspection,ctx);
   proof={materializationHash:digest(s.materialization),observedManagedFiles:managed.length,confirmations:v.confirmations,hostDiscoveryAuthority:'local_human_report_not_native_proof'};
  }else fail('POLICY_DENIED','Unsupported Foundation decision',403);
  return {operationKind:kind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(proof),foundationInput:v,foundation:proof,reason:a.reason,missionId:null,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest};
 }
 function effect(ctx,intent){
  const p=principal(ctx),s=session(p),v=intent.preview.foundationInput;
  if(intent.preview.operationKind.startsWith('foundation.evolution.')){
   if(intent.state!=='approved'||intent.receipt?.kind!=='canonical_foundation_authorization')return null;
   const rec=readIncrementalEvolution(db,p,intent.preview.targetId),target={'foundation.evolution.apply':'applied','foundation.evolution.rollback':'rolled_back','foundation.evolution.reject':'rejected'}[intent.preview.operationKind];
   return rec.state===target&&rec.decisionSourceHash===v.expectedHash?{state:rec.state,proposalHash:rec.proposalHash,journalState:rec.journalState}:{state:'approved_not_applied'};
  }
  if(intent.state!=='approved'||intent.receipt?.kind!=='canonical_foundation_authorization'||s?.proposal?.proposalHash!==v.proposalHash)return null;
  const op=intent.preview.operationKind;
  if(op==='foundation.materialize'){const job=jobs.listJobs(p,{limit:100,jobKind:'materialization'}).items.find(j=>j.requestKey==='intent-'+intent.intentId);return job?{state:job.state,jobId:job.jobId,receipt:job.receipt??null}:{state:'approved_not_applied'};}
  if(op==='foundation.approve'&&s.approval?.proposalHash===v.proposalHash&&s.approval.previewHash===v.previewHash)return {state:'approval_recorded',proposalHash:v.proposalHash,previewHash:v.previewHash};
  if(op==='foundation.decision'&&s.humanDecision?.revision===v.decisionRevision+1&&s.humanDecision?.decision===v.decision&&s.humanDecision?.proposalHash===v.proposalHash&&s.humanDecision?.reason===intent.preview.reason)return {state:'decision_recorded',decision:s.humanDecision};
  if(op==='foundation.activate'&&v.confirmations?.every(c=>s.activation?.confirmations?.some(x=>{const d=s.materialization?.materializedDefinitions?.find(d=>d.id===c.id);return d&&x.id===c.id&&x.evidence===c.evidence&&x.hostType===c.hostType&&x.confirmedVersion===d.version&&x.confirmedHash===(d.packageHash??null)})))return {state:s.stage,hostDiscoveryVerified:false,authority:'local_human_report'};
  return {state:'approved_not_applied'};
 }
 function apply(ctx,intent){
  const p=principal(ctx);if(ctx.kind!=='local_user'||intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_foundation_authorization')fail('POLICY_DENIED','Approved creator intent required',403);
  const old=effect(ctx,intent);if(old&&old.state!=='approved_not_applied')return old;
  const a=intent.preview,v=a.foundationInput;
  if(Date.now()>=intent.expiresAt||digest(preview(ctx,a))!==intent.previewHash)fail('REVISION_CONFLICT','Approved preview changed',409);
  requireCoreAction(ctx,{operationKind:a.operationKind,targetHash:a.targetHash});
  if(a.operationKind.startsWith('foundation.evolution.')){
   const input={evolutionId:a.targetId,expectedHash:v.expectedHash,expectedPreviewHash:v.expectedPreviewHash,selectedStrategy:v.selectedStrategy,reason:a.reason,actor:'local-user'};
   if(a.operationKind==='foundation.evolution.apply')return applyIncrementalEvolution(db,null,p,root(p),input);
   if(a.operationKind==='foundation.evolution.rollback')return rollbackIncrementalEvolution(db,p,root(p),input);
   return rejectIncrementalEvolution(db,p,input);
  }
  if(a.operationKind==='foundation.materialize'){const input={jobKind:'materialization',requestKey:'intent-'+intent.intentId,payload:{expectedProposalHash:v.proposalHash,expectedPreviewHash:v.previewHash},expectedProposalHash:v.proposalHash};return jobs.submitJob(p,input,authorizeFoundationJob(ctx,input,session(p)));}
  if(a.operationKind==='foundation.approve'){const sel=v.selection??{},next=approveFoundationProposal(db,p,{approvedSpecialistIds:sel.approvedSpecialists,approvedDossierIds:sel.approvedDossiers,approvedDecreeIds:sel.approvedDecrees,reconciliationDecisions:sel.reconciliationDecisions,expectedProposalHash:v.proposalHash,expectedVersion:a.targetRevision,expectedPreviewHash:v.previewHash,expectedPreviousReviewHash:v.previousReviewHash,note:a.reason,actor:'local-user'});return {state:next.stage,proposalHash:next.approval.proposalHash,previewHash:next.approval.previewHash};}
  if(a.operationKind==='foundation.decision'){const next=decideFoundationProposal(db,p,root(p),{decision:v.decision,reason:a.reason,expectedProposalHash:v.proposalHash,expectedPreviewHash:v.previewHash,expectedDecisionRevision:v.decisionRevision});return {state:'decision_recorded',decision:next.humanDecision};}
  const result=confirmFoundationActivation(db,p,{confirmations:v.confirmations,note:a.reason});return {state:result.stage,confirmedCount:result.activation.confirmedCount,requiredCount:result.activation.requiredCount,hostDiscoveryVerified:false};
 }
 return {read,preview,apply,effect};
}
