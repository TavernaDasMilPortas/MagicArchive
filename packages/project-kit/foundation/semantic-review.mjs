import {validateSchema, semanticReviewSchema} from './revision-schema.mjs';
import { existsSync,readFileSync,lstatSync } from 'node:fs';
import {createHash} from 'node:crypto';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import {isSensitiveRelPath} from './discovery.mjs';
function reviewTargets(proposal){
 const targets=new Map((proposal?.proposedSpecialists??[]).map(s=>[s.id,{...s,entityKind:'specialist'}]));
 if(proposal?.semanticReviewPolicy!=='guided_entities_v1')return targets;
 const add=(key,kind,paths,evidenceIds=[])=>targets.set(key,{id:key,entityKind:kind,paths,evidenceIds});
 for(const sk of proposal.proposedSkills??[])add('skill:'+sk.id,'skill',sk.allowedScope?.paths??[],sk.evidenceIds);
 for(const d of proposal.systemDossiers??[])add('dossier:'+d.systemId,'dossier',d.paths??[],d.evidenceIds);
 for(const d of proposal.proposedDecrees??[])add('decree:'+d.id,'decree',d.id==='decree-verify-before-close'&&d.trigger==='always_on'?['.']:d.paths?.length?d.paths:['.'],d.evidenceIds);
 for(const c of proposal.proposedContracts??[])if(c.status!=='rejected')add('contract:'+c.id,'unity_contract',c.path?[c.path]:['.'],c.evidenceIds);
 for(const c of proposal.proposedBoundaryContracts??[])add('boundary:'+c.id,'boundary_contract',[c.producer.path,c.consumer.path,...c.evidenceRefs,...(c.verification.kind==='json_fixture_shape'?[c.verification.producerFixture,c.verification.consumerFixture]:[])]);
 for(const v of proposal.selectedGuardians??[])add('verifier:'+v.checkerId,'verifier',['.']);
 return targets;
}

export const FINGERPRINT_VERSION = 2;

const STRUCTURAL_SCOPED_KEYS = new Set([
  'systems', 'symbols', 'dependencies', 'evidences', 'contracts', 'boundaryContracts',
  'specialists', 'skills', 'dossiers', 'decrees', 'verifiers', 'designDecisions',
  'omittedSystems', 'competencyPlan', 'ownershipScopes', 'skillScopeHistory',
  'systemHistory', 'omissionHistory', 'universalCore', 'reusedDefinitions',
  // Non-policy structural metadata / recovery tracking keys:
  'schemaVersion', 'generatedAt', 'reviewedCommit', 'colmeiaPreserved', 'libraryProfile',
  'investigationState', 'systemInvestigationStates', 'guildPlan', 'completeness',
  'risks', 'gaps', 'specialistHistory', 'reconciliation', 'staleKnowledgeRefreshProposals',
  'legacyMigrations'
]);

const LEGACY_V1_SCOPED_KEYS = new Set([
  'systems', 'symbols', 'dependencies', 'evidences', 'contracts', 'boundaryContracts',
  'specialists', 'skills', 'dossiers', 'decrees', 'verifiers', 'designDecisions',
  'omittedSystems', 'competencyPlan', 'ownershipScopes', 'skillScopeHistory',
  'systemHistory', 'omissionHistory', 'universalCore', 'reusedDefinitions'
]);

const ADDITIVE_ENRICHMENT_KEYS = new Set([
  'grimoireLayers', 'skillBindings', 'intellectualProfile', 'architecturalContext',
  'extensionStrategy', 'knownPitfalls', 'lifecycleState', 'routingEligible',
  'supersededBy', 'supersededByAll', 'supersessionRelation', 'reuseCandidates',
  'operationalBinding', 'schemaVersion', 'generatedAt', 'knowledgeToConsult'
]);

