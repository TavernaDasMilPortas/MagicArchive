import {digest,fail} from '../../domain/commands.mjs';
import { getCompetency, selectCompetenciesForMission } from '../grimoires/registry.mjs';
const size=o=>Buffer.byteLength(JSON.stringify(o),'utf8');
const cmp=(a,b)=>a<b?-1:a>b?1:0;

const ALL_COMPETENCY_SECTIONS = [
  'summary',
  'mentalModel',
  'implementationPatterns',
  'alternativesAndCriteria',
  'antiPatterns',
  'testing',
  'limitations'
];

function classifyMissionSectionFocus(prompt = '') {
  const p = String(prompt ?? '').toLowerCase();
  if (/\b(consultar?|explicar?|entender|ler|resumo|mapa|onde|qual|explain|consult|read|overview|where|how does)\b/i.test(p) &&
      !/\b(implementar|criar|corrigir|refatorar|alterar|fix|build|create|refactor|modify|add)\b/i.test(p)) {
    return 'consultation';
  }
  if (/\b(criar|construir|nova ferramenta|novo recurso|estender|extens[aã]o|projetar|arquitet|build|create|new tool|extend|design|architect)\b/i.test(p)) {
    return 'build';
  }
  if (/\b(auditar|validar|verificar|testar|regress[aã]o|bug|erro|corrigir|fix|debug|audit|verify|test|diagnos)\b/i.test(p)) {
    return 'maintenance';
  }
  return 'balanced';
}

function sectionsForMode(sectionMode = 'full', focus = 'balanced', requestedSections = null) {
  if (Array.isArray(requestedSections) && requestedSections.length) {
    const valid = requestedSections.filter(s => ALL_COMPETENCY_SECTIONS.includes(s));
    if (valid.length) return [...new Set(['summary', ...valid])];
  }
  if (sectionMode === 'minimal') return ['summary', 'mentalModel', 'limitations'];
  if (sectionMode === 'focused') {
    if (focus === 'consultation') return ['summary', 'mentalModel', 'limitations'];
    if (focus === 'build') return ['summary', 'mentalModel', 'implementationPatterns', 'alternativesAndCriteria', 'limitations'];
    if (focus === 'maintenance') return ['summary', 'mentalModel', 'antiPatterns', 'testing', 'limitations'];
    return ['summary', 'mentalModel', 'implementationPatterns', 'antiPatterns', 'limitations'];
  }
  return [...ALL_COMPETENCY_SECTIONS];
}

