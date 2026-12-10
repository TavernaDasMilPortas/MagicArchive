import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {schemaMatches,sandboxEligible,openRootlessSandbox} from '../../../packages/tool-forge/rootless-sandbox.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
const POLICY={version:'forge-mission-pure-r0-v1',effect:'pure_json_only',reviewer:'local-user',maxApprovalMs:15*60000,automatic:false};
export function openForgeMissionUse(db,{forge,trials,missions,configFor=()=>null,sandboxFor=cfg=>openRootlessSandbox(cfg),now=()=>new Date().toISOString()}={}){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);return identifier(ctx.projectId)}
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Independent local-user review required',403);return project(ctx)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const latest=(p,id)=>db.prepare('SELECT * FROM forge_mission_uses WHERE project_id=? AND use_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id));
 function view(r){if(!r)fail('NOT_FOUND','Mission use not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.useId!==r.use_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Mission use changed',422);return {...b,useHash:r.body_hash,promotionAuthorized:false,automaticExecutionAuthorized:false}}
 function put(b){db.prepare('INSERT INTO forge_mission_uses VALUES(?,?,?,?,?)').run(b.projectId,b.useId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.useId))}
 function next(old,state,extra){return tx(()=>{const r=latest(old.projectId,old.useId);if(r.body_hash!==old.useHash)fail('REVISION_CONFLICT','Mission use changed',409);return put({...JSON.parse(r.body),...extra,state,revision:old.revision+1,previousHash:r.body_hash,updatedAt:now()})})}
 function current(ctx,b){
  const m=missions.read(ctx,b.missionId),plan=m.plan;
  if(!plan||plan.hash!==b.planHash||plan.version!==b.planVersion||plan.baseline?.commit!==b.commit||['archived','validated','cancelled'].includes(m.state))fail('REVISION_CONFLICT','Mission plan changed',409);
  const t=forge.read(ctx,b.toolId,b.toolVersion);
  if(t.packageHash!==b.packageHash||t.state!=='staged_review_only'||t.disposition.revision!==b.dispositionRevision)fail('POLICY_DENIED','Exact staged version no longer available',403);
  return t;
 }
 function propose(ctx,input){
  const p=project(ctx);assertShape(input,['useId','missionId','planVersion','planHash','toolId','toolVersion','packageHash','input','purpose']);
  const useId=identifier(input.useId),missionId=identifier(input.missionId),planHash=hashValue(input.planHash),packageHash=hashValue(input.packageHash);
  const m=missions.read(ctx,missionId),plan=m.plan,t=forge.read(ctx,input.toolId,input.toolVersion);
  if(!plan||plan.hash!==planHash||plan.version!==input.planVersion||plan.baseline?.status!=='observed'||!plan.baseline.commit||['archived','validated','cancelled'].includes(m.state))fail('REVISION_CONFLICT','Current observed plan required',409);
  if(t.packageHash!==packageHash||t.state!=='staged_review_only'||!schemaMatches(t.manifest.inputSchema,input.input)||Buffer.byteLength(JSON.stringify(input.input))>32768)fail('INVALID_INPUT','Exact available package and bounded input required');
  const spec={projectId:p,useId,missionId,planVersion:plan.version,planHash,commit:plan.baseline.commit,toolId:t.toolId,toolVersion:t.version,packageHash,dispositionRevision:t.disposition.revision,input:input.input,purpose:shortText(input.purpose,1000),proposedBy:ctx.kind,policyHash:digest(POLICY)};
  const requestHash=digest(spec);
  return tx(()=>{ensureProjectScope(db,p);const r=latest(p,useId);if(r){const old=view(r);if(old.requestHash===requestHash)return old;fail('IDEMPOTENCY_CONFLICT','Use ID reused',409)}
   if(db.prepare('SELECT COUNT(DISTINCT use_id) AS n FROM forge_mission_uses WHERE project_id=?').get(p).n>=200)fail('CAPACITY_EXCEEDED','Use capacity',409);
   return put({...spec,requestHash,state:'proposed',revision:1,previousHash:null,createdAt:now(),updatedAt:now()})
  });
 }
 function evidence(ctx,b,trialId,trialHash){
  current(ctx,b);
  const cfg=configFor(b.projectId),pkg=forge.packageForTrial(ctx,b.toolId,b.toolVersion);
  if(!cfg||cfg.enabled!==true||!sandboxEligible(pkg))fail('POLICY_DENIED','Approved sandbox and supported pure package required',403);
  const t=trials.verifyReceipt(b.projectId,trialId,trialHash);
  if(t.packageHash!==b.packageHash||t.toolId!==b.toolId||t.toolVersion!==b.toolVersion)fail('POLICY_DENIED','Exact package trial required',403);
  return {cfg,pkg,trial:t};
 }
 function review(ctx,input){
  const p=user(ctx);assertShape(input,['useId','expectedRevision','expectedUseHash','trialId','trialHash','confirmSourceLicenseAndInput','reason']);
  assertRevision(input.expectedRevision);
  const old=view(latest(p,input.useId)),requestHash=digest(input);
  if(old.revision!==input.expectedRevision||old.useHash!==hashValue(input.expectedUseHash)){if(old.revision===input.expectedRevision+1&&old.reviewHash===requestHash)return old;fail('REVISION_CONFLICT','Use changed',409)}
  if(old.state!=='proposed'||input.confirmSourceLicenseAndInput!==true)fail('POLICY_DENIED','Explicit source, license and input review required',403);
  const {cfg,trial}=evidence(ctx,old,input.trialId,input.trialHash);
  const corePolicyReceipt=requireCoreAction(ctx,{operationKind:'tool.execute',missionId:old.missionId,planVersion:old.planVersion,targetHash:old.useHash});
  const approval={corePolicyReceipt,trialId:trial.trialId,trialHash:trial.trialHash,environmentHash:trial.environmentHash,configHash:digest(cfg),policyHash:digest(POLICY),inputHash:digest(old.input),reviewer:'local-user',reason:shortText(input.reason,1000),expiresAt:new Date(Date.parse(now())+POLICY.maxApprovalMs).toISOString()};
  return next(old,'approved_once',{approval,reviewHash:requestHash});
 }
 async function execute(ctx,input){
  const p=user(ctx);assertShape(input,['useId','expectedRevision','expectedUseHash']);assertRevision(input.expectedRevision);
  const old=view(latest(p,input.useId)),requestHash=digest(input);
  if(old.executeHash===requestHash)return old;
  if(old.state!=='approved_once'||old.revision!==input.expectedRevision||old.useHash!==hashValue(input.expectedUseHash))fail('REVISION_CONFLICT','Current one-shot approval required',409);
  const a=old.approval;
  if(a.policyHash!==digest(POLICY)||a.inputHash!==digest(old.input)||Date.parse(now())>=Date.parse(a.expiresAt))fail('POLICY_DENIED','Approval stale or expired',403);
  const corePolicyReceipt=requireCoreAction(ctx,{operationKind:'tool.execute',missionId:old.missionId,planVersion:old.planVersion,targetHash:old.previousHash});
  if(!a.corePolicyReceipt||digest(a.corePolicyReceipt)!==digest(corePolicyReceipt))fail('POLICY_DENIED','Core execution policy changed or approval lacks a current receipt',403);
  const {cfg,pkg}=evidence(ctx,old,a.trialId,a.trialHash);
  if(digest(cfg)!==a.configHash)fail('POLICY_DENIED','Sandbox configuration changed',403);
  if(trials.hasUnsettled()||db.prepare("SELECT 1 FROM forge_mission_uses a WHERE a.revision=(SELECT MAX(b.revision) FROM forge_mission_uses b WHERE b.project_id=a.project_id AND b.use_id=a.use_id) AND json_extract(a.body,'$.state') IN ('running','recovery_required') LIMIT 1").get())fail('RECOVERY_REQUIRED','Other sandbox execution active or unresolved',409);
  const pending=next(old,'running',{executeHash:requestHash,corePolicyReceipt});
  try{
   const result=await sandboxFor(cfg).execute(pkg,old.input,{expectedEnvironmentHash:a.environmentHash});
   if(result.status==='recovery_required')return next(pending,'recovery_required',{result:{status:result.status,reason:result.reason??null,evidence:result.evidence??null}});
   let stable=true;try{evidence(ctx,old,a.trialId,a.trialHash);stable=digest(configFor(p))===a.configHash}catch{stable=false}
   const passed=stable&&result.status==='observed'&&result.isolationVerified===true&&result.evidence?.environmentHash===a.environmentHash&&schemaMatches(pkg.manifest.outputSchema,result.output);
   return next(pending,passed?'completed':'not_executed_or_failed',{result:{status:passed?'observed':result.status==='observed'?'not_verified':result.status,isolationVerified:passed,reason:passed?null:!stable?'authorization_changed':result.reason??'environment_or_output_mismatch',output:passed?result.output:null,evidence:result.evidence??null,at:now()},hostInvocationVerified:false});
  }catch{return next(pending,'recovery_required',{result:{status:'recovery_required',reason:'execution_uncertain'}})}
 }
 function read(ctx,id){return view(latest(project(ctx),id))}
 function verifiedUse(p,x,t){
  try{
   const rows=db.prepare('SELECT * FROM forge_mission_uses WHERE project_id=? AND use_id=? ORDER BY revision').all(p,x.useId),chain=rows.map(view);
   if(chain.length!==4||chain.some((r,i)=>r.revision!==i+1||r.previousHash!==(i?chain[i-1].useHash:null)||r.requestHash!==x.requestHash)||chain.map(r=>r.state).join(',')!=='proposed,approved_once,running,completed')return false;
   const a=x.approval;
   if(!a||a.corePolicyReceipt?.policyDigest!==corePolicyDigest||a.corePolicyReceipt?.policyVersion!==corePolicyVersion||a.corePolicyReceipt?.targetHash!==chain[0].useHash||a.corePolicyReceipt?.missionId!==x.missionId||a.corePolicyReceipt?.planVersion!==x.planVersion||a.corePolicyReceipt?.authority!=='local-user'||a.reviewer!=='local-user'||a.policyHash!==digest(POLICY)||a.inputHash!==digest(x.input)||digest(chain[1].approval)!==digest(a)||digest(chain[2].approval)!==digest(a)||chain[2].executeHash!==x.executeHash||x.result?.isolationVerified!==true||x.result?.evidence?.environmentHash!==a.environmentHash||!schemaMatches(t.manifest.outputSchema,x.result.output))return false;
   const trial=trials.verifyReceipt(p,a.trialId,a.trialHash);
   return trial.toolId===x.toolId&&trial.toolVersion===x.toolVersion&&trial.packageHash===x.packageHash&&trial.environmentHash===a.environmentHash;
  }catch{return false}
 }
 function reuse(ctx,toolId,toolVersion,packageHash){
  const p=project(ctx),t=forge.read(ctx,toolId,toolVersion);
  if(t.packageHash!==hashValue(packageHash))fail('REVISION_CONFLICT','Package changed',409);
  const candidates=db.prepare('SELECT a.* FROM forge_mission_uses a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM forge_mission_uses b WHERE b.project_id=a.project_id AND b.use_id=a.use_id) ORDER BY a.use_id LIMIT 200').all(p).map(view).filter(x=>x.packageHash===packageHash&&x.toolId===toolId&&x.toolVersion===toolVersion&&x.state==='completed'&&x.result?.status==='observed');
  const uses=candidates.filter(x=>verifiedUse(p,x,t));
  return {toolId,toolVersion,packageHash,successfulUses:uses.length,unverifiedUses:candidates.length-uses.length,distinctMissions:new Set(uses.map(x=>x.missionId)).size,receipts:uses.map(x=>({useId:x.useId,missionId:x.missionId,useHash:x.useHash,environmentHash:x.result.evidence?.environmentHash??null})),currentDisposition:t.state,hostInvocationVerified:false,promotionAuthorized:false};
 }
 function recommendArsenalPromotion(ctx,input){
  const p=user(ctx);assertShape(input,['toolId','toolVersion','expectedPackageHash','minDistinctMissions'],['toolId','toolVersion','expectedPackageHash']);
  const minMissions=input.minDistinctMissions??2;
  if(!Number.isSafeInteger(minMissions)||minMissions<2||minMissions>200)fail('INVALID_INPUT','At least two distinct missions required');
  const gate=forge.verifyPackageGate(ctx,{toolId:input.toolId,version:input.toolVersion,expectedPackageHash:input.expectedPackageHash});
  const stats=reuse(ctx,input.toolId,input.toolVersion,input.expectedPackageHash);
  const eligibleForHumanPromotion=gate.integrityVerified&&gate.state==='staged_review_only'&&stats.distinctMissions>=minMissions;
  return {
   ...stats,
   minDistinctMissions:minMissions,
   eligibleForHumanPromotion,
   promotionAuthorized:false,
   automaticPromotionBlocked:true,
   requiresLocalUserApproval:true
  };
 }
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM forge_mission_uses a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM forge_mission_uses b WHERE b.project_id=a.project_id AND b.use_id=a.use_id) ORDER BY a.use_id LIMIT 200').all(p).map(view)}}
 return {propose,review,execute,read,reuse,recommendArsenalPromotion,list,hasUnsettled:()=>!!db.prepare("SELECT 1 FROM forge_mission_uses a WHERE a.revision=(SELECT MAX(b.revision) FROM forge_mission_uses b WHERE b.project_id=a.project_id AND b.use_id=a.use_id) AND json_extract(a.body,'$.state') IN ('running','recovery_required') LIMIT 1").get()};
}
