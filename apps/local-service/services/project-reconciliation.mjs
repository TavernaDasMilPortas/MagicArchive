import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier } from '../../../packages/domain/missions.mjs';

function assertCtx(ctx) {
  if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind)) {
    fail('POLICY_DENIED', 'Authenticated local project context required', 403);
  }
  const projectId = identifier(ctx.projectId, 'projectId');
  const expected = ctx.kind === 'local_user' ? 'local-user' : `agent:${projectId}`;
  if (ctx.principalId !== expected) {
    fail('POLICY_DENIED', 'Principal identity mismatch', 403);
  }
  return projectId;
}

function countMdFiles(dir) {
  if (!existsSync(dir)) return 0;
  try {
    return readdirSync(dir, { withFileTypes: true }).filter(d => d.isFile() && d.name.endsWith('.md')).length;
  } catch {
    return 0;
  }
}

function listDirSkillIds(dir) {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter(d => d.isDirectory() && existsSync(join(dir, d.name, 'SKILL.md')))
      .map(d => d.name)
      .sort();
  } catch {
    return [];
  }
}

function probeGit(root) {
  try {
    const inside = spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true
    });
    if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
      return { isGitRepo: false, branch: null, dirty: null };
    }
    const branchRes = spawnSync('git', ['-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true
    });
    const statusRes = spawnSync('git', ['-C', root, 'status', '--porcelain'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true
    });
    return {
      isGitRepo: true,
      branch: branchRes.status === 0 ? branchRes.stdout.trim() : null,
      dirty: statusRes.status === 0 ? statusRes.stdout.trim().length > 0 : null
    };
  } catch {
    return { isGitRepo: false, branch: null, dirty: null };
  }
}

function probeUnity(root, config = {}) {
  const pvPath = join(root, 'ProjectSettings', 'ProjectVersion.txt');
  const assetsDir = join(root, 'Assets');
  const hasPv = existsSync(pvPath);
  const hasAssets = existsSync(assetsDir);
  if (!hasPv && !hasAssets) {
    return {
      isUnityProject: false,
      status: 'not_applicable',
      editorVersion: null,
      upmBridgeInstalled: false,
      lockfilePresent: false,
      allowUnityBatchmode: Boolean(config?.allowUnityBatchmode)
    };
  }
  let editorVersion = null;
  if (hasPv) {
    try {
      const raw = readFileSync(pvPath, 'utf8');
      editorVersion = raw.match(/^m_EditorVersion:\s*([\w.+-]{1,64})/m)?.[1] ?? null;
    } catch {}
  }
  let upmBridgeInstalled = false;
  const manifestPath = join(root, 'Packages', 'manifest.json');
  if (existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
      upmBridgeInstalled = Boolean(parsed?.dependencies?.['com.taverna.magicarchive.editor']);
    } catch {}
  }
  const lockfilePresent = existsSync(join(root, 'Temp', 'UnityLockfile'));
  const allowUnityBatchmode = Boolean(config?.allowUnityBatchmode);
  const status = !upmBridgeInstalled || !allowUnityBatchmode
    ? 'unconfigured'
    : lockfilePresent
      ? 'editor_open_or_lockfile'
      : 'configured';

  return {
    isUnityProject: true,
    status,
    editorVersion,
    upmBridgeInstalled,
    lockfilePresent,
    allowUnityBatchmode
  };
}

/**
 * Post-update project reconciliation service (RC6.3).
 * Detects 9 operational dimensions, preserves existing Foundations/specialists,
 * bundles required consents without auto-approving, and runs idempotently.
 */
