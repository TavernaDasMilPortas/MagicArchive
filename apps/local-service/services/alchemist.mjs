import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openAlchemist(db,{evaluations,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Experiments require local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function latest(p,id){return db.prepare('SELECT * FROM academy_experiment_revisions WHERE project_id=? AND experiment_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id))}
 function view(r){
  if(!r)fail('NOT_FOUND','Experiment not found',404);
  const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.experimentId!==r.experiment_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Experiment revision changed',422);
  const eligible=b.attempts.filter(a=>a.status==='compared'&&a.comparison.eligibleForHumanReview);
  const exhaustive=b.attempts.length===b.candidates.length&&b.attempts.every(a=>a.status==='compared');
  const max=eligible.length?Math.max(...eligible.map(a=>a.comparison.heldoutGain)):null,top=eligible.filter(a=>a.comparison.heldoutGain===max);
  return {...b,experimentHash:r.body_hash,remainingComparisons:b.maxComparisons-b.attempts.length,staticReviewSuggestion:b.state==='completed'&&exhaustive&&top.length===1?top[0].trialId:null,comparisonCoverage:exhaustive?'all_declared_candidates_compared':'incomplete',promotionAuthorized:false,executionAuthorized:false,accountQuota:null,limitations:['Budget counts only static comparison attempts in this experiment, not host invocations, tokens or money.','No candidate execution or workspace creation. Review suggestion requires all declared variants, unique gain, no regression or critical failure; it is not graduation or promotion.']};
 }
 function ref(t){return {trialId:t.trialId,trialHash:digest(t),packageHash:t.packageHash,entityId:t.entityId,version:t.candidateVersion,suiteHash:t.suiteHash,environmentHash:t.environmentHash}}
 function verify(ctx,r){const t=evaluations.verifyTrial(ctx,r.trialId);if(digest(t)!==r.trialHash)fail('INTEGRITY_FAILED','Pinned trial changed',422);return t}
 function insert(b){db.prepare('INSERT INTO academy_experiment_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.experimentId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.experimentId))}
 function prepare(ctx,input){
  const p=user(ctx);assertShape(input,['experimentId','objective','baselineTrialId','candidateTrialIds','maxComparisons']);
  const experimentId=identifier(input.experimentId),objective=shortText(input.objective,1000);
  if(!Array.isArray(input.candidateTrialIds)||input.candidateTrialIds.length<1||input.candidateTrialIds.length>5||new Set(input.candidateTrialIds).size!==input.candidateTrialIds.length||input.candidateTrialIds.includes(input.baselineTrialId)||!Number.isSafeInteger(input.maxComparisons)||input.maxComparisons<1||input.maxComparisons>input.candidateTrialIds.length)fail('INVALID_INPUT','1–5 distinct candidates and bounded comparison budget required');
  const baseline=ref(evaluations.verifyTrial(ctx,input.baselineTrialId)),candidates=input.candidateTrialIds.map(id=>ref(evaluations.read(ctx,id)));
  if(candidates.some(c=>c.entityId!==baseline.entityId||c.suiteHash!==baseline.suiteHash||c.environmentHash!==baseline.environmentHash||c.packageHash===baseline.packageHash)||new Set(candidates.map(c=>c.packageHash)).size!==candidates.length)fail('INCOMPARABLE','Distinct versions with same entity, suite and environment required',422);
  const spec={experimentId,objective,baseline,candidates,maxComparisons:input.maxComparisons},requestHash=digest(spec);
  return tx(()=>{ensureProjectScope(db,p);const old=latest(p,experimentId);if(old){const b=view(old);if(b.requestHash===requestHash)return b;fail('IDEMPOTENCY_CONFLICT','Experiment ID reused',409)}
   if(db.prepare('SELECT COUNT(DISTINCT experiment_id) AS n FROM academy_experiment_revisions WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Experiment archive limit reached',409);
   return insert({projectId:p,...spec,requestHash,revision:1,state:'prepared',attempts:[],createdAt:now(),updatedAt:now(),previousHash:null});
  })
 }
 function act(ctx,input){
  const p=user(ctx);assertShape(input,['experimentId','expectedRevision','action','candidateTrialId'],['experimentId','expectedRevision','action']);assertRevision(input.expectedRevision);
  if(!['compare','cancel'].includes(input.action)||input.action==='cancel'&&input.candidateTrialId!==undefined)fail('INVALID_INPUT','Invalid experiment action');
  if(input.action==='compare')identifier(input.candidateTrialId);
  const actionHash=digest({action:input.action,candidateTrialId:input.candidateTrialId??null});
  return tx(()=>{
   const oldRow=latest(p,input.experimentId),old=view(oldRow);
   if(old.revision!==input.expectedRevision){if(old.revision===input.expectedRevision+1&&old.lastActionHash===actionHash)return old;fail('REVISION_CONFLICT','Experiment changed',409,true)}
   if(!['prepared','running'].includes(old.state))fail('INVALID_TRANSITION','Experiment is terminal',422);
   const b=JSON.parse(oldRow.body);
   if(input.action==='cancel')b.state='cancelled';
   else{
    if(b.attempts.length>=b.maxComparisons)fail('BUDGET_EXCEEDED','Comparison budget exhausted',422);
    const candidate=b.candidates.find(c=>c.trialId===input.candidateTrialId);
    if(!candidate||b.attempts.some(a=>a.trialId===candidate.trialId))fail('INVALID_INPUT','Candidate not declared or already attempted');
    let attempt;
    try{verify(ctx,b.baseline);verify(ctx,candidate);const comparison=evaluations.compare(ctx,{baselineTrialId:b.baseline.trialId,candidateTrialId:candidate.trialId});attempt={trialId:candidate.trialId,trialHash:candidate.trialHash,status:'compared',comparison,at:now()}}
    catch(e){attempt={trialId:candidate.trialId,trialHash:candidate.trialHash,status:'not_comparable',reason:['INTEGRITY_FAILED','INCOMPARABLE','NOT_FOUND'].includes(e.code)?e.code:'REPLAY_UNAVAILABLE',at:now()}}
    b.attempts.push(attempt);
    b.state=b.attempts.length===b.candidates.length?'completed':b.attempts.length>=b.maxComparisons?'budget_exhausted':'running';
   }
   b.revision++;b.previousHash=old.experimentHash;b.lastActionHash=actionHash;b.updatedAt=now();
   return insert(b);
  });
 }
 function read(ctx,id){return view(latest(user(ctx),id))}
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM academy_experiment_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM academy_experiment_revisions b WHERE b.project_id=a.project_id AND b.experiment_id=a.experiment_id) ORDER BY a.experiment_id LIMIT 100').all(p).map(view)}}
 return {prepare,act,read,list};
}
