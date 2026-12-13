import {readReferences} from './project-memory.mjs';
import {assertShape,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {normalizeSafeRelPath} from '../../../packages/project-kit/safe-path.mjs';
import {listCompetencies,readCompetency} from '../../../packages/project-kit/grimoires/registry.mjs';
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
export function openArcaneLibrary({rootFor,catalogFor,history,curation,forge,arsenal,knowledge,guardiansFor,temporaryFor=null,contractCandidatesFor=null,missionFor=null,scopeAllows=null}){
 const principal=ctx=>{if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Registered project principal required',403);return identifier(ctx.projectId)};
 function collect(ctx){
  const p=principal(ctx),root=rootFor(p);if(!root)fail('NOT_FOUND','Project unavailable',404);
  const records=[],sources=[];
  function add(name,get,format){try{const result=page(get()),items=result.items.map(format);records.push(...items);sources.push({source:name,available:true,count:items.length,truncated:result.truncated===true});}catch{sources.push({source:name,available:false,count:null,truncated:false,reason:'source_unavailable_or_integrity_failed'});}}
  let catalog=null;try{catalog=catalogFor(p)}catch{}
  add('guild',()=>{if(!catalog)throw Error('Catalog unavailable');return catalog.agents},a=>{const d=a.definition??{},kind=d.artifactKind??a.entityKind,category=kind==='skill_only'||kind==='skill_reference'||kind==='spell'?'skills':'mages';return row(category,'guild',a.id,d.version??a.version,a.title??a.name,a.lifecycleState??a.state??'registered',a.description??a.role,{kind:'canonical_definition',hash:s(d.definitionHash??a.hash,128),scope:s(d.scope??a.scope),hostDiscovery:s(a.projection?.hostDiscoveryStatus??a.hostAvailability)},{role:s(d.role??a.role),entityKind:s(d.artifactKind??a.entityKind),ownership:arr(d.ownershipPaths??a.paths),competencies:arr(d.competencies??a.competencies),permissions:arr(d.permissions??a.expectedPermissions),systems:arr(a.systems),dossier:s(a.dossier),skillPath:s(a.skillPath),origin:s(a.origin),dependencies:arr(a.dependencies),responsibilities:arr(a.responsibilities),relatedSkills:arr(a.relatedSkills),relatedDecrees:arr(a.relatedDecrees),nativeExecutionVerified:false});});
  add('guild_spells',()=>{if(!catalog)throw Error('Catalog unavailable');return catalog.spells??[]},a=>row('skills','guild_spells',a.id,a.version,a.title,'reference',null,{kind:'legacy_spell_reference',hash:s(a.hash),scope:s(a.scope),path:s(a.origin)},{nativeExecutionVerified:false}));
  if(temporaryFor)add('temporary_mages',()=>temporaryFor(ctx),a=>row('mages','temporary_mages',a.temporaryId,a.revision,a.temporaryId,a.effectiveState??a.state,a.role,{kind:'temporary_mage_record',missionId:s(a.missionId),hash:s(a.recordHash??a.definitionHash)},{role:s(a.role),ownership:arr(a.paths),competencies:arr(a.competencies),nativeExecutionVerified:false}));
  let indexed=null;try{indexed=knowledge.catalog(p,root)}catch{}
  add('knowledge',()=>{if(!indexed)throw Error('Knowledge unavailable');return indexed},x=>row(room(x),'knowledge',x.id,x.version,x.title,x.status,x.description,{kind:'indexed_workspace_document',path:s(x.path),hash:s(x.hash,128),reviewedCommit:s(x.reviewedCommit,128),scope:s(x.scope)},{stableId:s(x.stableId),system:s(x.system),paths:arr(x.paths),associatedPathsComplete:!Array.isArray(x.paths)||x.paths.length<=40&&x.paths.every(a=>typeof a==='string'&&a.length<=500),tags:arr(x.tags),dependsOn:arr(x.dependsOn),sections:arr(x.sections,80)}));
  add('boundary_contracts',()=>{
   if(!indexed)throw Error('Knowledge unavailable');
   const doc=indexed.items.find(x=>x.path==='docs/magicarchive/boundary-contracts.json');
   if(!doc)return {items:[],truncated:indexed.truncated};
   const full=knowledge.readExact(p,root,doc.id,doc.hash,doc.version,{maxBytes:128000});
   if(full.truncated)throw Error('Contract document exceeds budget');
   const parsed=JSON.parse(full.content);if(!Array.isArray(parsed.contracts))throw Error('Invalid contracts');
   return {items:parsed.contracts.slice(0,2000).map(x=>({contract:x,documentHash:doc.hash,documentVersion:doc.version,documentPath:doc.path})),truncated:parsed.contracts.length>2000};
  },x=>{const c=x.contract;return row('contracts','boundary_contracts',c.id,x.documentVersion,c.name??c.id,c.state??'declared',c.invariant,{kind:'materialized_boundary_contract',path:x.documentPath,hash:digest(c),documentHash:x.documentHash},{producer:{systemId:s(c.producer?.systemId),path:s(c.producer?.path),symbol:s(c.producer?.symbol)},consumer:{systemId:s(c.consumer?.systemId),path:s(c.consumer?.path),symbol:s(c.consumer?.symbol)},paths:arr([c.producer?.path,c.consumer?.path]),associatedPathsComplete:[c.producer?.path,c.consumer?.path].every(p=>{try{return typeof p==='string'&&p.length<=500&&normalizeSafeRelPath(p)===p}catch{return false}}),systems:arr([c.producer?.systemId,c.consumer?.systemId]),kind:s(c.kind),claimVerification:s(c.claimVerification),verificationKind:s(c.verification?.kind),evidenceRefs:arr(c.evidenceRefs),runtimeVerified:false});});
  // Contract candidates are creator-only in their canonical API. Do not
  // impersonate local_user to disclose them in the project-agent App.
  if(contractCandidatesFor&&ctx.kind==='local_user')add('contract_candidates',()=>contractCandidatesFor(ctx),x=>row('contracts','contract_candidates',x.contractId,x.version,x.contractId,x.state,x.reason,{kind:'review_only_candidate',hash:x.contractHash},{contractCount:x.contractCount,parentHash:x.parentHash,activationAuthorized:false}));
  add('grimoire',()=>listCompetencies(),x=>row('grimoires','grimoire',x.id,x.version,x.title,'reference',x.summary,{kind:'packaged_reference',path:s(x.resolution?.uri),hash:s(x.contentHash,128),scope:s(x.layer)},{tags:arr(x.tags),appliesTo:arr(x.appliesTo),layer:s(x.layer)}));
  add('archive',()=>history.libraryRecords(ctx),x=>row('archive','archive',x.entityId,x.version,x.entityId,x.state,x.reason,{kind:'immutable_archive',hash:x.snapshotHash,packageHash:x.packageHash,createdAt:s(x.createdAt)},{kind:s(x.kind),parents:(x.parents??[]).slice(0,8).map(a=>({id:a.entityId,version:a.version,snapshotHash:a.snapshotHash})),files:(x.files??[]).slice(0,40).map(a=>({path:a.path,hash:a.sha256})),reviewContext:x.reviewContext?{proposalId:x.reviewContext.proposalId,recordHash:x.reviewContext.recordHash,impact:s(x.reviewContext.impact),risks:s(x.reviewContext.risks)}:null,activeVersionVerified:false}));
  add('curation',()=>curation.libraryRecords(ctx),x=>row('experiences','curation',x.proposalId,x.revision,x.title??x.proposal?.title??x.proposalId,x.state,x.summary??x.proposal?.summary,{kind:'curation_record',hash:x.recordHash,missionId:s(x.missionId??x.source?.missionId)},{targetKind:s(x.targetKind??x.proposal?.destination),knowledgeState:s(x.knowledgeState),evidenceAssessment:s(x.evidenceAssessment?.binding??x.epistemicStatus),candidate:x.candidate?{id:s(x.candidate.entityId??x.candidate.toolId),version:str(x.candidate.version),hash:s(x.candidate.snapshotHash??x.candidate.packageHash)}:null}));
  add('forge',()=>forge.libraryRecords(ctx),x=>row('tools','forge',x.toolId,x.version,x.manifest.title,x.state,x.manifest.purpose,{kind:'versioned_tool_package',hash:x.packageHash,license:s(x.manifest.license),createdAt:s(x.createdAt)},{risk:s(x.manifest.risk),runtime:s(x.manifest.runtime),permissions:x.manifest.permissions,arsenal:arsenal.status(ctx,x).state,files:(x.files??[]).slice(0,40).map(f=>({path:f.path,hash:f.sha256})),executionAuthorized:false}));
  add('guardians',()=>guardiansFor(p),x=>row('guardians','guardians',x.id??x.checkerId,x.version,x.title??x.name??x.id,'registered',x.description??x.knownLimitations,{kind:'checker_registry',hash:null},{applicability:s(x.applicabilityStatus),evidenceKind:s(x.evidenceKind)}));
  if(root){
   try{
    const shared=readReferences(root);
    const known=new Set(records.map(x=>x.provenance?.hash).filter(Boolean));
    for(const x of shared.items){
     if(!x.conflict&&x.sourceHash&&known.has(x.sourceHash))continue;
     const category=x.kind==='mage'?'mages':x.kind==='version'?'archive':'experiences';
     records.push(row(category,'project_memory',x.hash,x.revision,x.title,x.conflict?'conflict':x.state,x.summary,
      {kind:'git_reference',path:x.path,hash:x.hash},{entityId:x.id,competencies:x.competencies,paths:x.paths,parents:x.parents,executionAuthorized:false}));
    }
    if(shared.items.length||shared.invalid)sources.push({source:'project_memory',available:true,count:shared.items.length,truncated:shared.truncated||shared.invalid>0});
   }catch{sources.push({source:'project_memory',available:false,count:0,truncated:true})}
  }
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
 const normalize=x=>String(x??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const termsFor=q=>[...new Set(normalize(q).match(/[\p{L}\p{N}_-]{2,}/gu)??[])].slice(0,24);
 const intersects=(a,b)=>a===b||a.startsWith(b+'/')||b.startsWith(a+'/');
 function pathsFor(input){if(input===undefined)return [];if(!Array.isArray(input)||input.length>20)fail('INVALID_INPUT','At most 20 project-relative paths');return [...new Set(input.map(normalizeSafeRelPath))].sort();}
 function ranked(ctx,v,input){
  const q=input.query??'',system=input.system??'',category=input.category??'all',paths=pathsFor(input.paths);
  if(typeof q!=='string'||q.length>500||typeof system!=='string'||system.length>160||category!=='all'&&!libraryRooms.includes(category))fail('INVALID_INPUT','Invalid knowledge filters');
  const terms=termsFor(q);
  if(!terms.length&&!system.trim()&&!paths.length)fail('INVALID_INPUT','Provide a query, system or paths');
  let contents={items:[],truncated:false},contentUnavailable=false;
  if(terms.length){try{contents=knowledge.contentMatches(v.projectId,v.root,terms);}catch{contentUnavailable=true;}}
  const bodyMatches=new Map(contents.items.map(x=>[x.id,x]));
  const competencies=new Map(listCompetencies().map(x=>[x.id,x]));
  const results=[];
  for(const x of v.records){
   if(category!=='all'&&x.category!==category||!input.includeRetired&&/retired|superseded/.test(x.state))continue;
   const associated=[...(x.metadata.paths??[]),...(x.metadata.ownership??[]),...(x.provenance.path&&x.source==='knowledge'?[x.provenance.path]:[])];
   const pathHits=paths.filter(p=>associated.some(a=>intersects(a,p)));
   const systems=[x.metadata.system,...(x.metadata.systems??[])].filter(Boolean);
   const systemMatch=!!system&&systems.some(a=>normalize(a)===normalize(system));
   if(paths.length&&!pathHits.length)continue;
   if(system&&!systemMatch)continue;
   const title=normalize([x.title,x.id,x.metadata.stableId,...(x.metadata.tags??[])].join(' ')),meta=normalize([x.description,JSON.stringify(x.metadata),x.provenance.path].join(' '));
   const titleHits=terms.filter(t=>title.includes(t)),metaHits=terms.filter(t=>meta.includes(t));
   const body=x.source==='knowledge'?bodyMatches.get(x.id):null,comp=x.source==='grimoire'?competencies.get(x.id):null;
   const compHits=comp?terms.filter(t=>normalize(comp.markdown).includes(t)):[];
   const contentHits=body?.hash===x.provenance.hash?body.matched:compHits;
   if(terms.length&&!titleHits.length&&!metaHits.length&&!contentHits.length)continue;
   const score=titleHits.length*5+metaHits.length*2+contentHits.length+pathHits.length*8+Number(systemMatch)*6;
   results.push({...x,score,match:{title:titleHits,metadata:metaHits,content:contentHits,paths:pathHits,system:systemMatch},snippet:body?.hash===x.provenance.hash?body.snippet:x.description});
  }
  results.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
  return {results,contentUnavailable,contentTruncated:contents.truncated,paths};
 }
 function search(ctx,input){
  assertShape(input,['query','system','paths','category','offset','limit','expectedSearchHash','includeRetired'],[]);
  const offset=input.offset??0,limit=input.limit??20;if(!Number.isSafeInteger(offset)||offset<0||offset>15000||!Number.isSafeInteger(limit)||limit<1||limit>30)fail('INVALID_INPUT','Invalid search page');
  const v=collect(ctx),r=ranked(ctx,v,input),searchHash=digest({catalogHash:v.catalogHash,query:input.query??'',system:input.system??'',paths:r.paths,category:input.category??'all',includeRetired:input.includeRetired===true,results:r.results.map(x=>[x.key,x.recordHash,x.score])});
  if(input.expectedSearchHash&&hashValue(input.expectedSearchHash)!==searchHash)fail('REVISION_CONFLICT','Search changed; restart pagination',409);
  return {projectId:v.projectId,catalogHash:v.catalogHash,searchHash,items:r.results.slice(offset,offset+limit),totalCount:r.results.length,nextOffset:offset+limit<r.results.length?offset+limit:null,sources:v.sources,partial:r.contentUnavailable||r.contentTruncated||v.sources.some(x=>!x.available||x.truncated),ranking:'lexical title, metadata, actual indexed content and explicit path/system filters',executionAuthorized:false};
 }
 function document(ctx,input){
  assertShape(input,['key','expectedRecordHash','section','maxBytes'],['key','expectedRecordHash']);
  const v=collect(ctx),x=v.records.find(x=>x.key===hashValue(input.key));
  if(!x||x.recordHash!==hashValue(input.expectedRecordHash))fail('REVISION_CONFLICT','Document identity changed; refresh',409);
  const n=input.maxBytes??4096;if(!Number.isSafeInteger(n)||n<256||n>12288||input.section!==undefined&&(typeof input.section!=='string'||input.section.length>300))fail('INVALID_INPUT','Invalid read budget or section');
  let doc;
  try{
   if(x.source==='knowledge')doc=knowledge.readExact(v.projectId,v.root,x.id,x.provenance.hash,x.version,{section:input.section,maxBytes:n});
   else if(x.source==='grimoire'){const d=readCompetency(x.id,{version:x.version,maxBytes:n,section:input.section});if(!d||d.hash!==x.provenance.hash||input.section!==undefined&&d.sectionMatched!==input.section)throw Error('Exact grimoire section required');doc={id:d.id,version:d.version,hash:d.hash,path:d.path,sections:d.sections,content:d.content,sectionMatched:d.sectionMatched,bytesReturned:d.bytesReturned,truncated:d.truncated};}
   else fail('INVALID_INPUT','Record is metadata, not a readable indexed document');
  }catch(e){if(e.code==='INVALID_INPUT')throw e;fail('REVISION_CONFLICT','Document bytes or section changed; refresh library',409);}
  return {projectId:v.projectId,key:x.key,recordHash:x.recordHash,document:doc,executionAuthorized:false};
 }
 function context(ctx,input){
  assertShape(input,['query','system','paths','missionId','maxBytes','maxEntries','expectedSearchHash'],[]);
  const maxBytes=input.maxBytes??8192,maxEntries=input.maxEntries??6;
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>24576||!Number.isSafeInteger(maxEntries)||maxEntries<1||maxEntries>12)fail('INVALID_INPUT','Invalid Tear budget');
  const p=principal(ctx),paths=pathsFor(input.paths),mission=input.missionId?missionFor?.(ctx,identifier(input.missionId)):null;
  if(input.missionId&&(!mission||!scopeAllows||!paths.length||paths.some(path=>!scopeAllows(mission.scope,path))))fail('SCOPE_DENIED','Current mission and explicit scoped paths required',403);
  const v=collect(ctx),r=ranked(ctx,v,{query:input.query,system:input.system,paths});
  const searchHash=digest({catalogHash:v.catalogHash,query:input.query??'',system:input.system??'',paths,category:'all',includeRetired:false,results:r.results.map(x=>[x.key,x.recordHash,x.score])});
  if(input.expectedSearchHash&&hashValue(input.expectedSearchHash)!==searchHash)fail('REVISION_CONFLICT','Context source changed',409);
  const entries=[],excluded=[];let bytesUsed=Buffer.byteLength('[]'),truncated=false;
  for(const x of r.results){
   if(x.source==='project_memory'&&(mission||x.state==='conflict')){excluded.push({key:x.key,reason:'reference_requires_review'});continue;}
   if(entries.length>=maxEntries){truncated=true;break;}
   if(mission&&x.source==='knowledge'&&x.provenance.path==='docs/magicarchive/boundary-contracts.json'){excluded.push({key:x.key,reason:'aggregate_contract_requires_scoped_records'});continue;}
   if(mission&&['knowledge','boundary_contracts'].includes(x.source)&&(!x.metadata.associatedPathsComplete||!(x.metadata.paths??[]).length||(x.metadata.paths??[]).some(path=>!scopeAllows(mission.scope,path)))){excluded.push({key:x.key,reason:'associated_scope_unverified'});continue;}
   let excerpt=null,readState='metadata_only';
   if(['knowledge','grimoire'].includes(x.source)){
    try{if(x.source==='knowledge')excerpt=knowledge.readExact(p,v.root,x.id,x.provenance.hash,x.version,{maxBytes:Math.min(2048,maxBytes)}).content;else{const d=readCompetency(x.id,{version:x.version,maxBytes:Math.min(2048,maxBytes)});if(d.hash!==x.provenance.hash)throw Error();excerpt=d.content;}readState='exact_bounded_excerpt';}
    catch{excluded.push({key:x.key,reason:'source_changed_or_unavailable'});continue;}
   }
   const entry={key:x.key,id:x.id,version:x.version,category:x.category,title:x.title,state:x.state,recordHash:x.recordHash,sourceHash:x.provenance.hash,provenance:x.provenance,match:x.match,readState,excerpt};
   const next=Buffer.byteLength(JSON.stringify([...entries,entry]),'utf8');if(next>maxBytes){truncated=true;continue;}entries.push(entry);bytesUsed=next;
  }
  const body={projectId:p,missionId:mission?.missionId??null,missionPlanHash:mission?.planHash??null,query:input.query??'',system:input.system??'',paths,searchHash,entries,bytesUsed,maxBytes,maxEntries,excluded:excluded.slice(0,30),truncated:truncated||excluded.length>30,partial:r.contentUnavailable||r.contentTruncated||v.sources.some(x=>!x.available||x.truncated),executionAuthorized:false};
  return {...body,packHash:digest(body),limitations:['Selective read-only context; not a task grant, execution receipt or proof of semantic correctness.','Budget counts serialized entries, not tokens.']};
 }
 return {list,exact,collect,search,document,context};
}
