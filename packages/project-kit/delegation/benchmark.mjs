// Read-only comparison of measured runs, never a simulation of host behavior.
export const strategies=['archmage','one','two','three','six','adaptive'];
export function compareRuns(samples){
 if(!Array.isArray(samples)||!samples.length)throw Error('MEASUREMENTS_REQUIRED');
 const {workloadHash,baselineHash,rubricHash}=samples[0];
 const runs=new Set(),groups=new Map(strategies.map(s=>[s,[]]));
 for(const sample of samples){
  const {strategy,report:r}=sample;
  if(!groups.has(strategy)||!r?.projectId||!r.missionId||r.partial||!r.orchestration||
     ![workloadHash,baselineHash,rubricHash].every(h=>/^[a-f0-9]{64}$/.test(h))||
     sample.workloadHash!==workloadHash||sample.baselineHash!==baselineHash||sample.rubricHash!==rubricHash)
    throw Error('INCOMPARABLE_RUN');
  const id=JSON.stringify([r.projectId,r.missionId]);
  if(runs.has(id))throw Error('REPEATED_MISSION');
  runs.add(id);
  const measured=m=>m?.status==='observed'&&Number.isFinite(m.value)&&m.value>=0?m.value:null;
  const passed=measured(r.verification.acceptedCriterionRecords),failed=measured(r.verification.nonAcceptedCriterionRecords);
  groups.get(strategy).push({
    elapsedMs:measured(r.time.executingStateMs),waitingMs:measured(r.time.blockingQuestionMs),
    acceptedRecordFraction:passed!=null&&failed!=null&&passed+failed>0?passed/(passed+failed):null,
    replans:measured(r.activity.replans),humanAnswers:measured(r.activity.humanAnswers),
    specialists:r.orchestration.specialists,peak:r.orchestration.peak,overlapMs:r.orchestration.overlapMs,
    processMs:r.orchestration.processMs,contextBytes:measured(r.telemetry.contextBytes)
  });
 }
 const median=xs=>{const n=xs.length;return n?(xs[Math.floor(n/2)]+xs[Math.floor((n-1)/2)])/2:null};
 return {workloadHash,baselineHash,rubricHash,groups:strategies.map(strategy=>{
   const rows=groups.get(strategy);
   const metrics=Object.fromEntries(Object.keys(rows[0]??{}).map(k=>{
    const values=rows.map(r=>r[k]).filter(Number.isFinite).sort((a,b)=>a-b);
    return [k,{samples:values.length,median:median(values)}];
   }));
   return {strategy,declared:true,runs:rows.length,metrics};
 })};
}
