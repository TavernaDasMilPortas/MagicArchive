import {hash} from '../../domain/index.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
export const significantGuildSystems=systems=>systems.filter(s=>!['external_dependency','example','generated'].includes(s.classification)&&(s.fileCount>=2||Boolean(s.asmdef)));
export function guildDiscoveryDigest(report){
 return hash(JSON.stringify({systems:report.systems.map(s=>({id:s.id,rootPath:s.rootPath,classification:s.classification,files:s.files,asmdef:s.asmdef,investigationState:s.investigationState})),observations:(report.inventory?.files??[]).map(f=>({path:f.path,bytes:f.bytes,sha256:f.sha256,complete:f.complete})).sort((a,b)=>a.path.localeCompare(b.path)),edges:report.dependencyGraph?.edges??[],stack:report.stack,coverage:report.completeness?.coverage}));
}
// A relation is an investigation lead, not proof of an invariant or runtime protocol.
export function boundaryInvestigationLeads(report){
 const observed=new Set((report.inventory?.files??[]).map(f=>f.path));
 const systems=new Map(significantGuildSystems(report.systems??[]).map(s=>[s.id,s]));
 const evidence=new Map((report.evidenceIndex?.evidences??[]).map(e=>[e.id,e]));
 const symbols=report.evidenceIndex?.symbols??[],byPair=new Map();
 for(const edge of report.dependencyGraph?.edges??[]){
   if(edge.from===edge.to||!systems.has(edge.from)||!systems.has(edge.to)||edge.kind==='inferred_unconfirmed'||!['observed_structural','confirmed_semantic'].includes(edge.confidence))continue;
   const refs=(edge.evidenceIds??[]).map(id=>evidence.get(id)).filter(e=>e&&observed.has(e.path)&&e.type==='dependency_reference');
   const source=refs.find(e=>e.details?.from===edge.from&&e.details?.to===edge.to);
   if(!source)continue;
   const target=source.details?.targetPath??symbols.find(s=>s.systemId===edge.to&&s.qualifiedName===edge.symbolTo)?.path??(observed.has(edge.symbolTo)?edge.symbolTo:null);
   if(!target||!observed.has(target)||!(systems.get(edge.to).files??[]).includes(target))continue;
   const k=edge.from+'>'+edge.to;
   if(byPair.has(k))continue;
   byPair.set(k,{fromSystemId:edge.from,toSystemId:edge.to,sourcePath:source.path,targetPath:target,sourceSymbol:edge.symbolFrom??null,targetSymbol:edge.symbolTo??null,relationKind:edge.kind,evidenceRefs:[source.path,target],evidenceIds:[source.id],state:'investigate_only',runtimeVerified:false});
 }
 const all=[...byPair.values()].sort((a,b)=>(a.fromSystemId+'>'+a.toSystemId).localeCompare(b.fromSystemId+'>'+b.toSystemId));
 return {items:all.slice(0,100),total:all.length,truncated:all.length>100,limitations:['Only observed cross-system references with sampled endpoints.','Inspect invariants and endpoints before proposing boundaryContractRefinements. Not a contract or runtime verification.']};
}
export function guildPlanningSummary(report){
 const observations=new Set((report.inventory?.files??[]).map(f=>f.path));
 return {discoveryDigest:guildDiscoveryDigest(report),systems:significantGuildSystems(report.systems).map(s=>({id:s.id,name:s.name,rootPath:s.rootPath,classification:s.classification,fileCount:s.fileCount,investigationState:s.investigationState,observedPaths:(s.files??[]).filter(p=>observations.has(p)),sampleFiles:s.sampleFiles,keySymbols:(s.keySymbols??[]).slice(0,12)})),relations:report.dependencyGraph?.edges??[],boundaryInvestigation:boundaryInvestigationLeads(report),coverage:report.completeness?.coverage,limits:{maxGroups:64,maxEvidencePaths:256},authority:'archmage_declared_not_verified'};
}
export function validateGuildPlan(root,summary,groups){
 if(!Array.isArray(groups)||groups.length>64)throw Error('Guild plan requires at most 64 groups');
 const systems=new Map(summary.systems.map(s=>[s.id,s])),assigned=new Set(),groupIds=new Set(),refs=new Set();
 const result=groups.map(g=>{
   if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!['id','name','systemIds','justification','evidenceRefs'].includes(k)))throw Error('Invalid guild group');
   if(typeof g.id!=='string'||!/^artifice-[a-z0-9][a-z0-9-]{0,47}$/.test(g.id)||groupIds.has(g.id)||/narrat/.test(g.id))throw Error('Invalid or duplicate guild group ID');
   groupIds.add(g.id);
   if(typeof g.name!=='string'||!g.name.trim()||g.name.length>100||typeof g.justification!=='string'||!g.justification.trim()||g.justification.length>2000)throw Error('Guild group requires name and evidence-backed justification');
   if(!Array.isArray(g.systemIds)||!g.systemIds.length||!Array.isArray(g.evidenceRefs)||!g.evidenceRefs.length)throw Error('Guild group requires systems and observed evidence paths');
   const members=g.systemIds.map(id=>{const s=systems.get(id);if(!s||assigned.has(id))throw Error('Unknown or duplicate guild system: '+id);assigned.add(id);return s;});
   const allowed=new Set(members.flatMap(s=>s.observedPaths));
   const evidenceRefs=[...new Set(g.evidenceRefs.map(p=>normalizeSafeRelPath(p)))];
   if(evidenceRefs.some(p=>!allowed.has(p)))throw Error('Guild evidence must be an observed source path in the group');
   for(const s of members)if(!evidenceRefs.some(p=>s.observedPaths.includes(p)))throw Error('Guild system lacks observed evidence: '+s.id);
   evidenceRefs.forEach(p=>refs.add(p));
   return {id:g.id,name:g.name.trim(),systemIds:[...g.systemIds],justification:g.justification.trim(),evidenceRefs};
 });
 const missing=[...systems.keys()].filter(id=>!assigned.has(id));
 if(missing.length)throw Error('Guild plan has unassigned significant systems: '+missing.join(', '));
 const evidenceHashes=refs.size?bindRevisionFiles(root,[...refs].sort()):{};
 return {schemaVersion:1,groups:result,evidenceHashes,discoveryDigest:summary.discoveryDigest,authority:'archmage_declared_not_verified'};
}
export function assertGuildPlanFresh(root,report,plan){
 const summary=guildPlanningSummary(report);
 if(summary.discoveryDigest!==plan.discoveryDigest)throw Error('Guild discovery changed; prepare and review a fresh plan');
 const validated=validateGuildPlan(root,summary,plan.groups);
 if(hash(JSON.stringify(validated))!==hash(JSON.stringify(plan)))throw Error('Guild evidence changed; prepare and review a fresh plan');
 return validated;
}