function stripAdditiveEnrichment(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripAdditiveEnrichment);
  const isDossierLike = Boolean(obj.systemId && obj.dossierPath);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (ADDITIVE_ENRICHMENT_KEYS.has(k)) continue;
    if (k === 'boundaryContracts' && (isDossierLike || (Array.isArray(v) && v.length === 0))) continue;
    if (k === 'dependencies' && v && typeof v === 'object' && !Array.isArray(v)) {
      const depOut = { ...v };
      if (Array.isArray(depOut.typedIncoming) && depOut.typedIncoming.length === 0) delete depOut.typedIncoming;
      if (Array.isArray(depOut.typedOutgoing) && depOut.typedOutgoing.length === 0) delete depOut.typedOutgoing;
      if (Array.isArray(depOut.unconfirmed) && depOut.unconfirmed.length === 0) delete depOut.unconfirmed;
      if (depOut.investigationState === 'not_analyzed') delete depOut.investigationState;
      out[k] = depOut;
      continue;
    }
    out[k] = v;
  }
  return out;
}

 // Canonical content binding, not an assertion of intellectual correctness.
 const canonical=value=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 const digest=value=>createHash('sha256').update(canonical(value)).digest('hex');
 const overlap=(path,scope)=>typeof path==='string'&&typeof scope==='string'&&(scope==='.'||path===scope||path.startsWith(scope.replace(/\/$/,'')+'/'));

 export function legacyV1ReviewFingerprints(proposal){
   const targets=reviewTargets(proposal),m=proposal.knowledgeModel;
   const out=new Map();
   if(!m){for(const id of targets.keys())out.set(id,digest({id,proposal:{...proposal,semanticReviewRecords:undefined,proposalHash:undefined,revisions:undefined,proposalVersion:undefined}}));return out;}
   const systems=m.systems??[], relations=m.dependencies??[], dossiers=proposal.systemDossiers??[], specialists=proposal.proposedSpecialists??[],skills=proposal.proposedSkills??[], contracts=proposal.proposedContracts??[], boundaries=proposal.proposedBoundaryContracts??[], decrees=proposal.proposedDecrees??[], verifiers=proposal.selectedGuardians??[];
   const global=Object.fromEntries(Object.entries(m).filter(([k])=>!LEGACY_V1_SCOPED_KEYS.has(k)));
   const decisions=m.designDecisions??[];
   const allPolicy={global,policy:proposal.semanticReviewPolicy,globalDecisions:decisions.filter(d=>!d.systemId)};
   const entityMap=new Map([...specialists.map(x=>[x.id,x]),...skills.map(x=>['skill:'+x.id,x]),...dossiers.map(x=>['dossier:'+x.systemId,x]),...contracts.map(x=>['contract:'+x.id,x]),...boundaries.map(x=>['boundary:'+x.id,x]),...decrees.map(x=>['decree:'+x.id,x]),...verifiers.map(x=>['verifier:'+x.checkerId,x])]);
   for(const [id,target] of targets){
     const entity=entityMap.get(id);
     if(!entity||['decree','verifier'].includes(target.entityKind)){out.set(id,digest({id,policy:proposal.semanticReviewPolicy,model:m,entity}));continue;}
     const spec=target.entityKind==='specialist'?entity:target.entityKind==='skill'?specialists.find(s=>s.id===entity.id):null;
     const ids=new Set([...(spec?.systems??[]),...(entity.allowedScope?.systems??[]),entity.systemId,entity.producer?.systemId,entity.consumer?.systemId].filter(Boolean));
     if(!ids.size)for(const s of systems)if((target.paths??[]).some(p=>overlap(s.rootPath,p)||overlap(p,s.rootPath)))ids.add(s.id);
     const queue=[...ids];for(let i=0;i<queue.length;i++)for(const r of relations)if(r.from===queue[i]&&!ids.has(r.to)){ids.add(r.to);queue.push(r.to);}
     const relevantSystems=systems.filter(s=>ids.has(s.id));
     const paths=[...(target.paths??[]),...relevantSystems.map(s=>s.rootPath)];
     const scoped=e=>(e.path&&paths.some(p=>overlap(e.path,p)))||(target.evidenceIds??[]).includes(e.id);
     const relatedContracts=contracts.filter(c=>ids.has(c.systemId)||scoped(c));
     const relatedBoundaries=boundaries.filter(c=>ids.has(c.producer?.systemId)||ids.has(c.consumer?.systemId));
     const policyRefs=new Set(spec?.relatedDecrees??[]);
     const checkerRefs=new Set([...(spec?.mandatoryCheckers??[]),...(entity.requiredVerifications??[]),...(skills.find(s=>s.id===spec?.id)?.requiredVerifications??[])]);
     out.set(id,digest({id,allPolicy,entity,spec,skill:spec?skills.find(s=>s.id===spec.id):null,systems:relevantSystems,
       relations:relations.filter(r=>ids.has(r.from)||ids.has(r.to)),
       dossiers:dossiers.filter(d=>ids.has(d.systemId)),contracts:relatedContracts,boundaries:relatedBoundaries,
       symbols:(m.symbols??[]).filter(scoped),evidence:(m.evidences??[]).filter(scoped),
       decisions:decisions.filter(d=>ids.has(d.systemId)),decrees:decrees.filter(d=>policyRefs.has(d.id)||(d.paths??[]).some(p=>paths.some(q=>overlap(q,p)||overlap(p,q)))),
       verifiers:verifiers.filter(v=>checkerRefs.has(v.checkerId))}));
   }
   return out;
 }

 export function reviewFingerprints(proposal){
   const targets=reviewTargets(proposal),m=proposal.knowledgeModel;
   const out=new Map();
   // Unknown/legacy representations are conservatively bound to the whole model.
   if(!m){for(const id of targets.keys())out.set(id,digest({fingerprintVersion:FINGERPRINT_VERSION,id,proposal:{...proposal,semanticReviewRecords:undefined,invalidatedSemanticReviewHistory:undefined,proposalHash:undefined,revisions:undefined,proposalVersion:undefined}}));return out;}
   const systems=m.systems??[], relations=m.dependencies??[], dossiers=proposal.systemDossiers??[], specialists=proposal.proposedSpecialists??[],skills=proposal.proposedSkills??[], contracts=proposal.proposedContracts??[], boundaries=proposal.proposedBoundaryContracts??[], decrees=proposal.proposedDecrees??[], verifiers=proposal.selectedGuardians??[];
   // Include all unrecognized/global model fields, so a future schema change cannot silently retain reviews.
   const global=Object.fromEntries(Object.entries(m).filter(([k])=>!STRUCTURAL_SCOPED_KEYS.has(k)));
   const decisions=m.designDecisions??[];
   const allPolicy={global,policy:proposal.semanticReviewPolicy,globalDecisions:decisions.filter(d=>!d.systemId)};
   const entityMap=new Map([...specialists.map(x=>[x.id,x]),...skills.map(x=>['skill:'+x.id,x]),...dossiers.map(x=>['dossier:'+x.systemId,x]),...contracts.map(x=>['contract:'+x.id,x]),...boundaries.map(x=>['boundary:'+x.id,x]),...decrees.map(x=>['decree:'+x.id,x]),...verifiers.map(x=>['verifier:'+x.checkerId,x])]);
   for(const [id,target] of targets){
     const entity=entityMap.get(id);
     // Unknown target fails closed to full model; decree & verifier hash their own policy, global policy, contracts, and scoped systems rather than unrelated specialist enrichments.
     if(!entity){out.set(id,digest({fingerprintVersion:FINGERPRINT_VERSION,id,policy:proposal.semanticReviewPolicy,model:m,entity:null}));continue;}
     if(target.entityKind==='decree'){
       const decreePaths=entity.paths?.length?entity.paths:['.'];
       const scopedContracts=decreePaths.includes('.')?contracts:contracts.filter(c=>decreePaths.some(p=>overlap(c.path,p)));
       out.set(id,digest({fingerprintVersion:FINGERPRINT_VERSION,id,allPolicy,entity:stripAdditiveEnrichment(entity),contracts:scopedContracts,boundaries}));
       continue;
     }
     if(target.entityKind==='verifier'){
       out.set(id,digest({fingerprintVersion:FINGERPRINT_VERSION,id,allPolicy,entity:stripAdditiveEnrichment(entity),decrees:decrees.map(stripAdditiveEnrichment),contracts,boundaries}));
       continue;
     }
     const spec=target.entityKind==='specialist'?entity:target.entityKind==='skill'?specialists.find(s=>s.id===entity.id):null;
     const ids=new Set([...(spec?.systems??[]),...(entity.allowedScope?.systems??[]),entity.systemId,entity.producer?.systemId,entity.consumer?.systemId].filter(Boolean));
     if(!ids.size)for(const s of systems)if((target.paths??[]).some(p=>overlap(s.rootPath,p)||overlap(p,s.rootPath)))ids.add(s.id);
     // Follow observed outgoing dependencies (including ambiguous ones conservatively).
     const queue=[...ids];for(let i=0;i<queue.length;i++)for(const r of relations)if(r.from===queue[i]&&!ids.has(r.to)){ids.add(r.to);queue.push(r.to);}
     const relevantSystems=systems.filter(s=>ids.has(s.id));
     const paths=[...(target.paths??[]),...relevantSystems.map(s=>s.rootPath)];
     const scoped=e=>(e.path&&paths.some(p=>overlap(e.path,p)))||(target.evidenceIds??[]).includes(e.id);
     const relatedContracts=contracts.filter(c=>ids.has(c.systemId)||scoped(c));
     const relatedBoundaries=boundaries.filter(c=>ids.has(c.producer?.systemId)||ids.has(c.consumer?.systemId));
     const policyRefs=new Set(spec?.relatedDecrees??[]);
     const checkerRefs=new Set([...(spec?.mandatoryCheckers??[]),...(entity.requiredVerifications??[]),...(skills.find(s=>s.id===spec?.id)?.requiredVerifications??[])]);
     const linkedSkill=spec?skills.find(s=>s.id===spec.id):null;
     out.set(id,digest({
       fingerprintVersion:FINGERPRINT_VERSION,
       id,
       allPolicy,
       entity:stripAdditiveEnrichment(entity),
       spec:stripAdditiveEnrichment(spec),
       skill:stripAdditiveEnrichment(linkedSkill),
       systems:relevantSystems,
       relations:relations.filter(r=>ids.has(r.from)||ids.has(r.to)),
       dossiers:dossiers.filter(d=>ids.has(d.systemId)).map(stripAdditiveEnrichment),
       contracts:relatedContracts,
       boundaries:relatedBoundaries,
       symbols:(m.symbols??[]).filter(scoped),
       evidence:(m.evidences??[]).filter(scoped),
       decisions:decisions.filter(d=>ids.has(d.systemId)),
       decrees:decrees.filter(d=>policyRefs.has(d.id)||(d.paths??[]).some(p=>paths.some(q=>overlap(q,p)||overlap(p,q)))).map(stripAdditiveEnrichment),
       verifiers:verifiers.filter(v=>checkerRefs.has(v.checkerId)).map(stripAdditiveEnrichment)
     }));
   }
   return out;
 }

 export function retainSemanticReviews(previous,next){
   const before=reviewFingerprints(previous),after=reviewFingerprints(next);
   const retained=[],invalidated=[],removed=[],migrated=[],invalidatedRecords=[];
   let legacyBefore=null;
   for(const record of previous.semanticReviewRecords??[]){
     if(!after.has(record.entityId)){
       removed.push(record.entityId);
       continue;
     }
     const oldFp=before.get(record.entityId);
     const nextFp=after.get(record.entityId);
     if(oldFp&&oldFp===nextFp&&(!record.targetFingerprint||record.targetFingerprint===oldFp)){
       retained.push(record);
       continue;
     }
     // Attempt traceable versioned fingerprint migration when semantic equivalence is proven
     if(oldFp&&oldFp===nextFp&&record.targetFingerprint){
       legacyBefore??=legacyV1ReviewFingerprints(previous);
       const oldLegacyFp=legacyBefore.get(record.entityId);
       if(oldLegacyFp&&record.targetFingerprint===oldLegacyFp){
         const migratedRecord={
           ...record,
           targetFingerprint:nextFp,
           fingerprintVersion:FINGERPRINT_VERSION,
           migratedFromFingerprint:record.targetFingerprint,
           migratedFromVersion:1,
           migrationReason:'versioned_fingerprint_semantic_equivalence'
         };
         retained.push(migratedRecord);
         migrated.push({
           entityId:record.entityId,
           fromVersion:1,
           toVersion:FINGERPRINT_VERSION,
           fromFingerprint:record.targetFingerprint,
           toFingerprint:nextFp,
           reason:'versioned_fingerprint_semantic_equivalence'
         });
         continue;
       }
     }
     invalidated.push(record.entityId);
     invalidatedRecords.push({
       ...record,
       invalidatedAt:new Date().toISOString(),
       previousFingerprint:oldFp??null,
       nextFingerprint:nextFp??null,
       invalidationReason:oldFp!==nextFp?'semantic_scope_or_policy_changed':'unverified_prior_fingerprint'
     });
   }
   return {retained,invalidated,removed,migrated,invalidatedRecords};
 }

