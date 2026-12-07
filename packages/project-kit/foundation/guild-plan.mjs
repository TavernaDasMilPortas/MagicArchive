import {hash} from '../../domain/index.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {loadCatalog} from '../importer.mjs';
import { normalizeOwnershipScope, validateOwnershipScopes } from './model/ownership-scope.mjs';
export const significantGuildSystems=systems=>systems.filter(s=>!['external_dependency','example','generated'].includes(s.classification)&&s.rootPath!=='.'&&s.scopeKind!=='workspace_hygiene'&&(s.scopeKind==='editor_tooling'||s.fileCount>=2||Boolean(s.asmdef)));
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
// Reuse is opt-in and limited to already declared ownership; never infer
// permission from a similar title, a guardian, or a standalone skill.
export function existingOwnerCovers(owner,system){
 if(!owner||owner.scope!=='project'||!['builder','specialist','constructor'].includes(owner.role)||owner.entityKind==='skill_only'||(owner.state&&owner.state!=='active'))return false;
 return (owner.paths??[]).some(p=>{try{p=normalizeSafeRelPath(p);return p===system.rootPath||((owner.systems??[]).includes(system.id)&&system.rootPath.startsWith(p+'/'));}catch{return false;}});
}
export function existingGuildCandidates(root,summary){
 const candidates=[];
 for(const a of loadCatalog(root).agents??[]){
   const systemIds=summary.systems.filter(sys=>existingOwnerCovers(a,sys)).map(sys=>sys.id);
   if(!systemIds.length||!a.origin||!a.skillPath)continue;
   try{if(a.origin===a.skillPath)continue;const sourceHashes=bindRevisionFiles(root,[a.origin,a.skillPath].sort());
   // Bind the normalized existing entry, not unrelated additions to its catalog.
   // The catalog file itself was also safely read above.
   sourceHashes[a.origin]=hash(JSON.stringify(a));
   candidates.push({id:a.id,title:a.title,systemIds,paths:a.paths,sourceHashes});}catch{/* No readable, bounded definition + skill: not a reusable owner. */}
 }
 return candidates;
}
export function validateGuildPlan(root,summary,groups){
 if(!Array.isArray(groups)||groups.length>64)throw Error('Guild plan requires at most 64 groups');
 const systems=new Map(summary.systems.map(s=>[s.id,s])),assigned=new Set(),groupIds=new Set(),refs=new Set();
 const candidates=new Map(existingGuildCandidates(root,summary).map(c=>[c.id,c]));
 const reuseProofs=Object.create(null);
 const result=groups.map(g=>{
   if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!['id','name','systemIds','justification','evidenceRefs','reuseExisting'].includes(k)))throw Error('Invalid guild group');
   if(g.reuseExisting!==undefined&&typeof g.reuseExisting!=='boolean')throw Error('Invalid guild group reuseExisting: expected boolean');
   if(typeof g.id!=='string'||!(g.reuseExisting===true?/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/:/^artifice-[a-z0-9][a-z0-9-]{0,47}$/).test(g.id))throw Error('Invalid guild group ID '+JSON.stringify(String(g.id).slice(0,128))+': '+(g.reuseExisting===true?'use exact existingCandidates ID':'new IDs must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (example artifice-combat)'));
   if(groupIds.has(g.id))throw Error('Duplicate guild group ID: '+g.id);
   if(/narrat/i.test(g.id))throw Error('Narrative guild group ID prohibited: '+g.id);
   groupIds.add(g.id);
   if(typeof g.name!=='string'||!g.name.trim()||g.name.length>100||typeof g.justification!=='string'||!g.justification.trim()||g.justification.length>2000)throw Error('Guild group requires name and evidence-backed justification');
   if(!Array.isArray(g.systemIds)||!g.systemIds.length||!Array.isArray(g.evidenceRefs)||!g.evidenceRefs.length)throw Error('Guild group requires systems and observed evidence paths');
   const members=g.systemIds.map(id=>{const s=systems.get(id);if(!s||assigned.has(id))throw Error('Unknown or duplicate guild system: '+id);assigned.add(id);return s;});
   if(g.reuseExisting===true){const candidate=candidates.get(g.id);if(!candidate||members.some(s=>!candidate.systemIds.includes(s.id)))throw Error('Existing owner has no verified declared scope or readable skill: '+g.id);reuseProofs[g.id]=candidate.sourceHashes;}
   const allowed=new Set(members.flatMap(s=>s.observedPaths));
   const evidenceRefs=[...new Set(g.evidenceRefs.map(p=>normalizeSafeRelPath(p)))];
   if(evidenceRefs.some(p=>!allowed.has(p)))throw Error('Guild evidence must be an observed source path in the group '+g.id+': '+evidenceRefs.filter(p=>!allowed.has(p)).slice(0,8).join(', '));
   for(const s of members)if(!evidenceRefs.some(p=>s.observedPaths.includes(p)))throw Error('Guild system lacks observed evidence: '+s.id);
   evidenceRefs.forEach(p=>refs.add(p));
   return {id:g.id,name:g.name.trim(),systemIds:[...g.systemIds],justification:g.justification.trim(),evidenceRefs,...(g.reuseExisting===true?{reuseExisting:true}:{})};
 });
 const missing=[...systems.keys()].filter(id=>!assigned.has(id));
 if(missing.length)throw Error('Guild plan has unassigned significant systems: '+missing.join(', '));
 const evidenceHashes=refs.size?bindRevisionFiles(root,[...refs].sort()):{};
 return {schemaVersion:1,groups:result,evidenceHashes,...(Object.keys(reuseProofs).length?{reuseProofs}:{}),discoveryDigest:summary.discoveryDigest,authority:'archmage_declared_not_verified'};
}
export function assertGuildPlanFresh(root,report,plan){
 const summary=guildPlanningSummary(report);
 if(summary.discoveryDigest!==plan.discoveryDigest)throw Error('Guild discovery changed; prepare and review a fresh plan');
 const validated=validateGuildPlan(root,summary,plan.groups);
 if(hash(JSON.stringify(validated))!==hash(JSON.stringify(plan)))throw Error('Guild evidence changed; prepare and review a fresh plan');
 return validated;
}

