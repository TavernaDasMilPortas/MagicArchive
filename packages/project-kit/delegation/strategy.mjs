import {digest,fail} from '../../domain/commands.mjs';
import {scopeAllows} from '../../domain/missions.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {expandCompoundAssetPaths} from './index.mjs';
import {capacity} from './capacity.mjs';
const liveReservationStates=new Set(['reserved','running_declared','waiting','stale_plan_live_lease','reconciliation_required']);
// Preview is derived from the server's current durable plan and blockers.
// No host is launched, and historical receipt matches are not task acceptance.
export function planStrategy(resume,results=[],delegations=[]){
 const m=resume.mission,plan=m.plan;
 if(!plan)return {missionId:m.missionId,strategy:'investigate',tasks:[],executionAuthorized:false,reason:'No current plan'};
 const limit=resume.capacity?.workers??capacity().workers;
 const liveReservations=delegations.filter(d=>liveReservationStates.has(d.state));
 const blocked=new Set(resume.blockingTaskIds),authorityBlocked=new Set(resume.authorityBlockedTaskIds??[]),accepted=new Set(resume.acceptedTaskIds??[]),tasks=plan.tasks.map(t=>{
  const attempts=results.filter(r=>r.planVersion===plan.version&&r.taskId===t.id);
  const latest=t.criteria.map(c=>({criterionId:c.id,result:attempts.find(a=>a.criterionId===c.id)??null}));
  const active=delegations.filter(d=>d.planVersion===plan.version&&d.taskId===t.id&&['reserved','running_declared','waiting'].includes(d.state));
  const failed=attempts.filter(a=>a.accepted===false).length;
  const exhausted=delegations.some(d=>d.planVersion===plan.version&&d.taskId===t.id&&d.correctionCount>=2&&['failed','review','expired','expired_observed'].includes(d.state));
  const staleLease=delegations.some(d=>d.taskId===t.id&&['stale_plan_live_lease','reconciliation_required'].includes(d.state));
  const state=resume.baselineChanged?'stale_baseline':staleLease?'reconciliation_required':blocked.has(t.id)?'awaiting_decision':authorityBlocked.has(t.id)?'awaiting_creator_authority':active.length?'already_reserved':accepted.has(t.id)?'creator_accepted':exhausted?'replan_required':t.dependsOn.some(d=>!accepted.has(d))?'awaiting_independent_predecessor_acceptance':latest.every(x=>x.result?.accepted===true)?'technical_matches_pending_review':liveReservations.length>=limit?'awaiting_cooperative_slot':'available_for_preparation';
  return {taskId:t.id,title:t.title,dependsOn:t.dependsOn,weight:t.weight,state,failedAttempts:failed,activeDelegations:active.map(d=>d.delegationId),criteria:latest.map(x=>({criterionId:x.criterionId,latestResultId:x.result?.resultId??null,technicalMatch:x.result?.accepted??null}))};
 });
 const strategy=resume.baselineChanged?'investigate':tasks.some(t=>t.state==='replan_required')?'replan':blocked.size?'council':tasks.length===1?'direct':'sequential';
 const preview={missionId:m.missionId,planVersion:plan.version,planHash:plan.hash,missionRevision:m.revision,strategy,tasks,authorityBlockedTaskIds:[...authorityBlocked],cooperativeCapacity:{activeOrUnreconciled:liveReservations.length,maxAllowed:limit,source:resume.capacity?'project_policy':'unverified_host_sequential_policy'},hostParallelism:'not_verified',executionAuthorized:false,limitations:['No automatic dispatch, write permission, integration or acceptance.','Only current creator task acceptance over verified receipts releases dependent tasks; native reviewer identity and write permission remain separate.','Sequential recommendation is conservative until host capability and policy are verified.']};
 return {...preview,strategyHash:digest(preview)};
}
export function guardMissionLease(resume,contract,preview){
 const m=resume.mission;
 if(!m.plan||contract.planVersion!==m.plan.version)fail('REVISION_CONFLICT','Delegation must bind the current mission plan',409);
 if(m.state!=='executing')fail('INVALID_TRANSITION','Mission must be executing to reserve a task',422);
 if(resume.baselineChanged)fail('STALE_BASELINE','Current baseline differs from plan',409);
 const task=preview.tasks.find(t=>t.taskId===contract.taskId);
 if(!task)fail('INVALID_INPUT','Unknown mission task');
 const planned=m.plan.tasks.find(t=>t.id===contract.taskId);
 if(planned?.work)fail('POLICY_DENIED','Explicit N4 work contracts must use advance_expedition; legacy reservation cannot override task ownership',403);
 if(task.state!=='available_for_preparation')fail('POLICY_DENIED','Task cannot reserve: '+task.state,403);
 if((resume.leaseReconciliation??[]).filter(d=>liveReservationStates.has(d.state)).length>=preview.cooperativeCapacity.maxAllowed)fail('POLICY_DENIED','Project cooperative capacity reached; release or reconcile current reservation',403);
 if(!Array.isArray(contract.writeScope)||contract.writeScope.length||!Array.isArray(contract.readScope))fail('POLICY_DENIED','Durable mission reservations require explicit readScope and empty writeScope',403);
 const paths=[...(contract.paths??[]),...contract.readScope,...contract.writeScope];
 for(const p of paths){
  let normalized;try{normalized=normalizeSafeRelPath(p)}catch{fail('INVALID_INPUT','Unsafe delegation path')}
  if(expandCompoundAssetPaths(normalized).some(x=>!scopeAllows(m.scope,x)||(m.scope.excluded??[]).some(ex=>ex.toLowerCase()===x.toLowerCase()||ex.toLowerCase().startsWith(x.toLowerCase()+'/'))))fail('SCOPE_DENIED','Delegation or compound asset outside mission scope',403);
 }
 // The independent review gate is not active. This route grants only a
 // cooperative reservation, not authorization to execute a write effect.
 if((contract.writeScope??[]).length)fail('POLICY_DENIED','Durable mission write leases await independent policy activation',403);
 return true;
}