export function validateSemanticReviews(root,proposal,discovery,records=[]){
 const specs=reviewTargets(proposal),fingerprints=reviewFingerprints(proposal);
 const evidence=new Map((discovery?.evidenceIndex?.evidences??[]).map(e=>[e.id,e]));
 const out=[];const seen=new Set();
 for(const record of records){
   const errors=validateSchema(record,semanticReviewSchema);
   if(errors.length) throw Error('Invalid semantic review: '+errors.map(e=>e.path+': '+e.code).join('; '));
   const spec=specs.get(record?.entityId);
   if(!spec||seen.has(record.entityId))throw Error('Unknown or duplicate reviewed entity');
   seen.add(record.entityId);
   const status=record.status;
   const summary=String(record.summary??'').trim();
   const scenarios=Array.isArray(record.scenarios)?record.scenarios.map(String).filter(x=>x.trim()):[];
   const gaps=Array.isArray(record.gaps)?record.gaps.map(String).filter(x=>x.trim()):[];
   const refs=Array.isArray(record.evidenceRefs)?[...new Set(record.evidenceRefs.map(String).filter(Boolean))]:[];
   // A truly empty eligible inventory cannot supply a source file for project-wide preventive policy.
   // This narrow exception is only a limited review, never proof of existing implementation.
   const emptyPolicyGap=discovery?.isEmptyProject===true&&discovery?.completeness?.eligibleFiles===0&&!discovery?.completeness?.truncated&&status==='limited'&&(spec.id==='decree:decree-verify-before-close'||spec.entityKind==='verifier');
   if(!['reviewed','limited'].includes(status)||!summary||!scenarios.length||(!refs.length&&(status==='reviewed'||proposal.semanticReviewPolicy==='guided_entities_v1'&&!emptyPolicyGap))||(status==='limited'&&!gaps.length))throw Error('Review needs status reviewed|limited, summary, scenarios, and evidenceRefs (reviewed) or gaps (limited): '+record.entityId);
   const evidenceHashes={};
   for(const ref of refs){
     const ev=evidence.get(ref);
     const rel=ev?.path??ref;
     if(isSensitiveRelPath(rel))throw Error('Sensitive review evidence denied: '+rel);
     let exists=false;
     try{exists=existsSync(resolveSafeProjectPath(root,rel).fullPath);}catch{}
     if(!exists)throw Error('Unresolved review evidence: '+ref);
     const full=resolveSafeProjectPath(root,rel).fullPath;const stat=lstatSync(full);
     if(!stat.isFile()||stat.nlink!==1||stat.size>2*1024*1024)throw Error('Review evidence must be a bounded regular file: '+ref);
     evidenceHashes[rel]=createHash('sha256').update(readFileSync(full)).digest('hex');
     if(!(spec.paths??[]).some(p=>rel===p||rel.startsWith(p.replace(/\/$/,'')+'/')||p==='.')&&!(spec.evidenceIds??[]).includes(ref))throw Error('Evidence outside reviewed entity scope: '+record.entityId+' / '+ref);
   }
   out.push({entityId:record.entityId,status,summary,scenarios,gaps,evidenceRefs:refs,evidenceHashes,targetFingerprint:fingerprints.get(record.entityId),fingerprintVersion:FINGERPRINT_VERSION});
 }
 return out;
}
export function semanticReviewCoverage(proposal){
 const targets=reviewTargets(proposal);
 const required=[...targets.keys()];
 const records=proposal?.semanticReviewRecords??[];
 const reviewed=new Set(records.map(r=>r.entityId));
 const missing=required.filter(id=>!reviewed.has(id));
 return {complete:missing.length===0,requiredCount:required.length,reviewedCount:required.length-missing.length,pendingCount:missing.length,pendingIds:missing,missing,requiredEntities:[...targets.values()].map(t=>({entityId:t.id,entityKind:t.entityKind,paths:t.paths??[]})),limited:records.filter(r=>r.status==='limited').map(r=>r.entityId),dimensions:{structural:'deterministic_gate_separate',semantic:{reviewed:required.length-missing.length,pending:missing.length,limited:records.filter(r=>r.status==='limited').length,authority:'archmage_review_records_not_independent_certification'},behavioral:{status:'not_inferred_from_review',note:'Runtime proof requires separately verified execution receipts; a semantic record alone is not proof.'}}};
}

