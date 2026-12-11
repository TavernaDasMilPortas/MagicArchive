import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {listCompetencies} from '../../../packages/project-kit/grimoires/registry.mjs';
export const libraryRooms=['mages','skills','decrees','dossiers','contracts','guardians','tools','experiences','archive','documents','grimoires'];
const s=(v,n=500)=>typeof v==='string'?v.slice(0,n):null;
const str=v=>typeof v==='number'||typeof v==='string'?String(v):null;
const arr=(v,n=40)=>Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,n).map(x=>x.slice(0,500)):[];
const page=v=>Array.isArray(v)?{items:v,truncated:false}:v;
function room(x){const p=String(x.path??''),t=String(x.type??'');return /boundary-contract|contracts?\//i.test(p)||t==='contract'?'contracts':/\/rules\/|decree/i.test(p)||t==='rule'?'decrees':t==='dossier'||/dossiers\//.test(p)?'dossiers':t==='spell'||/\/skills\//.test(p)?'skills':'documents';}
function row(category,source,id,version,title,state,description,provenance,metadata){
 if(typeof id!=='string'||!id||id.length>500)fail('INTEGRITY_FAILED','Library source has invalid identity',422);
 const identity={category,source,id,version:str(version)},key=digest(identity),body={...identity,key,title:s(title,300)??id,state:s(state,100)??'unknown',description:s(description,600),provenance,metadata,executionAuthorized:false};
 return {...body,recordHash:digest(body)};
}
export function openArcaneLibrary({rootFor,catalogFor,history,curation,forge,arsenal,knowledge,guardiansFor}){
 const principal=ctx=>{if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Registered project principal required',403);return identifier(ctx.projectId)};
 function collect(ctx){
  const p=principal(ctx),root=rootFor(p);if(!root)fail('NOT_FOUND','Project unavailable',404);
  const records=[],sources=[];
  function add(name,get,format){try{const result=page(get()),items=result.items.map(format);records.push(...items);sources.push({source:name,available:true,count:items.length,truncated:result.truncated===true});}catch{sources.push({source:name,available:false,count:null,truncated:false,reason:'source_unavailable_or_integrity_failed'});}}
  add('guild',()=>catalogFor(p).agents,a=>{const d=a.definition??{};return row('mages','guild',a.id,d.version??a.version,a.title??a.name,a.lifecycleState??a.state??'registered',a.role,{kind:'canonical_definition',hash:s(d.definitionHash??a.hash,128),scope:s(d.scope??a.scope),hostDiscovery:s(a.projection?.hostDiscoveryStatus??a.hostAvailability)},{role:s(d.role??a.role),entityKind:s(d.artifactKind??a.entityKind),ownership:arr(d.ownershipPaths??a.paths),competencies:arr(d.competencies??a.competencies),permissions:arr(d.permissions),systems:arr(a.systems),dossier:s(a.dossier),nativeExecutionVerified:false});});
  add('knowledge',()=>knowledge.catalog(p,root),x=>row(room(x),'knowledge',x.id,x.version,x.title,x.status,x.description,{kind:'indexed_workspace_document',path:s(x.path),hash:s(x.hash,128),reviewedCommit:s(x.reviewedCommit,128),scope:s(x.scope)},{stableId:s(x.stableId),system:s(x.system),paths:arr(x.paths),tags:arr(x.tags),dependsOn:arr(x.dependsOn),sections:arr(x.sections,80)}));
  add('grimoire',()=>listCompetencies(),x=>row('grimoires','grimoire',x.id,x.version,x.title,'reference',x.summary,{kind:'packaged_reference',path:s(x.resolution?.uri),hash:s(x.contentHash,128),scope:s(x.layer)},{tags:arr(x.tags),appliesTo:arr(x.appliesTo),layer:s(x.layer)}));
  add('archive',()=>history.libraryRecords(ctx),x=>row('archive','archive',x.entityId,x.version,x.entityId,x.state,x.reason,{kind:'immutable_archive',hash:x.snapshotHash,packageHash:x.packageHash,createdAt:s(x.createdAt)},{kind:s(x.kind),parents:(x.parents??[]).slice(0,8).map(a=>({id:a.entityId,version:a.version,snapshotHash:a.snapshotHash})),files:(x.files??[]).slice(0,40).map(a=>({path:a.path,hash:a.sha256})),reviewContext:x.reviewContext?{proposalId:x.reviewContext.proposalId,recordHash:x.reviewContext.recordHash,impact:s(x.reviewContext.impact),risks:s(x.reviewContext.risks)}:null,activeVersionVerified:false}));
  add('curation',()=>curation.libraryRecords(ctx),x=>row('experiences','curation',x.proposalId,x.revision,x.title??x.proposal?.title??x.proposalId,x.state,x.summary??x.proposal?.summary,{kind:'curation_record',hash:x.recordHash,missionId:s(x.missionId??x.source?.missionId)},{targetKind:s(x.targetKind??x.proposal?.destination),knowledgeState:s(x.knowledgeState),evidenceAssessment:s(x.evidenceAssessment?.binding??x.epistemicStatus),candidate:x.candidate?{id:s(x.candidate.entityId??x.candidate.toolId),version:str(x.candidate.version),hash:s(x.candidate.snapshotHash??x.candidate.packageHash)}:null}));
  add('forge',()=>forge.libraryRecords(ctx),x=>row('tools','forge',x.toolId,x.version,x.manifest.title,x.state,x.manifest.purpose,{kind:'versioned_tool_package',hash:x.packageHash,license:s(x.manifest.license),createdAt:s(x.createdAt)},{risk:s(x.manifest.risk),runtime:s(x.manifest.runtime),permissions:x.manifest.permissions,arsenal:arsenal.status(ctx,x).state,files:(x.files??[]).slice(0,40).map(f=>({path:f.path,hash:f.sha256})),executionAuthorized:false}));
  add('guardians',()=>guardiansFor(p),x=>row('guardians','guardians',x.id??x.checkerId,x.version,x.title??x.name??x.id,'registered',x.description??x.knownLimitations,{kind:'checker_registry',hash:null},{applicability:s(x.applicabilityStatus),evidenceKind:s(x.evidenceKind)}));
  const seen=new Set();for(const x of records){if(seen.has(x.key))fail('INTEGRITY_FAILED','Duplicate library identity',422);seen.add(x.key);}
  records.sort((a,b)=>a.category.localeCompare(b.category)||a.title.localeCompare(b.title)||a.key.localeCompare(b.key));
  return {projectId:p,root,records,sources,catalogHash:digest({projectId:p,records:records.map(x=>[x.key,x.recordHash]),sources})};
 }
 function list(ctx,input={}){
  assertShape(input,['category','offset','limit','expectedCatalogHash'],[]);
  const category=input.category??'all',offset=input.offset??0,limit=input.limit??20;
  if(category!=='all'&&!libraryRooms.includes(category)||!Number.isSafeInteger(offset)||offset<0||offset>15000||!Number.isSafeInteger(limit)||limit<1||limit>30)fail('INVALID_INPUT','Invalid library page');
  const v=collect(ctx);if(input.expectedCatalogHash&&hashValue(input.expectedCatalogHash)!==v.catalogHash)fail('REVISION_CONFLICT','Library changed; restart pagination',409);
  const filtered=v.records.filter(x=>category==='all'||x.category===category),counts=Object.fromEntries(libraryRooms.map(k=>[k,v.records.filter(x=>x.category===k).length]));
  return {projectId:v.projectId,scope:'read_only',catalogHash:v.catalogHash,category,items:filtered.slice(offset,offset+limit),counts,totalCount:filtered.length,nextOffset:offset+limit<filtered.length?offset+limit:null,sources:v.sources,partial:v.sources.some(x=>!x.available||x.truncated),executionAuthorized:false};
 }
 function exact(ctx,input){
  assertShape(input,['key','expectedRecordHash']);const v=collect(ctx),x=v.records.find(x=>x.key===hashValue(input.key));
  if(!x)fail('NOT_FOUND','Library record unavailable; refresh catalogue',404);if(x.recordHash!==hashValue(input.expectedRecordHash))fail('REVISION_CONFLICT','Record changed; refresh catalogue',409);return {projectId:v.projectId,record:x,catalogHash:v.catalogHash,executionAuthorized:false};
 }
 return {list,exact,collect};
}
