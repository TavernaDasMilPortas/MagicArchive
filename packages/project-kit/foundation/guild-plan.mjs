import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {hash} from '../../domain/index.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {loadCatalog} from '../importer.mjs';
import { normalizeOwnershipScope, validateOwnershipScopes } from './model/ownership-scope.mjs';
export const significantGuildSystems=systems=>systems.filter(s=>!['external_dependency','example','generated'].includes(s.classification)&&s.rootPath!=='.'&&s.scopeKind!=='workspace_hygiene'&&(s.scopeKind==='editor_tooling'||s.scopeKind==='shaders_assets'||s.fileCount>=1||Boolean(s.asmdef)));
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
 const safePaths=(owner.paths??[]).map(p=>{try{return normalizeSafeRelPath(p);}catch{return null;}}).filter(Boolean);
 if(safePaths.some(p=>p===system.rootPath||((owner.systems??[]).includes(system.id)&&system.rootPath.startsWith(p+'/'))))return true;
 if((system.ownershipMode==='explicit_files'||system.looseParentContainer)&&(system.files??[]).length&&(owner.systems??[]).includes(system.id)){
   return system.files.every(f=>{let sf=f;try{sf=normalizeSafeRelPath(f);}catch{}return safePaths.some(p=>sf===p||sf.startsWith(p+'/'));});
 }
 return false;
}
export function discoverLegacySkillCandidates(root, summary) {
  const skillsDir = join(root, '.agents', 'skills');
  if (!existsSync(skillsDir)) return [];
  const candidates = [];
  let entries = [];
  try {
    entries = readdirSync(skillsDir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const d of entries) {
    if (!d.isDirectory() || d.isSymbolicLink()) continue;
    const skillRel = `.agents/skills/${d.name}/SKILL.md`;
    const skillFull = join(root, skillRel);
    if (!existsSync(skillFull)) continue;
    try {
      const st = lstatSync(skillFull);
      if (!st.isFile() || st.isSymbolicLink() || st.size > 256 * 1024) continue;
      const content = readFileSync(skillFull, 'utf8');
      const nameMatch = content.match(/^name:\s*(.+)$/m);
      const descMatch = content.match(/^description:\s*(.+)$/m);
      const id = d.name;
      const title = (nameMatch?.[1] ?? id).trim().replace(/^['"]|['"]$/g, '');
      const declaredPaths = [];
      for (const sys of summary.systems ?? []) {
        if (sys.rootPath && content.includes(sys.rootPath)) {
          declaredPaths.push(sys.rootPath);
        }
      }
      const systemIds = (summary.systems ?? [])
        .filter(sys => declaredPaths.includes(sys.rootPath))
        .map(sys => sys.id);
      const sourceHashes = bindRevisionFiles(root, [skillRel]);
      candidates.push({
        id,
        title,
        description: (descMatch?.[1] ?? '').trim().replace(/^['"]|['"]$/g, ''),
        skillPath: skillRel,
        provenance: 'legacy_agents_skill_md',
        paths: [...new Set(declaredPaths)],
        systemIds,
        sourceHashes,
        requiresMigrationUpgrade: true
      });
    } catch {
      // Skip unreadable or unsafe legacy skill files
    }
  }
  return candidates;
}

export function existingGuildCandidates(root,summary){
 const candidates=[];
 const seenIds=new Set();
 for(const a of loadCatalog(root).agents??[]){
   const systemIds=summary.systems.filter(sys=>existingOwnerCovers(a,sys)).map(sys=>sys.id);
   if(!systemIds.length||!a.origin||!a.skillPath)continue;
   try{if(a.origin===a.skillPath)continue;const sourceHashes=bindRevisionFiles(root,[a.origin,a.skillPath].sort());
   // Bind the normalized existing entry, not unrelated additions to its catalog.
   // The catalog file itself was also safely read above.
   sourceHashes[a.origin]=hash(JSON.stringify(a));
   seenIds.add(a.id);
   candidates.push({id:a.id,title:a.title,provenance:'catalog_definition',systemIds,paths:a.paths,sourceHashes});}catch{/* No readable, bounded definition + skill: not a reusable owner. */}
 }
 for(const legacy of discoverLegacySkillCandidates(root,summary)){
   if(seenIds.has(legacy.id))continue;
   seenIds.add(legacy.id);
   candidates.push(legacy);
 }
 return candidates;
}
export function validateGuildPlan(root,summary,groups,{justifiedOmissions=[]}={}){
 if(!Array.isArray(groups)||groups.length>64)throw Error('Guild plan requires at most 64 groups');
 const systems=new Map(summary.systems.map(s=>[s.id,s])),assigned=new Set(),groupIds=new Set(),refs=new Set();
 const candidates=new Map(existingGuildCandidates(root,summary).map(c=>[c.id,c]));
 const reuseProofs=Object.create(null);
 const legacyMigrations=[];
 const result=groups.map(g=>{
   if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!['id','name','systemIds','justification','evidenceRefs','reuseExisting','reuseMode'].includes(k)))throw Error('Invalid guild group');
   if(g.reuseExisting!==undefined&&typeof g.reuseExisting!=='boolean')throw Error('Invalid guild group reuseExisting: expected boolean');
   if(g.reuseMode!==undefined&&!['adopt','upgrade','merge','replace'].includes(g.reuseMode))throw Error('Invalid guild group reuseMode: expected adopt|upgrade|merge|replace');
   if(typeof g.id!=='string'||!(g.reuseExisting===true?/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/:/^artifice-[a-z0-9][a-z0-9-]{0,47}$/).test(g.id))throw Error('Invalid guild group ID '+JSON.stringify(String(g.id).slice(0,128))+': '+(g.reuseExisting===true?'use exact existingCandidates ID':'new IDs must match ^artifice-[a-z0-9][a-z0-9-]{0,47}$ (example artifice-combat)'));
   if(groupIds.has(g.id))throw Error('Duplicate guild group ID: '+g.id);
   if(/narrat/i.test(g.id))throw Error('Narrative guild group ID prohibited: '+g.id);
   groupIds.add(g.id);
   if(typeof g.name!=='string'||!g.name.trim()||g.name.length>100||typeof g.justification!=='string'||!g.justification.trim()||g.justification.length>2000)throw Error('Guild group requires name and evidence-backed justification');
   if(!Array.isArray(g.systemIds)||!g.systemIds.length||!Array.isArray(g.evidenceRefs)||!g.evidenceRefs.length)throw Error('Guild group requires systems and observed evidence paths');
   const members=g.systemIds.map(id=>{const s=systems.get(id);if(!s||assigned.has(id))throw Error('Unknown or duplicate guild system: '+id);assigned.add(id);return s;});
   if(g.reuseExisting===true){
     const candidate=candidates.get(g.id);
     const mode=g.reuseMode??'adopt';
     if(!candidate)throw Error('Existing owner has no verified declared scope or readable skill: '+g.id);
     if(mode==='adopt'&&members.some(s=>!candidate.systemIds.includes(s.id))){
       throw Error('Existing owner has no verified declared scope or readable skill: '+g.id);
     }
     reuseProofs[g.id]=candidate.sourceHashes;
     if(mode!=='adopt'||candidate.provenance==='legacy_agents_skill_md'){
       legacyMigrations.push({
         id:g.id,
         mode,
         provenance:candidate.provenance??'catalog_definition',
         priorPaths:candidate.paths??[],
         nextPaths:[...new Set(members.map(m=>m.rootPath))],
         priorSystems:candidate.systemIds??[],
         nextSystems:[...g.systemIds],
         sourceHashes:candidate.sourceHashes,
         justification:g.justification.trim()
       });
     }
   }
   const allowed=new Set(members.flatMap(s=>s.observedPaths));
   const evidenceRefs=[...new Set(g.evidenceRefs.map(p=>normalizeSafeRelPath(p)))];
   if(evidenceRefs.some(p=>!allowed.has(p)))throw Error('Guild evidence must be an observed source path in the group '+g.id+': '+evidenceRefs.filter(p=>!allowed.has(p)).slice(0,8).join(', '));
   for(const s of members)if(!evidenceRefs.some(p=>s.observedPaths.includes(p)))throw Error('Guild system lacks observed evidence: '+s.id);
   evidenceRefs.forEach(p=>refs.add(p));
   return {id:g.id,name:g.name.trim(),systemIds:[...g.systemIds],justification:g.justification.trim(),evidenceRefs,...(g.reuseExisting===true?{reuseExisting:true}:{}),...(g.reuseMode?{reuseMode:g.reuseMode}:{})};
 });
 const omissionIds=new Set();
 const normalizedOmissions=[];
 if(Array.isArray(justifiedOmissions)){
   for(const om of justifiedOmissions){
     if(!om||typeof om!=='object'||typeof om.systemId!=='string'||typeof om.reason!=='string'||!om.reason.trim())throw Error('Justified omission requires systemId and non-empty reason');
     if(!systems.has(om.systemId))throw Error('Unknown omitted system: '+om.systemId);
     if(assigned.has(om.systemId)||omissionIds.has(om.systemId))throw Error('Duplicate responsibility for system: '+om.systemId);
     omissionIds.add(om.systemId);
     normalizedOmissions.push({systemId:om.systemId,reason:om.reason.trim(),evidenceRefs:Array.isArray(om.evidenceRefs)?om.evidenceRefs.map(p=>normalizeSafeRelPath(p)):[]});
   }
 }
 const missing=[...systems.keys()].filter(id=>!assigned.has(id)&&!omissionIds.has(id));
 if(missing.length)throw Error('Guild plan has unassigned significant systems: '+missing.join(', '));
 const evidenceHashes=refs.size?bindRevisionFiles(root,[...refs].sort()):{};
 return {schemaVersion:1,groups:result,evidenceHashes,...(Object.keys(reuseProofs).length?{reuseProofs}:{}),...(legacyMigrations.length?{legacyMigrations}:{}),...(normalizedOmissions.length?{justifiedOmissions:normalizedOmissions}:{}),discoveryDigest:summary.discoveryDigest,authority:'archmage_declared_not_verified'};
}
export function assertGuildPlanFresh(root,report,plan){
 const summary=guildPlanningSummary(report);
 if(summary.discoveryDigest!==plan.discoveryDigest)throw Error('Guild discovery changed; prepare and review a fresh plan');
 const validated=validateGuildPlan(root,summary,plan.groups,{justifiedOmissions:plan.justifiedOmissions??[]});
 if(hash(JSON.stringify(validated))!==hash(JSON.stringify(plan)))throw Error('Guild evidence changed; prepare and review a fresh plan');
 return validated;
}

export function staleReusedOwners(root,model){
 const groups=(model.guildPlan?.groups??[]).filter(g=>g.reuseExisting===true);if(!groups.length)return [];
 try{const candidates=new Map(existingGuildCandidates(root,{systems:model.systems}).map(c=>[c.id,c]));return groups.filter(g=>{const c=candidates.get(g.id);const strictAdopt=(g.reuseMode??'adopt')==='adopt';return !c||(strictAdopt&&g.systemIds.some(id=>!c.systemIds.includes(id)))||JSON.stringify(c.sourceHashes)!==JSON.stringify(model.guildPlan?.reuseProofs?.[g.id]);}).map(g=>g.id);}catch{return groups.map(g=>g.id);}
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

  const runtimeRootPaths = systems.filter(s => s.scopeKind !== 'editor_tooling' && s.rootPath && s.rootPath !== '.').map(s => s.rootPath);
  const isAncestorOfOtherSystem = rp => Boolean(rp && rp !== '.' && runtimeRootPaths.some(other => other !== rp && other.startsWith(rp + '/')));

  const profiles = [];
  const ownershipScopes = [];

  for (const g of groups) {
    const ownedSystems = (g.systemIds ?? []).map(id => sysById.get(id)).filter(Boolean);
    const scopeKind = g.scopeKind ?? (ownedSystems.some(s => s.scopeKind === 'editor_tooling') ? 'editor_tooling' : 'runtime');
    const derivedSystemIncludes = [];
    for (const s of ownedSystems) {
      if (s.ownershipMode === 'explicit_files' || s.looseParentContainer || isAncestorOfOtherSystem(s.rootPath)) {
        derivedSystemIncludes.push(...(s.files ?? []));
      } else {
        if (s.rootPath && s.rootPath !== '.') derivedSystemIncludes.push(s.rootPath);
        if (Array.isArray(s.explicitFiles) && s.explicitFiles.length) {
          derivedSystemIncludes.push(...s.explicitFiles);
        }
      }
    }
    const includeRaw = [
      ...(g.include ?? []),
      ...(g.rootPaths ?? []).filter(rp => !isAncestorOfOtherSystem(rp)),
      ...derivedSystemIncludes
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

  let ownershipValidation = ownershipScopes.length
    ? validateOwnershipScopes(ownershipScopes, { filesUniverse, projectRoot })
    : { valid: true, resolved: [], conflicts: [] };

  // M2: Bounded, auditable self-correction for ancestor-directory prefix overlaps before proposal delivery.
  // Never silences true file-level conflicts where two owners explicitly claim the same file.
  const autoCorrections = [];
  if (!ownershipValidation.valid && ownershipValidation.conflicts.length > 0) {
    const scopeByOwner = new Map(ownershipScopes.map(sc => [sc.primaryOwner, sc]));
    const conflictOwners = new Set(ownershipValidation.conflicts.flatMap(c => c.owners ?? []));
    let correctedAny = false;
    for (const ownerId of conflictOwners) {
      const sc = scopeByOwner.get(ownerId);
      if (!sc) continue;
      const otherIncludes = ownershipScopes
        .filter(other => other.primaryOwner !== ownerId && other.writableAuthority !== 'read_only')
        .flatMap(other => other.include ?? []);
      const nextExclude = new Set(sc.exclude ?? []);
      const addedExcludes = [];
      for (const inc of sc.include ?? []) {
        for (const otherInc of otherIncludes) {
          if (otherInc !== inc && otherInc.startsWith(inc + '/')) {
            if (!nextExclude.has(otherInc)) {
              nextExclude.add(otherInc);
              addedExcludes.push(otherInc);
            }
          }
        }
      }
      if (addedExcludes.length) {
        sc.exclude = [...nextExclude];
        correctedAny = true;
        autoCorrections.push({
          ownerId,
          action: 'exclude_child_scopes_from_ancestor',
          addedExcludes,
          reason: 'Prevented ancestor directory prefix from overlapping child specialist OwnershipScopes',
          boundedPass: 1
        });
      }
    }
    if (correctedAny) {
      ownershipValidation = validateOwnershipScopes(ownershipScopes, { filesUniverse, projectRoot });
    }
  }

  return {
    schemaVersion: 1,
    profiles,
    ownershipScopes,
    ownershipValidation,
    autoCorrections,
    reusedSkillsCount: profiles.reduce((n, p) => n + p.reusedSkills.length, 0),
    createdAt: new Date().toISOString()
  };
}
