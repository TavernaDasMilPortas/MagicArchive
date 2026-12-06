import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
const POLICY={version:'academy-promotion-v1',riskByKind:{skill:'R2',agent:'R2',workflow:'R2',rule:'R4',decree:'R4'},requireHeldoutGain:true,requireAllHeldout:true,requireNoRegressions:true,requireBehavioralEvidence:true,automaticActivation:false};
export function openPromotionGate(db,{history,evaluations,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Promotion gate requires independent local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const latest=(p,id)=>db.prepare('SELECT * FROM academy_promotion_gate_revisions WHERE project_id=? AND gate_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id));
 function view(r){if(!r)fail('NOT_FOUND','Promotion gate not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.gateId!==r.gate_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Gate changed',422);return {...b,gateHash:r.body_hash,promotionAuthorized:false,activationAuthorized:false}}
 function put(b){db.prepare('INSERT INTO academy_promotion_gate_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.gateId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.gateId))}
 function archive(ctx,ref){
  assertShape(ref,['entityId','version','snapshotHash']);const a=history.read(ctx,identifier(ref.entityId),ref.version);
  if(a.state==='retired_review_only'||a.snapshotHash!==hashValue(ref.snapshotHash))fail('REVISION_CONFLICT','Exact unretired archive required',409);return a;
 }
 function observe(ctx,spec){
  const p=user(ctx),b=archive(ctx,spec.baseline),c=archive(ctx,spec.candidate);
  if(b.entityId!==c.entityId||b.kind!==c.kind||b.role!==c.role||b.version>=c.version||!c.parents.some(x=>x.entityId===b.entityId&&x.version===b.version&&x.snapshotHash===b.snapshotHash))fail('INVALID_INPUT','Candidate must be newer exact successor of baseline');
  if(db.prepare('SELECT MAX(version) AS v FROM academy_entity_versions WHERE project_id=? AND entity_id=?').get(p,c.entityId).v!==c.version)fail('REVISION_CONFLICT','Candidate no longer latest archived version',409);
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
  return {policyHash:digest(POLICY),risk,baselineTrialHash:digest(bt),candidateTrialHash:digest(ct),suiteHash:ct.suiteHash,environmentHash:ct.environmentHash,comparison:{heldoutGain:cmp.heldoutGain,heldoutCount:heldout.length,heldoutPassed:heldout.filter(x=>x.passed).length,regressions:cmp.regressions,criticalFailed:cmp.criticalFailed},previewHash:preview.previewHash,rootFingerprint:preview.rootFingerprint,conflicts,blockers,staticEligible,promotionAuthorized:false};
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
 return {prepare,review,read:(ctx,id)=>view(latest(user(ctx),id)),list:ctx=>({items:db.prepare('SELECT a.* FROM academy_promotion_gate_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM academy_promotion_gate_revisions b WHERE b.project_id=a.project_id AND b.gate_id=a.gate_id) ORDER BY a.gate_id LIMIT 200').all(user(ctx)).map(view)})};
}
