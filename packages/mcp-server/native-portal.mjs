import {readFileSync} from 'node:fs';
export const PORTAL_URI='ui://magicarchive/arcane-library.html';
export const PORTAL_TOOL_NAMES=['open_arcane_library','open_arcane_foundation'];
const MIME='text/html;profile=mcp-app';
export function portalTools(projectId){
 const inputSchema={type:'object',properties:{expectedProjectId:{type:'string',enum:[projectId],description:'Public pinned project; optional only for read-only host menu launch.'}},additionalProperties:false};
 return PORTAL_TOOL_NAMES.map((name,i)=>({name,description:i?'Read-only Foundation review panel for the locally authorized project. No approval or materialization.':'Read-only Arcane Library overview for the locally authorized project.',inputSchema,_meta:{ui:{resourceUri:PORTAL_URI},'com.google.antigravity/ui':{entrypoints:[{type:i?'aux_pane':'global',title:i?'Fundação Arcana':'Biblioteca Arcana'}]}}}));
}
export function portalResource(){return {uri:PORTAL_URI,name:'MagicArchive · Biblioteca Arcana',mimeType:MIME,_meta:{ui:{}}};}
export function portalRead(uri){
 if(uri!==PORTAL_URI)throw Error('UNKNOWN_UI_RESOURCE');
 return {contents:[{uri,mimeType:MIME,text:readFileSync(new URL('./native-portal.html',import.meta.url),'utf8'),_meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]};
}
const text=(v,max=180)=>typeof v==='string'?v.slice(0,max):null;
const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
function parse(result){if(result?.isError)throw Error('PORTAL_SOURCE_UNAVAILABLE');return JSON.parse(result.content[0].text);}
export function portalSnapshot(args,pinned,call){
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>k!=='expectedProjectId')||(Object.hasOwn(args,'expectedProjectId')&&args.expectedProjectId!==pinned))throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
 // Empty args are allowed only for this locally granted, pinned, read-only
 // summary. No implicit selector is introduced to other MCP tools.
 const selector={expectedProjectId:pinned};
 const catalog=parse(call('get_catalog',selector)),status=parse(call('get_foundation_status',selector));
 if(status.projectId&&status.projectId!==pinned)throw Error('PORTAL_PROJECT_MISMATCH');
 const s=status.session??{},p=s.proposal??{},q=s.qualityReport??{},review=q.semanticReview??{},gate=q.foundationSummary??{};
 const agents=Array.isArray(catalog.agents)?catalog.agents:[],proposed=Array.isArray(p.proposedSpecialists)?p.proposedSpecialists:[];
 const record=a=>({id:text(a.id),title:text(a.title??a.name??a.id),role:text(a.role??a.family),availability:text(a.hostAvailability)});
 const data={projectId:pinned,hostWorkspaceIdentity:'not_verified',scope:'read_only',stage:text(status.stage)??'unknown',proposalVersion:number(p.proposalVersion??p.version??s.proposalVersion),foundation:{eligibleForApproval:typeof gate.eligibleForApproval==='boolean'?gate.eligibleForApproval:null,readyToMaterialize:typeof gate.readyToMaterialize==='boolean'?gate.readyToMaterialize:null,blocking:number(q.deterministicValidation?.blockingCount),reviewed:number(review.reviewedCount),required:number(review.requiredCount),limited:Array.isArray(review.limited)?review.limited.length:null},investigation:{files:number(status.guidance?.investigation?.sampleCount),bytes:number(status.guidance?.investigation?.totalBytes)},catalogCount:agents.length,proposalCount:proposed.length,agents:agents.slice(0,64).map(record),proposed:proposed.slice(0,64).map(record),truncated:agents.length>64||proposed.length>64};
 return {content:[{type:'text',text:'Biblioteca Arcana: '+pinned+'; Fundação '+data.stage+'; '+agents.length+' definições no catálogo e '+proposed.length+' especialistas propostos. Somente leitura; identidade do workspace não verificada.'}],structuredContent:data};
}
