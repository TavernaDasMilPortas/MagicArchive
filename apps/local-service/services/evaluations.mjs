import {randomUUID} from 'node:crypto';
import {digest,assertShape,assertRevision,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {normalizeSuite,runSuite,compareTrials,evaluatorVersion} from '../../../packages/project-kit/academy/evaluations.mjs';
import {readEvaluationPackage} from '../../../packages/project-kit/academy/staging.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openEvaluations(db,data,{now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Evaluation suites and heldout results require local user',403);return identifier(ctx.projectId)}
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
 function suite(p,id,version){
  identifier(id);if(!Number.isSafeInteger(version)||version<1)fail('INVALID_INPUT','Suite version required');
  const r=db.prepare('SELECT * FROM evaluation_suites WHERE project_id=? AND suite_id=? AND version=?').get(p,id,version);
  if(!r)fail('NOT_FOUND','Suite not found',404);const body=JSON.parse(r.body);if(digest(body)!==r.suite_hash)throw Error('Suite integrity failed');
  return {...body,version:r.version,suiteHash:r.suite_hash};
 }
 function prepare(ctx,input){
  const p=user(ctx);assertShape(input,['expectedVersion','suite']);assertRevision(input.expectedVersion);const body=normalizeSuite(input.suite),h=digest(body);
  return transaction(()=>{ensureProjectScope(db,p);
   const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM evaluation_suites WHERE project_id=? AND suite_id=?').get(p,body.suiteId).v;
   if(latest!==input.expectedVersion){const old=latest? suite(p,body.suiteId,latest):null;if(latest===input.expectedVersion+1&&old?.suiteHash===h)return old;fail('REVISION_CONFLICT','Suite version changed',409,true)}
   db.prepare('INSERT INTO evaluation_suites VALUES(?,?,?,?,?)').run(p,body.suiteId,latest+1,h,JSON.stringify(body));return suite(p,body.suiteId,latest+1);
  });
 }
 function environmentFor(staged){return digest({evaluatorVersion,platform:process.platform,node:process.versions.node,baseHashes:staged.manifest.baseHashes,role:staged.manifest.role,targetKind:staged.manifest.targetKind})}
 function trial(ctx,input){
  const p=user(ctx);assertShape(input,['suiteId','suiteVersion','candidateId','candidateVersion','expectedHash']);
  const s=suite(p,input.suiteId,input.suiteVersion),candidateId=identifier(input.candidateId);
  if(s.entityId!==candidateId||!Number.isSafeInteger(input.candidateVersion)||input.candidateVersion<1)fail('INVALID_INPUT','Candidate must match suite entity and explicit version');
  const packageHash=hashValue(input.expectedHash),staged=readEvaluationPackage(data,p,candidateId,input.candidateVersion,packageHash);
  // Both variants must have the same staging baseline and evaluator.
  const environmentHash=environmentFor(staged);
  return transaction(()=>{
   const prior=db.prepare('SELECT body FROM evaluation_trials WHERE project_id=? AND suite_id=? AND suite_version=? AND package_hash=? AND environment_hash=?').get(p,s.suiteId,s.version,packageHash,environmentHash);
   if(prior){const old=JSON.parse(prior.body);if(old.candidateVersion!==input.candidateVersion||old.packageHash!==packageHash||digest(old.cases)!==digest(runSuite(s,staged)))fail('INTEGRITY_FAILED','Cached trial differs from staged artifact',422);return old;}
   const record={trialId:randomUUID(),suiteId:s.suiteId,suiteVersion:s.version,suiteHash:s.suiteHash,entityId:s.entityId,packageHash,candidateVersion:input.candidateVersion,environmentHash,evaluatorVersion,modelName:null,cases:runSuite(s,staged),at:now(),authority:'core_static_artifact_checks',promotion:'blocked'};
   db.prepare('INSERT INTO evaluation_trials VALUES(?,?,?,?,?,?,?)').run(p,record.trialId,s.suiteId,s.version,packageHash,environmentHash,JSON.stringify(record));return record;
  });
 }
 function read(ctx,trialId){
  const p=user(ctx);const row=db.prepare('SELECT * FROM evaluation_trials WHERE project_id=? AND trial_id=?').get(p,identifier(trialId));
  if(!row)fail('NOT_FOUND','Trial not found',404);
  const t=JSON.parse(row.body),s=suite(p,row.suite_id,row.suite_version);
  if(t.trialId!==row.trial_id||t.suiteId!==row.suite_id||t.suiteVersion!==row.suite_version||t.suiteHash!==s.suiteHash||t.packageHash!==row.package_hash||t.environmentHash!==row.environment_hash||t.entityId!==s.entityId||t.evaluatorVersion!==s.evaluatorVersion||t.authority!=='core_static_artifact_checks'||!Number.isSafeInteger(t.candidateVersion)||t.candidateVersion<1||!Array.isArray(t.cases)||t.cases.length!==s.cases.length||s.cases.some((c,i)=>t.cases[i]?.id!==c.id||t.cases[i]?.caseHash!==digest(c)||t.cases[i]?.split!==c.split||t.cases[i]?.critical!==c.critical||typeof t.cases[i]?.passed!=='boolean'))
   fail('INTEGRITY_FAILED','Trial or suite binding changed',422);
  return t;
 }
 function replayTrial(ctx,t){
  const p=user(ctx),s=suite(p,t.suiteId,t.suiteVersion),staged=readEvaluationPackage(data,p,t.entityId,t.candidateVersion,t.packageHash);
  if(environmentFor(staged)!==t.environmentHash||s.evaluatorVersion!==evaluatorVersion)fail('INCOMPARABLE','Original evaluation environment unavailable',422);
  if(digest(runSuite(s,staged))!==digest(t.cases))fail('INTEGRITY_FAILED','Recomputed trial results differ',422);
  return s;
 }
 function reproductionView(row){
  const body=JSON.parse(row.body);
  if(digest(body)!==row.reproduction_id||body.baselineTrialId!==row.baseline_trial_id||body.candidateTrialId!==row.candidate_trial_id||body.projectId!==row.project_id)fail('INTEGRITY_FAILED','Reproduction record changed',422);
  return {...body,reproductionId:row.reproduction_id,createdAt:row.created_at};
 }
 function reproduce(ctx,input){
  const p=user(ctx);assertShape(input,['baselineTrialId','candidateTrialId','caseId']);
  const b=read(ctx,input.baselineTrialId),c=read(ctx,input.candidateTrialId),comparison=compareTrials(b,c),caseId=identifier(input.caseId);
  const s=replayTrial(ctx,b);replayTrial(ctx,c);
  const spec=s.cases.find(x=>x.id===caseId);if(!spec)fail('NOT_FOUND','Case not found in immutable suite',404);
  const before=b.cases.find(x=>x.id===caseId),after=c.cases.find(x=>x.id===caseId);
  const status=before.passed?'baseline_did_not_reproduce':!after.passed?'candidate_did_not_correct':comparison.regressions.length||comparison.criticalFailed.length?'correction_with_regressions_or_critical_failures':'static_failure_reproduced_and_corrected';
  const body={schemaVersion:1,projectId:p,baselineTrialId:b.trialId,candidateTrialId:c.trialId,baselinePackageHash:b.packageHash,candidatePackageHash:c.packageHash,baselineTrialHash:digest(b),candidateTrialHash:digest(c),suiteHash:s.suiteHash,environmentHash:b.environmentHash,caseId,caseHash:digest(spec),before:{passed:before.passed,observedHash:before.observedHash},after:{passed:after.passed,observedHash:after.observedHash},status,regressions:comparison.regressions,criticalFailed:comparison.criticalFailed,authority:'core_static_artifact_replay',behaviorVerified:false,causeEstablished:false,promotion:'blocked',limitations:['Replayed exact staged bytes and fixed static checks, not host execution or incident causality.','An already-passing baseline is not reproduction evidence.']};
  const reproductionId=digest(body);
  return transaction(()=>{
   const old=db.prepare('SELECT * FROM evaluation_reproductions WHERE project_id=? AND reproduction_id=?').get(p,reproductionId);
   if(old)return reproductionView(old);
   const count=db.prepare('SELECT COUNT(*) AS n FROM evaluation_reproductions WHERE project_id=?').get(p).n;
   if(count>=1000)fail('CAPACITY_EXCEEDED','Review reproduction archive capacity',409);
   db.prepare('INSERT INTO evaluation_reproductions VALUES(?,?,?,?,?,?)').run(p,reproductionId,b.trialId,c.trialId,JSON.stringify(body),now());
   return reproductionView(db.prepare('SELECT * FROM evaluation_reproductions WHERE project_id=? AND reproduction_id=?').get(p,reproductionId));
  });
 }
 function readReproduction(ctx,id){const p=user(ctx),r=db.prepare('SELECT * FROM evaluation_reproductions WHERE project_id=? AND reproduction_id=?').get(p,hashValue(id));if(!r)fail('NOT_FOUND','Reproduction not found',404);return reproductionView(r)}

 function verifyTrial(ctx,id){const t=read(ctx,id);replayTrial(ctx,t);return t}
 function compare(ctx,input){user(ctx);assertShape(input,['baselineTrialId','candidateTrialId']);const b=read(ctx,input.baselineTrialId),c=read(ctx,input.candidateTrialId);replayTrial(ctx,b);replayTrial(ctx,c);return compareTrials(b,c)}
 function competenceEvidence(ctx,input){
  const p=user(ctx);assertShape(input,['entityId','version','snapshotHash']);const entityId=identifier(input.entityId),snapshotHash=hashValue(input.snapshotHash);
  if(!Number.isSafeInteger(input.version)||input.version<1)fail('INVALID_INPUT','Exact archived version required');
  const row=db.prepare('SELECT * FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?').get(p,entityId,input.version);
  if(!row)fail('NOT_FOUND','Archived entity not found',404);
  const archive=JSON.parse(row.body);
  if(row.snapshot_hash!==snapshotHash||digest(archive)!==row.snapshot_hash||archive.projectId!==p||archive.entityId!==entityId||archive.version!==input.version||archive.packageHash!==row.package_hash)fail('INTEGRITY_FAILED','Archive integrity or expected snapshot changed',422);
  const rows=db.prepare('SELECT trial_id FROM evaluation_trials WHERE project_id=? AND package_hash=? ORDER BY trial_id LIMIT 51').all(p,row.package_hash);
  const strata=[],unavailable=[];
  for(const t of rows.slice(0,50)){
   try{
    const trial=read(ctx,t.trial_id);
    if(trial.entityId!==entityId||trial.candidateVersion!==input.version){unavailable.push({trialId:t.trial_id,reason:'version_binding_mismatch'});continue}
    replayTrial(ctx,trial);
    const passed=trial.cases.filter(c=>c.passed).length,heldout=trial.cases.filter(c=>c.split==='heldout');
    strata.push({trialId:trial.trialId,suiteId:trial.suiteId,suiteVersion:trial.suiteVersion,suiteHash:trial.suiteHash,environmentHash:trial.environmentHash,caseCount:trial.cases.length,passed,heldoutCount:heldout.length,heldoutPassed:heldout.filter(c=>c.passed).length,criticalFailures:trial.cases.filter(c=>c.critical&&!c.passed).length});
   }catch(e){unavailable.push({trialId:t.trial_id,reason:e.code==='INTEGRITY_FAILED'?'integrity_failed':'replay_unavailable'})}
  }
  return {entityId,version:input.version,snapshotHash,packageHash:row.package_hash,strata,unavailable,truncated:rows.length>50,staticTrialCount:strata.length,distinctSuiteCount:new Set(strata.map(s=>s.suiteHash)).size,distinctEnvironmentCount:new Set(strata.map(s=>s.environmentHash)).size,behavioralSampleCount:0,grade:null,ranking:null,graduationAuthorized:false,competenceInherited:false,limitations:['Only exact archived version and replayed static checks; no ancestor metrics, host trials or independent behavioral competence.','Multiple suites may overlap; counts are not independent sample sizes. Graduation remains blocked.']};
 }
 function evaluateWithIndependence(ctx,input){
  const p=user(ctx);assertShape(input,['trialId','authorPrincipalId','reviewerPrincipalId','evidenceProvenance'],['trialId','authorPrincipalId','reviewerPrincipalId']);
  const author=String(input.authorPrincipalId).trim(),reviewer=String(input.reviewerPrincipalId).trim();
  if(!author||!reviewer)fail('INVALID_INPUT','Author and reviewer principals required');
  if(author===reviewer)fail('INDEPENDENT_REVIEWER_REQUIRED','Author cannot review its own candidate evaluation (BL06/R-V6-06)',403);
  if(input.evidenceProvenance&&['simulated','self_attested','mock','synthetic'].includes(String(input.evidenceProvenance).toLowerCase()))fail('ANTI_SIMULATION_BLOCKED','Simulated or self-attested evaluation verdicts are forbidden',422);
  const t=verifyTrial(ctx,input.trialId);
  if(t.authority!=='core_static_artifact_checks'||t.promotion!=='blocked')fail('ANTI_SIMULATION_BLOCKED','Trial lacks verified Core static provenance',422);
  const heldout=t.cases.filter(c=>c.split==='heldout');
  const heldoutFailed=heldout.filter(c=>!c.passed).length;
  const criticalFailed=t.cases.filter(c=>c.critical&&!c.passed).length;
  return {
   projectId:p,
   trialId:t.trialId,
   authorPrincipalId:author,
   reviewerPrincipalId:reviewer,
   independenceVerified:false,
   reviewProvenance:'declared_distinct_principals_unverified',
   staticChecksPassed:heldout.length>0&&heldoutFailed===0&&criticalFailed===0,
   heldoutCount:heldout.length,
   heldoutFailed,
   criticalFailed,
   eligibleForHumanPromotionDecision:false,
   acceptanceAuthorized:false,
   promotion:'blocked',
   authority:t.authority
  };
 }
 function list(ctx){const p=user(ctx);return {suites:db.prepare('SELECT suite_id AS suiteId,version,suite_hash AS suiteHash FROM evaluation_suites WHERE project_id=? ORDER BY suite_id,version DESC LIMIT 200').all(p),trials:db.prepare('SELECT trial_id AS trialId,suite_id AS suiteId,suite_version AS suiteVersion,package_hash AS packageHash FROM evaluation_trials WHERE project_id=? ORDER BY rowid DESC LIMIT 200').all(p),limitations:['Listing limited to 200 each; no promotion permission']}}
 function suiteInfo(ctx,id,v){const s=suite(user(ctx),id,v);return {suiteId:s.suiteId,entityId:s.entityId,version:s.version,suiteHash:s.suiteHash,caseCount:s.cases.length};}
 return {prepare,trial,read,compare,list,suiteInfo,reproduce,readReproduction,competenceEvidence,verifyTrial,evaluateWithIndependence};
}
