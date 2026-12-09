import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { hash, id } from '../../domain/index.mjs';
import {
  approveFoundationProposal,
  buildFoundationPreview,
  getFoundationStatus,
  materializeFoundation,
  startOrResumeFoundation,
  reviseFoundationProposal
} from './ritual.mjs';
import { randomUUID } from 'node:crypto';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import { semanticReviewCoverage } from './semantic-review.mjs';
import { fingerprintAssociatedPaths, isExcludedRelPath } from '../knowledge.mjs';
import { learningInventory, readLearningArtifact, learningChanges, validateLearningReviews, archiveLearning } from './learning-continuity.mjs';

function ensurePlans(db) {
  db.exec('CREATE TABLE IF NOT EXISTS foundation_regeneration_plans (project_id TEXT PRIMARY KEY, body TEXT NOT NULL)');
}
function sessionDigest(session) { return hash(JSON.stringify(session ?? null)); }
function reviewedPaths(session) {
  return [...new Set((session.discovery?.evidenceIndex?.evidences??[]).map(e=>e.path).filter(p=>typeof p==='string'&&!p.startsWith('.agents/')&&!p.startsWith('docs/magicarchive/')))].sort();
}
function sourceDigest(root,session){return fingerprintAssociatedPaths(root,reviewedPaths(session));}
function readBaseHash(root, rel) {
  const {fullPath} = resolveSafeProjectPath(root, rel, {allowedPrefixes: ['docs/magicarchive/', '.agents/']});
  return existsSync(fullPath) ? hash(readFileSync(fullPath)) : null;
}

function detectArtifactVersion(relPath, content) {
  if (/generatorVersion:\s*["']?0\.8\.0/.test(content) || /"schemaVersion":\s*2/.test(content)) {
    return '0.8.0';
  }
  if (/## Gatilhos\b/.test(content) || /associatedFilesFingerprint:/.test(content) || /generatedBy:\s*["']magicarchive-foundation/.test(content)) {
    return '0.7.2';
  }
  if (relPath.startsWith('.agents/') || relPath.startsWith('docs/magicarchive/')) {
    return '0.7.1_or_custom';
  }
  return 'custom';
}

function listFilesUnder(absRoot, relDir) {
  const dir = resolveSafeProjectPath(absRoot,relDir).fullPath;
  if (!existsSync(dir)) return [];
  const out = [];
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    for (const d of readdirSync(cur, { withFileTypes: true })) {
      if (d.isSymbolicLink()) continue;
      const full = join(cur, d.name);
      if (d.isDirectory()) stack.push(full);
      else if (d.isFile()) out.push(relative(absRoot, full).split(sep).join('/'));
    }
  }
  return out.sort();
}

