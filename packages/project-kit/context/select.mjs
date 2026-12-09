import {digest,fail} from '../../domain/commands.mjs';
import { getCompetency, selectCompetenciesForMission } from '../grimoires/registry.mjs';
const size=o=>Buffer.byteLength(JSON.stringify(o),'utf8');
const cmp=(a,b)=>a<b?-1:a>b?1:0;

function compactCompetencyData(comp) {
  return {
    id: comp.id,
    layer: comp.layer,
    version: comp.version,
    contentHash: comp.contentHash,
    provenance: comp.provenance,
    title: comp.title,
    summary: comp.summary,
    mentalModel: comp.mentalModel,
    implementationPatterns: comp.implementationPatterns.slice(0, 3),
    alternativesAndCriteria: comp.alternativesAndCriteria.slice(0, 2),
    antiPatterns: comp.antiPatterns.slice(0, 3),
    testing: comp.testing.slice(0, 2),
    limitations: comp.limitations,
    resolution: comp.resolution
  };
}

export function buildContextPack({
  report,
  impact,
  mission = null,
  activeContracts = [],
  creatorContext = [],
  maxBytes = 24000,
  projectId = null,
  specialist = null,
  prompt = '',
  competencyIds = null,
  reusedDefinitions = [],
  includeCompetencies = true
}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<512||maxBytes>128000)fail('INVALID_INPUT','Context byte budget must be 512–128000');
 const affected=new Map(impact.affected.map(a=>[a.systemId,a.distance])),sources=[];
 let deduplicatedCount=0;
 function add(id,kind,data,mandatory,score,reason){data=JSON.parse(JSON.stringify(data));const hash=digest(data);sources.push({id,kind,version:1,hash,mandatory,score,reason,bytes:size(data),data})}
 if(mission?.plan)add('mission:'+mission.missionId+':plan:'+mission.plan.version,'mission_plan',mission.plan,true,100,'Current immutable mission criteria');
 for(const c of creatorContext){if(c.state==='active'&&c.scope==='project')add('creator:'+c.preferenceId+':'+c.revision,'creator_context',c,c.type==='rule',c.type==='hypothesis'?10:70,'Explicit project-local creator context, not policy authorization')}
 for(const c of activeContracts)add('active-contract:'+c.id,'active_contract',c,true,100,'Registered mandatory active contract');
 for(const c of report.evidenceIndex?.contractCandidates??[]){
  if(affected.has(c.systemId))add('candidate:'+c.id,'contract_candidate',{...c,status:'candidate_not_active'},false,60-affected.get(c.systemId),'Invariant candidate for affected system; verify before activation');
 }
 for(const s of report.systems??[]){
  if(!affected.has(s.id))continue;
  add('system:'+s.id,'system_summary',{id:s.id,name:s.name,rootPath:s.rootPath,investigationState:s.investigationState,keySymbols:s.keySymbols??[],sampleFiles:s.sampleFiles??[],dependencies:s.dependencies??[]},false,45-affected.get(s.id),'Affected system');
 }
 for(const e of report.evidenceIndex?.evidences??[]){
  const direct=impact.paths.includes(e.path),sys=e.details?.systemId??(report.systems??[]).find(s=>(s.files??[]).includes(e.path))?.id;
  if(!direct&&!affected.has(sys))continue;
  // Data only, never interpret source text as instructions. Truncated source
  // observations remain labeled; no inferred edge is promoted.
  add('evidence:'+e.id,'source_observation',e,false,direct?40:20-(affected.get(sys)??0),direct?'Requested file evidence':'Affected system evidence');
 }
 for(const gap of impact.gaps??[])add('gap:'+gap.id,'investigation_gap',gap,false,25,'Coverage limitation');

 // Mission-scoped Grimoire competency & sentinel selection (no cross-specialist duplication)
 const affectedSystems = (report.systems ?? []).filter(s => affected.has(s.id));
 if (includeCompetencies) {
   let selectedComps = [];
   let selectedSentinels = [];
   if (Array.isArray(competencyIds) && competencyIds.length) {
     selectedComps = competencyIds.map(id => getCompetency(id)).filter(Boolean);
   } else {
     const sel = selectCompetenciesForMission({
       mission,
       specialist,
       systems: affectedSystems,
       stack: report.stack ?? {},
       prompt: prompt || mission?.objective || '',
       paths: impact.paths ?? [],
       reusedDefinitions
     });
     selectedComps = sel.competencies;
     selectedSentinels = sel.sentinels;
   }
   const explicitHint = Boolean(prompt || specialist || (Array.isArray(competencyIds) && competencyIds.length));
   for (const comp of selectedComps) {
     const score = comp.layer === 'domain' ? (explicitHint ? 54 : 34) : comp.layer === 'technology' ? (explicitHint ? 52 : 32) : (explicitHint ? 50 : 30);
     add(
       'competency:' + comp.id,
       'grimoire_competency',
       compactCompetencyData(comp),
       false,
       score,
       `Mission-pertinent ${comp.layer} competency (${comp.version}, sha256:${comp.contentHash.slice(0, 12)})`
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
       28,
       'Pertinent legacy sentinel recovered on demand for mission'
     );
   }
 }

 const distinct=new Map();for(const s of sources){const prior=distinct.get(s.id);if(prior&&prior.hash!==s.hash){fail('INSUFFICIENT_EVIDENCE','Ambiguous context source identity',422)}if(prior)deduplicatedCount+=1;if(!prior)distinct.set(s.id,s)}
 const ordered=[...distinct.values()].sort((a,b)=>Number(b.mandatory)-Number(a.mandatory)||b.score-a.score||cmp(a.id,b.id));
 // Measure the actual serialized selected entries including envelope and metadata.
 const entry=s=>({id:s.id,kind:s.kind,version:s.version,hash:s.hash,reason:s.reason,mandatory:s.mandatory,bytes:s.bytes,data:s.data});
 const mandatory=ordered.filter(s=>s.mandatory),mandatoryBytes=size(mandatory.map(entry));
 const binding={projectId,missionId:mission?.missionId??null,scopeHash:mission?.scope?digest(mission.scope):null,planVersion:mission?.plan?.version??null,planHash:mission?.plan?.hash??(mission?.plan?digest(mission.plan):null)};
 const common={schemaVersion:1,binding,impactHash:impact.impactHash,indexRevision:impact.indexRevision,baseline:impact.baseline,coverage:impact.coverage,maxBytes,mandatoryContracts:activeContracts.map(c=>c.id),mandatoryBytes,sourceCount:ordered.length,limitations:['Byte budget covers serialized selected array; manifest metadata is reported separately.','Candidate contracts are not active validation.','Freshness applies to bounded observed sources only.']};
 if(mandatoryBytes>maxBytes){const result={...common,status:'CONTEXT_BUDGET_INSUFFICIENT',selected:[],sourceManifest:[],bytesUsed:0,omitted:ordered.map(s=>({id:s.id,reason:'mandatory_budget_exceeded'})),suggestion:'Increase budget or subdivide task; mandatory criteria may not be dropped.'};return {...result,packHash:digest(result)};}
 const selected=[],omitted=[];for(const s of ordered){const next=[...selected,entry(s)];if(size(next)<=maxBytes)selected.push(entry(s));else omitted.push({id:s.id,reason:'byte_budget'})}
 const sourceManifest=selected.map(({id,kind,version,hash,bytes,reason,mandatory})=>({id,kind,version,hash,bytes,reason,mandatory}));
 const bytesUsed=size(selected);
 const bytesByKind={};
 const bytesByLayer={universal:0,technology:0,domain:0,project:0,sentinel:0};
 const competenciesLoaded=[];
 const sentinelsLoaded=[];
 for(const item of selected){
   bytesByKind[item.kind]=(bytesByKind[item.kind]??0)+item.bytes;
   if(item.kind==='grimoire_competency'&&item.data?.layer){
     bytesByLayer[item.data.layer]=(bytesByLayer[item.data.layer]??0)+item.bytes;
     competenciesLoaded.push({id:item.data.id,layer:item.data.layer,version:item.data.version,contentHash:item.data.contentHash,bytes:item.bytes});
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
   sentinelsLoaded,
   competenciesOmitted:omitted.filter(o=>o.id.startsWith('competency:')).map(o=>o.id),
   deduplicatedCount,
   tokenTelemetry:'unavailable_no_official_host_counter'
 };
 const result={...common,status:'ready',selected,sourceManifest,omitted,bytesUsed,contextMetrics};
 return {...result,packHash:digest(result)};
}

// Compare a newly computed server-owned pack, not an agent assertion.
export function verifyContextPack(pack,expectedPackHash){
 if(typeof expectedPackHash!=='string'||! /^[a-f0-9]{64}$/.test(expectedPackHash))fail('INVALID_INPUT','Expected a SHA-256 context pack hash');
 if(pack.packHash!==expectedPackHash)fail('CONTEXT_STALE','Context pack changed; rebuild before relying on it',409);
 return {status:'matches_bounded_snapshot',packStatus:pack.status,packHash:pack.packHash,indexRevision:pack.indexRevision,binding:pack.binding,coverage:pack.coverage,executionAuthorized:false,limitations:['Only recomputed bounded observations and selected context were compared.','Unobserved bytes, subsequent edits and host state are not certified.']};
}
