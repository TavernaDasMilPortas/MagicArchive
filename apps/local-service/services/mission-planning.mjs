import {selectAdaptiveStrategy} from '../../../packages/project-kit/delegation/strategy.mjs';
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
   capabilities:{parallelSupported:false},efficiencyProfile:'balanced',quotaState:null});
 const liveLeases=delegations.filter(d=>d.planVersion===plan?.version&&['reserved','running_declared','waiting'].includes(d.state)).length;
 const governor=evaluateBudgetAndModelGovernor({activeConcurrency:liveLeases,quotaSnapshot:null,
   hostModelSwitchSupported:false,efficiencyProfile:'balanced',autonomyProfile:'balanced'});
 const knownTasks=[],unknownTaskIds=[];
 for(const t of plan?.tasks??[]){
   const paths=[...new Set((t.criteria??[]).flatMap(c=>c.check?.path?[c.check.path]:[]))];
   if(paths.length)knownTasks.push({taskId:t.id,paths,requiredCompetencies:[]});
   else unknownTaskIds.push(t.id);
 }
 const team=assembleDynamicTeam({projectId:m.projectId,catalogEntries,tasks:knownTasks,hostCustomAgentsVerified:false});
 const out={
   schemaVersion:1,missionId:m.missionId,planVersion:plan?.version??null,planHash:plan?.hash??null,
   adaptive,governor,team:{...team,unknownTaskIds,executionAuthorized:false,spawnAuthorized:false},
   profileSource:'conservative_core_defaults',
   concurrencyProvenance:'current_plan_durable_lease_count_not_host_concurrency',
   hostConcurrency:null,hostCapabilitiesVerified:false,
   executionAuthorized:false,limitations:[
     'Task routing uses only exact technical criterion paths. Human-only tasks require additional scoped planning.',
     'Catalog definitions and skill references are not live agent instances.',
     'Account quota and model observations are not disclosed to project agents. Unknown provider quota limits preparation to conservative sequential recommendations.',
     'No automatic dispatch, reservation, native discovery, extra credits or write authorization.'
   ]
 };
 return {...out,planningHash:digest(out)};
}
