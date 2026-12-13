import {observedIntervals} from './orchestration-stats.mjs';
import {assertShape,fail} from '../../../packages/domain/commands.mjs';
import {identifier} from '../../../packages/domain/missions.mjs';
const metric=(value,provenance,status='observed',samples=null)=>({value,status,provenance,samples});
const unavailable=reason=>({value:null,status:'unavailable',reason});
export function openNativeObservatory(db,{store,metrics,observatory,nativeExecution}){
 function read(ctx,input={}){
  assertShape(input,['missionId'],[]);const p=identifier(ctx.projectId);if(!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+p))fail('POLICY_DENIED','Project principal required',403);
  const mid=input.missionId?identifier(input.missionId):null;
  if(mid&&!db.prepare('SELECT 1 FROM missions WHERE project_id=? AND mission_id=?').get(p,mid))fail('NOT_FOUND','Mission unavailable',404);
  const optIn=metrics.getOptIn(p),invocationOptIn=observatory.enabled(p);
  const where=mid?'project_id=? AND mission_id=?':'project_id=?',args=mid?[p,mid]:[p];
  const states=db.prepare('SELECT state,COUNT(*) AS n FROM missions WHERE '+where+' GROUP BY state ORDER BY state').all(...args);
  const leases=db.prepare('SELECT specialist_id AS id,state,COUNT(*) AS n FROM delegations WHERE '+where+' GROUP BY specialist_id,state ORDER BY specialist_id,state LIMIT 501').all(...args);
  const criteria=db.prepare('SELECT accepted,COUNT(*) AS n FROM mission_criterion_results WHERE '+where+' GROUP BY accepted').all(...args);
  const native=nativeExecution.observatoryRecords(ctx,mid),byMage=new Map();
  for(const d of leases.slice(0,500)){const m=byMage.get(d.id)??{id:d.id,reservations:0,observedCliCompletions:0,cliFailures:0};m.reservations+=d.n;byMage.set(d.id,m);}
  for(const d of native.items){const m=byMage.get(d.specialistId)??{id:d.specialistId,reservations:0,observedCliCompletions:0,cliFailures:0};if(d.hostExecutionVerified)m.observedCliCompletions++;if(['failed','recovery_required','timeout'].includes(d.state))m.cliFailures++;byMage.set(d.specialistId,m);}
  const cutoff=db.prepare('SELECT COALESCE(MAX(cursor),0) AS n FROM events WHERE project=?').get(p).n;
  let cursor=0,scanned=0,more=false;const counts={plans:0,replans:0,questions:0,answers:0,acknowledgments:0,checkpoints:0,checkerPassed:0,checkerFailed:0,checkerOther:0,reportedCheckers:0,reportedRuns:0,acceptedTasks:0,validated:0},starts=new Map(),durations=[],waitStarts=new Map(),waitDurations=[];
  while(cursor<cutoff){const batch=store.list(p,cursor,Math.min(1000,50001-scanned));if(!batch.length)break;for(const e of batch){if(++scanned>50000){more=true;break;}if(mid&&e.missionId!==mid)continue;const a=e.payload??{},at=Date.parse(e.receivedAt??''),core=e.source==='core'&&e.provenance==='core_mission_journal',m=e.missionId;
    if(core){if(e.eventType==='mission.plan_revised'){counts.plans++;if(a.previousVersion!=null)counts.replans++;}
     if(e.eventType==='mission.state_changed'){if(a.to==='executing'&&a.from!=='executing'&&Number.isFinite(at))starts.set(m,at);else if(a.from==='executing'){const start=starts.get(m);if(start!==undefined&&at>=start)durations.push(at-start);starts.delete(m);}if(a.to==='validated')counts.validated++;}
     if(['mission.question_opened','mission.question_reissued'].includes(e.eventType)){counts.questions++;if(a.blocking&&Number.isFinite(at))waitStarts.set(m+':'+a.questionId,at);}
     if(e.eventType==='mission.question_answered')counts.answers++;
     if(e.eventType==='mission.question_acknowledged'){counts.acknowledgments++;const k=m+':'+a.questionId,start=waitStarts.get(k);if(start!==undefined&&at>=start)waitDurations.push(at-start);waitStarts.delete(k);}
     if(e.eventType==='mission.task_accepted')counts.acceptedTasks++;
    }
    if(e.eventType==='checker.completed'){if(e.authority==='core_receipt_v1'){if(a.status==='passed')counts.checkerPassed++;else if(a.status==='failed')counts.checkerFailed++;else counts.checkerOther++;}else counts.reportedCheckers++;}
    if(e.eventType==='checkpoint.reported'&&a.status==='reopened')counts.checkpoints++;
    if(e.eventType==='run.finished'||e.eventType==='run.failed')counts.reportedRuns++;
   }cursor=batch.at(-1).cursor;if(more)break;}
  const coreMetric=n=>metric(n,'core_mission_journal',more?'partial':'observed');
  const rowCount=table=>db.prepare('SELECT COUNT(*) AS n FROM '+table+' WHERE project_id=?').get(p).n;
  let telemetry=null;
  if(optIn&&!mid){
   const rows=db.prepare('SELECT kind,SUM(bytes) AS bytes,COUNT(*) AS n FROM metrics_telemetry WHERE project_id=? GROUP BY kind ORDER BY kind').all(p);
   const types=new Set(['knowledge_read','system_context','context_pack']);
   const core=new Set(['foundation_discover','foundation_propose','foundation_reconnaissance']);
   const sum=set=>rows.filter(x=>set.has(x.kind)).reduce((n,x)=>n+x.bytes,0);
   const repeated=db.prepare('SELECT COALESCE(SUM(n-1),0) AS n FROM (SELECT COUNT(*) AS n FROM metrics_context_keys WHERE project_id=? GROUP BY kind,context_key,run_id HAVING COUNT(*)>1)').get(p).n;
   const samples=rowCount('metrics_telemetry'),contextSamples=rows.filter(x=>types.has(x.kind)).reduce((n,x)=>n+x.n,0),internalSamples=rows.filter(x=>core.has(x.kind)).reduce((n,x)=>n+x.n,0);
   const contextKeys=rowCount('metrics_context_keys');
   telemetry={contextBytes:contextSamples?metric(sum(types),'recorded_context_bytes','observed',contextSamples):unavailable('No recorded context samples'),internalBytes:internalSamples?metric(sum(core),'recorded_core_bytes','observed',internalSamples):unavailable('No recorded Core read samples'),repeatedRetrievals:contextKeys?metric(repeated,'recorded_context_keys','observed',contextKeys):unavailable('No recorded context keys'),samples};
  }
  const inv=invocationOptIn&&!mid?observatory.summary(p):null;
  const orchestration={...observedIntervals(native.items),truncated:native.truncated,
    reservations:leases.slice(0,500).reduce((n,l)=>n+l.n,0),reservationsPartial:leases.length>500,
    unmeasured:['tokens','cpu','quota','mcp_calls','integration_time']};
  return {projectId:p,missionId:mid,orchestration,through:cutoff,scope:mid?'explicit_mission':'project_history',partial:more||native.truncated||leases.length>500,consent:{metrics:optIn,invocations:invocationOptIn},missions:{total:metric(states.reduce((n,x)=>n+x.n,0),'mission_table'),states},activity:{replans:coreMetric(counts.replans),questions:coreMetric(counts.questions),humanAnswers:coreMetric(counts.answers),acknowledged:coreMetric(counts.acknowledgments),acceptedTasks:coreMetric(counts.acceptedTasks),validatedMissions:coreMetric(counts.validated),reopenedReports:metric(counts.checkpoints,'reported_checkpoint_events',more?'partial':'reported_unverified'),reportedRuns:metric(counts.reportedRuns,'agent_or_legacy_events',more?'partial':'reported_unverified')},verification:{acceptedCriterionRecords:metric(criteria.filter(x=>x.accepted===1).reduce((n,x)=>n+x.n,0),'criterion_result_table'),nonAcceptedCriterionRecords:metric(criteria.filter(x=>x.accepted!==1).reduce((n,x)=>n+x.n,0),'criterion_result_table'),checkerPassed:metric(counts.checkerPassed,'core_receipt_v1',more?'partial':'observed'),checkerFailed:metric(counts.checkerFailed,'core_receipt_v1',more?'partial':'observed'),checkerOther:metric(counts.checkerOther,'core_receipt_v1',more?'partial':'observed'),reportedCheckers:metric(counts.reportedCheckers,'unverified_event',more?'partial':'reported_unverified')},time:{executingStateMs:durations.length?metric(durations.reduce((a,b)=>a+b,0),'core_state_transition_wall_clock',more?'partial':'observed',durations.length):unavailable('No completed executing-state interval'),blockingQuestionMs:waitDurations.length?metric(waitDurations.reduce((a,b)=>a+b,0),'core_question_acknowledgment_wall_clock',more?'partial':'observed',waitDurations.length):unavailable('No completed blocking question interval'),openExecutingIntervals:starts.size,openQuestions:waitStarts.size},specialists:[...byMage.values()].sort((a,b)=>b.reservations-a.reservations||a.id.localeCompare(b.id)).slice(0,100),specialistsTruncated:byMage.size>100||native.truncated||leases.length>500,telemetry:telemetry??{contextBytes:unavailable(mid?'No verified mission attribution':'Metrics disabled'),internalBytes:unavailable('Unavailable'),repeatedRetrievals:unavailable('Unavailable')},invocations:inv&&inv.observations>0?{status:'reported_unverified',observations:inv.observations,identified:inv.identifiedInvocations,models:inv.models,conflicts:inv.conflictingModelInvocations}: {status:'unavailable',observations:null,identified:null,models:[]},limitations:['State intervals are elapsed wall-clock, not active working time; overlapping intervals are not subtracted.','Reservations are not executions. Criterion records include historical attempts, not unique completed tasks.','Optional telemetry is project-only and hook model labels are unverified; no token or quota estimation.'],executionAuthorized:false};
 }
 return {read};
}