export function selectAdaptiveStrategy({
 resume,
 results=[],
 delegations=[],
 impact=null,
 capabilities=null,
 efficiencyProfile='balanced',
 quotaState=null,
 quotaManagementEnabled=true,
 manualOverride=null
}={}){
 const base=planStrategy(resume,results,delegations);
 const m=resume?.mission;
 const plan=m?.plan;
 const risk=impact?.risk??(resume?.blockingTaskIds?.length?'R2':'R1');
 const readyIndependent=(base.tasks??[]).filter(t=>t.state==='available_for_preparation'&&(t.dependsOn??[]).every(d=>(resume.acceptedTaskIds??[]).includes(d)));
 const parallelCapable=capabilities?.parallelSupported===true;
 const quotaKnown=quotaState?.status==='reported_current'&&Number.isFinite(quotaState?.remainingPercent)&&quotaState.remainingPercent>=0&&quotaState.remainingPercent<=100;
 const quotaSufficient=quotaKnown&&quotaState.remainingPercent>20;
 const quotaExhausted=quotaState?.status==='expired'||(quotaKnown&&quotaState.remainingPercent<=10);
 // V6 live planning no longer depends on provider quota. Existing callers
 // retain legacy behavior; independent parallelism still requires proof and
 // explicit policy authorization, not merely a declared capability.
 const parallelPolicyAllows=quotaManagementEnabled?quotaSufficient:capabilities?.parallelAuthorized===true;
 const parallelBlockedReason=!parallelCapable?'parallel_capability_unverified':!parallelPolicyAllows?(quotaManagementEnabled?(!quotaKnown?'quota_unknown':'quota_low_or_expired'):'parallel_policy_not_authorized'):null;

 let flow='planned_dag';
 if(base.strategy==='investigate')flow='investigate_stale_baseline';
 else if(base.strategy==='replan')flow='replan_required';
 else if(base.strategy==='council')flow='blocked_awaiting_decision';
 else if(base.strategy==='direct')flow='direct';

 let topology='single';
 let degradedReason=null;
 if(base.strategy==='council'||['R3','R4'].includes(risk)){
  topology='council_review';
 }else if(readyIndependent.length>=2){
  if(parallelCapable&&parallelPolicyAllows&&efficiencyProfile!=='economic'){
   topology='parallel_independent';
  }else{
   topology='specialist_sequential';
   if(!parallelCapable)degradedReason='Host parallel subagent capability not verified; conservative sequential fallback.';
   else if(!quotaManagementEnabled&&!parallelPolicyAllows)degradedReason='Parallel execution has not been authorized by Core policy.';
   else if(quotaManagementEnabled&&!quotaKnown)degradedReason='Account quota unknown; conservative sequential fallback avoids unbudgeted spend.';
   else if(quotaManagementEnabled&&!quotaSufficient)degradedReason='Account quota low/expired; conservative sequential fallback.';
   else if(efficiencyProfile==='economic')degradedReason='Economic efficiency profile prefers lowest-cost sequential execution.';
  }
 }else if((base.tasks??[]).length>1){
  topology='specialist_sequential';
 }

 // Deterministic-first reasoning tier selection
 let reasoning='standard';
 const allDeterministic=(plan?.tasks??[]).length>0&&(plan?.tasks??[]).every(t=>(t.criteria??[]).every(c=>c.type==='technical'));
 if(['R3','R4'].includes(risk)||base.strategy==='replan'||efficiencyProfile==='excellence'){
  reasoning='deep_review';
 }else if(allDeterministic||efficiencyProfile==='economic'||['R0','R1'].includes(risk)&&topology==='single'){
  reasoning='deterministic_first';
 }

 const alternatives=[
  {topology:'single',reasoning:'deterministic_first',costTier:'lowest',eligible:(base.tasks??[]).length<=1&&!['R3','R4'].includes(risk),blockedReason:(base.tasks??[]).length>1?'Multiple tasks in DAG':null},
  {topology:'specialist_sequential',reasoning:'standard',costTier:'low',eligible:!['R3','R4'].includes(risk),blockedReason:null},
  {topology:'parallel_independent',reasoning:'standard',costTier:'medium_high',eligible:readyIndependent.length>=2&&parallelCapable&&parallelPolicyAllows&&efficiencyProfile!=='economic'&&!['R3','R4'].includes(risk),blockedReason:parallelBlockedReason??(efficiencyProfile==='economic'?'economic_profile': ['R3','R4'].includes(risk)?'critical_risk':readyIndependent.length<2?'insufficient_independent_tasks':null)},
  {topology:'council_review',reasoning:'deep_review',costTier:'governed',eligible:true,blockedReason:null}
 ];

 let appliedOverride=null;
 if(manualOverride&&typeof manualOverride==='object'){
  const proposed=manualOverride.topology??topology,proposedReasoning=manualOverride.reasoning??reasoning;
  const permitted=alternatives.some(a=>a.topology===proposed&&a.eligible);
  const critical=['R3','R4'].includes(risk)||base.strategy==='council'||base.strategy==='replan'||base.strategy==='investigate';
  if(!permitted||(critical&&proposed!==topology)||!['standard','deterministic_first','deep_review'].includes(proposedReasoning)||(reasoning==='deep_review'&&proposedReasoning!=='deep_review')){
   degradedReason='Manual override refused: current Core gates, risk or verified capabilities do not permit the requested strategy.';
  }else{
   topology=proposed;reasoning=proposedReasoning;
   appliedOverride={topology,reasoning,reason:String(manualOverride.reason??'User manual strategy override').slice(0,500)};
  }
 }

 const justification=`flow=${flow}, topology=${topology}, reasoning=${reasoning}, risk=${risk}, efficiency=${efficiencyProfile}${degradedReason?` (${degradedReason})`:''}`;
 const adaptive={
  missionId:base.missionId,
  planVersion:base.planVersion??null,
  planHash:base.planHash??null,
  missionRevision:base.missionRevision??m?.revision??0,
  strategy:base.strategy,
  strategyHash:base.strategyHash??null,
  topology,
  reasoning,
  flow,
  risk,
  efficiencyProfile,
  deterministicFirst:true,
  cacheEligible:Boolean(!resume?.baselineChanged&&(!quotaManagementEnabled||!quotaExhausted)),
  quotaManagementEnabled,
  selectiveContextRecommended:true,
  degradedReason,
  justification,
  alternatives,
  manualOverrideAllowed:true,
  appliedOverride,
  executionAuthorized:false
 };
 return {...adaptive,adaptiveHash:digest(adaptive)};
}