function compactCompetencyData(comp, role = 'indispensable', { sectionMode = 'full', focus = 'balanced', requestedSections = null } = {}) {
  const isComplementary = role === 'complementary';
  const included = sectionsForMode(sectionMode, focus, requestedSections);
  const includedSet = new Set(included);
  const omitted = ALL_COMPETENCY_SECTIONS.filter(s => !includedSet.has(s));
  const payload = {
    id: comp.id,
    layer: comp.layer,
    version: comp.version,
    contentHash: comp.contentHash,
    provenance: comp.provenance,
    title: comp.title,
    resolution: comp.resolution,
    retrievalMode: omitted.length ? 'sectioned' : 'complete_compact',
    sectionsAvailable: ALL_COMPETENCY_SECTIONS,
    sectionsIncluded: included,
    sectionsOmitted: omitted
  };
  if (includedSet.has('summary')) payload.summary = comp.summary;
  if (includedSet.has('mentalModel')) payload.mentalModel = comp.mentalModel;
  if (includedSet.has('implementationPatterns')) payload.implementationPatterns = comp.implementationPatterns.slice(0, isComplementary || sectionMode === 'focused' ? 1 : 2);
  if (includedSet.has('alternativesAndCriteria')) payload.alternativesAndCriteria = comp.alternativesAndCriteria.slice(0, 1);
  if (includedSet.has('antiPatterns')) payload.antiPatterns = comp.antiPatterns.slice(0, isComplementary || sectionMode === 'focused' ? 1 : 2);
  if (includedSet.has('testing')) payload.testing = comp.testing.slice(0, 1);
  if (includedSet.has('limitations')) payload.limitations = comp.limitations;
  return payload;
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
  includeCompetencies = true,
  continuation = null
}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<512||maxBytes>128000)fail('INVALID_INPUT','Context byte budget must be 512–128000');
 const affectedList = impact.affected ?? [];
 const affected = new Map(affectedList.map(a => [a.systemId, a.distance]));
 const impactPathsList = impact.paths ?? [];
 const missionPrompt = prompt || mission?.objective || '';
 const sectionFocus = classifyMissionSectionFocus(missionPrompt);
 const requestedSections = Array.isArray(continuation?.requestedSections) ? continuation.requestedSections : null;
 const continuationStage = Number.isSafeInteger(Number(continuation?.stage)) && Number(continuation.stage) >= 1 ? Number(continuation.stage) : 1;
 const continuationFromPackHash = typeof continuation?.fromPackHash === 'string' ? continuation.fromPackHash : null;
 const alreadyDeliveredSet = new Set(Array.isArray(continuation?.deliveredIds) ? continuation.deliveredIds.map(String) : []);
 const sources = [];
 let deduplicatedCount = 0;
 let onDemandCompetencies = [];

 function add(id, kind, data, mandatory, score, reason, tier = 3, roleTag = 'complementary', extra = {}){
   data = JSON.parse(JSON.stringify(data));
   const hash = digest(data);
   sources.push({id, kind, version: 1, hash, mandatory, tier, roleTag, score, reason, bytes: size(data), data, ...extra});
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
     onDemandCompetencies = sel.onDemandCompetencies ?? [];
   }

   for (const comp of selectedComps) {
     const compRole = competencyRoles[comp.id] ?? 'indispensable';
     const isIndispensable = compRole === 'indispensable';
     const layerBonus = comp.layer === 'domain' ? 8 : comp.layer === 'technology' ? 4 : 0;
     const score = (isIndispensable ? 76 : 50) + layerBonus;
     const initialSectionMode = requestedSections ? 'focused' : (isIndispensable ? 'focused' : 'minimal');
     add(
       'competency:' + comp.id,
       'grimoire_competency',
       { ...compactCompetencyData(comp, compRole, { sectionMode: initialSectionMode, focus: sectionFocus, requestedSections }), selectionRole: compRole },
       false,
       score,
       `Mission-${compRole} ${comp.layer} competency (${comp.version}, sha256:${comp.contentHash.slice(0, 12)})`,
       isIndispensable ? 2 : 3,
       compRole,
       { rawCompetency: comp, compRole }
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
 const allDistinct=[...distinct.values()];

 // Build need-oriented ordering without arbitrary fixed byte quotas:
 // Tier 1 (mandatory) -> Tier 2 (interleaved across project_architecture, mission_competency, direct_evidence) -> Tier 3 -> Tier 4.
 const byScore=(a,b)=>b.score-a.score||cmp(a.id,b.id);
 const tier1=allDistinct.filter(s=>s.mandatory).sort(byScore);
 const tier2All=allDistinct.filter(s=>!s.mandatory&&s.tier===2);
 const tier2ProjectArch=tier2All.filter(s=>s.kind==='system_summary').sort(byScore);
 const tier2Competencies=tier2All.filter(s=>s.kind==='grimoire_competency').sort(byScore);
 const tier2Evidence=tier2All.filter(s=>s.kind!=='system_summary'&&s.kind!=='grimoire_competency').sort(byScore);
 const tier2Interleaved=[];
 const buckets=[tier2ProjectArch,tier2Competencies,tier2Evidence];
 const maxBucketLen=Math.max(0,...buckets.map(b=>b.length));
 for(let i=0;i<maxBucketLen;i++){
   for(const b of buckets){
     if(i<b.length)tier2Interleaved.push(b[i]);
   }
 }
 const tier3=allDistinct.filter(s=>!s.mandatory&&s.tier===3).sort(byScore);
 const tier4=allDistinct.filter(s=>!s.mandatory&&s.tier>=4).sort(byScore);
 const ordered=[...tier1,...tier2Interleaved,...tier3,...tier4];

 // Measure the actual serialized selected entries including envelope and metadata.
 const entry=s=>({id:s.id,kind:s.kind,version:s.version,hash:s.hash,reason:s.reason,mandatory:s.mandatory,bytes:s.bytes,data:s.data});
 const mandatory=tier1,mandatoryBytes=size(mandatory.map(entry));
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
     progressiveRetrieval:{
       stage:continuationStage,
       fromPackHash:continuationFromPackHash,
       complete:false,
       deliveredInThisPack:[],
       previouslyDeliveredIds:[...alreadyDeliveredSet].sort(cmp),
       unretrievedIndispensable:ordered.filter(s=>s.tier<=2).map(s=>({id:s.id,kind:s.kind,bytes:s.bytes,reason:'mandatory_budget_exceeded'})),
       partiallyDeliveredSections:[],
       nextContinuation:null
     },
     selected:[],
     sourceManifest:[],
     bytesUsed:0,
     omitted:ordered.map(s=>({id:s.id,kind:s.kind,tier:s.tier,reason:'mandatory_budget_exceeded'})),
     suggestion:'Increase budget or subdivide task; mandatory criteria may not be dropped.'
   };
   return {...result,packHash:digest(result)};
 }

 const selected=[],omitted=[],omittedSources=[],skippedAlreadyDelivered=[];
 for(const s of ordered){
   if(!s.mandatory&&alreadyDeliveredSet.has(s.id)&&!(s.kind==='grimoire_competency'&&requestedSections)){
     skippedAlreadyDelivered.push(s.id);
     continue;
   }
   let candidateSource=s;
   let next=[...selected,entry(candidateSource)];
   if(size(next)>maxBytes&&s.kind==='grimoire_competency'&&s.rawCompetency&&s.tier<=2){
     const minimalData={...compactCompetencyData(s.rawCompetency,s.compRole??'indispensable',{sectionMode:'minimal',focus:sectionFocus}),selectionRole:s.compRole??'indispensable'};
     const minimalSource={...s,data:minimalData,hash:digest(minimalData),bytes:size(minimalData)};
     if(size([...selected,entry(minimalSource)])<=maxBytes){
       candidateSource=minimalSource;
       next=[...selected,entry(candidateSource)];
     }
   }
   if(size(next)<=maxBytes){
     selected.push(entry(candidateSource));
   } else {
     omitted.push({id:s.id,kind:s.kind,tier:s.tier,roleTag:s.roleTag,bytes:s.bytes,reason:'byte_budget'});
     omittedSources.push(s);
   }
 }

 // If all Tier 2 items fit and budget remains, opportunistically expand sectioned indispensable competencies to full compact form
 if(omittedSources.filter(s=>s.tier<=2).length===0&&!requestedSections){
   for(let i=0;i<selected.length;i++){
     const item=selected[i];
     if(item.kind!=='grimoire_competency'||!item.data?.sectionsOmitted?.length)continue;
     const src=distinct.get(item.id);
     if(!src?.rawCompetency||src.tier>2)continue;
     const fullData={...compactCompetencyData(src.rawCompetency,src.compRole??'indispensable',{sectionMode:'full',focus:sectionFocus}),selectionRole:src.compRole??'indispensable'};
     const expanded={...item,data:fullData,hash:digest(fullData),bytes:size(fullData)};
     const trial=[...selected.slice(0,i),expanded,...selected.slice(i+1)];
     if(size(trial)<=maxBytes){
       selected[i]=expanded;
     }
   }
 }

 const indispensableOmitted = omittedSources.filter(s => s.tier <= 2);
 const indispensableBudgetStatus = indispensableOmitted.length > 0 ? 'insufficient' : 'complete';
 const partiallyDeliveredSections = selected
   .filter(s => s.kind === 'grimoire_competency' && Array.isArray(s.data?.sectionsOmitted) && s.data.sectionsOmitted.length > 0)
   .map(s => ({
     id: s.id,
     competencyId: s.data.id,
     sectionsIncluded: s.data.sectionsIncluded,
     sectionsOmitted: s.data.sectionsOmitted,
     retrievalCommand: `ler_conhecimento(id: "${s.data.id}", section: "${s.data.sectionsOmitted[0]}", maxBytes: 4000)`
   }));

 const nextDeliveredIds = [...new Set([...alreadyDeliveredSet, ...selected.filter(s => !s.mandatory).map(s => s.id)])].sort(cmp);
 const progressiveRetrieval = {
   stage: continuationStage,
   fromPackHash: continuationFromPackHash,
   complete: indispensableOmitted.length === 0,
   deliveredInThisPack: selected.map(s => ({
     id: s.id,
     kind: s.kind,
     hash: s.hash,
     bytes: s.bytes,
     retrievalMode: s.data?.retrievalMode ?? 'complete',
     ...(Array.isArray(s.data?.sectionsIncluded) ? { sectionsIncluded: s.data.sectionsIncluded, sectionsOmitted: s.data.sectionsOmitted ?? [] } : {})
   })),
   previouslyDeliveredIds: skippedAlreadyDelivered.sort(cmp),
   unretrievedIndispensable: indispensableOmitted.map(s => ({
     id: s.id,
     kind: s.kind,
     bytes: s.bytes,
     reason: 'byte_budget',
     sectionsPending: s.data?.sectionsAvailable ?? null
   })),
   partiallyDeliveredSections,
   nextContinuation: indispensableOmitted.length > 0
     ? {
         stage: continuationStage + 1,
         deliveredIds: nextDeliveredIds
       }
     : null
 };

 const budgetGuidance = indispensableOmitted.length > 0
   ? {
       insufficientForIndispensable: true,
       insufficientForMandatory: false,
       omittedIndispensableCount: indispensableOmitted.length,
       omittedIndispensableIds: indispensableOmitted.map(s => s.id),
       requiredAdditionalBytes: indispensableOmitted.reduce((n, s) => n + s.bytes + 200, 0),
       recommendedBudgetBytes: size(ordered.filter(s => s.tier <= 2).map(entry)),
       strategies: ['progressive_continuation_pack', 'subdivide_task_by_system', 'paginated_retrieval', 'progressive_loading'],
       subdivisionSuggestion: impactPathsList.length > 1
         ? `Continue with progressiveRetrieval.nextContinuation, subdivide into per-path calls (${impactPathsList.slice(0, 4).join(', ')}), or raise maxBytes to at least ${size(ordered.filter(s => s.tier <= 2).map(entry))}.`
         : `Continue with progressiveRetrieval.nextContinuation, use section retrieval via ler_conhecimento, or raise maxBytes to at least ${size(ordered.filter(s => s.tier <= 2).map(entry))}.`,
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
       `Indispensable context (${indispensableOmitted.map(x => x.id).join(', ')}) exceeded byte budget; use progressiveRetrieval.nextContinuation, task subdivision, or section retrieval (see budgetGuidance).`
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
 const projectSystemsLoaded=[];
 const directEvidenceLoaded=[];
 for(const item of selected){
   bytesByKind[item.kind]=(bytesByKind[item.kind]??0)+item.bytes;
   if(item.kind==='grimoire_competency'&&item.data?.layer){
     bytesByLayer[item.data.layer]=(bytesByLayer[item.data.layer]??0)+item.bytes;
     const compMeta = {
       id:item.data.id,
       layer:item.data.layer,
       version:item.data.version,
       contentHash:item.data.contentHash,
       bytes:item.bytes,
       selectionRole:item.data.selectionRole??'indispensable',
       retrievalMode:item.data.retrievalMode??'complete_compact',
       sectionsIncluded:item.data.sectionsIncluded??ALL_COMPETENCY_SECTIONS,
       sectionsOmitted:item.data.sectionsOmitted??[]
     };
     competenciesLoaded.push(compMeta);
     if (compMeta.selectionRole === 'indispensable') indispensableCompetenciesLoaded.push(compMeta.id);
     else complementaryCompetenciesLoaded.push(compMeta.id);
   }else if(item.kind==='sentinel_checklist'){
     bytesByLayer.sentinel+=item.bytes;
     sentinelsLoaded.push({id:item.data.id,bytes:item.bytes});
   }else if(['system_summary','source_observation','contract_candidate','active_contract'].includes(item.kind)){
     bytesByLayer.project+=item.bytes;
     if(item.kind==='system_summary')projectSystemsLoaded.push(item.id);
     if(item.kind==='source_observation')directEvidenceLoaded.push(item.id);
   }
 }
 const contextMetrics={
   totalBytesUsed:bytesUsed,
   bytesByKind,
   bytesByLayer,
   projectContextBytes:(bytesByKind.system_summary??0)+(bytesByKind.source_observation??0)+(bytesByKind.active_contract??0),
   projectSystemsLoaded,
   directEvidenceLoaded,
   competenciesLoaded,
   indispensableCompetenciesLoaded,
   complementaryCompetenciesLoaded,
   onDemandCompetencies,
   sectionedCompetencies:partiallyDeliveredSections.map(x=>x.competencyId),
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
   progressiveRetrieval,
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
