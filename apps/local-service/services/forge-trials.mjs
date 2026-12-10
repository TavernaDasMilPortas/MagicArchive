import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {schemaMatches,sandboxEligible,openRootlessSandbox} from '../../../packages/tool-forge/rootless-sandbox.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
export function openForgeTrials(db,{forge,configFor=()=>null,sandboxFor=cfg=>openRootlessSandbox(cfg),now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Private suite and sandbox execution require local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const suiteRow=(p,id,v)=>db.prepare('SELECT * FROM forge_reserved_suites WHERE project_id=? AND suite_id=? AND version=?').get(p,id,v);
 const trialRow=(p,id)=>db.prepare('SELECT * FROM forge_sandbox_trials WHERE project_id=? AND trial_id=?').get(p,id);
 function verified(r){if(!r)fail('NOT_FOUND','Record not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id)fail('INTEGRITY_FAILED','Record integrity failed',422);return b}
 function suite(p,id,v){const b=verified(suiteRow(p,identifier(id),v));if(b.suiteId!==id||b.version!==v)fail('INTEGRITY_FAILED','Suite binding changed',422);return b}
 function view(r){const b=verified(r);if(b.trialId!==r.trial_id)fail('INTEGRITY_FAILED','Trial binding changed',422);return {...b,trialHash:r.body_hash,promotionAuthorized:false,executionAuthorized:false}}
 function prepare(ctx,input){
  const p=user(ctx);assertShape(input,['suiteId','expectedVersion','toolId','toolVersion','expectedPackageHash','cases']);assertRevision(input.expectedVersion);
  const id=identifier(input.suiteId),tool=forge.read(ctx,input.toolId,input.toolVersion);
  if(tool.packageHash!==hashValue(input.expectedPackageHash)||tool.state!=='staged_review_only')fail('REVISION_CONFLICT','Current staged package required',409);
  if(!Array.isArray(input.cases)||input.cases.length<2||input.cases.length>12)fail('INVALID_INPUT','Two to twelve cases required');
  const cases=input.cases.map(c=>{assertShape(c,['id','split','critical','input','expected']);if(!['development','heldout'].includes(c.split)||typeof c.critical!=='boolean'||!schemaMatches(tool.manifest.inputSchema,c.input)||!schemaMatches(tool.manifest.outputSchema,c.expected)||Buffer.byteLength(JSON.stringify(c))>32768)fail('INVALID_INPUT','Invalid case/schema');return {...c,id:identifier(c.id)}});
  if(new Set(cases.map(c=>digest(c.input))).size!==cases.length||new Set(cases.map(c=>c.id)).size!==cases.length||!cases.some(c=>c.split==='development')||!cases.some(c=>c.split==='heldout'&&c.critical))fail('INVALID_INPUT','Distinct development and critical heldout cases required');
  return tx(()=>{ensureProjectScope(db,p);const latest=db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM forge_reserved_suites WHERE project_id=? AND suite_id=?').get(p,id).v;
   const b={projectId:p,suiteId:id,version:input.expectedVersion+1,toolId:tool.toolId,toolVersion:tool.version,packageHash:tool.packageHash,cases};
   if(latest!==input.expectedVersion){if(latest===b.version&&digest(suite(p,id,latest))===digest(b))return {suiteId:id,version:latest,suiteHash:digest(b),caseCount:cases.length};fail('REVISION_CONFLICT','Suite changed',409)}
   if(db.prepare('SELECT COUNT(*) AS n FROM forge_reserved_suites WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Suite capacity',409);
   db.prepare('INSERT INTO forge_reserved_suites VALUES(?,?,?,?,?)').run(p,id,b.version,JSON.stringify(b),digest(b));
   return {suiteId:id,version:b.version,suiteHash:digest(b),caseCount:cases.length};
  });
 }
 async function run(ctx,input){
  const p=user(ctx);assertShape(input,['trialId','suiteId','suiteVersion','expectedSuiteHash','confirmLocalSandbox']);
  if(input.confirmLocalSandbox!==true)fail('POLICY_DENIED','Explicit sandbox trial confirmation required',403);
  const id=identifier(input.trialId),s=suite(p,input.suiteId,input.suiteVersion);
  if(digest(s)!==hashValue(input.expectedSuiteHash))fail('REVISION_CONFLICT','Suite hash mismatch',409);
  const existing=trialRow(p,id);if(existing){const old=view(existing);if(old.suiteHash!==digest(s))fail('IDEMPOTENCY_CONFLICT','Trial ID reused',409);return old}
  if(db.prepare("SELECT 1 FROM forge_sandbox_trials WHERE json_extract(body,'$.status') IN ('running','recovery_required') LIMIT 1").get())fail('RECOVERY_REQUIRED','An active or uncertain sandbox trial must be resolved before another trial',409);
  const tool=forge.read(ctx,s.toolId,s.toolVersion);
  if(tool.state!=='staged_review_only'||tool.packageHash!==s.packageHash)fail('POLICY_DENIED','Package no longer eligible for trial',403);
  const pkg=forge.packageForTrial(ctx,s.toolId,s.toolVersion);
  const cfg=configFor(p);
  if(!cfg||cfg.enabled!==true||!sandboxEligible(pkg))return {status:'not_executed',reason:'sandbox_or_package_not_eligible',executionAuthorized:false,promotionAuthorized:false};
  const corePolicyReceipt=requireCoreAction(ctx,{operationKind:'tool.sandbox_trial',targetHash:digest(s)});
  const sandbox=sandboxFor(cfg);
  const pending={corePolicyReceipt,projectId:p,trialId:id,suiteId:s.suiteId,suiteVersion:s.version,suiteHash:digest(s),toolId:s.toolId,toolVersion:s.toolVersion,packageHash:s.packageHash,status:'running',at:now(),cases:[]};
  tx(()=>{if(db.prepare('SELECT COUNT(*) AS n FROM forge_sandbox_trials WHERE project_id=?').get(p).n>=200)fail('CAPACITY_EXCEEDED','Trial capacity',409);db.prepare('INSERT INTO forge_sandbox_trials VALUES(?,?,?,?)').run(p,id,JSON.stringify(pending),digest(pending))});
  let terminal='observed',environmentHash=null;const results=[];
  try{
   for(const c of s.cases){
    const current=forge.read(ctx,s.toolId,s.toolVersion);
    if(current.state!=='staged_review_only'||current.packageHash!==s.packageHash||digest(configFor(p))!==digest(cfg)){terminal='not_executed';break}
    const result=await sandbox.execute(pkg,c.input);
    const env=result.evidence?.environmentHash??null;
    const sameEnvironment=environmentHash===null||environmentHash===env;
    if(env&&environmentHash===null)environmentHash=env;
    const passed=result.status==='observed'&&result.isolationVerified===true&&sameEnvironment&&digest(result.output)===digest(c.expected);
    results.push({caseId:c.id,caseHash:digest(c),split:c.split,critical:c.critical,status:result.status,passed,environmentHash:env,evidence:result.evidence??null,reason:result.reason??null});
    if(result.status==='recovery_required'){terminal='recovery_required';break}
    const after=forge.read(ctx,s.toolId,s.toolVersion);
    if(after.state!=='staged_review_only'||after.packageHash!==s.packageHash||digest(configFor(p))!==digest(cfg)){terminal='not_executed';break}
    if(!sameEnvironment||result.status==='not_executed'){terminal='not_executed';break}
   }
  }catch{terminal='recovery_required'}
  const b={...pending,status:terminal,cases:results,environmentHash,finishedAt:now(),allCasesPassed:terminal==='observed'&&results.length===s.cases.length&&results.every(c=>c.passed),independentReviewRequired:true,authority:'core_sandbox_trial_local_user',limitations:['Only pure JSON Node tools, no project filesystem. Expected outputs remain outside the container.','No independent security certification, automatic promotion, host execution or Windows isolation proof.']};
  return tx(()=>{const old=trialRow(p,id);if(old.body_hash!==digest(pending))fail('RECOVERY_REQUIRED','Trial intent changed',409);db.prepare('UPDATE forge_sandbox_trials SET body=?,body_hash=? WHERE project_id=? AND trial_id=?').run(JSON.stringify(b),digest(b),p,id);return view(trialRow(p,id))});
 }
 // Internal receipt validation: never returns reserved case inputs or outputs.
 function verifyReceipt(projectId,id,expectedHash){
  const p=identifier(projectId),t=view(trialRow(p,identifier(id))),s=suite(p,t.suiteId,t.suiteVersion);
  if(t.corePolicyReceipt?.policyDigest!==corePolicyDigest||t.corePolicyReceipt?.policyVersion!==corePolicyVersion||t.corePolicyReceipt?.targetHash!==digest(s)||t.corePolicyReceipt?.authority!=='local-user'||t.trialHash!==hashValue(expectedHash)||t.suiteHash!==digest(s)||t.toolId!==s.toolId||t.toolVersion!==s.toolVersion||t.packageHash!==s.packageHash||t.authority!=='core_sandbox_trial_local_user'||t.status!=='observed'||t.allCasesPassed!==true||!t.environmentHash||!Array.isArray(t.cases)||t.cases.length!==s.cases.length||!s.cases.some(c=>c.split==='heldout'&&c.critical)||!s.cases.every((c,i)=>{const r=t.cases[i];return r.caseId===c.id&&r.caseHash===digest(c)&&r.split===c.split&&r.critical===c.critical&&r.status==='observed'&&r.passed===true&&r.environmentHash===t.environmentHash&&r.evidence?.environmentHash===t.environmentHash}))fail('POLICY_DENIED','Complete exact-version sandbox receipt required',403);
  return {trialId:t.trialId,trialHash:t.trialHash,toolId:t.toolId,toolVersion:t.toolVersion,packageHash:t.packageHash,environmentHash:t.environmentHash};
 }
 function read(ctx,id){return view(trialRow(user(ctx),identifier(id)))}
 function list(ctx){return {items:db.prepare('SELECT * FROM forge_sandbox_trials WHERE project_id=? ORDER BY rowid DESC LIMIT 100').all(user(ctx)).map(view)}}
 function suiteInfo(ctx,id,v){const s=suite(user(ctx),id,v);return {suiteId:s.suiteId,version:s.version,suiteHash:digest(s),toolId:s.toolId,toolVersion:s.toolVersion,packageHash:s.packageHash,caseCount:s.cases.length};}
 function listSuites(ctx){const p=user(ctx);return {items:db.prepare('SELECT suite_id,version FROM forge_reserved_suites WHERE project_id=? ORDER BY suite_id,version DESC LIMIT 100').all(p).map(r=>suiteInfo(ctx,r.suite_id,r.version))};}
 function privateSuite(ctx,id,v){return suite(user(ctx),id,v);}
 return {prepare,run,read,list,verifyReceipt,suiteInfo,listSuites,privateSuite,hasUnsettled:()=>!!db.prepare("SELECT 1 FROM forge_sandbox_trials WHERE json_extract(body,'$.status') IN ('running','recovery_required') LIMIT 1").get()};
}
