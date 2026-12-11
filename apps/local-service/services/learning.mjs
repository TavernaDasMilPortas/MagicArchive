import {digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier} from '../../../packages/domain/missions.mjs';
import {evaluateAcceptance} from './acceptance.mjs';
import {classifyExperiences} from '../../../packages/project-kit/academy/learning-classifier.mjs';
const hashOK=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const select=`SELECT ev.cursor AS cursor,ev.body AS event_body,ev.scope_id AS event_scope,r.result_id,r.mission_id,r.plan_version,r.task_id,r.criterion_id,r.accepted,r.body AS result_body,e.body AS evidence_body,e.evidence_id,e.provenance,e.kind,e.baseline_digest,e.artifact_hash,e.coverage_json,e.scope_id,m.current_plan_version,m.scope_id AS mission_scope,pl.body AS plan_body,pl.hash AS plan_hash
 FROM mission_criterion_results r JOIN evidence e ON e.evidence_id=r.evidence_id
 JOIN events ev ON ev.event_id=e.event_id JOIN missions m ON m.project_id=r.project_id AND m.mission_id=r.mission_id
 JOIN mission_plans pl ON pl.project_id=r.project_id AND pl.mission_id=r.mission_id AND pl.version=r.plan_version`;
function projectObservation(r,p){
 let e={},result={},bound=false;
 try{
  e=JSON.parse(r.evidence_body);result=JSON.parse(r.result_body);const plan=JSON.parse(r.plan_body),event=JSON.parse(r.event_body);
  const criterion=plan.tasks.find(t=>t.id===r.task_id)?.criteria.find(c=>c.id===r.criterion_id);
  const expected=criterion&&evaluateAcceptance({criterion,planHash:r.plan_hash,planVersion:r.plan_version,missionId:r.mission_id,taskId:r.task_id,baseline:plan.baseline,liveBaseline:plan.baseline,receipt:e,scopeId:r.scope_id});
  // A stale live baseline cannot be reconstructed from the old receipt. Keep
  // it as unverified for classification rather than assuming it matched.
  bound=Boolean(expected&&r.kind==='criterion_check'&&r.provenance==='core_file_sha256_v1'&&r.scope_id===r.mission_scope&&r.event_scope===r.scope_id&&event.projectId===p&&event.scopeId===r.scope_id&&event.missionId===r.mission_id&&event.eventType==='mission.criterion_evaluated'&&event.provenance==='core_mission_journal'&&event.payload?.resultId===r.result_id&&event.payload?.accepted===Boolean(r.accepted)&&event.evidenceRefs?.includes(r.evidence_id)&&e.evidenceId===r.evidence_id&&digest(plan)===r.plan_hash&&hashOK(e.observedSha256)&&e.observedSha256===r.artifact_hash&&e.baselineDigest===r.baseline_digest&&digest(JSON.parse(r.coverage_json))===digest(e.coverage)&&digest(expected)===digest(result)&&result.accepted===Boolean(r.accepted)&&e.status===(e.observedSha256===criterion.check.sha256?'passed':'failed')&&expected.reasonCodes.every(c=>c==='CHECK_FAILED'));
 }catch{/* malformed persisted material remains an unknown observation */}
 const record={experienceId:r.result_id,cursor:r.cursor,missionId:r.mission_id,planVersion:r.plan_version,taskId:r.task_id,criterionId:r.criterion_id,evidenceId:r.evidence_id,provenance:bound?'core_exact_file_receipt':'unverified_binding',kind:'criterion_attempt',outcome:bound?(r.accepted?'criterion_matched':'criterion_not_accepted'):'unknown',reasonCodes:bound?result.reasonCodes:[],path:bound?e.coverage?.path??null:null,baselineDigest:bound?e.baselineDigest:null,criterionHash:bound?e.criterionHash:null,observedHash:bound?e.observedSha256:null,at:bound?e.capturedAt??null:null,versionState:r.plan_version===r.current_plan_version?'current_plan':'historical_plan',knowledgeState:'observation_not_reusable_rule',promotion:'blocked'};
 const {versionState,...source}=record;
 return {...record,sourceHash:digest(source),experienceHash:digest(record)};
}
export function openLearning(db){
 function project(ctx){if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);return identifier(ctx.projectId)}
 function list(ctx,{missionId,limit=50,cursor=0}={}){
  const p=project(ctx);if(missionId!==undefined)identifier(missionId);
  if(!Number.isSafeInteger(limit)||limit<1||limit>200||!Number.isSafeInteger(cursor)||cursor<0)fail('INVALID_INPUT','Invalid learning page');
  const rows=db.prepare(select+` WHERE r.project_id=? AND ev.project=? AND ev.cursor>? AND (? IS NULL OR r.mission_id=?) ORDER BY ev.cursor LIMIT ?`).all(p,p,cursor,missionId??null,missionId??null,limit+1);
  const items=rows.slice(0,limit).map(r=>projectObservation(r,p));
  return {items,nextCursor:rows.length>limit?items.at(-1).cursor:null,limitations:['Only criterion receipt attempts projected; cause and fix are not inferred.','Current plan does not establish current workspace freshness.','No automatic learning promotion.']};
 }
 function recurrence(ctx){
  const p=project(ctx),rows=db.prepare(select+` WHERE r.project_id=? AND ev.project=? AND r.accepted=0 ORDER BY ev.cursor DESC LIMIT 1000`).all(p,p);
  const groups=new Map();
  for(const row of rows){
   const e=projectObservation(row,p);
   if(e.provenance!=='core_exact_file_receipt'||!e.reasonCodes.includes('CHECK_FAILED'))continue;
   const key=digest({criterionHash:e.criterionHash,path:e.path});const group=groups.get(key)??{groupId:key,path:e.path,criterionHash:e.criterionHash,evidenceIds:new Set(),distinctBaselines:new Set()};
   group.evidenceIds.add(e.evidenceId);group.distinctBaselines.add(e.baselineDigest);groups.set(key,group);
  }
  return {items:[...groups.values()].filter(g=>g.distinctBaselines.size>=2).map(g=>({groupId:g.groupId,path:g.path,criterionHash:g.criterionHash,evidenceIds:[...g.evidenceIds].sort(),distinctBaselineCount:g.distinctBaselines.size,suggestion:'review_regression_candidate',promotion:'blocked'})),coverage:'latest_1000_failed_receipts',limitations:['Repeated failure signals, not independently proven incident causes.']};
 }
 function classify(ctx,opts={}){
  const p=project(ctx),page=list(ctx,opts);
  const history=db.prepare(select+` WHERE r.project_id=? AND ev.project=? ORDER BY ev.cursor DESC LIMIT 1001`).all(p,p);
  const window=history.slice(0,1000).map(r=>projectObservation(r,p));
  return {...classifyExperiences(page.items,recurrence(ctx).items,window),nextCursor:page.nextCursor,coverage:'current_page_and_latest_1000_observations_plus_latest_1000_failed_receipts',conflictWindow:{observations:window.length,truncated:history.length>1000},limitations:[...page.limitations,'Historical or conflicting observations need review; classifications are proposals only.','Conflict detection covers current page and bounded project history; absence of a conflict does not prove consistency.']};
 }
 // Reconstruct a proposal from its exact receipt and the current bounded
 // conflict window. Clients cannot supply a fabricated observation or outcome.
 function resolveProposal(ctx,{sourceId,proposalId,sourceHash}){
  const p=project(ctx);identifier(sourceId);
  if(!hashOK(proposalId)||!hashOK(sourceHash))fail('INVALID_INPUT','Exact source and proposal hashes required');
  const r=db.prepare(select+` WHERE r.project_id=? AND ev.project=? AND r.result_id=?`).get(p,p,sourceId);
  if(!r)fail('NOT_FOUND','Source receipt not found',404);
  const observation=projectObservation(r,p);
  if(observation.sourceHash!==sourceHash||observation.provenance!=='core_exact_file_receipt')fail('INTEGRITY_FAILED','Source receipt no longer verifies',422);
  const current=classify(ctx,{missionId:observation.missionId,cursor:observation.cursor-1,limit:1});
  const proposal=current.proposals.find(x=>x.proposalId===proposalId&&x.sourceId===sourceId&&x.sourceHash===sourceHash);
  if(!proposal)fail('REVISION_CONFLICT','Learning proposal no longer supported by current observations',409);
  return {proposal,observation};
 }
 // Resolve only receipt-backed observations in the exact mission/project.
 function resolveEvidence(ctx,missionId,evidenceId){
  const p=project(ctx);identifier(missionId);identifier(evidenceId);
  const rows=db.prepare(select+` WHERE r.project_id=? AND ev.project=? AND r.mission_id=? AND r.evidence_id=? LIMIT 2`).all(p,p,missionId,evidenceId);
  if(rows.length!==1)return null;
  const e=projectObservation(rows[0],p);
  return e.provenance==='core_exact_file_receipt'?{evidenceId:e.evidenceId,experienceId:e.experienceId,sourceHash:e.sourceHash,missionId:e.missionId,planVersion:e.planVersion,outcome:e.outcome,baselineDigest:e.baselineDigest,versionState:e.versionState}:null;
 }
 return {list,recurrence,classify,resolveProposal,resolveEvidence};
}