export function inspectExistingFoundationEntities(root, session = null) {
  const absRoot = realpathSync(resolve(root));
  const managedHashes = session?.materialization?.managedFileHashes ?? {};
  const candidates = [
    ...listFilesUnder(absRoot, '.agents/skills'),
    ...listFilesUnder(absRoot, '.agents/rules'),
    ...listFilesUnder(absRoot, 'docs/magicarchive')
  ];

  const entities = [];
  for (const rel of candidates) {
    if (isExcludedRelPath(rel) || rel.startsWith('docs/magicarchive/dossier-reviews/') || rel.startsWith('docs/magicarchive/incidents/')) continue;
    const {fullPath} = resolveSafeProjectPath(absRoot, rel, {allowedPrefixes: ['docs/magicarchive/', '.agents/']});
    const content = readFileSync(fullPath, 'utf8');
    const actualHash = hash(content);
    const knownHash = managedHashes[rel] ?? null;
    const detectedVersion = detectArtifactVersion(rel, content);
    const isLegacyFoundation = detectedVersion === '0.7.2' || (detectedVersion === '0.7.1_or_custom' && /magicarchive|artifice-|decree-|dossier-|guild-catalog|architecture-map/i.test(rel + content));
    const customized = knownHash !== null
      ? actualHash !== knownHash
      : true; // Unknown ownership is not authorization to replace a file.

    let entityKind = 'document';
    let entityId = rel;
    if (rel.endsWith('/SKILL.md')) {
      entityKind = 'skill';
      entityId = rel.split('/').slice(-2, -1)[0];
    } else if (rel.startsWith('.agents/rules/')) {
      entityKind = 'decree';
      entityId = rel.split('/').pop().replace(/\.md$/, '');
    } else if (rel.startsWith('docs/magicarchive/dossiers/')) {
      entityKind = 'dossier';
      entityId = rel.split('/').pop().replace(/\.md$/, '');
    } else if (rel === 'docs/magicarchive/guild-catalog.json' || rel === 'docs/magicarchive/guild-extensions.json') {
      entityKind = 'catalog';
    } else if (rel === 'docs/magicarchive/architecture-map.json') {
      entityKind = 'architecture_map';
    }

    entities.push({
      relativePath: rel,
      entityId,
      entityKind,
      detectedVersion,
      origin: knownHash ? 'magicarchive-managed' : isLegacyFoundation ? 'legacy-foundation' : 'manual-or-external',
      customized,
      actualHash,
      managedHash: knownHash
    });
  }

  return {
    inspectedAt: new Date().toISOString(),
    entities,
    legacyCount: entities.filter(e => e.detectedVersion !== '0.8.0' && e.origin !== 'manual-or-external').length,
    customizedCount: entities.filter(e => e.customized).length
  };
}

