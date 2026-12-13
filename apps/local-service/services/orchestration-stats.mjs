// Use half-open time ranges. Count distinct people, not reservations or overlapping retries.
export function observedIntervals(items){
 const endpoints=[],ids=new Set();let processMs=0;
 for(const r of items){
  if(!r.hostExecutionVerified||r.state!=='completed'||!r.specialistId||
   !Number.isSafeInteger(r.start)||!Number.isSafeInteger(r.end)||r.start>=r.end)continue;
  endpoints.push([r.start,1,r.specialistId],[r.end,-1,r.specialistId]);
  ids.add(r.specialistId);processMs+=r.end-r.start;
 }
 const active=new Map();let last=0,peak=0,covered=0,overlap=0;
 for(const [time,delta,id] of endpoints.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
  if(active.size)covered+=time-last;
  if(active.size>1)overlap+=time-last;
  const n=(active.get(id)??0)+delta;
  if(n)active.set(id,n);else active.delete(id);
  peak=Math.max(peak,active.size);last=time;
 }
 return {samples:endpoints.length/2,specialists:ids.size||null,peak:peak||null,
  processMs:processMs||null,coveredMs:covered||null,overlapMs:covered?overlap:null};
}
