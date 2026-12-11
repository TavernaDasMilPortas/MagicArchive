import {createHash} from 'node:crypto';
// This inventory never returns raw DB text, heldout cases, or other project
// data. Fixed SQL providers are versioned; unknown stores remain untouched.
const simple=(table,order)=>({id:table,requires:[table],sql:'SELECT * FROM '+table+' WHERE project_id=? ORDER BY '+order});
const providers=[
 simple('mission_plans','mission_id,version'),
 simple('mission_criterion_results','mission_id,plan_version,task_id,criterion_id,result_id'),
 simple('mission_questions','question_id'),simple('mission_answers','question_id,answer_id'),
 simple('creator_preferences','preference_id'),simple('creator_preference_revisions','preference_id,revision'),
 simple('research_budget','project_id'),simple('research_queue','research_id'),
 simple('research_sources','research_id,source_id'),simple('research_history','research_id,revision'),simple('core_improvement_revisions','proposal_id,revision'),
 simple('evaluation_suites','suite_id,version'),simple('evaluation_trials','trial_id'),simple('evaluation_reproductions','reproduction_id'),simple('academy_experiment_revisions','experiment_id,revision'),simple('managed_worktree_revisions','resource_id,revision'),simple('chamber_revisions','chamber_id,revision'),
 simple('portal_capability_snapshots','revision'),simple('contract_candidate_versions','contract_id,version'),simple('contract_fixture_evaluations','contract_id,version,evaluation_id'),
 simple('engineering_tool_versions','tool_id,version'),simple('engineering_tool_dispositions','tool_id,version,revision'),simple('academy_entity_versions','entity_id,version'),simple('entity_evolution_revisions','proposal_id,revision'),simple('entity_archive_retirements','entity_id,version'),simple('guild_global_origins','global_id,version'),simple('guild_local_adaptations','alias_id,revision'),
 simple('forge_reserved_suites','suite_id,version'),simple('forge_sandbox_trials','trial_id'),
 simple('controlled_experiment_revisions','experiment_id,revision'),simple('forge_mission_uses','use_id,revision'),
 simple('academy_promotion_gate_revisions','gate_id,revision'),simple('guild_summary_adoptions','global_id,version,revision'),
 {id:'guild_summary_approvals',requires:['guild_summary_approvals'],sql:'SELECT * FROM guild_summary_approvals WHERE origin_project_id=? ORDER BY global_id,version,revision'},
 simple('foundation_learning_archives','archive_id'),
 simple('learning_curation_revisions','proposal_id,revision'),
 // Durable learning records added after the original V5 inventory. Exclude
 // transient effect journals so applying an authorized operation cannot
 // invalidate itself solely by writing its own running receipt.
 simple('learning_experience_proposals','proposal_id'),simple('academy_graduations','graduation_id'),
 simple('arsenal_promotions','tool_id,version'),simple('arsenal_reuse_reviews','tool_id,version'),
 simple('temporary_mage_experiences','experience_id'),simple('foundation_academy_links','link_id'),
 simple('foundation_guidance_history','guidance_id,body_hash'),
 {id:'criterion_receipts',requires:['evidence','mission_criterion_results'],sql:'SELECT e.* FROM evidence e WHERE e.evidence_id IN (SELECT evidence_id FROM mission_criterion_results WHERE project_id=?) ORDER BY e.evidence_id'},
 {id:'learning_events',requires:['events'],sql:`SELECT cursor,event_id,body FROM events WHERE project=? AND (json_extract(body,'$.eventType') LIKE 'candidate.%' OR json_extract(body,'$.eventType') LIKE 'decree.%' OR json_extract(body,'$.eventType') LIKE 'dossier.%' OR json_extract(body,'$.eventType') LIKE 'incident.%' OR json_extract(body,'$.eventType') LIKE 'entity.%' OR json_extract(body,'$.eventType') IN ('checker.completed','mission.criterion_evaluated')) ORDER BY cursor`}
];
export function databaseLearningInventory(db,projectId){
 const MAX_ROWS=50000,MAX_BYTES=128*1024*1024;
 let rowsRead=0,bytesRead=0;
 const result=[];
 // A read transaction pins all provider queries to one SQLite snapshot.
 // SAVEPOINT works both in an existing transaction and on read-only backups.
 db.exec('SAVEPOINT learning_provider_snapshot');
 try{
  const known=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
  for(const provider of providers){
   if(provider.requires.some(t=>!known.has(t))){result.push({id:provider.id,state:'not_present',rows:0,sha256:null});continue}
   let rows=0;const h=createHash('sha256');
   for(const row of db.prepare(provider.sql).iterate(projectId)){
    const bytes=Buffer.from(JSON.stringify(row),'utf8');
    if(++rowsRead>MAX_ROWS||(bytesRead+=bytes.length)>MAX_BYTES)throw Error('Database learning inventory limit exceeded; no regeneration applied');
    // Length framing avoids concatenation ambiguity between rows.
    h.update(String(bytes.length)+':');h.update(bytes);rows++;
   }
   result.push({id:provider.id,state:'preserve_in_place',rows,sha256:h.digest('hex')});
  }
  db.exec('RELEASE learning_provider_snapshot');
  return {schemaVersion:1,providers:result,rowsRead,bytesRead,coverage:'known_project_local_tables_only'};
 }catch(e){db.exec('ROLLBACK TO learning_provider_snapshot; RELEASE learning_provider_snapshot');throw e}
}