export function staleSemanticReviews(root,proposal){
 const stale=[],fingerprints=reviewFingerprints(proposal);
 let legacyFingerprints=null;
 for(const record of proposal.semanticReviewRecords??[]){
   if(record.targetFingerprint&&record.targetFingerprint!==fingerprints.get(record.entityId)){
     if(record.fingerprintVersion){stale.push(record.entityId);continue;}
     legacyFingerprints??=legacyV1ReviewFingerprints(proposal);
     if(record.targetFingerprint!==legacyFingerprints.get(record.entityId)){stale.push(record.entityId);continue;}
   }
   if(record.status==='reviewed'&&!Object.keys(record.evidenceHashes??{}).length){stale.push(record.entityId);continue;}
   for(const [path,expected]of Object.entries(record.evidenceHashes??{})){
     try{const full=resolveSafeProjectPath(root,path,{allowMissingLeaf:false}).fullPath;const st=lstatSync(full);if(!st.isFile()||st.nlink!==1||st.size>2*1024*1024||createHash('sha256').update(readFileSync(full)).digest('hex')!==expected){stale.push(record.entityId);break;}}
     catch{stale.push(record.entityId);break;}
   }
 }
 return [...new Set(stale)];
}

/**
 * Expands grouped SerializeField review entries into individual contract/field review records
 * preserving shared rationale, evidenceRefs and linkage to the parent group (P35).
 */
