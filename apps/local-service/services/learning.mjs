import {digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier} from '../../../packages/domain/missions.mjs';
// Derived from immutable Core receipts, not agent narratives. Rebuilding this
// projection never mutates experience sources or gives promotion authority.
export function openLearning(db){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind))fail('POLICY_DENIED','Project actor required',403);return identifier(ctx.projectId)}
 function list(ctx,{missionId,limit=50,cursor=0}={}){
  const p=project(ctx);if(missionId!==undefined)identifier(missionId);
  if(!Number.isSafeInteger(limit)||limit<1||limit>200||!Number.isSafeInteger(cursor)||cursor<0)fail('INVALID_INPUT','Invalid learning page');
  const rows=db.prepare(`SELECT ev.cursor AS cursor,r.result_id,r.mission_id,r.plan_version,r.task_id,r.criterion_id,r.accepted,r.body AS result_body,e.body AS evidence_body,e.evidence_id,e.provenance,e.scope_id,m.current_plan_version,m.scope_id AS mission_scope
   FROM mission_criterion_results r JOIN evidence e ON e.evidence_id=r.evidence_id
   JOIN events ev ON ev.event_id=e.event_id JOIN missions m ON m.project_id=r.project_id AND m.mission_id=r.mission_id
   WHERE r.project_id=? AND ev.project=? AND ev.cursor>? AND (? IS NULL OR r.mission_id=?) ORDER BY ev.cursor LIMIT ?`).all(p,p,cursor,missionId??null,missionId??null,limit+1);
  const items=rows.slice(0,limit).map(r=>{
   const e=JSON.parse(r.evidence_body),result=JSON.parse(r.result_body);
   const bound=r.provenance==='core_file_sha256_v1'&&r.scope_id===r.mission_scope&&e.scopeId===r.scope_id&&e.evidenceId===r.evidence_id&&e.missionId===r.mission_id&&e.planVersion===r.plan_version&&e.taskId===r.task_id&&e.criterionId===r.criterion_id&&result.evidenceIds?.includes(r.evidence_id)&&result.accepted===Boolean(r.accepted);
   const record={experienceId:r.result_id,cursor:r.cursor,missionId:r.mission_id,planVersion:r.plan_version,taskId:r.task_id,criterionId:r.criterion_id,evidenceId:r.evidence_id,provenance:bound?'core_exact_file_receipt':'unverified_binding',kind:'criterion_attempt',outcome:bound?(r.accepted?'criterion_matched':'criterion_not_accepted'):'unknown',reasonCodes:bound?result.reasonCodes:[],path:bound?e.coverage?.path??null:null,baselineDigest:bound?e.baselineDigest:null,criterionHash:bound?e.criterionHash:null,observedHash:bound?e.observedSha256:null,at:bound?e.capturedAt:null,versionState:r.plan_version===r.current_plan_version?'current_plan':'historical_plan',knowledgeState:'observation_not_reusable_rule',promotion:'blocked'};
   return {...record,experienceHash:digest(record)};
  });
  return {items,nextCursor:rows.length>limit?items.at(-1).cursor:null,limitations:['Only criterion receipt attempts projected; cause and fix are not inferred.','Current plan does not establish current workspace freshness.','No automatic learning promotion.']};
 }
 function recurrence(ctx){
  // Count distinct failed criterion observations in a bounded historical window.
  // Suggestions are not proof of causality, and never install a tool.
  const p=project(ctx),rows=db.prepare(`SELECT r.mission_id,r.task_id,r.criterion_id,e.evidence_id,e.body AS body,r.body AS result
   FROM mission_criterion_results r JOIN evidence e ON e.evidence_id=r.evidence_id
   JOIN missions m ON m.project_id=r.project_id AND m.mission_id=r.mission_id
   WHERE r.project_id=? AND r.accepted=0 AND e.scope_id=m.scope_id AND e.provenance='core_file_sha256_v1' ORDER BY r.rowid DESC LIMIT 1000`).all(p);
  const groups=new Map();
  for(const row of rows){const e=JSON.parse(row.body),result=JSON.parse(row.result);
   if(e.evidenceId!==row.evidence_id||e.missionId!==row.mission_id||e.taskId!==row.task_id||e.criterionId!==row.criterion_id||!result.reasonCodes?.includes('CHECK_FAILED'))continue;
   const key=digest({criterionHash:e.criterionHash,path:e.coverage?.path??null});const group=groups.get(key)??{groupId:key,path:e.coverage?.path??null,criterionHash:e.criterionHash,evidenceIds:[],distinctBaselines:new Set()};
   group.evidenceIds.push(row.evidence_id);group.distinctBaselines.add(e.baselineDigest);groups.set(key,group);
  }
  return {items:[...groups.values()].filter(g=>g.distinctBaselines.size>=2).map(g=>({groupId:g.groupId,path:g.path,criterionHash:g.criterionHash,evidenceIds:g.evidenceIds,distinctBaselineCount:g.distinctBaselines.size,suggestion:'review_regression_candidate',promotion:'blocked'})),coverage:'latest_1000_failed_receipts',limitations:['Repeated failure signals, not independently proven incident causes.']};
 }
 return {list,recurrence};
}