export function planFoundationRegeneration(db, dataDir, projectId, root, opts = {}) {
  id(projectId, 'projectId');
  const absRoot = realpathSync(resolve(root));
  const priorStatus = getFoundationStatus(db, projectId, { dataDir, root: absRoot });
  const inspected = inspectExistingFoundationEntities(absRoot, priorStatus.session);

  // Re-run discovery & compose fresh v0.8.0 proposal (forceRediscover: true, isRegeneration: true)
  if (priorStatus.stage === 'rollback_incomplete') throw Error('Resolve rollback conflicts before regeneration');
  // Build a candidate without replacing the installed session. Recovery has already run above.
  let nextSession;
  db.exec('SAVEPOINT regeneration_preview');
  try {
    nextSession = startOrResumeFoundation(db, dataDir, projectId, absRoot, {
      maxFiles: opts.maxFiles, maxTotalReadBytes: opts.maxTotalReadBytes, cacheFile: opts.cacheFile,
      forceRediscover: true, isRegeneration: true
    }).session;
  } finally {
    db.exec('ROLLBACK TO regeneration_preview; RELEASE regeneration_preview');
  }
  return persistPlan(db,projectId,absRoot,priorStatus.session,nextSession,inspected);
}
function persistPlan(db,projectId,absRoot,priorSession,nextSession,inspected) {
  const preview = buildFoundationPreview(absRoot, nextSession);
  const inventory=learningInventory(db,projectId,absRoot);
  const inspectedMap = new Map(inspected.entities.map(e => [e.relativePath, e]));

  const entityPlan = [];
  const conflicts = [];

  for (const fileEntry of preview.files) {
    const prev = inspectedMap.get(fileEntry.relativePath) ?? null;
    let action = fileEntry.action;
    let reason = fileEntry.diffSummary;

    if (fileEntry.kind === 'academy_skill' || fileEntry.kind === 'academy_rule') {
      const candidateId = fileEntry.candidateId;
      if (prev) {
        if (prev.customized) {
          action = 'conflict_customized';
          reason = `Personalização manual detectada em ${fileEntry.relativePath}; preservada por padrão.`;
        } else if (prev.detectedVersion !== '0.8.0') {
          action = 'upgrade';
          reason = `Atualização de ${prev.detectedVersion} para v0.8.0 com contratos completos.`;
        } else {
          action = fileEntry.nextHash !== prev.actualHash ? 'upgrade' : 'unchanged';
          reason = action === 'upgrade' ? 'Evidências ou definições atualizadas desde a materialização anterior.' : 'Conteúdo já alinhado.';
        }
      } else {
        action = 'create';
        reason = 'Nova entidade proposta a partir de evidências atuais.';
      }
    } else if (prev && prev.customized) {
      action = 'conflict_customized';
      reason = `Documento personalizado manualmente em ${fileEntry.relativePath}.`;
    } else if (prev && prev.detectedVersion !== '0.8.0' && fileEntry.action !== 'unchanged') {
      action = 'upgrade';
      reason = `Upgrade estrutural de ${prev.detectedVersion} para v0.8.0.`;
    }

    const item = {
      relativePath: fileEntry.relativePath,
      entityId: prev?.entityId ?? fileEntry.candidateId ?? fileEntry.relativePath,
      entityKind: fileEntry.kind,
      previousVersion: prev?.detectedVersion ?? null,
      customized: Boolean(prev?.customized),
      action,
      reason,
      baseHash: fileEntry.baseHash,
      nextHash: fileEntry.nextHash,
      beforeText: fileEntry.beforeText, afterText: fileEntry.afterText
    };
    // Every changed prior artifact is a learning conflict, even if generated by MagicArchive.
    if(item.baseHash!==null && item.baseHash===item.nextHash){item.action='unchanged';item.reason='Conteúdo anterior idêntico, preservado.';}
    else if(item.baseHash!==null && item.baseHash!==item.nextHash){item.action='conflict_customized';item.reason='Conhecimento anterior: revisar e autorizar explicitamente antes de substituir.';}
    entityPlan.push(item);
    if (item.action === 'conflict_customized') conflicts.push(item);
  }

  // Preserved custom agents/docs not part of proposal (NEVER delete automatically)
  const plannedSet = new Set(preview.files.map(f => f.relativePath));
  const preservedCustomEntities = inspected.entities
    .filter(e => !plannedSet.has(e.relativePath))
    .map(e => ({
      relativePath: e.relativePath,
      entityId: e.entityId,
      entityKind: e.entityKind,
      detectedVersion: e.detectedVersion,
      action: 'preserve_unmanaged_or_custom',
      reason: 'Artefato existente fora da proposta atual nunca é removido automaticamente.'
    }));

  const plan = {
    schemaVersion: 2,
    planId: randomUUID(),
    projectId,
    proposalVersion: nextSession.proposal.proposalVersion,
    proposalHash: nextSession.proposal.proposalHash,
    previewHash:preview.previewHash,
    qualityReport: nextSession.qualityReport,
    proposedSpecialists: nextSession.proposal.proposedSpecialists,
    proposedSkills: nextSession.proposal.proposedSkills,
    architectureMap: nextSession.proposal.architectureMap,
    evidenceIndex: (nextSession.discovery?.evidenceIndex?.evidences ?? []).slice(0,200),
    semanticReviewed: semanticReviewCoverage(nextSession.proposal).complete,
    semanticReviewCoverage:semanticReviewCoverage(nextSession.proposal),
    inspected,
    learningInventory:inventory,
    priorProposalHash:priorSession?.proposal?.proposalHash??null,
    priorProposalAvailable:!!priorSession?.proposal,
    learningReviews:[],
    learningReviewRequired:entityPlan.filter(e=>e.baseHash!==null&&e.baseHash!==e.nextHash).length,
    entityPlan,
    conflicts,
    preservedCustomEntities,
    hasConflicts: conflicts.length > 0
  };
  ensurePlans(db);
  db.prepare('INSERT INTO foundation_regeneration_plans(project_id,body) VALUES(?,?) ON CONFLICT(project_id) DO UPDATE SET body=excluded.body').run(projectId, JSON.stringify({plan, candidate:nextSession, baseSessionHash:sessionDigest(priorSession), sourceHash:sourceDigest(absRoot,nextSession)}));
  return plan;
}

