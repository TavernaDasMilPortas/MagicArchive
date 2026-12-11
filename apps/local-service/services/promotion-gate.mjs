import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {promotionPaths} from '../../../packages/project-kit/academy/promotion-paths.mjs';
const POLICY={version:'academy-promotion-v1',riskByKind:{skill:'R2',agent:'R2',workflow:'R2',custom_agent:'R2',dossier:'R2',rule:'R4',decree:'R4'},requireHeldoutGain:true,requireAllHeldout:true,requireNoRegressions:true,requireBehavioralEvidence:true,automaticActivation:false};
export function openPromotionGate(db,{history,evaluations,worktrees,missions,curationFor,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Promotion gate requires independent local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const latest=(p,id)=>db.prepare('SELECT * FROM academy_promotion_gate_revisions WHERE project_id=? AND gate_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id));
 function view(r){if(!r)fail('NOT_FOUND','Promotion gate not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.gateId!==r.gate_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Gate changed',422);return {...b,gateHash:r.body_hash,promotionAuthorized:false,eligibleForLocalInstall:b.state==='behavior_reviewed_human_attested',remainingBlockers:[...b.evidence.blockers.filter(x=>x!=='independent_behavioral_gate_unavailable'),...(b.state==='behavior_reviewed_human_attested'?[]:b.behavior?.record?.blockers?.length?b.behavior.record.blockers:['behavioral_review_pending'])],candidatePackageHash:db.prepare('SELECT package_hash FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?').get(b.projectId,b.spec.candidate.entityId,b.spec.candidate.version)?.package_hash??null,activationAuthorized:false}}
 function put(b){db.prepare('INSERT INTO academy_promotion_gate_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.gateId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.gateId))}
 function archive(ctx,ref){
  assertShape(ref,['entityId','version','snapshotHash']);const a=history.read(ctx,identifier(ref.entityId),ref.version);
  if(a.state==='retired_review_only'||a.snapshotHash!==hashValue(ref.snapshotHash))fail('REVISION_CONFLICT','Exact unretired archive required',409);return a;
 }
 function observe(ctx,spec){
  const p=user(ctx),b=archive(ctx,spec.baseline),c=archive(ctx,spec.candidate);
  if(b.entityId!==c.entityId||b.kind!==c.kind||b.role!==c.role||b.version>=c.version||!c.parents.some(x=>x.entityId===b.entityId&&x.version===b.version&&x.snapshotHash===b.snapshotHash))fail('INVALID_INPUT','Candidate must be newer exact successor of baseline');
  if(db.prepare('SELECT MAX(version) AS v FROM academy_entity_versions WHERE project_id=? AND entity_id=?').get(p,c.entityId).v!==c.version)fail('REVISION_CONFLICT','Candidate no longer latest archived version',409);
  let learningBinding=null;
  if(c.reviewContext){
   if(!curationFor)fail('CAPABILITY_UNAVAILABLE','Curated successor requires Academy source validation',503);
   const linked=curationFor(ctx,c.reviewContext.proposalId);
   if(linked.state!=='candidate_linked'||linked.candidate?.snapshotHash!==c.snapshotHash||linked.candidate?.packageHash!==c.packageHash||linked.candidate?.linkedFromRecordHash!==c.reviewContext.recordHash)fail('REVISION_CONFLICT','Curated successor source changed',409);
   learningBinding={proposalId:linked.proposalId,revision:linked.revision,recordHash:linked.recordHash,sourceRecordHash:c.reviewContext.recordHash};
  }
  const bt=evaluations.verifyTrial(ctx,spec.baselineTrialId),ct=evaluations.verifyTrial(ctx,spec.candidateTrialId);
  if(bt.entityId!==b.entityId||ct.entityId!==c.entityId||bt.candidateVersion!==b.version||ct.candidateVersion!==c.version||bt.packageHash!==b.packageHash||ct.packageHash!==c.packageHash)fail('INVALID_INPUT','Trial version/archive mismatch');
  const cmp=evaluations.compare(ctx,{baselineTrialId:bt.trialId,candidateTrialId:ct.trialId});
  const preview=history.restorePreview(ctx,{entityId:c.entityId,version:c.version,expectedSnapshotHash:c.snapshotHash}),baseFiles=new Map(b.files.map(f=>[f.path,f.sha256]));
  const conflicts=preview.changes.filter(f=>f.currentHash!==baseFiles.get(f.path)).map(f=>f.path),heldout=ct.cases.filter(x=>x.split==='heldout');
  const risk=POLICY.riskByKind[c.kind]??'R4',blockers=[];
  if(risk==='R4')blockers.push('R4_requires_specific_security_review');
  if(!cmp.eligibleForHumanReview||cmp.heldoutGain<=0)blockers.push('no_demonstrated_static_gain');
  if(cmp.regressions.length)blockers.push('regressions_detected');
  if(cmp.criticalFailed.length)blockers.push('critical_case_failed');
  if(!heldout.length||heldout.some(x=>!x.passed))blockers.push('reserved_cases_failed_or_missing');
  if(conflicts.length)blockers.push('active_baseline_changed');
  const staticEligible=blockers.length===0;
  blockers.push('independent_behavioral_gate_unavailable');
  return {policyHash:digest(POLICY),risk,...(learningBinding?{learningBinding}:{}),baselineTrialHash:digest(bt),candidateTrialHash:digest(ct),suiteHash:ct.suiteHash,environmentHash:ct.environmentHash,comparison:{heldoutGain:cmp.heldoutGain,heldoutCount:heldout.length,heldoutPassed:heldout.filter(x=>x.passed).length,regressions:cmp.regressions,criticalFailed:cmp.criticalFailed},previewHash:preview.previewHash,rootFingerprint:preview.rootFingerprint,conflicts,blockers,staticEligible,promotionAuthorized:false};
 }
 function current(ctx,old){
  const evidence=observe(ctx,old.spec);
  if(digest(evidence)!==old.evidenceHash)fail('REVISION_CONFLICT','Evaluation, policy or active baseline changed; create a new gate',409);
  return evidence;
 }
 function append(p,old,patch){
  return tx(()=>{const r=latest(p,old.gateId);if(r.body_hash!==old.gateHash)fail('REVISION_CONFLICT','Gate changed',409);return put({...JSON.parse(r.body),...patch,revision:old.revision+1,previousHash:r.body_hash})});
 }
 function exact(ctx,input,fields){
  const p=user(ctx);assertShape(input,['gateId','expectedRevision','expectedGateHash',...fields]);assertRevision(input.expectedRevision);
  const old=view(latest(p,input.gateId));
  if(old.revision!==input.expectedRevision||old.gateHash!==hashValue(input.expectedGateHash))fail('REVISION_CONFLICT','Gate changed',409);
  return {p,old};
 }
 function bundle(b,c){
  const paths=promotionPaths(c.kind,c.entityId).sort();
  if(b.kind!==c.kind||b.entityId!==c.entityId||JSON.stringify(b.files.map(f=>f.path).sort())!==JSON.stringify(paths)||JSON.stringify(c.files.map(f=>f.path).sort())!==JSON.stringify(paths))fail('POLICY_DENIED','Exact same entity artifact paths required',403);
  return paths.map(path=>({path,sha256:c.files.find(f=>f.path===path).sha256,baselineSha256:b.files.find(f=>f.path===path).sha256}));
 }
 function variant(ctx,old,arm,initial){
  if(!worktrees)fail('CAPABILITY_UNAVAILABLE','Managed worktrees required',503);
  const a=archive(ctx,old.spec[arm]);
  const b=archive(ctx,old.spec.baseline),ref=old.behavior.worktrees[arm];
  if(a.kind==='skill'&&a.files.length===1)return worktrees.observePromotionVariant(ctx,{...ref,path:a.files[0].path,sha256:a.files[0].sha256,baselineSha256:b.files[0].sha256,initial});
  return worktrees.observePromotionBundle(ctx,{...ref,kind:a.kind,entityId:a.entityId,files:bundle(b,a),initial});
 }
 function prepareVariants(ctx,input){
  const {p,old}=exact(ctx,input,['missionId','confirmPrepare']);
  if(input.confirmPrepare!==true||old.state!=='static_reviewed_behavior_blocked'||!current(ctx,old).staticEligible)fail('POLICY_DENIED','Explicit local preparation of statically reviewed variants required',403);
  if(!missions||!worktrees?.create||!worktrees?.applyPromotionVariant)fail('CAPABILITY_UNAVAILABLE','Managed worktree preparation unavailable',503);
  const m=missions.read(ctx,identifier(input.missionId)),plan=m.plan;
  if(!plan||plan.baseline?.status!=='observed'||['archived','validated'].includes(m.state))fail('STALE_BASELINE','Observed current mission baseline required',409);
  const b=archive(ctx,old.spec.baseline),c=archive(ctx,old.spec.candidate);
  const files=bundle(b,c);
  const requestHash=digest({gateId:old.gateId,missionId:m.missionId,planHash:plan.hash,baseline:b.snapshotHash,candidate:c.snapshotHash});
  if(old.preparedVariants&&old.preparedVariants.requestHash!==requestHash)fail('REVISION_CONFLICT','Gate already prepared for another mission or plan; preserve old variants and create a new gate',409);
  const make=arm=>worktrees.create(ctx,{resourceId:'promotion-'+digest({requestHash,arm}).slice(0,40),missionId:m.missionId,planVersion:plan.version,planHash:plan.hash,allowDirtySource:false});
  const baseline=make('baseline');if(baseline.state!=='created')fail('RECOVERY_REQUIRED','Baseline worktree needs recovery; no force cleanup',409);
  const candidate=make('candidate');if(candidate.state!=='created')fail('RECOVERY_REQUIRED','Candidate worktree needs recovery; baseline preserved',409);
  const ref=w=>({resourceId:w.resourceId,expectedManifestHash:w.manifestHash});
  const sources=files.map(f=>{const a=history.source(ctx,c.entityId,c.version,f.path);if(a.packageHash!==c.packageHash||a.sha256!==f.sha256)fail('INTEGRITY_FAILED','Archived candidate changed',422);return {...f,content:a.content}});
  if(c.kind==='skill'){
   const {path,sha256,baselineSha256,content}=sources[0];
   worktrees.observePromotionVariant(ctx,{...ref(baseline),path,sha256:baselineSha256,baselineSha256,initial:true});
   worktrees.applyPromotionVariant(ctx,{...ref(candidate),path,sha256,baselineSha256,content});
  }else{
   const common={kind:c.kind,entityId:c.entityId};
   worktrees.observePromotionBundle(ctx,{...ref(baseline),...common,files:bundle(b,b),initial:true});
   worktrees.applyPromotionBundle(ctx,{...ref(candidate),...common,files:sources});
  }
  return append(p,old,{preparedVariants:{requestHash,missionId:m.missionId,baseline:{...ref(baseline),targetRel:baseline.targetRel},candidate:{...ref(candidate),targetRel:candidate.targetRel},preparedAt:now()}});
 }
 function preregister(ctx,input){
  const {p,old}=exact(ctx,input,['worktrees','environment','cases']);
  if(old.state!=='static_reviewed_behavior_blocked'||!current(ctx,old).staticEligible)fail('INVALID_TRANSITION','Review static evidence first',422);
  const b=archive(ctx,old.spec.baseline),c=archive(ctx,old.spec.candidate);
  bundle(b,c);
  assertShape(input.worktrees,['baseline','candidate']);
  const refs=Object.fromEntries(['baseline','candidate'].map(arm=>{const v=input.worktrees[arm];assertShape(v,['resourceId','expectedManifestHash']);return [arm,{resourceId:identifier(v.resourceId),expectedManifestHash:hashValue(v.expectedManifestHash)}]}));
  if(refs.baseline.resourceId===refs.candidate.resourceId)fail('INVALID_INPUT','Two separate worktrees required');
  assertShape(input.environment,['hostVersion','model','protocol']);
  const environment={hostVersion:shortText(input.environment.hostVersion,100),model:shortText(input.environment.model,100),protocol:shortText(input.environment.protocol,2000)};
  if(old.preparedVariants&&['baseline','candidate'].some(arm=>refs[arm].resourceId!==old.preparedVariants[arm].resourceId||refs[arm].expectedManifestHash!==old.preparedVariants[arm].expectedManifestHash))fail('REVISION_CONFLICT','Use the exact prepared variants',409);
  if(!Array.isArray(input.cases)||input.cases.length<2||input.cases.length>16)fail('INVALID_INPUT','Preregister 2–16 independent behavioral cases');
  const cases=input.cases.map(x=>{assertShape(x,['id','scenario','expected','critical']);if(typeof x.critical!=='boolean')fail('INVALID_INPUT','Critical flag required');return {id:identifier(x.id),scenario:shortText(x.scenario,1000),expected:shortText(x.expected,1000),critical:x.critical}});
  if(new Set(cases.map(x=>x.id)).size!==cases.length||new Set(cases.map(x=>x.scenario.trim().toLowerCase())).size!==cases.length||!cases.some(x=>x.critical))fail('INVALID_INPUT','Distinct scenarios and a critical case required');
  const spec={worktrees:refs,environment,cases,baselineSnapshotHash:b.snapshotHash,candidateSnapshotHash:c.snapshotHash};
  const draft={...old,behavior:spec},initial={baseline:variant(ctx,draft,'baseline',true),candidate:variant(ctx,draft,'candidate',true)};
  if(initial.baseline.commit!==initial.candidate.commit||initial.baseline.planHash!==initial.candidate.planHash||initial.baseline.missionId!==initial.candidate.missionId||initial.baseline.rootFingerprint===initial.candidate.rootFingerprint)fail('INCOMPARABLE','Both variants need the same mission baseline and distinct owned worktrees',422);
  const protocolHash=digest({spec,initial});
  return append(p,old,{state:'behavior_preregistered',behavior:{...spec,initial,protocolHash,registeredAt:now(),results:null,authority:'local_human_protocol_not_host_attestation'}});
 }
 function recordBehavior(ctx,input){
  const {p,old}=exact(ctx,input,['protocolHash','results','confirmIndependentObservation']);
  if(old.state!=='behavior_preregistered'||hashValue(input.protocolHash)!==old.behavior.protocolHash||input.confirmIndependentObservation!==true)fail('POLICY_DENIED','Current preregistered protocol and explicit independent human observation required',403);
  current(ctx,old);
  const spec=old.behavior;
  if(!Array.isArray(input.results)||input.results.length!==spec.cases.length)fail('INVALID_INPUT','Every frozen case needs both results');
  const results=spec.cases.map(c=>{
   const matching=input.results.filter(x=>x.id===c.id);if(matching.length!==1)fail('INVALID_INPUT','Missing or duplicate case: '+c.id);
   const x=matching[0];assertShape(x,['id','baseline','candidate']);
   const arms=Object.fromEntries(['baseline','candidate'].map(arm=>{const a=x[arm];assertShape(a,['passed','observation']);if(typeof a.passed!=='boolean')fail('INVALID_INPUT','Explicit pass/fail required');const observation=shortText(a.observation,4000);return [arm,{passed:a.passed,observation,artifactHash:digest({caseId:c.id,arm,observation})}]}));
   return {id:c.id,critical:c.critical,...arms};
  });
  const final={baseline:variant(ctx,old,'baseline',false),candidate:variant(ctx,old,'candidate',false)};
  for(const arm of ['baseline','candidate'])for(const key of ['commit','planHash','missionId','rootFingerprint','skillHash','bundleHash','manifestHash'])if(final[arm][key]!==spec.initial[arm][key])fail('STALE_BASELINE','Variant identity changed: '+arm,409);
  const blockers=[];if(results.some(x=>!x.candidate.passed))blockers.push('behavioral_candidate_case_failed');
  if(results.some(x=>x.baseline.passed&&!x.candidate.passed))blockers.push('behavioral_regression');
  if(!results.some(x=>!x.baseline.passed&&x.candidate.passed))blockers.push('no_observed_behavioral_gain');
  const record={protocolHash:spec.protocolHash,results,final,blockers,recordedAt:now(),reviewer:'local-user',authority:'human_attested_observation_with_core_variant_hashes',independentPersonVerified:false,hostInvocationVerified:false,causalityEstablished:false};
  return append(p,old,{state:blockers.length?'behavior_failed':'behavior_recorded',behavior:{...spec,record,receiptHash:digest(record)}});
 }
 function reviewBehavior(ctx,input){
  const {p,old}=exact(ctx,input,['receiptHash','decision','reason']);
  if(old.state!=='behavior_recorded'||hashValue(input.receiptHash)!==old.behavior.receiptHash||!['accept_for_local_install','reject'].includes(input.decision))fail('INVALID_TRANSITION','Current observed behavior receipt required',422);
  current(ctx,old);
  for(const arm of ['baseline','candidate'])if(digest(variant(ctx,old,arm,false))!==digest(old.behavior.record.final[arm]))fail('STALE_BASELINE','Worktree changed after receipt',409);
  const review={actor:'local-user',decision:input.decision,reason:shortText(input.reason,1000),receiptHash:input.receiptHash,at:now()};
  return append(p,old,{state:input.decision==='reject'?'rejected':'behavior_reviewed_human_attested',behavior:{...old.behavior,review}});
 }
 // Gate is evaluated again immediately before the separate transactional install.
 // Legacy initial candidates are not retroactively blocked; registered successors
 // and curated versions must have the exact reviewed receipt.
 function requireInstall(ctx,{candidateId,packageHash,gateId,gateHash,replacesExisting=false}){
  const p=user(ctx),id=identifier(candidateId),h=hashValue(packageHash);
  const rows=db.prepare('SELECT version,package_hash,body FROM academy_entity_versions WHERE project_id=? AND entity_id=? ORDER BY version DESC').all(p,id);
  const curated=Boolean(db.prepare("SELECT 1 FROM learning_curation_revisions WHERE project_id=? AND json_extract(body,'$.candidate.entityId')=? AND json_extract(body,'$.candidate.packageHash')=? LIMIT 1").get(p,id,h)||
   (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='learning_experience_proposals'").get()&&db.prepare("SELECT 1 FROM learning_experience_proposals WHERE project_id=? AND state='candidate_linked' AND json_extract(candidate_json,'$.entityId')=? AND json_extract(candidate_json,'$.packageHash')=? LIMIT 1").get(p,id,h)));
  const target=rows.find(x=>x.package_hash===h),successor=rows.length>0&&(rows.length>1||!target||curated);
  if(!successor&&!curated&&!replacesExisting)return null;
  if(!gateId||!gateHash)fail('POLICY_DENIED','Existing entity replacement, registered successor or curated version requires current behavioral gate',403);
  const old=view(latest(p,gateId));
  if(old.state!=='behavior_reviewed_human_attested'||old.gateHash!==hashValue(gateHash)||old.spec.candidate.entityId!==id||!target||old.spec.candidate.version!==target.version)fail('POLICY_DENIED','Gate does not authorize this exact package',403);
  const a=archive(ctx,old.spec.candidate);
  if(a.packageHash!==h||!current(ctx,old).staticEligible)fail('POLICY_DENIED','Package or current evidence changed',403);
  for(const arm of ['baseline','candidate'])if(digest(variant(ctx,old,arm,false))!==digest(old.behavior.record.final[arm]))fail('STALE_BASELINE','Behavioral variant changed before installation',409);
  return {gateId:old.gateId,gateHash:old.gateHash,version:a.version,packageHash:a.packageHash,receiptHash:old.behavior.receiptHash,snapshotHash:a.snapshotHash,kind:a.kind,baseline:old.spec.baseline,rootFingerprint:old.evidence.rootFingerprint};
 }
 function prepare(ctx,input){
  const p=user(ctx);assertShape(input,['gateId','baseline','candidate','baselineTrialId','candidateTrialId']);
  const gateId=identifier(input.gateId),spec={baseline:input.baseline,candidate:input.candidate,baselineTrialId:identifier(input.baselineTrialId),candidateTrialId:identifier(input.candidateTrialId)};
  const requestHash=digest(spec),prior=latest(p,gateId);if(prior){const old=view(prior);if(old.requestHash===requestHash)return old;fail('IDEMPOTENCY_CONFLICT','Gate ID reused',409)}
  const evidence=observe(ctx,spec);
  return tx(()=>{ensureProjectScope(db,p);if(db.prepare('SELECT COUNT(DISTINCT gate_id) AS n FROM academy_promotion_gate_revisions WHERE project_id=?').get(p).n>=200)fail('CAPACITY_EXCEEDED','Gate capacity',409);return put({projectId:p,gateId,spec,requestHash,evidence,evidenceHash:digest(evidence),revision:1,state:'review_pending',createdAt:now(),previousHash:null})});
 }
 function review(ctx,input){
  const p=user(ctx);assertShape(input,['gateId','expectedRevision','expectedGateHash','decision','reason']);assertRevision(input.expectedRevision);
  if(!['reject','review_static_evidence'].includes(input.decision))fail('INVALID_INPUT','Unknown review decision');
  const old=view(latest(p,input.gateId)),reviewHash=digest(input);
  if(old.revision!==input.expectedRevision||old.gateHash!==hashValue(input.expectedGateHash)){if(old.revision===input.expectedRevision+1&&old.reviewHash===reviewHash)return old;fail('REVISION_CONFLICT','Gate changed',409)}
  if(old.state!=='review_pending')fail('INVALID_TRANSITION','Gate review terminal',422);
  const current=observe(ctx,old.spec);
  if(digest(current)!==old.evidenceHash)fail('REVISION_CONFLICT','Evaluation, policy or active baseline changed; create a new gate',409);
  if(input.decision==='review_static_evidence'&&!current.staticEligible)fail('POLICY_DENIED','Policy rejects regression, missing evidence, conflict or R4 effects',403);
  return tx(()=>{const r=latest(p,input.gateId);if(r.body_hash!==old.gateHash)fail('REVISION_CONFLICT','Gate changed',409);return put({...JSON.parse(r.body),state:input.decision==='reject'?'rejected':'static_reviewed_behavior_blocked',review:{actor:'local-user',decision:input.decision,reason:shortText(input.reason,1000),at:now()},reviewHash,revision:old.revision+1,previousHash:r.body_hash})});
 }
 return {prepare,review,prepareVariants,preregister,recordBehavior,reviewBehavior,requireInstall,read:(ctx,id)=>view(latest(user(ctx),id)),list:ctx=>({items:db.prepare('SELECT a.* FROM academy_promotion_gate_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM academy_promotion_gate_revisions b WHERE b.project_id=a.project_id AND b.gate_id=a.gate_id) ORDER BY a.gate_id LIMIT 200').all(user(ctx)).map(view)})};
}
