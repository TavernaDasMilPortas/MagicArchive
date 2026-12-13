// Per-project budgets. A reservation is never counted as an observed host invocation.
export const profiles=Object.freeze({economic:1,balanced:3,productivity:6,arcane:null,custom:null});
export function capacity(settings={},history=[]){
 const profile=settings.performance??'custom';
 const configured=profiles[profile]??settings.nativeParallelWorkers??1;
 const ceiling=settings.autonomy==='supervised'||settings.efficiency==='economic'?1:configured;
 const events=[];
 let adaptive=1,failures=0,observed=0;
 for(const entry of history){
   if(['failed','cancelled','recovery_required'].includes(entry.status)){
     adaptive=Math.max(1,Math.floor(adaptive/2));failures++;continue;
   }
   if(entry.status==='completed'&&entry.verified===true){
     if(Number.isSafeInteger(entry.start)&&Number.isSafeInteger(entry.end)&&entry.start<entry.end){
       events.push([entry.start,1],[entry.end,-1]);
     }
     observed++;adaptive=Math.min(ceiling,adaptive+1);failures=0;
   }
 }
 const workers=failures?1:profile==='arcane'?adaptive:ceiling;
 let concurrent=0,peak=0;
 for(const [,delta] of events.sort((a,b)=>a[0]-b[0]||a[1]-b[1])){
   concurrent+=delta;peak=Math.max(peak,concurrent);
 }
 return {profile,configured,workers,observed,failures,hostMaximum:null,observedPeak:peak||null,
   limits:{research:workers,knowledge:workers,audit:workers,implementation:Math.min(workers,Math.max(2,Math.ceil(workers/2))),review:workers,verification:workers,integration:1,unity:1}};
}
export function available(policy,active,write){
 if(active.length>=policy.workers)return false;
 return !write||active.filter(d=>(d.canonicalWriteScope??d.writeScope??[]).length).length<policy.limits.implementation;
}
