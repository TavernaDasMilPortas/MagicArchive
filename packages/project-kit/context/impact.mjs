import {digest,fail} from '../../domain/commands.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {isExcludedRelPath} from '../knowledge.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const inside=(path,root)=>path===root||path.startsWith(root+'/');
export function impactPaths(input){
 if(!Array.isArray(input)||input.length<1||input.length>100)fail('INVALID_INPUT','Provide 1–100 changed or intended paths');
 const paths=input.map(p=>{if(typeof p!=='string'||p.length>500)fail('INVALID_INPUT','Invalid path');let n;try{n=normalizeSafeRelPath(p)}catch{fail('INVALID_INPUT','Unsafe path')}if(isExcludedRelPath(n)||/(?:secret|credential|password|token|\.env)/i.test(n))fail('POLICY_DENIED','Excluded source path',403);return n});
 return [...new Set(paths)].sort(cmp);
}
export function analyzeImpact(report,requestedPaths){
 report=JSON.parse(JSON.stringify(report));const paths=impactPaths(requestedPaths),systems=report.systems??[],edges=report.dependencyGraph?.edges??[];
 const known=new Set(systems.map(s=>s.id));
 const direct=new Set(),unmapped=[];
 for(const p of paths){
  const explicitFileMatches=systems.filter(s=>(s.files??[]).includes(p));
  let matches;
  if(explicitFileMatches.length){
   matches=explicitFileMatches;
  }else{
   // Distinguish physical containment from architectural responsibility:
   // looseParentContainer / explicit_files systems only own their explicitly assigned files, never prefix-contained descendants.
   const containing=systems.filter(s=>{
    if(s.looseParentContainer===true||s.ownershipMode==='explicit_files'){
     return p===s.rootPath&&(s.files??[]).length>0;
    }
    return inside(p,s.rootPath);
   });
   const contained=systems.filter(s=>p!==s.rootPath&&inside(s.rootPath,p)&&!(s.looseParentContainer===true||s.ownershipMode==='explicit_files'));
   // Filter out broad ancestral catch-all roots (e.g. Assets, Assets/Scripts/Hub, src, .) when a more specific descendant system owns p
   const specificContaining=containing.filter(s=>{
    const rootNorm=String(s.rootPath??'').replace(/\/$/,'');
    if(p===rootNorm)return true;
    return !containing.some(other=>{
     if(other.id===s.id)return false;
     const otherRoot=String(other.rootPath??'').replace(/\/$/,'');
     if(rootNorm==='.')return otherRoot!=='.';
     return otherRoot!==rootNorm&&inside(otherRoot,rootNorm);
    });
   });
   matches=[...new Set([...specificContaining,...contained])];
  }
  if(!matches.length)unmapped.push(p);
  for(const s of matches)direct.add(s.id);
 }
 const affected=new Map([...direct].map(id=>[id,{systemId:id,distance:0,reason:'path_scope',via:[]}]));
 // Direction: from consumes to. Follow reverse dependencies to find consumers.
 const q=[...direct].sort(cmp);
 for(let i=0;i<q.length;i++){
  const to=q[i],parent=affected.get(to);
  for(const e of edges.filter(e=>e.to===to&&known.has(e.from)&&e.kind!=='inferred_unconfirmed'&&['confirmed_semantic','observed_structural'].includes(e.confidence)).sort((a,b)=>cmp(a.from,b.from))){
   if(affected.has(e.from))continue;
   affected.set(e.from,{systemId:e.from,distance:parent.distance+1,reason:e.kind,via:[...parent.via,{from:e.from,to:e.to,kind:e.kind,confidence:e.confidence,evidenceIds:e.evidenceIds??[],evidence:e.evidence??null}]});q.push(e.from);
  }
 }
 const uncertain=edges.filter(e=>(affected.has(e.to)||affected.has(e.from))&&(e.kind==='inferred_unconfirmed'||!['confirmed_semantic','observed_structural'].includes(e.confidence)||!known.has(e.to))).slice(0,100);
 const related=systems.filter(s=>affected.has(s.id));
 const gaps=[...(report.risksAndGaps??[]).filter(g=>!g.id?.startsWith('gap:doc:')||related.some(s=>g.id.endsWith(':'+s.id)))];
 if(unmapped.length)gaps.push({id:'gap:unmapped-impact',severity:'medium',summary:'Requested paths not mapped to a discovered system',paths:unmapped});
 const sensitive=paths.filter(p=>/(?:^|\/)(?:ProjectSettings|Packages|\.agents|\.agent|\.github|docs\/magicarchive)(?:\/|$)|\.(?:unity|prefab|asset|asmdef|meta)$|(?:save|serializ|network|multiplayer|authority)/i.test(p));
 const partial=report.completeness?.truncated===true||!['complete','no_relations_in_scope'].includes(report.evidenceIndex?.investigationState)||unmapped.length>0||uncertain.length>0;
 const impact={paths,direct:[...direct].sort(cmp),affected:[...affected.values()].sort((a,b)=>a.distance-b.distance||cmp(a.systemId,b.systemId)),uncertain,unmapped,gaps,coverage:partial?'partial':'bounded_structural',risk:sensitive.length?'R3':partial||affected.size>1?'R2':'R1',riskReasons:[...(sensitive.length?['sensitive_asset_or_architecture_path']:[]),...(partial?['incomplete_or_ambiguous_coverage']:[]),...(affected.size>1?['cross_system_impact']:[])],indexRevision:digest({head:report.git?.headCommit??null,inventory:report.inventory??null,edges}),baseline:{commit:report.git?.headCommit??null,coverage:'bounded_inventory_not_full_workspace'}};
 return {...impact,impactHash:digest(impact)};
}
export function rankSpecialists(catalog,impact){
 const distances=new Map(impact.affected.map(a=>[a.systemId,a.distance]));
 const candidates=(catalog.agents??[]).filter(a=>a.entityKind!=='skill_only'&&a.executionMode!=='skill_reference_only'&&!['superseded','historical'].includes(a.lifecycleState)&&a.routingEligible!==false&&(a.role==='specialist'||a.family==='artifice'||a.role==='constructor'||a.role==='builder')).map(a=>{
  const pathMatches=impact.paths.filter(p=>(a.paths??[]).some(root=>inside(p,root)||inside(root,p)));
  const sysMatches=(a.systems??[]).filter(s=>distances.has(s));
  const score=pathMatches.length*5+sysMatches.reduce((n,s)=>n+4/(1+distances.get(s)),0)-(a.needsReview===true?4:0);
  return {id:a.id,title:a.title,score,reasons:{pathMatches,sysMatches},hostAvailability:a.hostAvailability??'unknown',stale:a.needsReview===true};
 }).filter(a=>a.score>0).sort((a,b)=>b.score-a.score||cmp(a.id,b.id));
 return {strategy:impact.risk==='R1'&&impact.affected.length<=1?'direct_or_one_specialist':'review_orchestrated',candidates:candidates.slice(0,10),limitations:['Ranking is deterministic relevance, not proof of competence or native availability.','Does not authorize delegation or writes.']};
}