export function expandSerializedContractGroups(groupedReviews = [], discoveredContracts = []) {
  const expanded = [];
  const seenEntityIds = new Set();

  for (const group of groupedReviews) {
    if (!group || typeof group !== 'object') continue;
    const fields = Array.isArray(group.fields) && group.fields.length
      ? group.fields
      : discoveredContracts
          .filter(c => (!group.systemId || c.systemId === group.systemId) && (!group.component || c.component === group.component))
          .map(c => c.id || `${c.component}.${c.property}`);

    for (const fieldRef of fields) {
      const entityId = String(fieldRef).startsWith('contract:') ? String(fieldRef) : `contract:${fieldRef}`;
      if (seenEntityIds.has(entityId)) continue;
      seenEntityIds.add(entityId);
      expanded.push({
        entityId,
        parentGroupId: group.groupId ?? null,
        status: group.status ?? 'reviewed',
        summary: group.summary ? `${group.summary} [campo: ${fieldRef}]` : `Campo serializado revisado em grupo (${fieldRef})`,
        scenarios: Array.isArray(group.scenarios) && group.scenarios.length
          ? group.scenarios
          : [`Verificar vínculo e serialização de ${fieldRef} em cena/prefab ou inicialização runtime.`],
        gaps: Array.isArray(group.gaps) ? [...group.gaps] : [],
        evidenceRefs: Array.isArray(group.evidenceRefs) ? [...group.evidenceRefs] : [],
        groupedExpansion: true
      });
    }
  }

  return expanded;
}

