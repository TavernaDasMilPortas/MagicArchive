import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
export const learningOperations=["diagnostics.reconcile_readonly","settings.preferences","settings.metrics","settings.invocations","academy.baseline","academy.suite.prepare","academy.eval.trial","academy.gate.prepare","academy.link.tool","forge.suite.prepare","academy.curate","academy.successor","academy.candidate.approve","academy.candidate.install","academy.candidate.rollback","academy.candidate.activate","academy.gate.review","academy.gate.variants","academy.gate.protocol","academy.gate.observe","academy.gate.final","forge.disposition","forge.promote","forge.trial","forge.use.review","forge.use.execute"];
export function openLearningWorkbench(db,{curation,history,gate,activation,successors,evaluations,forge,trials,uses,arsenal,candidatesFor,prepareSuccessor,installAcademy,rollbackAcademy,approveCandidate,activateCandidate,rootFor,diffFor,blocked,settings=null,diagnostics=null}){
 db.exec('CREATE TABLE IF NOT EXISTS learning_intent_effects(project_id TEXT NOT NULL,intent_id TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,intent_id))');
 const principal=ctx=>{if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Project principal required',403);return identifier(ctx.projectId)};
 // Private creator-only services are consulted internally for bounded metadata.
 // No private suite cases, full source, credentials or raw gate observations are exposed to the app.
 const local=p=>({projectId:p,kind:'local_user',principalId:'local-user'});
 const candidate=(p,id)=>{const c=candidatesFor(p).find(x=>x.candidateId===id);if(!c)fail('NOT_FOUND','Candidate not found',404);return c};
 const gateSummary=g=>({gateId:g.gateId,gateHash:g.gateHash,revision:g.revision,state:g.state,spec:g.spec,candidatePackageHash:g.candidatePackageHash,remainingBlockers:g.remainingBlockers,comparison:g.evidence?.comparison?{heldoutGain:g.evidence.comparison.heldoutGain,heldoutCount:g.evidence.comparison.heldoutCount,heldoutPassed:g.evidence.comparison.heldoutPassed,regressionCount:g.evidence.comparison.regressions?.length??0,criticalFailureCount:g.evidence.comparison.criticalFailed?.length??0}:null,preparedVariants:g.preparedVariants??null,protocolHash:g.behavior?.protocolHash??null,receiptHash:g.behavior?.receiptHash??null,caseCount:g.behavior?.cases?.length??0,eligibleForLocalInstall:g.eligibleForLocalInstall,hostInvocationVerified:false});
 function read(ctx,{section='academy',offset=0,limit=15}={}){
  const p=principal(ctx),u=local(p);if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>20)fail('INVALID_INPUT','Invalid page');
  if(section==='academy'){const items=history.list(ctx).items.map(x=>({entityId:x.entityId,kind:x.kind,version:x.version,snapshotHash:x.snapshotHash,packageHash:x.packageHash,parents:x.parents,reason:x.reason,reviewContext:x.reviewContext,state:x.state,files:x.files}));const gates=gate.list(u).items.map(g=>({...gateSummary(g),caseIds:g.behavior?.cases?.map(c=>c.id)??[]}));return {projectId:p,section,curation:curation.list(ctx,{offset,limit}),evaluation:{suites:evaluations.list(u).suites.slice(offset,offset+limit),trials:evaluations.list(u).trials.slice(offset,offset+limit)},versions:items.slice(offset,offset+limit),gates:gates.slice(offset,offset+limit),candidates:candidatesFor(p).slice(offset,offset+limit).map(c=>({candidateId:c.candidateId,version:c.version,revision:c.revision,state:c.state,packageHash:c.packageHash,installedRecord:c.installedRecord??null,decision:c.decision??null})),nextOffset:Math.max(items.length,gates.length,candidatesFor(p).length,evaluations.list(u).suites.length,evaluations.list(u).trials.length)>offset+limit?offset+limit:null};}
  if(section==='forge'){const tools=forge.list(ctx).items;return {projectId:p,section,tools:tools.slice(offset,offset+limit).map(t=>{try{const v=forge.read(ctx,t.toolId,t.version);return {...t,manifest:v.manifest,files:v.files,arsenal:arsenal.status(ctx,t).state}}catch{return {...t,integrity:'unavailable'}}}),trials:trials.list(u).items.slice(offset,offset+limit).map(t=>({trialId:t.trialId,trialHash:t.trialHash,toolId:t.toolId,toolVersion:t.toolVersion,packageHash:t.packageHash,status:t.status,allCasesPassed:t.allCasesPassed??false,environmentHash:t.environmentHash??null})),suites:trials.listSuites(u).items.slice(offset,offset+limit),uses:uses.list(u).items.slice(offset,offset+limit).map(x=>({useId:x.useId,useHash:x.useHash,revision:x.revision,state:x.state,missionId:x.missionId,toolId:x.toolId,toolVersion:x.toolVersion,packageHash:x.packageHash,purpose:x.purpose,input:x.input,approval:x.approval?{trialId:x.approval.trialId,expiresAt:x.approval.expiresAt}:null})),nextOffset:tools.length>offset+limit||trials.list(u).items.length>offset+limit||trials.listSuites(u).items.length>offset+limit||uses.list(u).items.length>offset+limit?offset+limit:null};}
  fail('INVALID_INPUT','Unknown workbench section');
 }
 function detail(ctx,input){const p=principal(ctx),u=local(p);assertShape(input,['kind','id','version','packageHash','query'],['kind']);
  if(input.kind==='baseline'){const pr=history.baselinePreview(u,{entityId:input.id,kind:input.version,role:input.query});return {...pr,projectId:p};}
  if(input.kind==='search')return arsenal.search(ctx,{query:input.query});
  if(input.kind==='tool'){const t=forge.read(ctx,input.id,input.version);return {projectId:p,tool:t,promotion:arsenal.preview(ctx,{toolId:t.toolId,version:t.version,packageHash:t.packageHash}),arsenal:arsenal.status(ctx,t),history:forge.history(ctx,t.toolId,t.version)};}
  if(input.kind==='entity'){const a=history.read(ctx,input.id,input.version);return {projectId:p,entity:a,activation:activation.read(u,input.id)};}
  if(input.kind==='candidate'){const c=candidate(p,input.id);const d=diffFor(p,c.candidateId,c.version);return {projectId:p,candidate:{candidateId:c.candidateId,version:c.version,revision:c.revision,state:c.state,packageHash:c.packageHash,installedRecord:c.installedRecord??null},diff:{computedHash:d.computedHash,integrityOk:d.integrityOk,files:d.diff.map(f=>({relativePath:f.relativePath,action:f.action,baseHash:f.baseHash??null,nextHash:f.nextHash??null,preview:typeof f.preview==='string'?f.preview.slice(0,1000):null}))},activation:activation.read(u,input.id)};}
  fail('INVALID_INPUT','Unknown detail');
 }
 function preview(ctx,a){
  const p=principal(ctx),u=local(p),v=a.learningInput,op=a.operationKind;identifier(a.targetId);
  if(!learningOperations.includes(op)||!v||typeof v!=='object'||Array.isArray(v)||Buffer.byteLength(JSON.stringify(v))>196608)fail('INVALID_INPUT','Invalid learning action');
  let proof;
  if(op==='diagnostics.reconcile_readonly'){if(!diagnostics)fail('CAPABILITY_UNAVAILABLE','Diagnostics unavailable',503);proof=diagnostics.preview(ctx,a);}
  else if(op.startsWith('settings.')){if(!settings)fail('CAPABILITY_UNAVAILABLE','Settings unavailable',503);proof=settings.preview(ctx,a);}
  else if(op==='academy.baseline'){
   assertShape(v,['kind','role']);const pr=history.baselinePreview(u,{entityId:a.targetId,...v});if(a.targetRevision!==pr.version)fail('REVISION_CONFLICT','Baseline version changed',409);proof=pr;
  }else if(op==='academy.suite.prepare'||op==='forge.suite.prepare'){
   assertShape(v,['suiteId','expectedVersion','version','packageHash'],['suiteId','expectedVersion','version','packageHash']);identifier(v.suiteId);
   if(!Number.isSafeInteger(v.expectedVersion)||v.expectedVersion<0||a.targetRevision!==v.expectedVersion+1)fail('INVALID_INPUT','Exact next suite revision required');
   const t=op==='forge.suite.prepare'?forge.read(ctx,a.targetId,v.version):history.read(ctx,a.targetId,v.version);if(t.packageHash!==hashValue(v.packageHash))fail('REVISION_CONFLICT','Exact package required',409);
   if(op==='forge.suite.prepare'&&t.state!=='staged_review_only')fail('POLICY_DENIED','Inactive package',403);
   const all=op==='forge.suite.prepare'?trials.listSuites(u).items:evaluations.list(u).suites;
   const latest=Math.max(0,...all.filter(s=>s.suiteId===v.suiteId).map(s=>s.version));if(latest!==v.expectedVersion)fail('REVISION_CONFLICT','Suite version changed',409);
   proof={suiteId:v.suiteId,version:a.targetRevision,toolId:op==='forge.suite.prepare'?t.toolId:null,toolVersion:op==='forge.suite.prepare'?t.version:null,entityId:op==='academy.suite.prepare'?t.entityId:null,packageHash:t.packageHash,privateAuthoringRequired:true};
  }else if(op==='academy.eval.trial'){
   assertShape(v,['suiteId','suiteVersion','suiteHash','packageHash']);const t=history.read(ctx,a.targetId,a.targetRevision),s=evaluations.suiteInfo(u,v.suiteId,v.suiteVersion);if(t.packageHash!==hashValue(v.packageHash)||s.suiteHash!==hashValue(v.suiteHash)||s.entityId!==t.entityId)fail('REVISION_CONFLICT','Exact suite and archive required',409);proof={entityId:t.entityId,version:t.version,packageHash:t.packageHash,suite:s};
  }else if(op==='academy.gate.prepare'){
   assertShape(v,['baseline','candidate','baselineTrialId','candidateTrialId']);if(a.targetRevision!==1)fail('INVALID_INPUT','New gate requires revision one');const b=history.read(ctx,v.baseline.entityId,v.baseline.version),c=history.read(ctx,v.candidate.entityId,v.candidate.version);
   const bt=evaluations.read(u,v.baselineTrialId),ct=evaluations.read(u,v.candidateTrialId);
   if(b.snapshotHash!==v.baseline.snapshotHash||c.snapshotHash!==v.candidate.snapshotHash||b.packageHash!==bt.packageHash||c.packageHash!==ct.packageHash||bt.suiteHash!==ct.suiteHash||b.entityId!==c.entityId)fail('REVISION_CONFLICT','Exact comparable archives and trials required',409);proof={baseline:v.baseline,candidate:v.candidate,baselineTrialId:bt.trialId,candidateTrialId:ct.trialId,suiteHash:bt.suiteHash};
  }else if(op==='academy.link.tool'){
   assertShape(v,['expectedRecordHash','tool']);const c=curation.read(ctx,a.targetId),t=forge.read(ctx,v.tool.toolId,v.tool.version);if(c.revision!==a.targetRevision||c.recordHash!==hashValue(v.expectedRecordHash)||c.state!=='accepted_for_staging'||t.packageHash!==hashValue(v.tool.packageHash)||t.state!=='staged_review_only')fail('REVISION_CONFLICT','Exact accepted learning and staged tool required',409);proof={recordHash:c.recordHash,tool:v.tool};
  }else if(op==='academy.curate'||op==='academy.successor'){
   const c=curation.read(ctx,a.targetId);if(c.revision!==a.targetRevision||c.recordHash!==hashValue(v.expectedRecordHash))fail('REVISION_CONFLICT','Learning record changed',409);
   if(op==='academy.curate'&&['incorporated','superseded','obsolete','redundant'].includes(v.decision)){
    assertShape(v,['expectedRecordHash','decision','evidence'],['expectedRecordHash','decision']);
    if(c.state!=='accepted_for_staging')fail('INVALID_TRANSITION','Accepted proposal required',422);
    proof={recordHash:c.recordHash,decision:v.decision,evidence:curation.reconciliation(ctx,v),state:c.state};
   }else if(op==='academy.curate'){assertShape(v,['expectedRecordHash','decision','expectedRelatedHash','replaces'],['expectedRecordHash','decision']);if(!['awaiting_review','deferred'].includes(c.state)||!['incorporate','replace','archive','reject','defer','accept_for_staging'].includes(v.decision))fail('INVALID_TRANSITION','Current reviewable proposal required',422);proof={recordHash:c.recordHash,decision:v.decision,assessment:c.curationAssessment,state:c.state};}
   else{const req={...v,proposalId:a.targetId,expectedRevision:a.targetRevision,reason:a.reason};delete req.expectedPreviewHash;const pr=successors.preview(u,req);proof={previewHash:pr.previewHash,packageHash:pr.packageHash,parent:pr.parent,kind:pr.kind,changes:pr.changes,impact:pr.impact,risks:pr.risks};}
  }else if(op.startsWith('academy.candidate.')){
   const c=candidate(p,a.targetId);if(c.revision!==a.targetRevision||c.packageHash!==hashValue(v.packageHash)||c.version!==v.version)fail('REVISION_CONFLICT','Candidate changed',409);
   const d=diffFor(p,c.candidateId,c.version),action=op.split('.').at(-1);
   if(!d.integrityOk||d.computedHash!==c.packageHash)fail('INTEGRITY_FAILED','Staged package changed',422);
   const allowed={approve:['reviewed'],install:['approved'],rollback:['installed','activated'],activate:['installed']};
   if(!allowed[action]?.includes(c.state))fail('INVALID_TRANSITION','Candidate action not available',422);
   if(action==='approve'&&c.decision!=='recommend_approve')fail('POLICY_DENIED','Independent review recommendation required',403);
   let binding=null;if(action==='install'||action==='approve'){binding=gate.requireInstall(u,{candidateId:c.candidateId,packageHash:c.packageHash,gateId:v.gateId,gateHash:v.gateHash,replacesExisting:!!(c.successorOf||c.curatedSuccessor)||d.diff.some(f=>f.action==='modify')});}
   if(action==='rollback'&&c.installedRecord?.operationId!==v.operationId)fail('REVISION_CONFLICT','Current installation required',409);
   if(action==='activate'){activation.requireInstalled(u,{candidateId:c.candidateId,version:c.version,packageHash:c.packageHash});shortText(v.hostDefinitionId,500);shortText(v.evidence,1000);}
   proof={candidateId:c.candidateId,version:c.version,revision:c.revision,state:c.state,packageHash:c.packageHash,gate:binding,files:d.diff.map(f=>({path:f.relativePath,action:f.action,baseHash:f.baseHash??null,nextHash:f.nextHash??null})),operationId:v.operationId??null,hostInvocationVerified:false};
  }else if(op.startsWith('academy.gate.')){
   const g=gate.read(u,a.targetId);if(g.revision!==a.targetRevision||g.gateHash!==hashValue(v.expectedGateHash))fail('REVISION_CONFLICT','Gate changed',409);
   const state={review:'review_pending',variants:'static_reviewed_behavior_blocked',protocol:'static_reviewed_behavior_blocked',observe:'behavior_preregistered',final:'behavior_recorded'}[op.split('.').at(-1)];
   if(g.state!==state)fail('INVALID_TRANSITION','Gate stage changed',422);
   proof=gateSummary(g);
  }else if(op==='forge.disposition'||op==='forge.promote'){
   const t=forge.read(ctx,a.targetId,v.version);if(t.packageHash!==hashValue(v.packageHash)||t.disposition.revision+1!==a.targetRevision)fail('REVISION_CONFLICT','Tool disposition changed',409);
   if(op==='forge.disposition'){assertShape(v,['version','packageHash','action']);if(!['quarantine','retire'].includes(v.action)||t.state==='retired'||t.state===(v.action==='quarantine'?'quarantined':'retired'))fail('INVALID_TRANSITION','Disposition unavailable',422);proof={toolId:t.toolId,version:t.version,packageHash:t.packageHash,disposition:t.disposition,action:v.action};}
   else{const pr=arsenal.preview(ctx,{toolId:t.toolId,version:t.version,packageHash:t.packageHash});if(!pr.eligibleForHumanReview||pr.previewHash!==v.expectedPreviewHash)fail('POLICY_DENIED','Exact eligible Arsenal preview required',403);proof=pr;}
  }else if(op==='forge.trial'){
   const s=trials.suiteInfo(u,a.targetId,v.suiteVersion);if(s.version!==a.targetRevision||s.suiteHash!==hashValue(v.expectedSuiteHash))fail('REVISION_CONFLICT','Suite changed',409);identifier(v.trialId);proof=s;
  }else if(op.startsWith('forge.use.')){
   const x=uses.read(ctx,a.targetId);if(x.revision!==a.targetRevision||x.useHash!==hashValue(v.expectedUseHash))fail('REVISION_CONFLICT','Mission use changed',409);
   if(op==='forge.use.review'){if(x.state!=='proposed')fail('INVALID_TRANSITION','Proposed use required',422);const t=trials.verifyReceipt(p,v.trialId,v.trialHash);if(t.toolId!==x.toolId||t.toolVersion!==x.toolVersion||t.packageHash!==x.packageHash)fail('POLICY_DENIED','Exact package receipt required',403);}
   else if(x.state!=='approved_once')fail('INVALID_TRANSITION','One-shot review required',422);
   proof={useId:x.useId,useHash:x.useHash,missionId:x.missionId,planHash:x.planHash,toolId:x.toolId,toolVersion:x.toolVersion,packageHash:x.packageHash,input:x.input,purpose:x.purpose,approval:x.approval??null,trialId:v.trialId??null,trialHash:v.trialHash??null};
  }else fail('INVALID_INPUT','Unknown action');
  return {operationKind:op,targetId:a.targetId,targetRevision:a.targetRevision,targetHash:digest(proof),learningInput:v,learning:proof,reason:a.reason,missionId:null,computedRisk:'R3',policyVersion:corePolicyVersion,policyDigest:corePolicyDigest};
 }
 function privateReview(ctx,intent){const p=principal(ctx);if(ctx.kind!=='local_user')fail('POLICY_DENIED','Local creator only',403);const a=intent.preview,op=a.operationKind,proof=a.learning;
  if(op==='academy.suite.prepare')return {privateAuthoring:true,format:'object with description and cases (id, split, critical, path, check, expected)'};
  if(!op.startsWith('forge.')||!['forge.promote','forge.trial','forge.use.review','forge.use.execute','forge.suite.prepare'].includes(op))return null;
  const tid=proof.toolId,version=proof.toolVersion??proof.version;if(!tid||!version)return null;
  const t=forge.read(ctx,tid,version);if(t.packageHash!==proof.packageHash)fail('REVISION_CONFLICT','Source changed',409);
  return {manifest:t.manifest,files:t.files.map(f=>forge.source(ctx,tid,version,f.path)),privateSuite:op==='forge.trial'?trials.privateSuite(ctx,a.targetId,a.learningInput.suiteVersion):null,privateAuthoring:op==='forge.suite.prepare',format:op==='forge.suite.prepare'?'object with cases (id, split, critical, input, expected)':null};
 }
 function effect(ctx,intent){const p=principal(ctx),r=db.prepare('SELECT * FROM learning_intent_effects WHERE project_id=? AND intent_id=?').get(p,intent.intentId);if(!r)return {state:intent.state==='approved'?'approved_not_applied':'not_applied'};const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.state!==r.state||b.intentId!==intent.intentId)fail('INTEGRITY_FAILED','Effect journal changed',422);return b;}
 function save(p,id,state,extra={}){const b={intentId:id,state,...extra};db.prepare('INSERT INTO learning_intent_effects VALUES(?,?,?,?,?) ON CONFLICT(project_id,intent_id) DO UPDATE SET state=excluded.state,body=excluded.body,body_hash=excluded.body_hash').run(p,id,state,JSON.stringify(b),digest(b));return b;}
 async function apply(ctx,intent,privateInput=null){const p=principal(ctx);if(ctx.kind!=='local_user'||intent.projectId!==p||intent.state!=='approved'||intent.receipt?.kind!=='canonical_learning_authorization')fail('POLICY_DENIED','Approved local intent required',403);
  const old=effect(ctx,intent);if(old.state!=='approved_not_applied')return old;
  if(Date.now()>=intent.expiresAt||digest(preview(ctx,intent.preview))!==intent.previewHash)fail('REVISION_CONFLICT','Review changed or expired',409);
  const a=intent.preview,v=a.learningInput,op=a.operationKind,id=a.targetId,rev=a.targetRevision,reason=a.reason;
  requireCoreAction(ctx,{operationKind:op,targetHash:a.targetHash});
  if(blocked(p,op))fail('RECOVERY_REQUIRED','Conflicting operation or recovery pending',409);
  const authoring=['academy.suite.prepare','forge.suite.prepare'].includes(op);
  if(authoring&&(!privateInput||typeof privateInput!=='object'||Array.isArray(privateInput)||Buffer.byteLength(JSON.stringify(privateInput))>196608))fail('INVALID_INPUT','Private suite data required in trusted local window');
  if(!authoring&&privateInput!==null)fail('INVALID_INPUT','Unexpected private input');
  const audit={operationKind:op,...(authoring?{privateInputHash:digest(privateInput)}:{})};
  save(p,intent.intentId,'applying',audit);
  try{let result;
   if(op==='diagnostics.reconcile_readonly')result=diagnostics.apply(ctx,a);
   else if(op.startsWith('settings.'))result=settings.apply(ctx,a);
   else if(op==='academy.baseline')result=history.captureBaseline(ctx,{entityId:id,...v,expectedPreviewHash:a.learning.previewHash,reason,confirm:true});
   else if(op==='academy.suite.prepare'){assertShape(privateInput,['description','cases']);result=evaluations.prepare(ctx,{expectedVersion:v.expectedVersion,suite:{suiteId:v.suiteId,entityId:id,description:privateInput.description,cases:privateInput.cases}});}
   else if(op==='forge.suite.prepare'){assertShape(privateInput,['cases']);result=trials.prepare(ctx,{suiteId:v.suiteId,expectedVersion:v.expectedVersion,toolId:id,toolVersion:v.version,expectedPackageHash:v.packageHash,cases:privateInput.cases});}
   else if(op==='academy.eval.trial')result=evaluations.trial(ctx,{suiteId:v.suiteId,suiteVersion:v.suiteVersion,candidateId:id,candidateVersion:rev,expectedHash:v.packageHash});
   else if(op==='academy.gate.prepare')result=gate.prepare(ctx,{...v,gateId:id});
   else if(op==='academy.link.tool')result=curation.linkTool(ctx,{...v,proposalId:id,expectedRevision:rev,reason});
   else if(op==='academy.curate')result=curation.review(ctx,{...v,proposalId:id,expectedRevision:rev,reason});
   else if(op==='academy.successor')result=prepareSuccessor(p,{...v,proposalId:id,expectedRevision:rev,reason,expectedPreviewHash:a.learning.previewHash});
   else if(op==='academy.candidate.approve')result=approveCandidate(p,{...v,candidateId:id,expectedCandidateRevision:rev,reason});
   else if(op==='academy.candidate.install')result=installAcademy(p,{...v,candidateId:id,expectedCandidateRevision:rev,expectedHash:v.packageHash,overwriteConflicts:false});
   else if(op==='academy.candidate.rollback')result=rollbackAcademy(p,{operationId:v.operationId,expectedCandidateRevision:rev,expectedHash:v.packageHash,reason,force:false});
   else if(op==='academy.candidate.activate')result=activateCandidate(p,{...v,candidateId:id,expectedCandidateRevision:rev,reason});
   else if(op.startsWith('academy.gate.')){const args={...v,gateId:id,expectedRevision:rev};const action=op.split('.').at(-1);if(action==='review')result=gate.review(ctx,{...args,reason});else if(action==='variants')result=gate.prepareVariants(ctx,{...args,confirmPrepare:true});else if(action==='protocol')result=gate.preregister(ctx,args);else if(action==='observe')result=gate.recordBehavior(ctx,{...args,confirmIndependentObservation:true});else result=gate.reviewBehavior(ctx,{...args,reason});}
   else if(op==='forge.disposition')result=forge.setDisposition(ctx,{toolId:id,version:v.version,expectedPackageHash:v.packageHash,expectedRevision:rev-1,action:v.action,reason});
   else if(op==='forge.promote')result=await arsenal.promote(ctx,{toolId:id,version:v.version,packageHash:v.packageHash,expectedPreviewHash:v.expectedPreviewHash,reason,confirmSourceLicensePermissions:true});
   else if(op==='forge.trial')result=await trials.run(ctx,{trialId:v.trialId,suiteId:id,suiteVersion:v.suiteVersion,expectedSuiteHash:v.expectedSuiteHash,confirmLocalSandbox:true});
   else if(op==='forge.use.review')result=uses.review(ctx,{...v,useId:id,expectedRevision:rev,reason,confirmSourceLicenseAndInput:true});
   else if(op==='forge.use.execute')result=await uses.execute(ctx,{useId:id,expectedRevision:rev,expectedUseHash:v.expectedUseHash});
   else fail('INVALID_INPUT','Unknown operation');
   // Store only a bounded receipt projection; never leak source or heldout cases.
   return save(p,intent.intentId,'effect_recorded',{...audit,resultState:result.state??result.status??result.lifecycle?.state??'recorded',resultHash:digest(result),recordId:result.gateId??result.operationId??result.trialId??result.useId??result.proposalId??null,executionAuthorized:false});
  }catch(err){save(p,intent.intentId,'recovery_required',{...audit,code:err.code??'EFFECT_FAILED',message:String(err.message).slice(0,500)});throw err;}
 }
 function recoverInterrupted(){for(const r of db.prepare("SELECT * FROM learning_intent_effects WHERE state='applying'").all()){const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.intentId!==r.intent_id||b.state!==r.state)fail('INTEGRITY_FAILED','Learning journal changed',422);const {intentId,state,...rest}=b;save(r.project_id,intentId,'recovery_required',{...rest,code:'INTERRUPTED_EFFECT',message:'Inspect domain receipts before any new decision; no automatic retry.'})}}
 function attention(ctx){const p=principal(ctx),u=local(p),items=[];const add=(kind,id,title,state,detail,priority=2)=>items.push({kind,id,title,state,detail,priority});
  for(const g of gate.list(u).items.filter(g=>['review_pending','static_reviewed_behavior_blocked','behavior_preregistered','behavior_recorded'].includes(g.state)))add('learning',g.gateId,'Gate de graduação',g.state,'Academia: revisar evidências');
  for(const c of candidatesFor(p).filter(c=>['reviewed','approved','installed'].includes(c.state)))add('learning',c.candidateId,'Candidata '+c.candidateId,c.state,'Academia: revisar versão e instalação');
  for(const x of uses.list(u).items.filter(x=>['proposed','approved_once','running','recovery_required'].includes(x.state)))add('tool',x.useId,'Uso de '+x.toolId,x.state,'Forja: revisar autorização ou recibo',x.state==='recovery_required'?0:2);
  for(const x of arsenal.pending(ctx))add('tool',x.attemptId,'Promoção de '+x.toolId,x.state,'Forja: inspecionar isolamento',0);
  for(const r of db.prepare("SELECT * FROM learning_intent_effects WHERE project_id=? AND state IN ('applying','recovery_required') LIMIT 81").all(p)){const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.intentId!==r.intent_id||b.state!==r.state)fail('INTEGRITY_FAILED','Learning journal changed',422);add('intent',r.intent_id,'Efeito de decisão',r.state,'Inspecionar recibo; não repetir automaticamente',0);}
  for(const r of db.prepare("SELECT evolution_id,state FROM foundation_incremental_journals WHERE project_id=? AND state IN ('prepared','rolling_back','rollback_conflict') LIMIT 81").all(p))add('foundation',r.evolution_id,'Evolução da Fundação',r.state,'Revisar journal antes de nova escrita',0);
  return {items:items.slice(0,80),truncated:items.length>80};}
 const hasUnsettled=()=>!!db.prepare("SELECT 1 FROM learning_intent_effects WHERE state='applying' LIMIT 1").get();
 return {read,detail,preview,privateReview,apply,effect,recoverInterrupted,attention,hasUnsettled};
}
