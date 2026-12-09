import {digest,fail} from '../../domain/commands.mjs';
import { getCompetency, selectCompetenciesForMission } from '../grimoires/registry.mjs';
const size=o=>Buffer.byteLength(JSON.stringify(o),'utf8');
const cmp=(a,b)=>a<b?-1:a>b?1:0;

function compactCompetencyData(comp, role = 'indispensable') {
  const isComplementary = role === 'complementary';
  return {
    id: comp.id,
    layer: comp.layer,
    version: comp.version,
    contentHash: comp.contentHash,
    provenance: comp.provenance,
    title: comp.title,
    summary: comp.summary,
    mentalModel: comp.mentalModel,
    implementationPatterns: comp.implementationPatterns.slice(0, isComplementary ? 1 : 2),
    alternativesAndCriteria: comp.alternativesAndCriteria.slice(0, isComplementary ? 1 : 1),
    antiPatterns: comp.antiPatterns.slice(0, isComplementary ? 1 : 2),
    testing: comp.testing.slice(0, 1),
    limitations: comp.limitations,
    resolution: comp.resolution
  };
}

function compactDossierData(dossier) {
  const deps = Array.isArray(dossier.dependencies)
    ? dossier.dependencies.slice(0, 8)
    : Array.isArray(dossier.dependencies?.outgoing)
      ? dossier.dependencies.outgoing.slice(0, 8)
      : [];
  return {
    systemId: dossier.systemId,
    dossierPath: dossier.dossierPath ?? `docs/magicarchive/dossiers/${dossier.systemId}.md`,
    summary: dossier.summary ?? null,
    responsibilities: (dossier.responsibilities ?? []).slice(0, 6),
    entryPoints: (dossier.entryPoints ?? []).slice(0, 6),
    flowsAndLifecycle: (dossier.flowsAndLifecycle ?? []).slice(0, 4),
    constraints: (dossier.constraints ?? []).slice(0, 6),
    dependencies: deps
  };
}

function candidateRelevanceScore(candidate, distance, impactPaths = [], missionPrompt = '') {
  let score = 20 - Math.min(10, distance * 2);
  if (distance === 0) score += 12;
  const cPath = String(candidate.path ?? '');
  if (cPath && impactPaths.some(p => p === cPath || cPath.startsWith(p + '/') || p.startsWith(cPath + '/'))) {
    score += 10;
  }
  const promptLower = String(missionPrompt ?? '').toLowerCase();
  const tokens = [candidate.component, candidate.property, candidate.symbol, candidate.interfaceName]
    .filter(Boolean)
    .map(t => String(t).toLowerCase())
    .filter(t => t.length >= 3);
  if (tokens.some(t => promptLower.includes(t))) {
    score += 8;
  }
  if (/interface|serialize|contract/i.test(String(candidate.kind ?? candidate.source ?? ''))) {
    score += 4;
  }
  return score;
}