/**
 * Builds an explicit EntityFingerprint dependency graph and calculates direct vs transitive
 * review impact without spuriously invalidating unrelated entities (P22).
 */
export function computeEntityFingerprintGraph(proposal) {
  const fps = reviewFingerprints(proposal);
  const relations = proposal?.knowledgeModel?.dependencies ?? [];
  const specialists = proposal?.proposedSpecialists ?? [];
  const edges = [];

  for (const sp of specialists) {
    const ownedSystems = new Set(sp.systems ?? []);
    for (const r of relations) {
      if (ownedSystems.has(r.from)) {
        const consumerSpec = specialists.find(other => (other.systems ?? []).includes(r.to));
        if (consumerSpec && consumerSpec.id !== sp.id) {
          edges.push({ from: sp.id, to: consumerSpec.id, reason: `system_dependency:${r.from}->${r.to}` });
        }
        edges.push({ from: sp.id, to: `dossier:${r.from}`, reason: 'owns_system_dossier' });
        edges.push({ from: sp.id, to: `skill:${sp.id}`, reason: 'primary_skill' });
      }
    }
  }

  const nodes = [];
  for (const [entityId, fp] of fps.entries()) {
    nodes.push({
      entityId,
      fingerprint: fp,
      dependencies: [...new Set(edges.filter(e => e.from === entityId).map(e => e.to))]
    });
  }
  return { schemaVersion: 1, nodes, edges };
}