export function getRegenerationPlan(db,projectId,opts={}) {
  ensurePlans(db);
  const row=db.prepare('SELECT body FROM foundation_regeneration_plans WHERE project_id=?').get(projectId);
  const plan=row ? JSON.parse(row.body).plan : null;
  if(!plan)return null;
  if(opts?.compact===true||opts?.limit!=null||opts?.cursor!=null){
    const offset=Math.max(0,Math.trunc(Number(opts.cursor??0)||0));
    const limit=Math.min(100,Math.max(1,Math.trunc(Number(opts.limit??20)||20)));
    const all=Array.isArray(plan.entityPlan)?plan.entityPlan:[];
    const items=all.slice(offset,offset+limit).map(e=>({relativePath:e.relativePath,action:e.action,entityKind:e.entityKind,kind:e.entityKind,baseHash:e.baseHash,nextHash:e.nextHash,customized:Boolean(e.customized),customizedExternally:Boolean(e.customized)}));
    const nextOffset=offset+items.length;
    const hasMore=nextOffset<all.length;
    return {
      view:'compact_paginated',
      planId:plan.planId,
      priorProposalHash:plan.priorProposalHash,
      proposalHash:plan.proposalHash,
      candidateProposalHash:plan.proposalHash,
      hasConflicts:plan.hasConflicts,
      conflictsCount:Array.isArray(plan.conflicts)?plan.conflicts.length:0,
      learningReviewRequired:plan.learningReviewRequired,
      totalCount:all.length,
      returnedCount:items.length,
      hasMore,
      nextCursor:hasMore?nextOffset:null,
      entityPlan:items
    };
  }
  return plan;
}
export function readRegenerationLearning(db,projectId,root,path,offset=0){
 const plan=getRegenerationPlan(db,projectId);if(!plan)throw Error('Regeneration preview required');
 if(path==='@previous-proposal'){
  const prior=getFoundationStatus(db,projectId).session?.proposal;
  if(!prior||prior.proposalHash!==plan.priorProposalHash)throw Error('Previous proposal changed');
  const content=JSON.stringify(prior,null,2);if(!Number.isSafeInteger(offset)||offset<0||offset>content.length)throw Error('Invalid offset');
  return {path,hash:prior.proposalHash,content:content.slice(offset,offset+12000),nextOffset:offset+12000<content.length?offset+12000:null};
 }
 return readLearningArtifact(root,plan.learningInventory,path,offset);
}
export function reviewRegenerationLearning(db,projectId,root,input){
 ensurePlans(db);const row=db.prepare('SELECT body FROM foundation_regeneration_plans WHERE project_id=?').get(projectId);if(!row)throw Error('Regeneration preview required');
 const saved=JSON.parse(row.body);const plan=saved.plan;
 if(input.planId!==plan.planId)throw Error('Regeneration preview expired');
 if(learningInventory(db,projectId,root).digest!==plan.learningInventory.digest)throw Error('Learning changed since preview');
 const reviews=validateLearningReviews(plan,input.reviews);
 const combined=new Map((plan.learningReviews??[]).map(x=>[x.path,x]));for(const review of reviews)combined.set(review.path,review);
 plan.learningReviews=[...combined.values()];plan.planId=randomUUID();
 db.prepare('UPDATE foundation_regeneration_plans SET body=? WHERE project_id=?').run(JSON.stringify(saved),projectId);
 return plan;
}
export function reviseRegenerationPlan(db,dataDir,projectId,root,input) {
  const absRoot=realpathSync(resolve(root));
  ensurePlans(db);
  const row=db.prepare('SELECT body FROM foundation_regeneration_plans WHERE project_id=?').get(projectId);
  if(!row)throw Error('Regeneration preview required');
  const {plan,candidate,baseSessionHash,sourceHash}=JSON.parse(row.body);
  const prior=getFoundationStatus(db,projectId,{dataDir,root:absRoot}).session;
  if(input.regenerationPlanId!==plan.planId||input.baseProposalHash!==candidate.proposal.proposalHash||sessionDigest(prior)!==baseSessionHash)throw Error('Regeneration preview changed; inspect again');
  for(const item of plan.entityPlan)if(readBaseHash(absRoot,item.relativePath)!==item.baseHash)throw Error('File changed since regeneration preview: '+item.relativePath);
  if(sourceDigest(absRoot,candidate)!==sourceHash)throw Error('Source evidence changed since regeneration preview');
  if(learningInventory(db,projectId,absRoot).digest!==plan.learningInventory.digest)throw Error('Learning changed since preview');
  let revised;
  db.exec('SAVEPOINT regeneration_revision');
  try {
    db.prepare('INSERT INTO foundation_sessions(project_id,stage,body,updated_at) VALUES(?,?,?,?) ON CONFLICT(project_id) DO UPDATE SET stage=excluded.stage,body=excluded.body,updated_at=excluded.updated_at').run(projectId,candidate.stage,JSON.stringify(candidate),candidate.updatedAt);
    revised=reviseFoundationProposal(db,projectId,absRoot,input);
  } finally {db.exec('ROLLBACK TO regeneration_revision; RELEASE regeneration_revision');}
  return persistPlan(db,projectId,absRoot,prior,revised,inspectExistingFoundationEntities(absRoot,prior));
}

