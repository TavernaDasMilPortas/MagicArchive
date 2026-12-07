import { classifyArtifactPath } from './model/artifact-classifier.mjs';

// Round-robin selection prevents a single large module consuming all observations.
export function fairOrder(files, groupFor, rankFor=()=>0) {
 const ranks=new Map();
 for(const file of files){const rank=rankFor(file);if(!ranks.has(rank))ranks.set(rank,new Map());const groups=ranks.get(rank);const key=groupFor(file);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(file);}
 const out=[];
 for(const [,groups]of [...ranks].sort((a,b)=>a[0]-b[0])){
  const queues=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>v.sort());
  for(let i=0;queues.some(q=>q.length>i);i++)for(const q of queues)if(i<q.length)out.push(q[i]);
 }
 return out;
}
export function classifyPath(path, externalRoots=[]) {
 const c=classifyArtifactPath(path,{externalRoots});
 return {
   classification:c.legacyCompatClass??c.classification,
   semanticClass:c.classification,
   scopeKind:c.scopeKind,
   confidence:c.confidence,
   evidence:c.evidence,
   requiresReview:c.requiresReview,
   authorshipVerified:c.authorshipVerified
 };
}
export const sampleRank = c => ({authored_candidate:0,unknown:1,test:2,documentation:3,external_dependency:4,example:5,generated:6}[c.classification]??1);