export function computeTransitiveReviewImpact(previous, next, directlyChangedEntityIds = []) {
  const impact = retainSemanticReviews(previous, next);
  const graph = computeEntityFingerprintGraph(next);
  const transitiveSet = new Set(impact.invalidated);
  const reverseAdj = new Map();
  for (const e of graph.edges) {
    const list = reverseAdj.get(e.to) ?? [];
    list.push(e.from);
    reverseAdj.set(e.to, list);
  }
  const queue = [...new Set([...directlyChangedEntityIds, ...impact.invalidated])];
  for (let i = 0; i < queue.length; i++) {
    for (const dep of reverseAdj.get(queue[i]) ?? []) {
      if (!transitiveSet.has(dep)) {
        transitiveSet.add(dep);
        queue.push(dep);
      }
    }
  }
  return {
    ...impact,
    directInvalidated: impact.invalidated,
    transitiveInvalidated: [...transitiveSet],
    graph
  };
}

/**
 * M7: Investigates and reuses historical semantic reviews across proposals/pilots ONLY when
 * both the V2 intellectual fingerprint AND every bound disk evidence SHA-256 match identically.
 * Never restores blindly and never ignores intellectually relevant fingerprint changes.
 */
export function reuseProvenHistoricalReviews(root, targetProposal, historicalSources = []) {
  const targetMap = reviewTargets(targetProposal);
  const targetFps = reviewFingerprints(targetProposal);
  const existingIds = new Set((targetProposal?.semanticReviewRecords ?? []).map(r => r.entityId));
  const reused = [];
  const rejected = [];

  for (const src of historicalSources ?? []) {
    const histProposal = src?.proposal ?? src;
    if (!histProposal || !Array.isArray(histProposal.semanticReviewRecords) || !histProposal.semanticReviewRecords.length) continue;
    const histFps = reviewFingerprints(histProposal);
    const sourceSessionId = src?.sessionId ?? histProposal.sessionId ?? null;
    const sourceProjectId = src?.projectId ?? null;
    const sourceProposalHash = histProposal.proposalHash ?? null;

    for (const record of histProposal.semanticReviewRecords) {
      const entityId = record?.entityId;
      if (!entityId || existingIds.has(entityId)) continue;
      if (!targetFps.has(entityId) || !targetMap.has(entityId)) {
        rejected.push({ entityId, sourceSessionId, reason: 'entity_not_in_target' });
        continue;
      }
      const schemaCandidate = {
        entityId: record.entityId,
        status: record.status,
        summary: record.summary,
        scenarios: record.scenarios,
        gaps: record.gaps ?? [],
        evidenceRefs: record.evidenceRefs ?? []
      };
      const schemaErrors = validateSchema(schemaCandidate, semanticReviewSchema);
      if (schemaErrors.length) {
        rejected.push({ entityId, sourceSessionId, reason: 'invalid_review_schema' });
        continue;
      }
      const status = record.status;
      const summary = String(record.summary ?? '').trim();
      const scenarios = Array.isArray(record.scenarios) ? record.scenarios.map(String).filter(x => x.trim()) : [];
      const gaps = Array.isArray(record.gaps) ? record.gaps.map(String).filter(x => x.trim()) : [];
      const refs = Array.isArray(record.evidenceRefs) ? record.evidenceRefs.map(String).filter(Boolean) : [];
      if (!['reviewed', 'limited'].includes(status) || !summary || !scenarios.length || (status === 'reviewed' && !refs.length) || (status === 'limited' && !gaps.length)) {
        rejected.push({ entityId, sourceSessionId, reason: 'incomplete_historical_review_record' });
        continue;
      }
      const targetFp = targetFps.get(entityId);
      const histFp = histFps.get(entityId);
      if (!histFp || histFp !== targetFp) {
        rejected.push({
          entityId,
          sourceSessionId,
          reason: 'intellectual_fingerprint_changed',
          historicalFingerprint: histFp ?? null,
          targetFingerprint: targetFp
        });
        continue;
      }
      if (status === 'reviewed' && !Object.keys(record.evidenceHashes ?? {}).length) {
        rejected.push({ entityId, sourceSessionId, reason: 'missing_evidence_hashes' });
        continue;
      }
      const targetSpec = targetMap.get(entityId);
      let diskEvidenceValid = true;
      let mismatchPath = null;
      let mismatchReason = 'evidence_file_changed_on_disk';
      for (const [relPath, expectedHash] of Object.entries(record.evidenceHashes ?? {})) {
        if (isSensitiveRelPath(relPath)) {
          diskEvidenceValid = false;
          mismatchPath = relPath;
          mismatchReason = 'sensitive_evidence_denied';
          break;
        }
        const inScope = (targetSpec.paths ?? []).some(p => overlap(relPath, p)) || (targetSpec.evidenceIds ?? []).includes(relPath);
        if (!inScope) {
          diskEvidenceValid = false;
          mismatchPath = relPath;
          mismatchReason = 'evidence_outside_target_scope';
          break;
        }
        if (root) {
          try {
            const full = resolveSafeProjectPath(root, relPath, { allowMissingLeaf: false }).fullPath;
            const st = lstatSync(full);
            if (!st.isFile() || st.nlink !== 1 || st.size > 2 * 1024 * 1024) {
              diskEvidenceValid = false;
              mismatchPath = relPath;
              break;
            }
            const actualHash = createHash('sha256').update(readFileSync(full)).digest('hex');
            if (actualHash !== expectedHash) {
              diskEvidenceValid = false;
              mismatchPath = relPath;
              break;
            }
          } catch {
            diskEvidenceValid = false;
            mismatchPath = relPath;
            break;
          }
        }
      }
      if (!diskEvidenceValid) {
        rejected.push({ entityId, sourceSessionId, reason: mismatchReason, path: mismatchPath });
        continue;
      }
      existingIds.add(entityId);
      reused.push({
        ...record,
        targetFingerprint: targetFp,
        fingerprintVersion: FINGERPRINT_VERSION,
        ...(sourceProjectId ? { reusedFromProjectId: sourceProjectId } : {}),
        reusedFromSessionId: sourceSessionId,
        reusedFromProposalHash: sourceProposalHash,
        reuseProof: 'exact_v2_fingerprint_and_disk_evidence_match'
      });
    }
  }

  return {
    reused,
    reusedCount: reused.length,
    rejected,
    rejectedCount: rejected.length
  };
}
