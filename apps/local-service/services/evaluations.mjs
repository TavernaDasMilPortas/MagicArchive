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
 function trial(ctx,input){
  const p=user(ctx);assertShape(input,['suiteId','suiteVersion','candidateId','candidateVersion','expectedHash']);
  const s=suite(p,input.suiteId,input.suiteVersion),candidateId=identifier(input.candidateId);
  if(s.entityId!==candidateId||!Number.isSafeInteger(input.candidateVersion)||input.candidateVersion<1)fail('INVALID_INPUT','Candidate must match suite entity and explicit version');
  const packageHash=hashValue(input.expectedHash),staged=readEvaluationPackage(data,p,candidateId,input.candidateVersion,packageHash);
  // Both variants must have the same staging baseline and evaluator.
  const environmentHash=digest({evaluatorVersion,platform:process.platform,node:process.versions.node,baseHashes:staged.manifest.baseHashes,role:staged.manifest.role,targetKind:staged.manifest.targetKind});
  return transaction(()=>{
   const prior=db.prepare('SELECT body FROM evaluation_trials WHERE project_id=? AND suite_id=? AND suite_version=? AND package_hash=? AND environment_hash=?').get(p,s.suiteId,s.version,packageHash,environmentHash);
   if(prior)return JSON.parse(prior.body);
   const record={trialId:randomUUID(),suiteId:s.suiteId,suiteVersion:s.version,suiteHash:s.suiteHash,entityId:s.entityId,packageHash,candidateVersion:input.candidateVersion,environmentHash,evaluatorVersion,modelName:null,cases:runSuite(s,staged),at:now(),authority:'core_static_artifact_checks',promotion:'blocked'};
   db.prepare('INSERT INTO evaluation_trials VALUES(?,?,?,?,?,?,?)').run(p,record.trialId,s.suiteId,s.version,packageHash,environmentHash,JSON.stringify(record));return record;
  });
 }
 function read(ctx,trialId){const p=user(ctx);const row=db.prepare('SELECT body FROM evaluation_trials WHERE project_id=? AND trial_id=?').get(p,identifier(trialId));if(!row)fail('NOT_FOUND','Trial not found',404);return JSON.parse(row.body)}
 function compare(ctx,input){user(ctx);assertShape(input,['baselineTrialId','candidateTrialId']);return compareTrials(read(ctx,input.baselineTrialId),read(ctx,input.candidateTrialId))}
 function list(ctx){const p=user(ctx);return {suites:db.prepare('SELECT suite_id AS suiteId,version,suite_hash AS suiteHash FROM evaluation_suites WHERE project_id=? ORDER BY suite_id,version DESC LIMIT 200').all(p),trials:db.prepare('SELECT trial_id AS trialId,suite_id AS suiteId,suite_version AS suiteVersion,package_hash AS packageHash FROM evaluation_trials WHERE project_id=? ORDER BY rowid DESC LIMIT 200').all(p),limitations:['Listing limited to 200 each; no promotion permission']}}
 return {prepare,trial,read,compare,list};
}
