import {digest,fail} from '../../domain/commands.mjs';
import {scopeAllows} from '../../domain/missions.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {expandCompoundAssetPaths} from './index.mjs';
// Preview is derived from the server's current durable plan and blockers.
// No host is launched, and historical receipt matches are not task acceptance.
export function planStrategy(resume,results=[],delegations=[]){
 const m=resume.mission,plan=m.plan;
 if(!plan)return {missionId:m.missionId,strategy:'investigate',tasks:[],executionAuthorized:false,reason:'No current plan'};
 const blocked=new Set(resume.blockingTaskIds),tasks=plan.tasks.map(t=>{
  const attempts=results.filter(r=>r.planVersion===plan.version&&r.taskId===t.id);
  const latest=t.criteria.map(c=>({criterionId:c.id,result:attempts.find(a=>a.criterionId===c.id)??null}));
  const active=delegations.filter(d=>d.planVersion===plan.version&&d.taskId===t.id&&['reserved','running_declared','waiting'].includes(d.state));
  const failed=attempts.filter(a=>a.accepted===false).length;
  const exhausted=delegations.some(d=>d.planVersion===plan.version&&d.taskId===t.id&&d.correctionCount>=2&&['failed','review','expired','expired_observed'].includes(d.state));
  const staleLease=delegations.some(d=>d.taskId===t.id&&['stale_plan_live_lease','reconciliation_required'].includes(d.state));
  const state=resume.baselineChanged?'stale_baseline':staleLease?'reconciliation_required':blocked.has(t.id)?'awaiting_decision':active.length?'already_reserved':exhausted?'replan_required':t.dependsOn.length?'awaiting_independent_predecessor_acceptance':latest.every(x=>x.result?.accepted===true)?'technical_matches_pending_review':'available_for_preparation';
  return {taskId:t.id,title:t.title,dependsOn:t.dependsOn,weight:t.weight,state,failedAttempts:failed,activeDelegations:active.map(d=>d.delegationId),criteria:latest.map(x=>({criterionId:x.criterionId,latestResultId:x.result?.resultId??null,technicalMatch:x.result?.accepted??null}))};
 });
 const strategy=resume.baselineChanged?'investigate':tasks.some(t=>t.state==='replan_required')?'replan':blocked.size?'council':tasks.length===1?'direct':'sequential';
 const preview={missionId:m.missionId,planVersion:plan.version,planHash:plan.hash,missionRevision:m.revision,strategy,tasks,hostParallelism:'not_verified',executionAuthorized:false,limitations:['No automatic dispatch, write permission, integration or acceptance.','Technical receipts alone do not release dependent tasks.','Sequential recommendation is conservative until host capability and policy are verified.']};
 return {...preview,strategyHash:digest(preview)};
}
export function guardMissionLease(resume,contract,preview){
 const m=resume.mission;
 if(!m.plan||contract.planVersion!==m.plan.version)fail('REVISION_CONFLICT','Delegation must bind the current mission plan',409);
 if(m.state!=='executing')fail('INVALID_TRANSITION','Mission must be executing to reserve a task',422);
 if(resume.baselineChanged)fail('STALE_BASELINE','Current baseline differs from plan',409);
 const task=preview.tasks.find(t=>t.taskId===contract.taskId);
 if(!task)fail('INVALID_INPUT','Unknown mission task');
 if(task.state!=='available_for_preparation')fail('POLICY_DENIED','Task cannot reserve: '+task.state,403);
 if(!Array.isArray(contract.writeScope)||contract.writeScope.length||!Array.isArray(contract.readScope))fail('POLICY_DENIED','Durable mission reservations require explicit readScope and empty writeScope',403);
 const paths=[...(contract.paths??[]),...contract.readScope,...contract.writeScope];
 for(const p of paths){
  let normalized;try{normalized=normalizeSafeRelPath(p)}catch{fail('INVALID_INPUT','Unsafe delegation path')}
  if(expandCompoundAssetPaths(normalized).some(x=>!scopeAllows(m.scope,x)))fail('SCOPE_DENIED','Delegation or compound asset outside mission scope',403);
 }
 // The independent review gate is not active. This route grants only a
 // cooperative reservation, not authorization to execute a write effect.
 if((contract.writeScope??[]).length)fail('POLICY_DENIED','Durable mission write leases await independent policy activation',403);
 return true;
}
