import {capacity,profiles} from '../../../packages/project-kit/delegation/capacity.mjs';
import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {EFFICIENCY_PROFILES,corePolicyDigest,corePolicyVersion} from './policy.mjs';
const efforts=['low','medium','high','xhigh','max'];
const themes=['arcane','light','host','contrast'];
const profileNames=['supervised','balanced','autonomous','custom','expedition']; // custom gate edits remain R4 and out of this UI
function model(v){assertShape(v,['modelId','effort']);if(v.modelId!==null&&(typeof v.modelId!=='string'||!/^[a-zA-Z0-9._-]{1,100}$/.test(v.modelId))||v.effort!==null&&!efforts.includes(v.effort))fail('INVALID_INPUT','Invalid model or effort');return {modelId:v.modelId,effort:v.effort};}
function selections(v,task=false){if(!Array.isArray(v)||v.length>80)fail('INVALID_INPUT','At most 80 model mappings');const seen=new Set();return v.map(x=>{assertShape(x,task?['missionId','taskId','modelId','effort']:['specialistId','modelId','effort']);const key=task?JSON.stringify([identifier(x.missionId),identifier(x.taskId)]):identifier(x.specialistId);if(seen.has(key))fail('INVALID_INPUT','Duplicate model mapping');seen.add(key);const sel=model({modelId:x.modelId,effort:x.effort});return task?{missionId:x.missionId,taskId:x.taskId,...sel}:{specialistId:x.specialistId,...sel};}).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));}
export function validateOperationalSettings(v){const required=['autonomy','efficiency','theme','nativeParallelWorkers','defaultModel','specialistModels','taskModels'];assertShape(v,[...required,'performance','archiveUntil'],required);if(v.archiveUntil!=null&&(!['autonomous','custom'].includes(v.autonomy)||!Number.isSafeInteger(v.archiveUntil)||v.archiveUntil<=0||v.archiveUntil>8640000000000000))fail('INVALID_INPUT','Invalid archive permission');if(v.performance!==undefined&&(typeof v.performance!=='string'||!Object.hasOwn(profiles,v.performance)))fail('INVALID_INPUT','Unknown performance profile');if(!profileNames.includes(v.autonomy)||!EFFICIENCY_PROFILES.includes(v.efficiency)||!themes.includes(v.theme)||!Number.isSafeInteger(v.nativeParallelWorkers)||v.nativeParallelWorkers<1||v.nativeParallelWorkers>32)fail('INVALID_INPUT','Invalid operational preference');return {...(v.archiveUntil?{archiveUntil:v.archiveUntil}:{}),...(v.performance?{performance:v.performance}:{}),autonomy:v.autonomy,efficiency:v.efficiency,theme:v.theme,nativeParallelWorkers:v.nativeParallelWorkers,defaultModel:model(v.defaultModel),specialistModels:selections(v.specialistModels),taskModels:selections(v.taskModels,true)};}
export function openOperationalSettings(db,{metrics,observatory,legacyWorkersFor=()=>1,missionFor=null,catalogFor=null}){
 const actor=(ctx,admin=false)=>{if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)||admin&&ctx.kind!=='local_user')fail('POLICY_DENIED','Local project authority required',403);return identifier(ctx.projectId)};

 function current(p){const row=db.prepare('SELECT * FROM project_operational_settings WHERE project_id=? ORDER BY revision DESC LIMIT 1').get(p);if(!row){const settings={autonomy:'balanced',efficiency:'balanced',theme:'arcane',nativeParallelWorkers:legacyWorkersFor(p)===2?2:1,defaultModel:{modelId:null,effort:null},specialistModels:[],taskModels:[]};return {projectId:p,revision:0,settings,recordHash:digest({projectId:p,revision:0,settings}),origin:'legacy_or_default'};}const b=JSON.parse(row.body);if(digest(b)!==row.body_hash||b.projectId!==p||b.revision!==row.revision)fail('INTEGRITY_FAILED','Settings record changed',422);validateOperationalSettings(b.settings);return {...b,recordHash:row.body_hash,origin:'local_user_revision'};}
 function read(ctx){const p=actor(ctx),v=current(p);const m=metrics.getOptIn(p),i=observatory.enabled(p);return {...v,consent:{metrics:m,invocations:i},consentHash:digest({metrics:m,invocations:i}),effective:{capacity:budget(p),nativeParallelWorkers:workers(p),policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,autonomyEnforcement:v.settings.archiveUntil>Date.now()?'validated_archive_only':'hard_gates_unchanged_preferences_only',modelAvailability:'host_not_verified'},profiles:profileNames,efficiencyProfiles:EFFICIENCY_PROFILES,permissions:{projectAgent:v.settings.archiveUntil>Date.now()?'archive_validated':'request_only',localUser:'confirm_exact_intent',r3:'explicit_review',r4:'independent_review_required',automaticExecution:false},limitations:['Somente o arquivamento após homologação admite permissão temporária explícita.','Actual model availability is determined by host; no quota management.']};}
 function verifiedCompletion(r){
  if(!r.programmatic_invocation||r.status!=='completed')return false;
  const a=JSON.parse(r.acceptance_receipt_json),c=JSON.parse(r.completion_receipt_json??'null');
  return c?.hostExecutionVerified===true&&c.provenance==='core_owned_cli_process'&&a.bindingHash===digest(a.binding)&&c.bindingHash===a.bindingHash;
 }
 function budget(p){
  const settings=current(p).settings;
  const records=db.prepare("SELECT status,completion_receipt_json,acceptance_receipt_json,programmatic_invocation FROM adapter_dispatches WHERE project_id=? AND execution_mode='native_cli_observed' AND status IN ('completed','failed','cancelled','recovery_required') ORDER BY updated_at DESC,rowid DESC LIMIT 32").all(p).reverse();
  return capacity(settings,records.map(r=>{
    const verified=verifiedCompletion(r),receipt=verified?JSON.parse(r.completion_receipt_json):null;
    return {status:r.status,verified,start:receipt?.invocationStart,end:receipt?.invocationEnd};
  }));
 }
 function workers(p){return budget(p).workers;}
 function selection(p,mid,tid,sid,explicit){const s=current(p).settings,task=s.taskModels.find(x=>x.missionId===mid&&x.taskId===tid),spec=s.specialistModels.find(x=>x.specialistId===sid),base=task??spec??s.defaultModel;return {modelId:explicit?.modelId??base.modelId,effort:explicit?.effort??base.effort};}
 function preview(ctx,a){const p=actor(ctx),v=read(ctx),input=a.learningInput;if(a.targetId!==p||a.targetRevision!==v.revision+1)fail('REVISION_CONFLICT','Settings revision changed',409);
  if(a.operationKind==='settings.preferences'){
   assertShape(input,['expectedRecordHash','settings']);if(hashValue(input.expectedRecordHash)!==v.recordHash)fail('REVISION_CONFLICT','Settings changed',409);
   const next=validateOperationalSettings(input.settings);
   if(next.archiveUntil&&next.archiveUntil!==v.settings.archiveUntil&&(next.archiveUntil<=Date.now()||next.archiveUntil>Date.now()+7*86400000))fail('INVALID_INPUT','Choose a future deadline within seven days');
   for(const x of next.taskModels){const m=missionFor?.(ctx,x.missionId);if(!m?.plan?.tasks.some(t=>t.id===x.taskId))fail('INVALID_INPUT','Task mapping requires current mission task');}
   if(catalogFor){const ids=new Set(catalogFor(p).map(x=>x.id));for(const x of next.specialistModels)if(!ids.has(x.specialistId))fail('INVALID_INPUT','Unknown canonical specialist');}
   return {before:v.settings,after:next,recordHash:v.recordHash,revision:v.revision,executionAuthorized:false};
  }
  assertShape(input,['expectedConsentHash','enabled']);if(typeof input.enabled!=='boolean'||hashValue(input.expectedConsentHash)!==v.consentHash)fail('REVISION_CONFLICT','Consent changed or invalid',409);
  if(!['settings.metrics','settings.invocations'].includes(a.operationKind))fail('INVALID_INPUT','Unknown settings action');
  return {before:v.consent,after:{...v.consent,[a.operationKind==='settings.metrics'?'metrics':'invocations']:input.enabled},consentHash:v.consentHash,revision:v.revision,executionAuthorized:false};
 }
 function apply(ctx,a){const p=actor(ctx,true),v=preview(ctx,a);
  if(a.operationKind==='settings.metrics')return {...metrics.setOptIn(p,a.learningInput.enabled),state:'consent_recorded'};
  if(a.operationKind==='settings.invocations')return {...observatory.setConsent(p,a.learningInput.enabled),state:'consent_recorded'};
  const body={projectId:p,revision:a.targetRevision,settings:v.after,priorHash:v.recordHash,reason:shortText(a.reason,500),at:new Date().toISOString(),actor:'local-user'};
  db.exec('BEGIN IMMEDIATE');try{if(current(p).recordHash!==v.recordHash)fail('REVISION_CONFLICT','Settings changed',409);db.prepare('INSERT INTO project_operational_settings VALUES(?,?,?,?)').run(p,body.revision,JSON.stringify(body),digest(body));db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  return {state:'recorded',...read(ctx)};
 }
 return {current,read,workers,budget,selection,preview,apply};
}