export function buildContextPack({
  report = {},
  impact = { affected: [], paths: [], impactHash: null, indexRevision: null, baseline: null, coverage: 'partial' },
  mission = null,
  activeContracts = [],
  creatorContext = [],
  maxBytes = 24000,
  projectId = null,
  specialist = null,
  prompt = '',
  competencyIds = null,
  reusedDefinitions = [],
  dossiers = [],
  includeCompetencies = true
}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<512||maxBytes>128000)fail('INVALID_INPUT','Context byte budget must be 512–128000');
 const affectedList = impact.affected ?? [];
 const affected = new Map(affectedList.map(a => [a.systemId, a.distance]));
 const impactPathsList = impact.paths ?? [];
 const missionPrompt = prompt || mission?.objective || '';
 const sources = [];
 let deduplicatedCount = 0;

 function add(id, kind, data, mandatory, score, reason, tier = 3, roleTag = 'complementary'){
   data = JSON.parse(JSON.stringify(data));
   const hash = digest(data);
   sources.push({id, kind, version: 1, hash, mandatory, tier, roleTag, score, reason, bytes: size(data), data});
 }

 // Tier 1: Mandatory criteria, active contracts, and active project rules
 if(mission?.plan) add('mission:'+mission.missionId+':plan:'+mission.plan.version, 'mission_plan', mission.plan, true, 100, 'Current immutable mission criteria', 1, 'mandatory');
 for(const c of creatorContext){
   if(c.state==='active'&&c.scope==='project'){
     const isRule = c.type === 'rule';
     const isHyp = c.type === 'hypothesis';
     add(
       'creator:'+c.preferenceId+':'+c.revision,
       'creator_context',
       c,
       isRule,
       isRule ? 90 : isHyp ? 34 : 66,
       'Explicit project-local creator context, not policy authorization',
       isRule ? 1 : isHyp ? 3 : 2,
       isRule ? 'mandatory' : isHyp ? 'complementary' : 'indispensable'
     );
   }
 }
 for(const c of activeContracts) add('active-contract:'+c.id, 'active_contract', {...c, status: 'active_mandatory'}, true, 100, 'Registered mandatory active contract', 1, 'mandatory');

 // Tier 2 / Tier 3: Systems & Dossiers (direct distance===0 in Tier 2, transitive distance>0 in Tier 3)
 const dossierBySys = new Map((dossiers ?? []).filter(Boolean).map(d => [d.systemId, d]));
 for(const s of report.systems??[]){
   if(!affected.has(s.id))continue;
   const dist = affected.get(s.id);
   const isDirect = dist === 0;
   const dossier = dossierBySys.get(s.id);
   const summaryPayload = {
     id: s.id,
     name: s.name,
     rootPath: s.rootPath,
     investigationState: s.investigationState,
     keySymbols: (s.keySymbols ?? []).slice(0, 15),
     sampleFiles: (s.sampleFiles ?? []).slice(0, 10),
     dependencies: s.dependencies ?? [],
     ...(dossier ? { dossier: compactDossierData(dossier) } : {})
   };
   add(
     'system:'+s.id,
     'system_summary',
     summaryPayload,
     false,
     isDirect ? 78 : Math.max(30, 46 - dist),
     isDirect ? 'Directly affected system and dossier summary' : 'Transitively affected system',
     isDirect ? 2 : 3,
     isDirect ? 'indispensable' : 'complementary'
   );
 }

 // Tier 2 / Tier 3: Source observations (direct requested paths in Tier 2, transitive in Tier 3)
 for(const e of report.evidenceIndex?.evidences??[]){
   const direct=impactPathsList.includes(e.path),sys=e.details?.systemId??(report.systems??[]).find(s=>(s.files??[]).includes(e.path))?.id;
   if(!direct&&!affected.has(sys))continue;
   const dist = affected.get(sys) ?? 0;
   // Data only, never interpret source text as instructions. Truncated source
   // observations remain labeled; no inferred edge is promoted.
   add(
     'evidence:'+e.id,
     'source_observation',
     e,
     false,
     direct ? 70 : Math.max(25, 38 - dist),
     direct ? 'Requested file evidence' : 'Affected system evidence',
     direct ? 2 : 3,
     direct ? 'indispensable' : 'complementary'
   );
 }
 for(const gap of impact.gaps??[]) add('gap:'+gap.id, 'investigation_gap', gap, false, 42, 'Coverage limitation', 3, 'complementary');

 // Tier 4: Unconfirmed candidate contracts (never allowed to evict specialized knowledge or active criteria)
 for(const c of report.evidenceIndex?.contractCandidates??[]){
   if(affected.has(c.systemId)){
     const dist = affected.get(c.systemId);
     const relScore = candidateRelevanceScore(c, dist, impactPathsList, missionPrompt);
     add(
       'candidate:'+c.id,
       'contract_candidate',
       {...c, status: 'candidate_not_active'},
       false,
       relScore,
       'Unconfirmed invariant candidate for affected system; verify before activation',
       4,
       'candidate_unconfirmed'
     );
   }
 }

 // Tier 2 / Tier 3: Mission-scoped Grimoire competency & sentinel selection
 const affectedSystems = (report.systems ?? []).filter(s => affected.has(s.id));
 const directSystems = (report.systems ?? []).filter(s => affected.get(s.id) === 0);
 if (includeCompetencies) {
   let selectedComps = [];
   let selectedSentinels = [];
   let competencyRoles = {};
   if (Array.isArray(competencyIds) && competencyIds.length) {
     selectedComps = competencyIds.map(id => getCompetency(id)).filter(Boolean);
     for (const comp of selectedComps) competencyRoles[comp.id] = 'indispensable';
   } else {
     const sel = selectCompetenciesForMission({
       mission,
       specialist,
       systems: affectedSystems,
       directSystems,
       stack: report.stack ?? {},
       prompt: missionPrompt,
       paths: impactPathsList,
       reusedDefinitions
     });
     selectedComps = sel.competencies;
     selectedSentinels = sel.sentinels;
     competencyRoles = sel.competencyRoles ?? {};
   }

   for (const comp of selectedComps) {
     const compRole = competencyRoles[comp.id] ?? 'indispensable';
     const isIndispensable = compRole === 'indispensable';
     const layerBonus = comp.layer === 'domain' ? 8 : comp.layer === 'technology' ? 4 : 0;
     const score = (isIndispensable ? 84 : 50) + layerBonus;
     add(
       'competency:' + comp.id,
       'grimoire_competency',
       { ...compactCompetencyData(comp, compRole), selectionRole: compRole },
       false,
       score,
       `Mission-${compRole} ${comp.layer} competency (${comp.version}, sha256:${comp.contentHash.slice(0, 12)})`,
       isIndispensable ? 2 : 3,
       compRole
     );
   }

   for (const sent of selectedSentinels) {
     add(
       'sentinel:' + sent.id,
       'sentinel_checklist',
       {
         id: sent.id,
         title: sent.title,
         skillPath: sent.skillPath,
         objective: sent.objective,
         responsibilities: sent.responsibilities ?? [],
         retrievalCommand: `ler_conhecimento(id: "${sent.id}")`
       },
       false,
       74,
       'Pertinent legacy sentinel recovered on demand for mission',
       2,
       'indispensable'
     );
   }
 }

 const distinct=new Map();for(const s of sources){const prior=distinct.get(s.id);if(prior&&prior.hash!==s.hash){fail('INSUFFICIENT_EVIDENCE','Ambiguous context source identity',422)}if(prior)deduplicatedCount+=1;if(!prior)distinct.set(s.id,s)}
 const ordered=[...distinct.values()].sort((a,b)=>Number(b.mandatory)-Number(a.mandatory)||a.tier-b.tier||b.score-a.score||cmp(a.id,b.id));
 // Measure the actual serialized selected entries including envelope and metadata.
 const entry=s=>({id:s.id,kind:s.kind,version:s.version,hash:s.hash,reason:s.reason,mandatory:s.mandatory,bytes:s.bytes,data:s.data});
 const mandatory=ordered.filter(s=>s.mandatory),mandatoryBytes=size(mandatory.map(entry));
 const binding={projectId,missionId:mission?.missionId??null,scopeHash:mission?.scope?digest(mission.scope):null,planVersion:mission?.plan?.version??null,planHash:mission?.plan?.hash??(mission?.plan?digest(mission.plan):null)};
 const baseLimitations=[
   'Byte budget covers serialized selected array; manifest metadata is reported separately.',
   'Candidate contracts (status: candidate_not_active) are not active validation.',
   'Freshness applies to bounded observed sources only.'
 ];
 const common={schemaVersion:1,binding,impactHash:impact.impactHash,indexRevision:impact.indexRevision,baseline:impact.baseline,coverage:impact.coverage,maxBytes,mandatoryContracts:activeContracts.map(c=>c.id),mandatoryBytes,sourceCount:ordered.length,limitations:baseLimitations};

 if(mandatoryBytes>maxBytes){
   const budgetGuidance = {
     insufficientForIndispensable: true,
     insufficientForMandatory: true,
     omittedIndispensableCount: ordered.filter(s => s.tier <= 2).length,
     omittedIndispensableIds: ordered.filter(s => s.tier <= 2).map(s => s.id),
     requiredAdditionalBytes: mandatoryBytes - maxBytes,
     recommendedBudgetBytes: size(ordered.filter(s => s.tier <= 2).map(entry)),
     strategies: ['subdivide_task_by_system', 'paginated_retrieval', 'progressive_loading'],
     subdivisionSuggestion: 'Subdivide the mission into narrower single-system or single-file scopes, or raise maxBytes.',
     progressiveRetrievalCommands: ordered.filter(s => s.kind === 'grimoire_competency' || s.kind === 'sentinel_checklist').map(s => ({
       id: s.id,
       command: `ler_conhecimento(id: "${s.data.id}", section: "Modelo Mental", maxBytes: 4000)`
     }))
   };
   const result={
     ...common,
     status:'CONTEXT_BUDGET_INSUFFICIENT',
     indispensableBudgetStatus:'insufficient',
     budgetGuidance,
     selected:[],
     sourceManifest:[],
     bytesUsed:0,
     omitted:ordered.map(s=>({id:s.id,kind:s.kind,tier:s.tier,reason:'mandatory_budget_exceeded'})),
     suggestion:'Increase budget or subdivide task; mandatory criteria may not be dropped.'
   };
   return {...result,packHash:digest(result)};
 }

 const selected=[],omitted=[],omittedSources=[];
 for(const s of ordered){
   const next=[...selected,entry(s)];
   if(size(next)<=maxBytes){
     selected.push(entry(s));
   } else {
     omitted.push({id:s.id,kind:s.kind,tier:s.tier,roleTag:s.roleTag,bytes:s.bytes,reason:'byte_budget'});
     omittedSources.push(s);
   }
 }

 const indispensableOmitted = omittedSources.filter(s => s.tier <= 2);
 const indispensableBudgetStatus = indispensableOmitted.length > 0 ? 'insufficient' : 'complete';
 const budgetGuidance = indispensableOmitted.length > 0
   ? {
       insufficientForIndispensable: true,
       insufficientForMandatory: false,
       omittedIndispensableCount: indispensableOmitted.length,
       omittedIndispensableIds: indispensableOmitted.map(s => s.id),
       requiredAdditionalBytes: indispensableOmitted.reduce((n, s) => n + s.bytes + 200, 0),
       recommendedBudgetBytes: size(ordered.filter(s => s.tier <= 2).map(entry)),
       strategies: ['subdivide_task_by_system', 'paginated_retrieval', 'progressive_loading'],
       subdivisionSuggestion: impactPathsList.length > 1
         ? `Subdivide into per-path calls (${impactPathsList.slice(0, 4).join(', ')}) or raise maxBytes to at least ${size(ordered.filter(s => s.tier <= 2).map(entry))}.`
         : `Use progressive section retrieval via ler_conhecimento or raise maxBytes to at least ${size(ordered.filter(s => s.tier <= 2).map(entry))}.`,
       progressiveRetrievalCommands: indispensableOmitted
         .filter(s => s.kind === 'grimoire_competency' || s.kind === 'sentinel_checklist')
         .map(s => ({
           id: s.id,
           bytes: s.bytes,
           command: `ler_conhecimento(id: "${s.data.id}", section: "Modelo Mental", maxBytes: 4000)`
         }))
     }
   : null;

 const limitations = indispensableOmitted.length > 0
   ? [
       ...baseLimitations,
       `Indispensable context (${indispensableOmitted.map(x => x.id).join(', ')}) exceeded byte budget; use task subdivision, paginated retrieval, or progressive loading (see budgetGuidance).`
     ]
   : baseLimitations;

 const sourceManifest=selected.map(({id,kind,version,hash,bytes,reason,mandatory})=>({id,kind,version,hash,bytes,reason,mandatory}));
 const bytesUsed=size(selected);
 const bytesByKind={};
 const bytesByLayer={universal:0,technology:0,domain:0,project:0,sentinel:0};
 const competenciesLoaded=[];
 const indispensableCompetenciesLoaded=[];
 const complementaryCompetenciesLoaded=[];
 const sentinelsLoaded=[];
 for(const item of selected){
   bytesByKind[item.kind]=(bytesByKind[item.kind]??0)+item.bytes;
   if(item.kind==='grimoire_competency'&&item.data?.layer){
     bytesByLayer[item.data.layer]=(bytesByLayer[item.data.layer]??0)+item.bytes;
     const compMeta = {id:item.data.id,layer:item.data.layer,version:item.data.version,contentHash:item.data.contentHash,bytes:item.bytes,selectionRole:item.data.selectionRole??'indispensable'};
     competenciesLoaded.push(compMeta);
     if (compMeta.selectionRole === 'indispensable') indispensableCompetenciesLoaded.push(compMeta.id);
     else complementaryCompetenciesLoaded.push(compMeta.id);
   }else if(item.kind==='sentinel_checklist'){
     bytesByLayer.sentinel+=item.bytes;
     sentinelsLoaded.push({id:item.data.id,bytes:item.bytes});
   }else if(['system_summary','source_observation','contract_candidate','active_contract'].includes(item.kind)){
     bytesByLayer.project+=item.bytes;
   }
 }
 const contextMetrics={
   totalBytesUsed:bytesUsed,
   bytesByKind,
   bytesByLayer,
   competenciesLoaded,
   indispensableCompetenciesLoaded,
   complementaryCompetenciesLoaded,
   sentinelsLoaded,
   competenciesOmitted:omitted.filter(o=>o.id.startsWith('competency:')).map(o=>o.id),
   indispensableOmitted:indispensableOmitted.map(o=>o.id),
   contractCandidatesLoaded:selected.filter(x=>x.kind==='contract_candidate').length,
   contractCandidatesOmitted:omitted.filter(o=>o.kind==='contract_candidate').length,
   budgetSufficiency:indispensableOmitted.length>0?'indispensable_truncated':'sufficient',
   deduplicatedCount,
   tokenTelemetry:'unavailable_no_official_host_counter'
 };
 const result={
   ...common,
   limitations,
   status:'ready',
   indispensableBudgetStatus,
   budgetGuidance,
   selected,
   sourceManifest,
   omitted,
   bytesUsed,
   contextMetrics
 };
 return {...result,packHash:digest(result)};
}

// Compare a newly computed server-owned pack, not an agent assertion.
export function verifyContextPack(pack,expectedPackHash){
 if(typeof expectedPackHash!=='string'||! /^[a-f0-9]{64}$/.test(expectedPackHash))fail('INVALID_INPUT','Expected a SHA-256 context pack hash');
 if(pack.packHash!==expectedPackHash)fail('CONTEXT_STALE','Context pack changed; rebuild before relying on it',409);
 return {status:'matches_bounded_snapshot',packStatus:pack.status,packHash:pack.packHash,indexRevision:pack.indexRevision,binding:pack.binding,coverage:pack.coverage,executionAuthorized:false,limitations:['Only recomputed bounded observations and selected context were compared.','Unobserved bytes, subsequent edits and host state are not certified.']};
}
