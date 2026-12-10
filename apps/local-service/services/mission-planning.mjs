import {selectAdaptiveStrategy,COOPERATIVE_MISSION_MAX_RESERVATIONS} from '../../../packages/project-kit/delegation/strategy.mjs';
import {assembleDynamicTeam} from '../../../packages/domain/mages.mjs';
import {computeRiskLevel} from './policy.mjs';
import {evaluateBudgetAndModelGovernor} from './assisted-quota.mjs';
import {digest} from '../../../packages/domain/commands.mjs';

// Core-derived recommendation. This is neither a host dispatch nor a grant
// of write permission. Only canonical mission/task paths are used for routing.
export function buildMissionPlanningProjection(resume,results=[],delegations=[],catalogEntries=[]){
 const m=resume.mission,plan=m.plan;
 const risk=computeRiskLevel({operationKind:'mission.plan',targetPaths:m.scope?.included??[]});
 const adaptive=selectAdaptiveStrategy({resume,results,delegations,impact:{risk},
   capabilities:{parallelSupported:false,parallelAuthorized:false},efficiencyProfile:'balanced',quotaManagementEnabled:false});
 const liveLeases=delegations.filter(d=>['reserved','running_declared','waiting','stale_plan_live_lease','reconciliation_required'].includes(d.state)).length;
 // The host's parallel execution remains unverified. One cooperative
 // reservation at a time is a policy decision, not a quota estimate.
 const governor={...evaluateBudgetAndModelGovernor({activeConcurrency:liveLeases,maxConcurrency:COOPERATIVE_MISSION_MAX_RESERVATIONS,quotaSnapshot:null,
   hostModelSwitchSupported:false,efficiencyProfile:'balanced',autonomyProfile:'balanced'}),quotaManagementEnabled:false,
   concurrencyPolicySource:'unverified_host_sequential_policy'};
 const modelRecommendations=(plan?.tasks??[]).map(task=>{
   const criteria=task.criteria??[];
   const riskForTask=computeRiskLevel({operationKind:'mission.plan',targetPaths:criteria.flatMap(c=>c.check?.path?[c.check.path]:[])});
   const critical=['R3','R4'].includes(risk)||['R3','R4'].includes(riskForTask);
   // Deterministic checks are still run by the Core; this recommends the
   // model tier for interpretation/implementation, not a paid invocation.
   const deterministic=criteria.length>0&&criteria.every(c=>c.type==='technical'&&c.check?.kind==='file_sha256');
   const tier=critical||adaptive.reasoning==='deep_review'?'strategic':deterministic?'economic':'balanced';
   const reasoning=tier==='strategic'?'deep_review':deterministic?'deterministic_first':'standard';
   return {taskId:task.id,tier,reasoning,modelId:null,selectionMode:'host_or_user_selection',
     selectionAuthorized:false,reason:critical?'Critical mission or task risk requires stronger review.':tier==='strategic'?'Plan requires deeper review.':deterministic?'Exact hash checks run deterministically; model assistance can be lightweight.':'Ordinary implementation or review; use the host-selected balanced model.'};
 });
 const knownTasks=[],unknownTaskIds=[];
 for(const t of plan?.tasks??[]){
   const paths=[...new Set(t.work?[...t.work.readScope,...t.work.writeScope]:(t.criteria??[]).flatMap(c=>c.check?.path?[c.check.path]:[]))];
   if(paths.length)knownTasks.push({taskId:t.id,paths,requiredCompetencies:[]});
   else unknownTaskIds.push(t.id);
 }
 const team=assembleDynamicTeam({projectId:m.projectId,catalogEntries,tasks:knownTasks,hostCustomAgentsVerified:false});
 const out={
   schemaVersion:1,missionId:m.missionId,planVersion:plan?.version??null,planHash:plan?.hash??null,
   adaptive,governor,modelRecommendations,team:{...team,unknownTaskIds,executionAuthorized:false,spawnAuthorized:false},
   profileSource:'conservative_core_defaults',
   concurrencyProvenance:'current_plan_durable_lease_count_not_host_concurrency',
   hostConcurrency:null,hostCapabilitiesVerified:false,
   executionAuthorized:false,limitations:[
     'Task routing uses explicit immutable work contracts when present, otherwise exact technical criterion paths. Human-only tasks without scope require planning.',
     'Catalog definitions and skill references are not live agent instances.',
     'Provider quota management is outside V6 scope. Model tiers are recommendations independent of mage identity; no named model or automatic switching is claimed without verified host support.',
     'No automatic dispatch, reservation, native discovery, extra credits or write authorization.'
   ]
 };
 return {...out,planningHash:digest(out)};
}
