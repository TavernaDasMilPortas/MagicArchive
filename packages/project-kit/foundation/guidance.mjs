// Guided pre-composition: project-scoped, durable and explicitly bound to a source inventory.
import {randomUUID} from 'node:crypto';
import {hash,id} from '../../domain/index.mjs';
import {discoverProject} from './discovery.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import {getFoundationStatus,canRecomposeMigratedFoundation} from './ritual.mjs';
import {guildPlanningSummary,validateGuildPlan,existingGuildCandidates} from './guild-plan.mjs';
import {realpathSync} from 'node:fs';
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
export const ARCHMAGE_PHASES=[
 'reconnaissance',
 'cartography',
 'partition_alternatives',
 'critique',
 'decision',
 'competency_plan',
 'routing_simulation',
 'refinement',
 'submit'
];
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
 function view(projectId,g,opts={}){
   if(!g)return {exists:false,state:'not_started'};
   const composed=session(projectId)?.guidance;
   const {investigationLedger,...visible}=g;
   const state=composed?.guidanceId===g.guidanceId&&composed?.guidanceHash===g.guidanceHash?'composed':g.state;
   const out={exists:true,...visible,...(investigationLedger?{investigation:{rounds:investigationLedger.rounds,sampleCount:investigationLedger.samples.length,totalBytes:investigationLedger.totalBytes,remainingSources:investigationLedger.remainingSources,limits:{maxRounds:8,maxBytes:16777216}}}:{}),state};
   if(opts?.compact===true||opts?.limit!=null||opts?.cursor!=null){
     const offset=Math.max(0,Math.trunc(Number(opts.cursor??0)||0));
     const limit=Math.min(100,Math.max(1,Math.trunc(Number(opts.limit??20)||20)));
     const maxBytes=Math.min(32768,Math.max(1024,Math.trunc(Number(opts.maxBytes??24000)||24000)));
     const inv=out.inventory??{};
     const allRoots=Array.isArray(inv.rootSummaries)?inv.rootSummaries:(Array.isArray(inv.rootScopes)?inv.rootScopes:[]);
     const pageItems=[];
     let usedBytes=512;
     for(let i=offset;i<allRoots.length&&pageItems.length<limit;i++){
       const b=Buffer.byteLength(JSON.stringify(allRoots[i]),'utf8');
       if(pageItems.length>0&&usedBytes+b>maxBytes)break;
       pageItems.push(allRoots[i]);usedBytes+=b;
     }
     const nextOffset=offset+pageItems.length;
     const hasMore=nextOffset<allRoots.length;
     return {
       exists:true,view:'compact_paginated',guidanceId:out.guidanceId,guidanceHash:out.guidanceHash,projectId:out.projectId,
       state:out.state,requireGuildPlan:out.requireGuildPlan,requireQualityRubric:out.requireQualityRubric,
       inventoryHash:inv.inventoryHash??null,
       subdomainLeadsCount:Array.isArray(inv.subdomainLeads)?inv.subdomainLeads.length:0,
       subdomainLeads:Array.isArray(inv.subdomainLeads)?inv.subdomainLeads.slice(offset,offset+limit):[],
       investigation:out.investigation??null,
       plan:out.plan?{summary:String(out.plan.summary??'').slice(0,400),rootScopesCount:out.plan.rootScopes?.length??0,focusPaths:out.plan.focusPaths??[],maxFiles:out.plan.maxFiles,maxTotalReadBytes:out.plan.maxTotalReadBytes}:null,
       guildPlanning:out.guildPlanning?{discoveryDigest:out.guildPlanning.discoveryDigest,systemCount:out.guildPlanning.systems?.length??0}:null,
       pagination:{offset,limit,totalCount:allRoots.length,returnedCount:pageItems.length,hasMore,nextCursor:hasMore?nextOffset:null,versionHash:out.guidanceHash},
       items:pageItems
     };
   }
   return out;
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
   exactKeys(input,['refresh','expectedGuidanceHash','requireGuildPlan','requireQualityRubric']);
   if(input.requireGuildPlan!==undefined&&typeof input.requireGuildPlan!=='boolean')throw Error('requireGuildPlan must be boolean');
   if(input.requireQualityRubric!==undefined&&typeof input.requireQualityRubric!=='boolean')throw Error('requireQualityRubric must be boolean');
   const old=load(projectId);
   if(old&&!input.refresh)return view(projectId,old);
   if(old&&input.expectedGuidanceHash!==old.guidanceHash)fail('GUIDANCE_CAS_CONFLICT','Refresh requires current guidance hash');
   const prior=session(projectId);
   const migrated=canRecomposeMigratedFoundation(prior);
   if(prior?.requiresV5Recomposition&&!migrated)fail('GUIDANCE_CONTINUITY_REQUIRED','Reopen a deferred decision locally or use continuity-aware regeneration for a materialized Foundation');
   if(migrated&&input.requireQualityRubric!==true)fail('V5_RECOMPOSITION_REQUIRED','Migrated proposal requires a fresh V5 quality profile');
   if(prior&&!migrated&&(prior.stage!=='composition'||prior.materialization||prior.proposal?.revisions?.length))fail('GUIDANCE_CONTINUITY_REQUIRED','Existing reviewed or materialized Foundation must use continuity-aware regeneration');
   const report=inventory(root);
   const next={schemaVersion:2,guidanceId:'guide-'+randomUUID(),projectId,state:'awaiting_scope_plan',archmagePhase:'reconnaissance',phaseHistory:[{phase:'reconnaissance',at:new Date().toISOString()}],phaseDeliverables:{},requireGuildPlan:input.requireGuildPlan===true||input.requireQualityRubric===true||old?.requireGuildPlan===true,requireQualityRubric:input.requireQualityRubric===true||old?.requireQualityRubric===true,root:realpathSync(root),inventory:report,baselineProposalHash:prior?.proposal?.proposalHash??null,...(migrated?{migrationRecomposition:true,baselineSessionHash:proof(prior)}:{}),createdAt:new Date().toISOString(),plan:null};
   return write(projectId,next,old);
 }
 function submit(projectId,root,input){
   exactKeys(input,['guidanceId','expectedGuidanceHash','inventoryHash','rootScopes','focusPaths','maxTotalReadBytes','maxFiles','summary','preserveInvestigation']);
   const old=load(projectId);
   if(!old||old.guidanceId!==input.guidanceId)fail('GUIDANCE_STALE_SESSION','Guidance session missing or superseded; call get_foundation_guidance to resume without losing prior evidence.');
   if(old.guidanceHash!==input.expectedGuidanceHash)fail('GUIDANCE_CAS_CONFLICT','Cannot update changed guidance (expected '+old.guidanceHash+'); reload get_foundation_guidance and retry without refreshing.');
   if(input.preserveInvestigation!==undefined&&typeof input.preserveInvestigation!=='boolean')throw Error('preserveInvestigation must be boolean');
   if(view(projectId,old).state==='composed')fail('GUIDANCE_CONTINUITY_REQUIRED','Composed guidance cannot be changed');
   if(typeof input.summary!=='string'||!input.summary.trim()||input.summary.length>4000||!Array.isArray(input.rootScopes)||!Array.isArray(input.focusPaths))throw Error('Guidance needs summary, explicit rootScopes and focusPaths');
   const report=inventory(root,{rootScopes:input.rootScopes,focusPaths:input.focusPaths});
   if(realpathSync(root)!==old.root||report.inventoryHash!==old.inventory.inventoryHash||input.inventoryHash!==old.inventory.inventoryHash)fail('GUIDANCE_INVENTORY_CHANGED','Inventory changed; refresh guidance and review again');
   // Scope claims are agent-declared, not certified authorship. Hash each cited file.
   const refs=[...new Set(report.rootScopes.flatMap(s=>s.evidenceRefs))].sort();
   const evidenceHashes=refs.length?bindRevisionFiles(root,refs):{};
   const maxTotalReadBytes=input.maxTotalReadBytes??512000,maxFiles=input.maxFiles??4000;
   if(!Number.isInteger(maxTotalReadBytes)||maxTotalReadBytes<128||maxTotalReadBytes>2097152||!Number.isInteger(maxFiles)||maxFiles<1||maxFiles>20000)throw Error('Guided read budget outside supported limits: maxFiles 1–20000; maxTotalReadBytes 128–2097152');
   if(input.focusPaths.length>32||input.focusPaths.some(p=>typeof p!=='string'))throw Error('Invalid focusPaths');
   const {guidanceHash:_,guildPlanning:_planning,guildPlan:_guildPlan,investigationLedger:_ledger,...rest}=old;
   // Reproject a verified cumulative ledger onto the new declared subdomains.
   // The old plan is archived by CAS; existing sample bytes and round budget
   // cannot be reset or silently trusted after a source change.
   let retained=null;
   if(input.preserveInvestigation===true&&_ledger){
     const replay=discoverProject(root,{rootScopes:report.rootScopes,focusPaths:input.focusPaths,maxFiles:20000,maxTotalReadBytes,useCache:false,replayLedger:_ledger.samples});
     if(replay.completeness.coverage.uniqueFilesRead!==_ledger.samples.length||replay.completeness.coverage.outsideInventoryReads!==0)fail('INVESTIGATION_REPROJECTION_MISMATCH','Prior observations no longer reconcile; review source changes');
     retained={..._ledger,remainingSources:null};
   }
   return write(projectId,{...rest,archmagePhase:'cartography',phaseHistory:[...(rest.phaseHistory??[]),{phase:'cartography',at:new Date().toISOString()}],state:'planned',...(retained?{investigationLedger:retained}:{}),plan:{summary:input.summary,rootScopes:report.rootScopes,focusPaths:input.focusPaths,maxTotalReadBytes,maxFiles,evidenceHashes,classificationAuthority:'archmage_declared_not_verified'},updatedAt:new Date().toISOString()},old);
 }
 function currentPlan(projectId,root,input,states){
   const old=load(projectId);
   if(!old||old.guidanceId!==input.guidanceId||old.guidanceHash!==input.expectedGuidanceHash||!states.includes(old.state)||view(projectId,old).state==='composed')fail('GUIDANCE_CAS_CONFLICT','Reload the current uncomposed guidance');
   if(realpathSync(root)!==old.root||inventory(root).inventoryHash!==old.inventory.inventoryHash)fail('GUIDANCE_INVENTORY_CHANGED','Inventory changed; refresh and review guidance');
   const refs=Object.keys(old.plan.evidenceHashes);
   if(refs.length&&proof(bindRevisionFiles(root,refs))!==proof(old.plan.evidenceHashes))fail('GUIDANCE_EVIDENCE_CHANGED','Scope evidence changed; resubmit');
   return old;
 }
 function investigationOpts(old){
   const p=old.plan;
   return {rootScopes:p.rootScopes,focusPaths:p.focusPaths,maxFiles:old.investigationLedger?20000:p.maxFiles,maxTotalReadBytes:p.maxTotalReadBytes,useCache:false,...(old.investigationLedger?{replayLedger:old.investigationLedger.samples}:{})};
 }
 function advanceInvestigation(projectId,root,input){
   exactKeys(input,['guidanceId','expectedGuidanceHash']);
   const old=currentPlan(projectId,root,input,['planned','guild_planning','guild_planned']);
   const ledger=old.investigationLedger??{rounds:[],samples:[],totalBytes:0,remainingSources:null};
   if(ledger.rounds.length>=8||ledger.totalBytes>=16777216||ledger.remainingSources===0)fail('INVESTIGATION_LIMIT_REACHED','Review the accumulated investigation; no further round is available');
   const report=discoverProject(root,{rootScopes:old.plan.rootScopes,focusPaths:old.plan.focusPaths,maxFiles:old.plan.maxFiles,maxTotalReadBytes:Math.min(old.plan.maxTotalReadBytes,16777216-ledger.totalBytes),captureLedger:{previousPaths:ledger.samples.map(s=>s.path)},useCache:false});
   if(!report.samples.length&&report.eligibleUnobservedSources>0)fail('INVESTIGATION_NO_PROGRESS','No eligible source could be sampled; inspect read errors');
   const next={rounds:[...ledger.rounds,{number:ledger.rounds.length+1,bytesRead:report.bytesRead,filesRead:report.samples.length,readErrors:report.readErrors}],samples:[...ledger.samples,...report.samples],totalBytes:ledger.totalBytes+report.bytesRead,remainingSources:report.eligibleUnobservedSources};
   if(next.samples.length>20000)fail('INVESTIGATION_LIMIT_REACHED','Maximum accumulated source paths reached');
   const {guidanceHash:_,guildPlanning:_planning,guildPlan:_guild,...rest}=old;
   return write(projectId,{...rest,requireGuildPlan:true,state:'planned',investigationLedger:next,updatedAt:new Date().toISOString()},old);
 }
 function prepareGuild(projectId,root,input){
   exactKeys(input,['guidanceId','expectedGuidanceHash']);
   const old=currentPlan(projectId,root,input,['planned','guild_planning','guild_planned']);
   const report=discoverProject(root,investigationOpts(old));
   const {guidanceHash:_,guildPlan:_oldPlan,...rest}=old;
   return write(projectId,{...rest,requireGuildPlan:true,state:'guild_planning',guildPlanning:{...guildPlanningSummary(report),existingCandidates:existingGuildCandidates(root,guildPlanningSummary(report))},updatedAt:new Date().toISOString()},old);
 }
 function submitGuild(projectId,root,input){
   exactKeys(input,['guidanceId','expectedGuidanceHash','discoveryDigest','groups','validateOnly']);
   if(input.validateOnly!==undefined&&typeof input.validateOnly!=='boolean')throw Error('validateOnly must be boolean');
   const old=currentPlan(projectId,root,input,['guild_planning','guild_planned']);
   if(input.discoveryDigest!==old.guildPlanning.discoveryDigest)fail('GUILD_DISCOVERY_CONFLICT','Reload the guild planning summary');
   const guildPlan=validateGuildPlan(root,old.guildPlanning,input.groups);
   if(input.validateOnly===true)return {valid:true,persisted:false,guidanceId:old.guidanceId,guidanceHash:old.guidanceHash,discoveryDigest:old.guildPlanning.discoveryDigest,groupCount:guildPlan.groups.length,assignedSystems:guildPlan.groups.flatMap(g=>g.systemIds),authority:'validation_only_no_approval'};
   const {guidanceHash:_,...rest}=old;
   return write(projectId,{...rest,state:'guild_planned',guildPlan,updatedAt:new Date().toISOString()},old);
 }
 function resolvePlan(projectId,root,input){
   const old=load(projectId);
   if(!old||old.guidanceId!==input.guidanceId||old.guidanceHash!==input.guidanceHash||!['planned','guild_planned'].includes(old.state))fail('GUIDANCE_CAS_CONFLICT','Submit a current scope and required guild plan before composition');
   if(old.requireGuildPlan&&old.state!=='guild_planned')fail('GUILD_PLAN_REQUIRED','Prepare and submit the guild plan before composition');
   const previous=session(projectId);
   if(previous?.guidance?.guidanceId===old.guidanceId&&previous.guidance.guidanceHash===old.guidanceHash)return {resumed:true,session:previous};
   const migrated=old.migrationRecomposition===true;
   if(migrated&&(!old.requireQualityRubric||!canRecomposeMigratedFoundation(previous)||proof(previous)!==old.baselineSessionHash))fail('GUIDANCE_BASELINE_CHANGED','Migrated Foundation or its decision changed; refresh before composing');
   if((previous?.proposal?.proposalHash??null)!==old.baselineProposalHash||previous&&!migrated&&(previous.stage!=='composition'||previous.materialization||previous.proposal?.revisions?.length))fail('GUIDANCE_BASELINE_CHANGED','Foundation changed; preserve existing review and replan');
   if(realpathSync(root)!==old.root||inventory(root).inventoryHash!==old.inventory.inventoryHash)fail('GUIDANCE_INVENTORY_CHANGED','Inventory changed; refresh guidance');
   const refs=Object.keys(old.plan.evidenceHashes);
   if(refs.length&&proof(bindRevisionFiles(root,refs))!==proof(old.plan.evidenceHashes))fail('GUIDANCE_EVIDENCE_CHANGED','Scope evidence changed; refresh and resubmit');
   // Keep the initial proposal baseline for comparison; never silently discard accepted revisions.
   if(previous&&!migrated)archive.run(projectId,old.guidanceId,'baseline:'+old.baselineProposalHash,JSON.stringify({kind:'unmaterialized_baseline',session:previous}));
   return {opts:{...(old.guildPlan?{guildPlan:old.guildPlan}:{}),...investigationOpts(old),forceRediscover:Boolean(previous),...(migrated?{migrationRecomposition:{baselineSessionHash:old.baselineSessionHash}}:{}),guidance:{guidanceId:old.guidanceId,guidanceHash:old.guidanceHash,inventoryHash:old.inventory.inventoryHash,summary:old.plan.summary,classificationAuthority:old.plan.classificationAuthority,...(old.requireQualityRubric?{qualityProfile:'v5_operational_entities_v1'}:{})}}};
 }
 function advancePhase(projectId,root,input){
   exactKeys(input,['guidanceId','expectedGuidanceHash','phase','deliverable']);
   if(!ARCHMAGE_PHASES.includes(input.phase))fail('INVALID_ARCHMAGE_PHASE','Unsupported Archmage phase: '+input.phase);
   const old=load(projectId);
   if(!old||old.guidanceId!==input.guidanceId)fail('GUIDANCE_STALE_SESSION','Guidance session missing or superseded; call get_foundation_guidance to resume.');
   if(old.guidanceHash!==input.expectedGuidanceHash)fail('GUIDANCE_CAS_CONFLICT','Guidance changed; reload current guidanceHash to continue.');
   if(view(projectId,old).state==='composed')fail('GUIDANCE_CONTINUITY_REQUIRED','Composed guidance cannot be mutated; use selective revision or regeneration.');
   const serialized=JSON.stringify(input.deliverable??{});
   if(Buffer.byteLength(serialized,'utf8')>128*1024)fail('PHASE_DELIVERABLE_TOO_LARGE','Phase deliverable must remain compact (<=128 KiB)');
   const {guidanceHash:_,...rest}=old;
   const nextDeliverables={...(old.phaseDeliverables??{}),[input.phase]:{summaryHash:proof(input.deliverable??{}),payload:input.deliverable??{},at:new Date().toISOString()}};
   const nextHistory=[...(old.phaseHistory??[]),{phase:input.phase,at:new Date().toISOString()}].slice(-40);
   return write(projectId,{...rest,archmagePhase:input.phase,phaseHistory:nextHistory,phaseDeliverables:nextDeliverables,updatedAt:new Date().toISOString()},old);
 }
 return {get:(projectId,opts)=>view(projectId,load(projectId),opts),begin,submit,advanceInvestigation,prepareGuild,submitGuild,advancePhase,resolvePlan};
}
