import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { hash, id } from '../../domain/index.mjs';
import {
  approveFoundationProposal,
  buildFoundationPreview,
  getFoundationStatus,
  materializeFoundation,
  startOrResumeFoundation
} from './ritual.mjs';
import { renderTemplate } from '../academy/templates.mjs';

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
  const dir = join(absRoot, relDir);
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
    if (rel.startsWith('docs/magicarchive/dossier-reviews/') || rel.startsWith('docs/magicarchive/incidents/')) continue;
    const content = readFileSync(join(absRoot, rel), 'utf8');
    const actualHash = hash(content);
    const knownHash = managedHashes[rel] ?? null;
    const detectedVersion = detectArtifactVersion(rel, content);
    const isLegacyFoundation = detectedVersion === '0.7.2' || (detectedVersion === '0.7.1_or_custom' && /magicarchive|artifice-|decree-|dossier-|guild-catalog|architecture-map/i.test(rel + content));
    const customized = knownHash !== null
      ? actualHash !== knownHash
      : !isLegacyFoundation && detectedVersion !== '0.8.0';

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
  const fresh = startOrResumeFoundation(db, dataDir, projectId, absRoot, {
    ...opts,
    forceRediscover: true,
    isRegeneration: true
  });
  const nextSession = fresh.session;
  const preview = buildFoundationPreview(absRoot, nextSession);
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
          // Check rendered hash vs disk hash
          const spec = fileEntry.kind === 'academy_skill'
            ? (nextSession.proposal.proposedSkills ?? []).find(s => s.id === candidateId)
            : (nextSession.proposal.proposedDecrees ?? []).find(d => d.id === candidateId);
          if (spec) {
            const rendered = renderTemplate(
              fileEntry.kind === 'academy_skill'
                ? { ...spec, candidateId, targetKind: 'skill', paths: spec.allowedScope?.paths ?? [] }
                : { ...spec, candidateId, role: 'decree', targetKind: 'rule', description: spec.reason }
            );
            const nextSha = rendered.files[0]?.sha256;
            if (nextSha && nextSha !== prev.actualHash) {
              action = 'upgrade';
              reason = 'Evidências ou definições atualizadas desde a materialização anterior.';
            } else {
              action = 'unchanged';
              reason = 'Já alinhado à v0.8.0.';
            }
          }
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
      nextHash: fileEntry.nextHash
    };
    entityPlan.push(item);
    if (action === 'conflict_customized') conflicts.push(item);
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

  return {
    schemaVersion: 1,
    projectId,
    proposalVersion: nextSession.proposal.proposalVersion,
    proposalHash: nextSession.proposal.proposalHash,
    qualityReport: nextSession.qualityReport,
    inspected,
    entityPlan,
    conflicts,
    preservedCustomEntities,
    hasConflicts: conflicts.length > 0
  };
}

export function applyFoundationRegeneration(db, dataDir, projectId, root, opts = {}) {
  const absRoot = realpathSync(resolve(root));
  const plan = opts.plan ?? planFoundationRegeneration(db, dataDir, projectId, absRoot, opts);
  const resolutions = opts.conflictResolutions ?? {};
  const statusBefore = getFoundationStatus(db, projectId, { dataDir, root: absRoot });
  const session = statusBefore.session;
  if (!session) throw new Error('Foundation session not found for regeneration');

  // Decide which skills/rules/dossiers are upgraded vs preserved
  const upgradeSkillIds = [];
  const upgradeRuleIds = [];
  let approvedDossiers = Array.isArray(opts.approvedDossiers)
    ? [...opts.approvedDossiers]
    : session.proposal.systemDossiers.map(d => d.systemId);
  let overwriteDocConflicts = false;

  for (const item of plan.entityPlan) {
    const res = resolutions[item.relativePath];
    if (item.action === 'conflict_customized') {
      if (res === 'upgrade') {
        if (item.entityKind === 'academy_skill') upgradeSkillIds.push(item.entityId);
        else if (item.entityKind === 'academy_rule') upgradeRuleIds.push(item.entityId);
        else overwriteDocConflicts = true;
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
      else if (item.entityKind === 'document_or_config') overwriteDocConflicts = true;
    }
  }

  approveFoundationProposal(db, projectId, {
    approvedSpecialistIds: opts.approvedSpecialists,
    approvedDossierIds: approvedDossiers,
    approvedDecreeIds: opts.approvedDecrees,
    expectedProposalHash: session.proposal.proposalHash,
    expectedVersion: session.proposal.proposalVersion,
    actor: opts.actor ?? 'local-user',
    note: opts.note ?? 'Regeneração controlada da Fundação para v0.8.0'
  });

  const materialized = materializeFoundation(db, dataDir, projectId, absRoot, {
    overwriteConflicts: overwriteDocConflicts,
    upgradeSkillIds,
    upgradeRuleIds
  });

  return {
    regenerated: true,
    upgradedSkills: upgradeSkillIds,
    upgradedRules: upgradeRuleIds,
    preservedEntities: plan.preservedCustomEntities,
    conflictsKept: plan.conflicts.filter(c => resolutions[c.relativePath] !== 'upgrade').map(c => c.relativePath),
    session: materialized
  };
}
