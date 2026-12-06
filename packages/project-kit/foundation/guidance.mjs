// Guided pre-composition: project-scoped, durable and explicitly bound to a source inventory.
import {randomUUID} from 'node:crypto';
import {hash,id} from '../../domain/index.mjs';
import {discoverProject} from './discovery.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import {getFoundationStatus} from './ritual.mjs';
import {realpathSync} from 'node:fs';
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
const inventory=(root,opts={})=>discoverProject(root,{inventoryOnly:true,pageSize:100,...opts});
const proof=(value)=>hash(JSON.stringify(value));
function exactKeys(input,allowed){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!allowed.includes(k)))throw Error('Unknown or invalid guidance parameter');}
export function openFoundationGuidance(db){
 const row=db.prepare('SELECT * FROM foundation_guidance WHERE project_id=?');
 const insert=db.prepare('INSERT INTO foundation_guidance(project_id,guidance_id,body_hash,body) VALUES(?,?,?,?)');
 const update=db.prepare('UPDATE foundation_guidance SET guidance_id=?,body_hash=?,body=? WHERE project_id=? AND body_hash=?');
 const archive=db.prepare('INSERT OR IGNORE INTO foundation_guidance_history(project_id,guidance_id,body_hash,body) VALUES(?,?,?,?)');
 const load=projectId=>{id(projectId,'projectId');const r=row.get(projectId);return r?{...JSON.parse(r.body),guidanceHash:r.body_hash}:null;};
 const session=projectId=>getFoundationStatus(db,projectId).session;
 function view(projectId,g){
   if(!g)return {exists:false,state:'not_started'};
   const composed=session(projectId)?.guidance;
   return {exists:true,...g,state:composed?.guidanceId===g.guidanceId&&composed?.guidanceHash===g.guidanceHash?'composed':g.state};
 }
 function write(projectId,next,previous){
   const raw=JSON.stringify(next),digest=proof(next);
   db.exec('BEGIN IMMEDIATE');
   try{
    if(previous){const prev=row.get(projectId);if(!prev||prev.body_hash!==previous.guidanceHash)fail('GUIDANCE_CAS_CONFLICT','Guidance changed; reload');archive.run(projectId,prev.guidance_id,prev.body_hash,prev.body);if(update.run(next.guidanceId,digest,raw,projectId,prev.body_hash).changes!==1)fail('GUIDANCE_CAS_CONFLICT','Guidance changed; reload');}
    else {if(row.get(projectId))fail('GUIDANCE_CAS_CONFLICT','Guidance already exists');insert.run(projectId,next.guidanceId,digest,raw);}
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   return view(projectId,{...next,guidanceHash:digest});
 }
 function begin(projectId,root,input={}){
   exactKeys(input,['refresh','expectedGuidanceHash']);
   const old=load(projectId);
   if(old&&!input.refresh)return view(projectId,old);
   if(old&&input.expectedGuidanceHash!==old.guidanceHash)fail('GUIDANCE_CAS_CONFLICT','Refresh requires current guidance hash');
   const prior=session(projectId);
   if(prior&&(prior.stage!=='composition'||prior.materialization||prior.proposal?.revisions?.length))fail('GUIDANCE_CONTINUITY_REQUIRED','Existing reviewed or materialized Foundation must use continuity-aware regeneration');
   const report=inventory(root);
   const next={schemaVersion:1,guidanceId:'guide-'+randomUUID(),projectId,state:'awaiting_scope_plan',root:realpathSync(root),inventory:report,baselineProposalHash:prior?.proposal?.proposalHash??null,createdAt:new Date().toISOString(),plan:null};
   return write(projectId,next,old);
 }
 function submit(projectId,root,input){
   exactKeys(input,['guidanceId','expectedGuidanceHash','inventoryHash','rootScopes','focusPaths','maxTotalReadBytes','maxFiles','summary']);
   const old=load(projectId);
   if(!old||old.guidanceId!==input.guidanceId||old.guidanceHash!==input.expectedGuidanceHash)fail('GUIDANCE_CAS_CONFLICT','Missing or changed guidance; reload');
   if(view(projectId,old).state==='composed')fail('GUIDANCE_CONTINUITY_REQUIRED','Composed guidance cannot be changed');
   if(typeof input.summary!=='string'||!input.summary.trim()||input.summary.length>4000||!Array.isArray(input.rootScopes)||!Array.isArray(input.focusPaths))throw Error('Guidance needs summary, explicit rootScopes and focusPaths');
   const report=inventory(root,{rootScopes:input.rootScopes,focusPaths:input.focusPaths});
   if(realpathSync(root)!==old.root||report.inventoryHash!==old.inventory.inventoryHash||input.inventoryHash!==old.inventory.inventoryHash)fail('GUIDANCE_INVENTORY_CHANGED','Inventory changed; refresh guidance and review again');
   // Scope claims are agent-declared, not certified authorship. Hash each cited file.
   const refs=[...new Set(report.rootScopes.flatMap(s=>s.evidenceRefs))].sort();
   const evidenceHashes=refs.length?bindRevisionFiles(root,refs):{};
   const maxTotalReadBytes=input.maxTotalReadBytes??512000,maxFiles=input.maxFiles??4000;
   if(!Number.isInteger(maxTotalReadBytes)||maxTotalReadBytes<128||maxTotalReadBytes>2097152||!Number.isInteger(maxFiles)||maxFiles<1||maxFiles>20000)throw Error('Guided read budget outside supported limits');
   if(input.focusPaths.length>32||input.focusPaths.some(p=>typeof p!=='string'))throw Error('Invalid focusPaths');
   const {guidanceHash:_,...rest}=old;
   return write(projectId,{...rest,state:'planned',plan:{summary:input.summary,rootScopes:report.rootScopes,focusPaths:input.focusPaths,maxTotalReadBytes,maxFiles,evidenceHashes,classificationAuthority:'archmage_declared_not_verified'},updatedAt:new Date().toISOString()},old);
 }
 function resolvePlan(projectId,root,input){
   const old=load(projectId);
   if(!old||old.guidanceId!==input.guidanceId||old.guidanceHash!==input.guidanceHash||old.state!=='planned')fail('GUIDANCE_CAS_CONFLICT','Submit a current scope plan before composition');
   const previous=session(projectId);
   if(previous?.guidance?.guidanceId===old.guidanceId&&previous.guidance.guidanceHash===old.guidanceHash)return {resumed:true,session:previous};
   if((previous?.proposal?.proposalHash??null)!==old.baselineProposalHash||previous&&(previous.stage!=='composition'||previous.materialization||previous.proposal?.revisions?.length))fail('GUIDANCE_BASELINE_CHANGED','Foundation changed; preserve existing review and replan');
   if(realpathSync(root)!==old.root||inventory(root).inventoryHash!==old.inventory.inventoryHash)fail('GUIDANCE_INVENTORY_CHANGED','Inventory changed; refresh guidance');
   const refs=Object.keys(old.plan.evidenceHashes);
   if(refs.length&&proof(bindRevisionFiles(root,refs))!==proof(old.plan.evidenceHashes))fail('GUIDANCE_EVIDENCE_CHANGED','Scope evidence changed; refresh and resubmit');
   // Keep the initial proposal baseline for comparison; never silently discard accepted revisions.
   if(previous)archive.run(projectId,old.guidanceId,'baseline:'+old.baselineProposalHash,JSON.stringify({kind:'unmaterialized_baseline',session:previous}));
   return {opts:{rootScopes:old.plan.rootScopes,focusPaths:old.plan.focusPaths,maxFiles:old.plan.maxFiles,maxTotalReadBytes:old.plan.maxTotalReadBytes,forceRediscover:Boolean(previous),guidance:{guidanceId:old.guidanceId,guidanceHash:old.guidanceHash,inventoryHash:old.inventory.inventoryHash,summary:old.plan.summary,classificationAuthority:old.plan.classificationAuthority}}};
 }
 return {get:projectId=>view(projectId,load(projectId)),begin,submit,resolvePlan};
}