export function applyFoundationRegeneration(db, dataDir, projectId, root, opts = {}) {
  const absRoot = realpathSync(resolve(root));
  ensurePlans(db);
  const row = db.prepare('SELECT body FROM foundation_regeneration_plans WHERE project_id=?').get(projectId);
  if (!row) throw Error('Regeneration preview required');
  const {plan, candidate:session, baseSessionHash,sourceHash} = JSON.parse(row.body);
  if ((opts.planId ?? opts.plan?.planId) !== plan.planId) throw Error('Regeneration preview expired; inspect again');
  if(opts.requireSemanticReview && !plan.semanticReviewed)throw Error('Execute a revisão semântica do Arquimago sobre a proposta candidata antes de aplicar.');
  const resolutions = opts.conflictResolutions ?? {};
  const statusBefore = getFoundationStatus(db, projectId, { dataDir, root: absRoot });
  if (sessionDigest(statusBefore.session) !== baseSessionHash) throw Error('Foundation changed since regeneration preview');
  if(sourceDigest(absRoot,session)!==sourceHash)throw Error('Source evidence changed since regeneration preview');
  if(learningInventory(db,projectId,absRoot).digest!==plan.learningInventory.digest)throw Error('Learning changed since preview');
  const replacements=learningChanges(plan).filter(e=>resolutions[e.relativePath]==='upgrade');
  {
    const reviewed=new Map(validateLearningReviews(plan,plan.learningReviews).map(r=>[r.path,r]));
    for(const item of replacements){const review=reviewed.get(item.relativePath);if(!review||review.disposition==='preserve')throw Error('Learning continuity review required: '+item.relativePath);}
  }
  for (const item of plan.entityPlan) {
    if (readBaseHash(absRoot, item.relativePath) !== item.baseHash) throw Error('File changed since regeneration preview: ' + item.relativePath);
  }
  if (Object.keys(resolutions).some(p => !plan.conflicts.some(c => c.relativePath === p))) throw Error('Unknown conflict resolution');

  // Decide which skills/rules/dossiers are upgraded vs preserved
  const upgradeSkillIds = [];
  const upgradeRuleIds = [];
  let approvedDossiers = Array.isArray(opts.approvedDossiers)
    ? [...opts.approvedDossiers]
    : session.proposal.systemDossiers.map(d => d.systemId);
  const approvedDocConflicts = {};

  for (const item of plan.entityPlan) {
    const res = resolutions[item.relativePath];
    if (item.action === 'conflict_customized') {
      if (res === 'upgrade') {
        if (item.entityKind === 'academy_skill') upgradeSkillIds.push(item.entityId);
        else if (item.entityKind === 'academy_rule') upgradeRuleIds.push(item.entityId);
        else approvedDocConflicts[item.relativePath] = item.baseHash;
      } else {
        // Default: preserve manual customization!
        if (item.relativePath.startsWith('docs/magicarchive/dossiers/')) {
          const dos = session.proposal.systemDossiers.find(d => d.dossierPath === item.relativePath);
          if (dos) approvedDossiers = approvedDossiers.filter(idVal => idVal !== dos.systemId);
        }
      }
    } else if (item.action === 'upgrade') {
      if (item.entityKind === 'academy_skill') upgradeSkillIds.push(item.entityId);
      else if (item.entityKind === 'academy_rule') upgradeRuleIds.push(item.entityId);
      // Known managed documents can update without a conflict override.
    }
  }

  // Keep an unapproved document conflict blocked, rather than publishing an inconsistent catalog/map.
  const unresolvedDocs = plan.conflicts.filter(c => c.entityKind === 'document_or_config' && !c.relativePath.startsWith('docs/magicarchive/dossiers/') && resolutions[c.relativePath] !== 'upgrade');
  if (unresolvedDocs.length) throw Error('Review document conflicts individually: ' + unresolvedDocs.map(c=>c.relativePath).join(', '));
  const fullPreview=buildFoundationPreview(absRoot,session);
  if(plan.previewHash&&fullPreview.previewHash!==plan.previewHash)throw Error('Regeneration preview changed; inspect again');
  if(session.proposal.qualityProfile==='v5_operational_entities_v1'&&!plan.previewHash)throw Error('V5 regeneration requires a fresh hash-bound preview');
  const selectedPreview=buildFoundationPreview(absRoot,session,{approvedSpecialists:opts.approvedSpecialists,approvedDossiers,approvedDecrees:opts.approvedDecrees});
  const continuity=archiveLearning(db,projectId,absRoot,statusBefore.session,plan,replacements.map(e=>e.relativePath));
  db.prepare('INSERT INTO foundation_sessions(project_id,stage,body,updated_at) VALUES(?,?,?,?) ON CONFLICT(project_id) DO UPDATE SET stage=excluded.stage,body=excluded.body,updated_at=excluded.updated_at').run(projectId,session.stage,JSON.stringify(session),session.updatedAt);
  try {
  approveFoundationProposal(db, projectId, {
    approvedSpecialistIds: opts.approvedSpecialists,
    approvedDossierIds: approvedDossiers,
    approvedDecreeIds: opts.approvedDecrees,
    expectedProposalHash: session.proposal.proposalHash,
    expectedVersion: session.proposal.proposalVersion,
    expectedPreviewHash:selectedPreview.previewHash,
    actor: opts.actor ?? 'local-user',
    note: opts.note ?? 'Regeneração controlada da Fundação para v0.8.0'
  });

  const materialized = materializeFoundation(db, dataDir, projectId, absRoot, {
    approvedDocConflicts,
    upgradeSkillIds,
    upgradeRuleIds
  });

  db.prepare('DELETE FROM foundation_regeneration_plans WHERE project_id=?').run(projectId);
  return {
    regenerated: true,
    continuity,
    upgradedSkills: upgradeSkillIds,
    upgradedRules: upgradeRuleIds,
    preservedEntities: plan.preservedCustomEntities,
    conflictsKept: plan.conflicts.filter(c => resolutions[c.relativePath] !== 'upgrade').map(c => c.relativePath),
    session: materialized
  };
  } catch (error) {
    // Materializer owns recovery of any interrupted writes. Restore the prior active session only when no recovery is pending.
    const failed = getFoundationStatus(db, projectId);
    if (failed.stage !== 'rollback_incomplete') {
      if (statusBefore.session) {
        const prior = statusBefore.session;
        db.prepare('UPDATE foundation_sessions SET stage=?,body=?,updated_at=? WHERE project_id=?').run(prior.stage,JSON.stringify(prior),prior.updatedAt,projectId);
      } else db.prepare('DELETE FROM foundation_sessions WHERE project_id=?').run(projectId);
    }
    throw error;
  }
}
