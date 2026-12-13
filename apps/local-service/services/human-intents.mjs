// Durable, project-scoped intent broker. Requesting an intent is not approval.
// Closed allowlist: task authorization, temporary mage ascension, Council resolution.
// The Core transaction commits the canonical grant and its intent receipt together.
import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';
import {assertShape,assertKey,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {corePolicyDigest,corePolicyVersion,requireCoreAction} from './policy.mjs';

export const HUMAN_INTENT_CONTRACT_VERSION=1;
const operationKind='task.authorize';
const domainKinds=new Set(['mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile','expedition.contribution','expedition.integration','expedition.resume','expedition.release','expedition.reject','expedition.preserve','expedition.replan','expedition.unity.editmode','expedition.unity.playmode','expedition.unity.compile','expedition.accept','expedition.human.pass','expedition.human.fail','expedition.validate','expedition.archive','expedition.reconcile','expedition.publish','expedition.unity.probe','foundation.approve','foundation.decision','foundation.materialize','foundation.activate','foundation.evolution.apply','foundation.evolution.rollback','foundation.evolution.reject','diagnostics.reconcile_readonly','settings.preferences','settings.metrics','settings.invocations','academy.baseline','academy.suite.prepare','academy.eval.trial','academy.gate.prepare','academy.link.tool','forge.suite.prepare','academy.curate','academy.successor','academy.candidate.approve','academy.candidate.install','academy.candidate.rollback','academy.candidate.activate','academy.gate.review','academy.gate.variants','academy.gate.protocol','academy.gate.observe','academy.gate.final','forge.disposition','forge.promote','forge.trial','forge.use.review','forge.use.execute']);
const TTL=10*60*1000;
export function openHumanIntents(db,{missions,policyApprovals,temporaryMages=null,council=null,agentProjections=null,nativeExecution=null,expeditionContributions=null,expeditionControl=null,foundationWorkbench=null,learningWorkbench=null,now=()=>Date.now()}={}){
 function principal(ctx,admin=false){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||(admin&&ctx.kind!=='local_user'))fail('POLICY_DENIED','Authenticated local creator required for decision',403);
  return identifier(ctx.projectId);
 }
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 function view(row){
  if(!row)fail('NOT_FOUND','Human intent not found',404);
  const b=JSON.parse(row.body);
  if(digest(b)!==row.body_hash||b.projectId!==row.project_id||b.intentId!==row.intent_id||b.requestKey!==row.request_key||b.state!==row.state||b.revision!==row.revision||digest(b.preview)!==b.previewHash)fail('INTEGRITY_FAILED','Human intent integrity failed',422);
  return b;
 }
 const row=(p,id)=>db.prepare('SELECT * FROM human_intents WHERE project_id=? AND intent_id=?').get(p,identifier(id));
 function publicView(b){
  const expired=b.state==='pending'&&now()>=b.expiresAt;
  // Neither requestKey nor any secret is needed by the UI. Status is derived;
  // read never mutates the ledger.
  const {requestKey,requestHash,decisionNonce,...v}=b;
  return {...v,contractVersion:1,availability:'available',correlationId:b.intentId,state:expired?'expired':b.state,decisionAllowed:!expired&&b.state==='pending',humanAuthorityVerified:false};
 }
 function snapshot(ctx,a){
  if(domainKinds.has(a.operationKind))return domainSnapshot(ctx,a);
  const m=missions.resume(ctx,a.missionId);
  const mission=m.mission;
  const task=mission.plan?.tasks.find(t=>t.id===a.taskId);
  if(!task||['archived','validated','cancelled'].includes(mission.state))fail('INVALID_TRANSITION','Current open mission task required',422);
  if(m.baselineChanged)fail('STALE_BASELINE','Review the mission baseline before authorizing',409);
  const binding={missionId:mission.missionId,taskId:task.id,planVersion:mission.planVersion,planHash:mission.plan.hash};
  const authority=policyApprovals.taskAuthority(ctx,binding);
  if(authority.mode==='explicit_task_authority'&&authority.authorized)fail('INVALID_TRANSITION','Task already has an active explicit grant',409);
  return {...binding,missionRevision:mission.revision,baselineHash:digest(m.liveBaseline),expectedCurrentApprovalId:authority.approvalId,currentApprovalHash:authority.approvalHash,targetHash:authority.targetHash,policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,computedRisk:'R2',operationKind,reason:a.reason};
 }
 function domainSnapshot(ctx,a){
  if(a.operationKind.startsWith('diagnostics.')||a.operationKind.startsWith('settings.')||a.operationKind.startsWith('academy.')||a.operationKind.startsWith('forge.')){if(!learningWorkbench)fail('CAPABILITY_UNAVAILABLE','Learning workbench unavailable',503);return learningWorkbench.preview(ctx,a);}
  if(a.operationKind.startsWith('foundation.')){if(!foundationWorkbench)fail('CAPABILITY_UNAVAILABLE','Foundation workbench unavailable',503);return foundationWorkbench.preview(ctx,a);}
  if(a.operationKind.startsWith('expedition.')&&!['expedition.contribution','expedition.integration'].includes(a.operationKind)){
   if(!expeditionControl)fail('CAPABILITY_UNAVAILABLE','Expedition control unavailable',503);
   const control=expeditionControl.preview(ctx,a);
   return {operationKind:a.operationKind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(control),control,missionId:control.missionId,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,reason:a.reason};
  }
  if(a.operationKind==='expedition.integration'){
   if(!expeditionContributions)fail('CAPABILITY_UNAVAILABLE','Integration service unavailable',503);
   const integration=expeditionContributions.integrationPreview(ctx,a.targetId);
   if(integration.missionRevision!==a.targetRevision)fail('REVISION_CONFLICT','Mission revision changed',409);
   return {operationKind:a.operationKind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(integration),integration,missionId:integration.missionId,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,reason:a.reason};
  }
  if(a.operationKind==='expedition.contribution'){
   if(!expeditionContributions)fail('CAPABILITY_UNAVAILABLE','Contribution service unavailable',503);
   const contribution=expeditionContributions.preview(ctx,a.targetId);
   if(contribution.revision!==a.targetRevision)fail('REVISION_CONFLICT','Contribution revision changed',409);
   return {operationKind:a.operationKind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(contribution),contribution,missionId:contribution.missionId,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,reason:a.reason};
  }
  if(a.operationKind.startsWith('native.')){
   if(!nativeExecution)fail('CAPABILITY_UNAVAILABLE','Native execution service unavailable',503);
   const nativeRun=a.operationKind==='native.run'?nativeExecution.prepare(ctx,a.targetId,a.reviewSpec??(a.nativeRun?.review?{requestId:a.nativeRun.review.requestId,revision:a.nativeRun.review.revision,evidenceRefs:a.nativeRun.review.evidenceRefs}:null),{modelId:a.modelId??a.nativeRun?.modelSelection?.modelId??null,effort:a.effort??a.nativeRun?.modelSelection?.effort??null}).binding:a.operationKind==='native.cancel'?nativeExecution.cancelPreview(ctx,a.targetId):nativeExecution.reconcilePreview(ctx,a.targetId);
   if(a.operationKind==='native.run'&&nativeRun.targetRevision!==a.targetRevision)fail('REVISION_CONFLICT','Reservation revision changed',409);
   return {operationKind:a.operationKind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(nativeRun),nativeRun,missionId:nativeRun.missionId??null,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,reason:a.reason};
  }
  if(a.operationKind.startsWith('mage.projection.')){
   if(!agentProjections)fail('CAPABILITY_UNAVAILABLE','Projection service unavailable',503);
   const projection=a.operationKind==='mage.projection.install'?agentProjections.prepare(ctx,a.targetId).binding:agentProjections.rollbackPreview(ctx,a.targetId);
   return {operationKind:a.operationKind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(projection),projection,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,reason:a.reason,missionId:null};
  }
  const mage=a.operationKind.startsWith('mage.ascension.'),review=a.operationKind==='council.review.attest';
  const activate=a.operationKind==='mage.ascension.activate',rollback=a.operationKind==='mage.ascension.rollback';
  const service=mage?temporaryMages:council;
  if(!service)fail('CAPABILITY_UNAVAILABLE','Domain decision service unavailable',503);
  const record=mage?service.read(ctx,a.targetId):service.readRequest(ctx,a.targetId);
  if(record.revision!==a.targetRevision)fail('REVISION_CONFLICT','Domain record changed',409);
  if(mage?record.state!==(activate?'ascension_approved':rollback?'promoted_to_permanent':'ascension_proposed'):!['open','opinions_recorded','blocked_insufficient_evidence'].includes(record.state))fail('INVALID_TRANSITION','Record is not awaiting a decision',422);
  if(!mage&&record.deadlineAt&&Date.parse(record.deadlineAt)<=now())fail('INVALID_TRANSITION','Council request expired',422);
  if(review&&record.requesterPrincipalId!=='agent:'+ctx.projectId)fail('POLICY_DENIED','Distinct authenticated requester required',403);
  const recordHash=mage?record.recordHash:record.requestHash;
  hashValue(recordHash);
  const missionId=record.missionId??null;
  let missionRevision=null,planVersion=null,planHash=null,baselineHash=null;
  if(missionId){
   const resumed=missions.resume(ctx,missionId),m=resumed.mission;
   if(!m.plan||resumed.baselineChanged||(!mage&&['archived','validated','cancelled'].includes(m.state)))fail('STALE_BASELINE','Current mission baseline required',409);
   if(!mage&&(record.planVersion!==m.planVersion||record.planHash!==m.plan.hash))fail('REVISION_CONFLICT','Council plan changed',409);
   missionRevision=m.revision;planVersion=m.planVersion;planHash=m.plan.hash;baselineHash=digest(resumed.liveBaseline);
  }
  return {operationKind:a.operationKind,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:recordHash,missionId,missionRevision,planVersion,planHash,baselineHash,policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,reason:a.reason,computedRisk:mage?'R2':record.riskLevel,
   ...(mage?{targetPermanentId:record.ascensionProposal?.targetPermanentId??null,evidenceRefs:record.ascensionProposal?.evidenceRefs??[],...(activate?{activationPreview:service.activationPreview(ctx,a.targetId)}:{}),...(rollback?{definitionHash:record.activationReceipt?.definitionHash??null}:{})}:{tier:record.tier,question:record.question,...(review?{decision:a.decision,evidenceRefs:a.evidenceRefs}:{outcome:a.outcome,decision:a.decision,criteriaUsed:a.criteriaUsed,evidenceRefs:a.evidenceRefs})})};
 }
 function normalizedDomain(input){
  const mage=input.operationKind.startsWith('mage.')||input.operationKind.startsWith('native.')||input.operationKind.startsWith('expedition.'),review=input.operationKind==='council.review.attest';
  const common=['operationKind','targetId','targetRevision','reason','idempotencyKey'];
  if(input.operationKind.startsWith('diagnostics.')||input.operationKind.startsWith('settings.')||input.operationKind.startsWith('academy.')||input.operationKind.startsWith('forge.')){assertShape(input,[...common,'learningInput']);assertRevision(input.targetRevision);return {operationKind:input.operationKind,targetId:identifier(input.targetId),targetRevision:input.targetRevision,reason:shortText(input.reason,500),learningInput:input.learningInput};}
  if(input.operationKind.startsWith('foundation.')){assertShape(input,[...common,'foundationInput']);assertRevision(input.targetRevision);return {operationKind:input.operationKind,targetId:identifier(input.targetId),targetRevision:input.targetRevision,reason:shortText(input.reason,500),foundationInput:input.foundationInput};}
  const nativeReview=input.operationKind==='native.run'&&['reviewRequestId','reviewRevision','evidenceRefs'].some(k=>Object.hasOwn(input,k));
  const expeditionReview=['expedition.accept','expedition.human.pass','expedition.human.fail'].includes(input.operationKind);
  const fields=expeditionReview?[...common,'taskId',...(input.operationKind==='expedition.accept'?[]:['criterionId'])]:nativeReview?[...common,'reviewRequestId','reviewRevision','evidenceRefs']:mage?common:review?[...common,'decision','evidenceRefs']:[...common,'outcome','decision','criteriaUsed','evidenceRefs'];
  assertShape(input,input.operationKind==='native.run'?[...fields,'modelId','effort']:fields,fields);
  assertRevision(input.targetRevision);
  const a={operationKind:input.operationKind,targetId:identifier(input.targetId),targetRevision:input.targetRevision,reason:shortText(input.reason,500)};
  if(expeditionReview)return {...a,taskId:identifier(input.taskId),...(input.operationKind==='expedition.accept'?{}:{criterionId:identifier(input.criterionId)})};
  if(input.operationKind==='native.run'){if(input.modelId!==undefined){if(typeof input.modelId!=='string'||! /^[a-zA-Z0-9._-]{1,100}$/.test(input.modelId))fail('INVALID_INPUT','Invalid model');a.modelId=input.modelId;}if(input.effort!==undefined){if(!['low','medium','high','xhigh','max'].includes(input.effort))fail('INVALID_INPUT','Invalid effort');a.effort=input.effort;}}
  if(nativeReview){assertRevision(input.reviewRevision);if(!Array.isArray(input.evidenceRefs)||!input.evidenceRefs.length||input.evidenceRefs.length>20)fail('INSUFFICIENT_EVIDENCE','Native review requires exact evidence IDs',422);return {...a,reviewSpec:{requestId:identifier(input.reviewRequestId),revision:input.reviewRevision,evidenceRefs:input.evidenceRefs.map(x=>shortText(x,300))}};}
  if(mage)return a;
  if(review){if(!Array.isArray(input.evidenceRefs)||!input.evidenceRefs.length||input.evidenceRefs.length>20)fail('INSUFFICIENT_EVIDENCE','Review evidence required',422);return {...a,decision:shortText(input.decision,1000),evidenceRefs:input.evidenceRefs.map(x=>shortText(x,300))};}
  if(!['resolved','blocked_insufficient_evidence','blocked_non_bypassable_gate','escalated_to_supreme'].includes(input.outcome))fail('INVALID_INPUT','Invalid Council outcome');
  const bounded=(v,max)=>{if(!Array.isArray(v)||v.length>20)fail('INVALID_INPUT','Bounded list required');return v.map(x=>shortText(x,max))};
  return {...a,outcome:input.outcome,decision:shortText(input.decision,1000),criteriaUsed:bounded(input.criteriaUsed,200),evidenceRefs:bounded(input.evidenceRefs,300)};
 }
 function request(ctx,input){
  const p=principal(ctx);
  if(!input||typeof input!=='object'||(input.operationKind!==operationKind&&!domainKinds.has(input.operationKind)))fail('POLICY_DENIED','Unsupported human intent operation',403);
  const a=input.operationKind===operationKind?assertShape(input,['operationKind','missionId','taskId','reason','idempotencyKey']):input;
  const normalized=a.operationKind===operationKind?{operationKind,missionId:identifier(a.missionId),taskId:identifier(a.taskId),reason:shortText(a.reason,500)}:normalizedDomain(a);
  const requestKey=assertKey(a.idempotencyKey),requestHash=digest(normalized);
  return tx(()=>{
   const old=db.prepare('SELECT * FROM human_intents WHERE project_id=? AND request_key=?').get(p,requestKey);
   if(old){const b=view(old);if(b.requestHash!==requestHash)fail('REVISION_CONFLICT','Intent key reused with different request',409);return publicView(b)}
   const preview=snapshot(ctx,normalized),previewHash=digest(preview),at=now();
   // One live pending intent per exact preview; bounded pending set prevents flood.
   const pending=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND state='pending' AND json_extract(body,'$.expiresAt')>? ORDER BY rowid DESC LIMIT 21").all(p,at).map(view);
   const duplicate=pending.find(b=>b.preview.operationKind===preview.operationKind&&(domainKinds.has(preview.operationKind)?b.preview.targetId===preview.targetId&&b.preview.control?.taskId===preview.control?.taskId&&b.preview.control?.criterionId===preview.control?.criterionId:b.preview.missionId===preview.missionId&&b.preview.taskId===preview.taskId&&b.preview.planHash===preview.planHash));
   if(duplicate)fail('REVISION_CONFLICT','A pending intent exists for this task and plan; consult its current status',409);
   if(pending.length>=20)fail('POLICY_DENIED','Too many pending human intents',429);
   const b={schemaVersion:HUMAN_INTENT_CONTRACT_VERSION,projectId:p,intentId:'intent-'+randomUUID(),requestKey,requestHash,requestedBy:ctx.principalId,preview,previewHash,state:'pending',revision:1,createdAt:at,expiresAt:at+TTL,decision:null,receipt:null,decisionNonce:randomBytes(32).toString('hex')};
   db.prepare('INSERT INTO human_intents VALUES(?,?,?,?,?,?,?)').run(p,b.intentId,requestKey,b.state,b.revision,JSON.stringify(b),digest(b));
   return publicView(b);
  });
 }
 function read(ctx,intentId){
  const b=view(row(principal(ctx),intentId)),v=publicView(b);
  if(b.state==='approved'&&b.preview.operationKind===operationKind){
   const resumed=missions.resume(ctx,b.preview.missionId),m=resumed.mission;
   const authority=m.plan&&m.plan.tasks.some(t=>t.id===b.preview.taskId)?policyApprovals.taskAuthority(ctx,{missionId:m.missionId,taskId:b.preview.taskId,planVersion:m.planVersion,planHash:m.plan.hash}):null;
   v.currentGrant=Boolean(!resumed.baselineChanged&&authority?.authorized&&authority.approvalId===b.receipt?.approvalId&&authority.approvalHash===b.receipt?.approvalHash&&!['archived','validated','cancelled'].includes(m.state));
  }
  return v;
 }
 function current(ctx,missionId,taskId){
  const p=principal(ctx);identifier(missionId);identifier(taskId);
  const m=missions.resume(ctx,missionId).mission;
  if(!m.plan?.tasks.some(t=>t.id===taskId))return null;
  const r=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND json_extract(body,'$.preview.missionId')=? AND json_extract(body,'$.preview.taskId')=? AND json_extract(body,'$.preview.planHash')=? ORDER BY rowid DESC LIMIT 1").get(p,missionId,taskId,m.plan.hash);
  return r?read(ctx,r.intent_id):null;
 }
 function currentSummaries(ctx,resumed){
  const p=principal(ctx),m=resumed.mission;if(!m.plan)return [];
  const rows=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND json_extract(body,'$.preview.missionId')=? AND json_extract(body,'$.preview.planHash')=? ORDER BY rowid DESC LIMIT 512").all(p,m.missionId,m.plan.hash);
  const seen=new Set(),items=[];
  for(const row of rows){const b=view(row),taskId=b.preview.taskId;if(seen.has(taskId)||!m.plan.tasks.some(t=>t.id===taskId))continue;seen.add(taskId);const v=publicView(b);const a=resumed.taskAuthorities?.find(t=>t.taskId===taskId);items.push({taskId,intentId:v.intentId,state:v.state,planVersion:v.preview.planVersion,currentGrant:v.state==='approved'?Boolean(!resumed.baselineChanged&&!['archived','validated','cancelled'].includes(m.state)&&a?.authorized&&a.approvalId===v.receipt?.approvalId&&a.approvalHash===v.receipt?.approvalHash):null,approvalId:v.receipt?.approvalId??null});}
  return items;
 }
 function readForDecision(ctx,intentId){const b=view(row(principal(ctx,true),intentId));const v=publicView(b);return {...v,decisionNonce:v.decisionAllowed?b.decisionNonce??null:null};}
 function decide(ctx,input){
  const p=principal(ctx,true);
  const a=assertShape(input,['intentId','expectedRevision','previewHash','decision','decisionNonce']);
  assertRevision(a.expectedRevision);hashValue(a.previewHash);
  if(!['approve','decline'].includes(a.decision))fail('INVALID_INPUT','Explicit approve or decline required');
  return tx(()=>{
   const b=view(row(p,a.intentId));
   if(typeof b.decisionNonce!=='string'||typeof a.decisionNonce!=='string'||!/^[a-f0-9]{64}$/.test(b.decisionNonce)||!/^[a-f0-9]{64}$/.test(a.decisionNonce)||!timingSafeEqual(Buffer.from(a.decisionNonce),Buffer.from(b.decisionNonce)))fail('POLICY_DENIED','Local confirmation nonce required',403);
   if(b.previewHash!==a.previewHash)fail('REVISION_CONFLICT','Preview changed',409);
   // A repeated identical decision returns the same immutable receipt.
   if(b.state!=='pending'){
    if(b.decision===a.decision&&b.revision===a.expectedRevision+1)return publicView(b);
    fail('REVISION_CONFLICT','Intent already resolved',409);
   }
   if(b.revision!==a.expectedRevision||now()>=b.expiresAt)fail('REVISION_CONFLICT','Intent expired or changed; prepare a new preview',409);
   let receipt=null;
   if(a.decision==='approve'){
    const live=snapshot(ctx,b.preview);
    if(digest(live)!==b.previewHash)fail('REVISION_CONFLICT','Mission, baseline, policy or prior grant changed',409);
    if(live.control&&live.operationKind.startsWith('expedition.')){
     receipt={kind:'canonical_expedition_control',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind==='expedition.integration'){
     receipt={kind:'canonical_integration_authorization',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind==='expedition.contribution'){
     receipt={kind:'canonical_contribution_authorization',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind.startsWith('diagnostics.')||live.operationKind.startsWith('settings.')||live.operationKind.startsWith('academy.')||live.operationKind.startsWith('forge.')){
     receipt={kind:'canonical_learning_authorization',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind.startsWith('foundation.')){
     receipt={kind:'canonical_foundation_authorization',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind.startsWith('native.')){
     receipt={kind:live.operationKind==='native.run'?'canonical_native_run_authorization':live.operationKind==='native.cancel'?'canonical_native_cancel_authorization':'canonical_native_reconcile_authorization',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind.startsWith('mage.projection.')){
     receipt={kind:'canonical_projection_authorization',targetId:live.targetId,targetHash:live.targetHash,authority:ctx.principalId,executionAuthorized:false};
    }else if(live.operationKind==='council.review.attest'){
     const result=council.attestHumanReview(ctx,{requestId:live.targetId,expectedRevision:live.targetRevision,recommendation:live.decision,reason:live.reason,evidenceRefs:live.evidenceRefs});
     receipt={kind:'canonical_human_review_attestation',targetId:live.targetId,targetRevision:result.revision,targetHash:result.requestHash,state:result.state,authority:ctx.principalId,executionAuthorized:false};
    }else if(domainKinds.has(live.operationKind)){
     const mage=live.operationKind.startsWith('mage.ascension.');
     const args={temporaryId:live.targetId,expectedRevision:live.targetRevision,reason:live.reason};
     const result=mage?(live.operationKind==='mage.ascension.activate'?temporaryMages.activateAscension(ctx,{...args,expectedPreviewHash:live.activationPreview.previewHash}):live.operationKind==='mage.ascension.rollback'?temporaryMages.rollbackAscension(ctx,args):temporaryMages.approveAscension(ctx,args)):council.resolveRequest(ctx,{requestId:live.targetId,expectedRevision:live.targetRevision,decision:live.decision,outcome:live.outcome,criteriaUsed:live.criteriaUsed,reason:live.reason,evidenceRefs:live.evidenceRefs});
     receipt={kind:mage?(live.operationKind==='mage.ascension.activate'?'canonical_ascension_activation':live.operationKind==='mage.ascension.rollback'?'canonical_ascension_rollback':'canonical_ascension_approval'):'canonical_council_resolution',targetId:live.targetId,targetRevision:result.revision,targetHash:result.recordHash??result.requestHash,state:result.state,authority:ctx.principalId,executionAuthorized:false};
    }else{
    const policyReceipt=requireCoreAction(ctx,{operationKind:'delegation.reserve',missionId:live.missionId,planVersion:live.planVersion,targetHash:live.targetHash});
    const grant=policyApprovals.grantTask(ctx,live);
    receipt={kind:'canonical_task_grant',approvalId:grant.approvalId,approvalHash:grant.approvalHash,policyReceipt,authority:ctx.principalId};
    }
   }
   const next={...b,state:a.decision==='approve'?'approved':'declined',revision:b.revision+1,decision:a.decision,decidedAt:now(),decidedBy:ctx.principalId,receipt};
   const result=db.prepare('UPDATE human_intents SET state=?,revision=?,body=?,body_hash=? WHERE project_id=? AND intent_id=? AND revision=?').run(next.state,next.revision,JSON.stringify(next),digest(next),p,b.intentId,b.revision);
   if(Number(result.changes)!==1)fail('REVISION_CONFLICT','Intent changed',409);
   return publicView(next);
  });
 }
 function pendingForMission(ctx,m){
  const p=principal(ctx);if(!m.plan||['archived','validated','cancelled'].includes(m.state))return {items:[],truncated:false};
  const rows=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND json_extract(body,'$.preview.missionId')=? AND json_extract(body,'$.preview.planHash')=? ORDER BY rowid DESC LIMIT 513").all(p,m.missionId,m.plan.hash);
  const seen=new Set(),items=[];
  for(const entry of rows.slice(0,512)){const b=view(entry),taskId=b.preview.taskId;if(seen.has(taskId)||!m.plan.tasks.some(t=>t.id===taskId))continue;seen.add(taskId);const v=publicView(b);if(v.state==='pending'||v.state==='expired')items.push({intentId:v.intentId,taskId,state:v.state,planVersion:v.preview.planVersion});}
  return {items:items.slice(0,30),truncated:rows.length>512||items.length>30};
 }
 function pendingDomain(ctx){
  const p=principal(ctx);
  const rows=db.prepare("SELECT * FROM human_intents WHERE project_id=? AND state='pending' AND json_extract(body,'$.expiresAt')>? AND json_extract(body,'$.preview.operationKind') IN ('mage.ascension.approve','mage.ascension.activate','mage.ascension.rollback','council.resolve','mage.projection.install','mage.projection.rollback','council.review.attest','native.run','native.cancel','native.reconcile','expedition.contribution','expedition.integration','expedition.resume','expedition.release','expedition.reject','expedition.preserve','expedition.replan','expedition.unity.editmode','expedition.unity.playmode','expedition.unity.compile','expedition.accept','expedition.human.pass','expedition.human.fail','expedition.validate','expedition.archive','expedition.reconcile','expedition.publish','expedition.unity.probe','foundation.approve','foundation.decision','foundation.materialize','foundation.activate','foundation.evolution.apply','foundation.evolution.rollback','foundation.evolution.reject','diagnostics.reconcile_readonly','settings.preferences','settings.metrics','settings.invocations','academy.baseline','academy.suite.prepare','academy.eval.trial','academy.gate.prepare','academy.link.tool','forge.suite.prepare','academy.curate','academy.successor','academy.candidate.approve','academy.candidate.install','academy.candidate.rollback','academy.candidate.activate','academy.gate.review','academy.gate.variants','academy.gate.protocol','academy.gate.observe','academy.gate.final','forge.disposition','forge.promote','forge.trial','forge.use.review','forge.use.execute') ORDER BY rowid DESC LIMIT 21").all(p,now());
  return {items:rows.slice(0,20).map(view).map(publicView),truncated:rows.length>20};
 }
 return {request,read,current,currentSummaries,pendingForMission,pendingDomain,readForDecision,decide};
}
