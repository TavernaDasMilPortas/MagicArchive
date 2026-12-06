import {digest} from '../../domain/commands.mjs';
// Only server-derived observations enter this projection. No artifact content,
// write authority, or causal explanation is synthesized from a check result.
export function classifyExperiences(items,recurrences=[],comparisonItems=[]){
 const proposals=[],sources=new Map(),groups=new Map();
 for(const e of items){
  if(e.provenance!=='core_exact_file_receipt'||!['criterion_matched','criterion_not_accepted'].includes(e.outcome))continue;
  if(sources.has(e.experienceId))continue;
  sources.set(e.experienceId,{experienceId:e.experienceId,sourceHash:e.sourceHash,evidenceId:e.evidenceId,versionState:e.versionState});
 }
 // Compare against bounded history independently of pagination. Only page
 // sources are returned, while other verified observations supply conflict signals.
 for(const e of [...items,...comparisonItems]){
  if(e.provenance!=='core_exact_file_receipt'||!['criterion_matched','criterion_not_accepted'].includes(e.outcome))continue;
  const groupId=digest({criterionHash:e.criterionHash,path:e.path});
  const key=digest({groupId,baselineDigest:e.baselineDigest});
  const group=groups.get(key)??new Set();group.add(e.observedHash);groups.set(key,group);
 }
 const handled=new Set();
 for(const e of items){
  const source=sources.get(e.experienceId);if(!source||handled.has(e.experienceId))continue;handled.add(e.experienceId);
  const groupId=digest({criterionHash:e.criterionHash,path:e.path});
  const conflict=groups.get(digest({groupId,baselineDigest:e.baselineDigest}))?.size>1;
  const state=conflict?'conflicting_observations':e.versionState==='historical_plan'?'historical_review':'workspace_freshness_unverified';
  function add(destination,reason,required,signal=null){
   const identity={sourceId:e.experienceId,sourceHash:e.sourceHash,destination,groupId:signal?.groupId??null};
   proposals.push({proposalId:digest(identity),...identity,reason,required,reviewState:state,path:e.path,signal,authority:'proposal_only',promotion:'blocked'});
  }
  if(conflict){
   add('council','Different observed file hashes for the same criterion and baseline',['recheck_baseline','independent_reproduction']);
   continue;
  }
  if(e.outcome==='criterion_matched'){
   add('grimoire','Exact-file criterion matched at an observed baseline',['verify_current_relevance','review_scope_and_semantics']);
  }else if(e.reasonCodes.includes('CHECK_FAILED')){
   add('incident','Exact-file criterion did not match',['reproduce_failure','identify_cause_and_fix']);
   add('contract','Review whether the existing exact-file check represents a reusable invariant',['justify_invariant','positive_and_negative_tests','independent_activation_review']);
   const repeat=recurrences.find(g=>g.groupId===groupId&&g.evidenceIds.includes(e.evidenceId));
   if(repeat){
    const signal={groupId,distinctBaselineCount:repeat.distinctBaselineCount};
    add('guardian','Repeated failure on distinct observed baselines',['reproduce_failure','test_detector'],signal);
    add('forge','Evaluate deterministic automation of repeated failure detection',['measure_manual_baseline','measure_verified_tool_cost','sandbox_and_negative_tests'],signal);
   }
  }
 }
 return {schemaVersion:1,sources:[...sources.values()],proposals,unverifiedCount:items.filter(e=>e.provenance!=='core_exact_file_receipt').length,executionAuthorized:false};
}