export function staleReusedOwners(root,model){
 const groups=(model.guildPlan?.groups??[]).filter(g=>g.reuseExisting===true);if(!groups.length)return [];
 try{const candidates=new Map(existingGuildCandidates(root,{systems:model.systems}).map(c=>[c.id,c]));return groups.filter(g=>{const c=candidates.get(g.id);return !c||g.systemIds.some(id=>!c.systemIds.includes(id))||JSON.stringify(c.sourceHashes)!==JSON.stringify(model.guildPlan?.reuseProofs?.[g.id]);}).map(g=>g.id);}catch{return groups.map(g=>g.id);}
}

export function buildCompetencyPlan(discovery = {}, guildPlan = null, { existingCatalog = null, projectRoot = null } = {}) {
  const systems = discovery.systems ?? [];
  const sysById = new Map(systems.map(s => [s.id, s]));
  const filesUniverse = [...new Set(systems.flatMap(s => s.files ?? []))];
  const edges = discovery.dependencyGraph?.edges ?? [];
  const catalogSkills = existingCatalog?.skills ?? [];
  const groups = guildPlan?.groups?.length
    ? guildPlan.groups
    : significantGuildSystems(systems).map(s => ({
        id: `artifice-${String(s.id).replace(/[^a-z0-9-]+/gi, '-').toLowerCase().slice(0, 36)}`,
        title: s.name || s.id,
        systemIds: [s.id],
        scopeKind: s.scopeKind ?? 'runtime',
        rootPaths: [s.rootPath],
        writableAuthority: 'primary_exclusive'
      }));

  const groupBySystem = new Map();
  for (const g of groups) {
    for (const sid of (g.systemIds ?? [])) groupBySystem.set(sid, g.id);
  }

  const profiles = [];
  const ownershipScopes = [];

  for (const g of groups) {
    const ownedSystems = (g.systemIds ?? []).map(id => sysById.get(id)).filter(Boolean);
    const scopeKind = g.scopeKind ?? (ownedSystems.some(s => s.scopeKind === 'editor_tooling') ? 'editor_tooling' : 'runtime');
    const includeRaw = [
      ...(g.include ?? []),
      ...(g.rootPaths ?? []),
      ...ownedSystems.map(s => s.rootPath)
    ].filter(p => p && p !== '.');
    const include = [...new Set(includeRaw)];
    const exclude = [...new Set([
      ...(g.exclude ?? []),
      ...systems
        .filter(s => s.scopeKind === 'editor_tooling' && scopeKind !== 'editor_tooling' && include.some(inc => s.rootPath.startsWith(inc + '/')))
        .map(s => s.rootPath)
    ])];

    const dependsOn = [...new Set(
      edges
        .filter(e => (g.systemIds ?? []).includes(e.from) && e.kind !== 'inferred_unconfirmed')
        .map(e => groupBySystem.get(e.to))
        .filter(targetOwner => targetOwner && targetOwner !== g.id)
    )];

    const matchedSkills = catalogSkills.filter(sk =>
      (g.reuseSkills ?? []).includes(sk.id) ||
      ownedSystems.some(s => String(sk.id).toLowerCase().includes(String(s.id).toLowerCase()))
    );

    const scopeObj = include.length
      ? normalizeOwnershipScope({
          systemId: g.systemIds?.[0] ?? null,
          primaryOwner: g.id,
          collaborators: g.collaborators ?? [],
          dependsOn,
          include,
          exclude,
          writableAuthority: g.writableAuthority ?? 'primary_exclusive',
          scopeKind
        }, { projectRoot })
      : null;

    if (scopeObj) ownershipScopes.push(scopeObj);

    const technologies = [...new Set(ownedSystems.map(s => s.language || (s.asmdef ? 'unity-csharp' : 'generic')).filter(Boolean))];
    profiles.push({
      specialistId: g.id,
      title: g.title || g.id,
      scopeKind,
      systemIds: [...(g.systemIds ?? [])],
      technologies,
      dependsOn,
      collaborators: [...(g.collaborators ?? [])],
      reusedSkills: matchedSkills.map(sk => ({ skillId: sk.id, version: sk.version ?? '1.0.0', contentHash: sk.contentHash ?? null })),
      proposedLayers: ['universal', ...technologies, ...(g.systemIds ?? []).slice(0, 3)],
      ownershipScope: scopeObj,
      justification: g.rationale || `Coordinated boundary for ${ownedSystems.map(s => s.name || s.id).join(', ') || g.id}`
    });
  }

  const ownershipValidation = ownershipScopes.length
    ? validateOwnershipScopes(ownershipScopes, { filesUniverse, projectRoot })
    : { valid: true, resolved: [], conflicts: [] };

  return {
    schemaVersion: 1,
    profiles,
    ownershipScopes,
    ownershipValidation,
    reusedSkillsCount: profiles.reduce((n, p) => n + p.reusedSkills.length, 0),
    createdAt: new Date().toISOString()
  };
}