export function openProjectReconciliation({
  rootFor,
  configFor,
  catalogFor,
  foundationStatusFor,
  portableIdentities,
  operationalSettings,
  nativeInteractions,
  knowledgeIndex,
  now = () => new Date().toISOString()
}) {
  function inspectProjectReadiness(ctx) {
    const projectId = assertCtx(ctx);
    const root = rootFor(projectId);
    const config = configFor?.(projectId) ?? {};
    const blockers = [];
    const missingConfigs = [];

    if (!root || !existsSync(root)) {
      blockers.push({ code: 'missing_workspace_root', message: 'Diretório raiz do projeto não encontrado.' });
    }

    // 1. Foundation
    const fStatus = foundationStatusFor(projectId);
    const foundation = {
      stage: fStatus?.stage ?? 'not_started',
      completed: fStatus?.stage === 'completed',
      hasSession: Boolean(fStatus?.session),
      preserved: true,
      rebuildRequired: false
    };

    // 2. Library & Portable Identity
    const guildCatalogPath = root ? join(root, 'docs', 'magicarchive', 'guild-catalog.json') : null;
    const dossiersDir = root ? join(root, 'docs', 'magicarchive', 'dossiers') : null;
    const gitSyncConfigPath = root ? join(root, '.magicarchive', 'library-sync.json') : null;
    const gitSyncAltPath = root ? join(root, 'docs', 'magicarchive', 'library-manifest.json') : null;
    const gitSyncLibManifestPath = root ? join(root, 'docs', 'magicarchive', 'library', 'manifest.json') : null;
    const portable = root && portableIdentities
      ? portableIdentities.inspect(projectId, root)
      : { state: 'uninitialized', identity: null, binding: null };

    if (portable.state === 'identity_conflict' || portable.state === 'duplicate_local_identity') {
      blockers.push({
        code: 'portable_identity_conflict',
        message: `Conflito na identidade portátil (${portable.state}).`
      });
    }
    if (portable.state === 'uninitialized' || portable.state === 'identity_missing') {
      missingConfigs.push('portable_identity_uninitialized');
    }

    const gitSyncConfigured = Boolean(
      (gitSyncConfigPath && existsSync(gitSyncConfigPath)) ||
      (gitSyncAltPath && existsSync(gitSyncAltPath)) ||
      (gitSyncLibManifestPath && existsSync(gitSyncLibManifestPath))
    );
    const library = {
      guildCatalogPresent: Boolean(guildCatalogPath && existsSync(guildCatalogPath)),
      dossiersCount: dossiersDir ? countMdFiles(dossiersDir) : 0,
      portableIdentity: portable,
      gitSyncConfigured
    };

    // 3. Mages & Custom Agents
    const cat = root ? (catalogFor(root, projectId) ?? { agents: [] }) : { agents: [] };
    const allAgents = Array.isArray(cat.agents) ? cat.agents : [];
    const activeAgents = allAgents.filter(a => (a.state ?? 'active') === 'active');
    const activeIds = activeAgents.map(a => a.id).sort();
    const projectSpecialists = activeAgents.filter(a => a.origin !== 'general' && a.layer !== 'general');
    const projectSpecialistIds = projectSpecialists.map(a => a.id).sort();
    const skillIds = root ? listDirSkillIds(join(root, '.agents', 'skills')) : [];
    const agentFilesCount = root
      ? countMdFiles(join(root, '.agents', 'agents')) + countMdFiles(join(root, '.gemini', 'agents'))
      : 0;
    const unprojectedActiveIds = agentFilesCount === 0 ? projectSpecialistIds : [];
    if (projectSpecialistIds.length > 0 && agentFilesCount === 0) {
      missingConfigs.push('custom_agents_unprojected');
    }
    const mages = {
      catalogedCount: allAgents.length,
      activeCount: activeIds.length,
      activeIds,
      projectSpecialistsCount: projectSpecialistIds.length,
      projectSpecialistIds,
      skillsCount: skillIds.length,
      materializedAgentsCount: agentFilesCount,
      unprojectedActiveIds
    };

    // 4. Host Capabilities
    const host = nativeInteractions?.capabilityRegistry
      ? nativeInteractions.capabilityRegistry.snapshot()
      : { surfaces: {}, persistence: { eagerCorePersistenceRequired: true } };

    // 5. Git
    const gitProbe = root && existsSync(root) ? probeGit(root) : { isGitRepo: false, branch: null, dirty: null };
    const gitLibrarySyncState = !gitProbe.isGitRepo
      ? 'not_applicable'
      : gitSyncConfigured
        ? 'enabled'
        : 'disabled_existing_project';
    if (gitLibrarySyncState === 'disabled_existing_project') {
      missingConfigs.push('git_library_sync_unconfigured');
    }
    const git = { ...gitProbe, gitLibrarySyncState };

    // 6. Unity
    const unity = root && existsSync(root)
      ? probeUnity(root, config)
      : { isUnityProject: false, status: 'not_applicable', editorVersion: null, upmBridgeInstalled: false, lockfilePresent: false, allowUnityBatchmode: false };
    if (unity.isUnityProject && unity.status === 'unconfigured') {
      missingConfigs.push('unity_bridge_unconfigured');
    }

    // 7. Operational settings check
    const settingsSnap = operationalSettings?.current?.(projectId) ?? null;
    if (settingsSnap?.origin === 'legacy_or_default') {
      missingConfigs.push('operational_settings_default');
    }

    // 8. Operational blockers from pending mandatory interactions
    const activeInteractions = nativeInteractions
      ? nativeInteractions.listInteractions(ctx, { limit: 100 }).filter(
          it => it.mandatory && !it.derivedExpired && ['pending', 'awaiting_local_authorization'].includes(it.state)
        )
      : [];
    if (activeInteractions.length > 0) {
      blockers.push({
        code: 'pending_mandatory_interactions',
        count: activeInteractions.length,
        interactionIds: activeInteractions.map(i => i.interactionId),
        message: `${activeInteractions.length} decisão(ões) humana(s) pendente(s).`
      });
    }

    // 9. Unified Consent Plan (separating safe checks from sensitive mutations)
    const sensitiveDecisions = [];
    if (portable.state === 'uninitialized' || portable.state === 'unbound') {
      sensitiveDecisions.push({
        id: 'consent.portable_identity',
        kind: 'portable_identity',
        riskTier: 'R2',
        title: portable.state === 'uninitialized' ? 'Inicializar identidade portátil do projeto' : 'Adotar identidade portátil existente',
        description: 'Cria/vincula docs/magicarchive/project-identity.json para continuidade entre computadores.',
        requiresLocalUser: true,
        defaultOptIn: true
      });
    }
    if (gitLibrarySyncState === 'disabled_existing_project') {
      sensitiveDecisions.push({
        id: 'consent.git_library_sync',
        kind: 'git_library_sync',
        riskTier: 'R2',
        title: 'Habilitar sincronização da Biblioteca no Git',
        description: 'Prepara artefatos canônicos versionáveis sem expor tokens ou estados privados.',
        requiresLocalUser: true,
        defaultOptIn: false
      });
    }
    if (projectSpecialistIds.length > 0 && agentFilesCount === 0) {
      sensitiveDecisions.push({
        id: 'consent.custom_agents_projection',
        kind: 'custom_agents_projection',
        riskTier: 'R2',
        title: `Projetar ${projectSpecialistIds.length} especialista(s) ativo(s) como Custom Agents`,
        description: 'Preserva os artífices atuais da Fundação sem reconstruí-la.',
        requiresLocalUser: true,
        defaultOptIn: true
      });
    }
    if (unity.isUnityProject && !unity.allowUnityBatchmode) {
      sensitiveDecisions.push({
        id: 'consent.unity_integration',
        kind: 'unity_integration',
        riskTier: 'R2',
        title: `Configurar integração Unity (${unity.editorVersion ?? 'Editor'})`,
        description: 'Autoriza detecção/testes vinculados apenas a este workspace.',
        requiresLocalUser: true,
        defaultOptIn: false
      });
    }

    const unifiedConsentPlan = {
      standardPreparation: {
        foundationPreserved: true,
        knowledgeReindexSafe: Boolean(root && existsSync(root)),
        catalogReconciled: library.guildCatalogPresent
      },
      sensitiveDecisions,
      requiresHumanConfirmation: sensitiveDecisions.length > 0
    };

    // Consolidated readiness score & status
    let score = 100;
    score -= blockers.length * 35;
    score -= sensitiveDecisions.length * 10;
    if (unity.isUnityProject && unity.lockfilePresent) score -= 5;
    score = Math.max(0, Math.min(100, score));

    const status = blockers.length > 0
      ? 'blocked'
      : sensitiveDecisions.length > 0
        ? 'needs_consent'
        : (unity.isUnityProject && unity.status !== 'configured')
          ? 'degraded'
          : 'ready';

    const summary = status === 'ready'
      ? `Projeto pronto (${mages.activeCount} especialista(s) preservado(s), Fundação ${foundation.stage}).`
      : status === 'needs_consent'
        ? `Projeto preservado (Fundação ${foundation.stage}, ${mages.activeCount} artífice(s)); ${sensitiveDecisions.length} consentimento(s) opcional/sensível aguardando decisão.`
        : status === 'degraded'
          ? `Projeto pronto com operação degradada (${unity.status}).`
          : `Projeto bloqueado por ${blockers.length} pendência(s) operacional(is).`;

    const base = {
      schemaVersion: 1,
      projectId,
      inspectedAt: now(),
      foundation,
      library,
      mages,
      host,
      git,
      unity,
      missingConfigs,
      unifiedConsentPlan,
      blockers
    };

    const readinessHash = digest({
      projectId,
      foundation: base.foundation,
      portableState: portable.state,
      activeIds,
      gitLibrarySyncState,
      unityStatus: unity.status,
      missingConfigs,
      blockers: blockers.map(b => b.code)
    });

    return {
      ...base,
      readiness: {
        status,
        score,
        summary,
        readinessHash
      }
    };
  }

  function reconcileProject(ctx, options = {}) {
    const projectId = assertCtx(ctx);
    const before = inspectProjectReadiness(ctx);
    const root = rootFor(projectId);
    const changesApplied = [];
    const skipped = [];

    // 1. Safe non-destructive knowledge cache refresh
    if (root && existsSync(root) && knowledgeIndex?.refresh && options.refreshKnowledge !== false) {
      const idxResult = knowledgeIndex.refresh(projectId, root, false);
      if (idxResult?.updated) {
        changesApplied.push({ kind: 'knowledge_cache_refreshed', updated: true });
      }
    }

    // 2. Sensitive mutations strictly require local_user + explicit confirm === true
    const wantsSensitive = Boolean(options.initializePortableIdentity || options.adoptPortableIdentity);
    if (wantsSensitive && (ctx.kind !== 'local_user' || options.confirm !== true)) {
      fail('POLICY_DENIED', 'Sensitive reconciliation changes require local_user confirmation', 403);
    }

    if (options.initializePortableIdentity === true && root && portableIdentities) {
      const state = before.library.portableIdentity.state;
      if (state === 'uninitialized') {
        portableIdentities.initialize(projectId, root, { confirm: true });
        changesApplied.push({ kind: 'portable_identity_initialized', path: 'docs/magicarchive/project-identity.json' });
      } else {
        skipped.push({ kind: 'portable_identity_initialized', reason: `already_${state}` });
      }
    }

    if (options.adoptPortableIdentity === true && root && portableIdentities) {
      const portable = before.library.portableIdentity;
      if (portable.state === 'unbound' && portable.identity?.identityHash) {
        portableIdentities.adopt(projectId, root, {
          confirm: true,
          expectedIdentityHash: portable.identity.identityHash
        });
        changesApplied.push({ kind: 'portable_identity_adopted' });
      } else {
        skipped.push({ kind: 'portable_identity_adopted', reason: `state_${portable.state}` });
      }
    }

    // 3. Optional idempotent unified consent card creation
    let consentInteraction = null;
    if (
      options.prepareConsentInteraction === true &&
      before.unifiedConsentPlan.sensitiveDecisions.length > 0 &&
      nativeInteractions
    ) {
      const res = nativeInteractions.createInteraction(ctx, {
        idempotencyKey: `rc6-reconcile-${projectId}-${before.readiness.readinessHash.slice(0, 12)}`,
        kind: 'project_consent',
        riskTier: 'R2',
        proposalRevision: 1,
        proposalHash: before.readiness.readinessHash,
        title: 'Preparação e consentimentos do projeto',
        message: `${before.unifiedConsentPlan.sensitiveDecisions.length} decisão(ões) de configuração detectada(s) após atualização.`,
        payload: {
          readinessHash: before.readiness.readinessHash,
          sensitiveDecisions: before.unifiedConsentPlan.sensitiveDecisions
        },
        mandatory: false
      });
      consentInteraction = res.interaction;
      if (res.created) {
        changesApplied.push({ kind: 'consent_interaction_prepared', interactionId: res.interaction.interactionId });
      } else {
        skipped.push({ kind: 'consent_interaction_prepared', reason: 'already_prepared_idempotent' });
      }
    }

    const after = inspectProjectReadiness(ctx);
    return {
      ok: true,
      projectId,
      idempotent: changesApplied.length === 0,
      foundationPreserved: true,
      existingSpecialistsPreserved: after.mages.projectSpecialistIds,
      changesApplied,
      skipped,
      consentInteraction,
      inspection: after
    };
  }

  return { inspectProjectReadiness, reconcileProject };
}
