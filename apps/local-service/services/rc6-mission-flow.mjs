import { fail } from '../../../packages/domain/commands.mjs';
import {
  detectEffectiveCapacity,
  planExecutionWaves
} from '../../../packages/adapter-antigravity/adaptive-executor.mjs';
import { inspectUnityEnvironment } from '../../../packages/portal-unity/rc6-unity-coordinator.mjs';
import {
  exportPortableLibrary,
  resolveGitSyncPolicy
} from '../../../packages/project-kit/portability/git-library-sync.mjs';

function normalizeMissionScope(rawScope) {
  const included = Array.isArray(rawScope?.included) && rawScope.included.length
    ? rawScope.included
    : Array.isArray(rawScope?.allowed) && rawScope.allowed.length
      ? rawScope.allowed
      : ['src'];
  const excluded = Array.isArray(rawScope?.excluded) ? rawScope.excluded : [];
  return { included, excluded };
}

function selectSpecialistsForScope(agents = [], scopeIncluded = []) {
  const active = (Array.isArray(agents) ? agents : []).filter(
    a =>
      a &&
      typeof a.id === 'string' &&
      a.id !== 'guild.archmage' &&
      a.origin !== 'general' &&
      a.layer !== 'general' &&
      (a.state ?? 'active') === 'active'
  );
  if (!scopeIncluded.length) return active;
  const lowered = scopeIncluded.map(s => String(s).toLowerCase());
  const matched = active.filter(a => {
    const paths = Array.isArray(a.paths) ? a.paths : [];
    if (!paths.length) return false;
    return paths.some(p => {
      const lp = String(p).toLowerCase();
      return lowered.some(inc => lp === inc || lp.startsWith(inc + '/') || inc.startsWith(lp + '/'));
    });
  });
  return matched.length ? matched : active;
}

/**
 * Coordinates the unified RC6 end-to-end natural mission lifecycle:
 * startNaturalMission -> presentHomologation -> resumeOrAdjustMission -> archiveAndSyncMission.
 */
export function openRc6MissionFlow({
  missions,
  nativeInteractions,
  projectReconciliation,
  operationalSettings = null,
  rootFor,
  catalogFor,
  configFor = () => ({}),
  dataDir
}) {
  function startNaturalMission(ctx, input = {}) {
    if (!input?.objective || typeof input.objective !== 'string' || !input.objective.trim()) {
      fail('INVALID_INPUT', 'objective is required to start a natural mission');
    }
    const objective = input.objective.trim();
    const scope = normalizeMissionScope(input.scope);
    const idempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
        ? input.idempotencyKey.trim()
        : `natural-${Date.now()}`;
    const requireApproval = input.requireApproval !== false;
    const riskTier = input.riskTier ?? 'R2';

    const root = rootFor(ctx.projectId);
    const cfg = configFor(ctx.projectId) ?? {};
    const readiness = projectReconciliation.inspectProjectReadiness(ctx);
    const catalog = catalogFor(root, ctx.projectId);
    const selectedSpecialists = selectSpecialistsForScope(catalog?.agents ?? [], scope.included);
    const unityStatus = inspectUnityEnvironment({ root });
    const gitPolicy = resolveGitSyncPolicy({
      config: cfg,
      isNewProject: Boolean(input.isNewProject)
    });
    const opSettings = operationalSettings ? operationalSettings.read(ctx)?.settings ?? {} : {};
    const capacityInfo = detectEffectiveCapacity({ settings: opSettings, hostProbe: null });

    const tasks = Array.isArray(input.tasks) ? input.tasks : [];
    const wavePlan = tasks.length
      ? planExecutionWaves({
          tasks,
          mode: input.mode ?? 'hybrid',
          effectiveWorkers: capacityInfo.effectiveWorkers
        })
      : null;

    const mission = missions.create(ctx, { objective, scope }, idempotencyKey);

    let pendingInteraction = null;
    if (requireApproval) {
      const created = nativeInteractions.createInteraction(ctx, {
        idempotencyKey: `mission-approve-${mission.missionId}`,
        missionId: mission.missionId,
        kind: 'mission_approval',
        riskTier,
        proposalRevision: 1,
        title: `Aprovar missão: ${objective.slice(0, 60)}`,
        message: objective,
        payload: {
          missionId: mission.missionId,
          specialists: selectedSpecialists.map(s => s.id),
          waves: wavePlan?.waves?.length ?? 1,
          unityMode: unityStatus.mode
        },
        mandatory: true
      });
      pendingInteraction = created.interaction;
    }

    return {
      mission,
      readiness,
      archmage: { id: 'guild.archmage', role: 'orchestrator', preserved: true },
      selectedSpecialists: selectedSpecialists.map(s => ({ id: s.id, title: s.title || s.id, role: s.role || 'specialist' })),
      wavePlan,
      riskTier,
      capacity: capacityInfo,
      unityStatus,
      gitPolicy,
      pendingInteraction,
      deskProgress: {
        stage: requireApproval ? 'awaiting_approval' : 'ready',
        percent: 15
      }
    };
  }

  function presentHomologation(ctx, input = {}) {
    if (!input?.missionId) fail('INVALID_INPUT', 'missionId is required');
    const mission = missions.read(ctx, input.missionId);
    const summary =
      typeof input.summary === 'string' && input.summary.trim()
        ? input.summary.trim()
        : `Validar entrega da missão: ${mission.objective}`;
    const evidence = Array.isArray(input.verificationEvidence) ? input.verificationEvidence : [];
    const idempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
        ? input.idempotencyKey.trim()
        : `homologation-${mission.missionId}-${Date.now()}`;

    const created = nativeInteractions.createInteraction(ctx, {
      idempotencyKey,
      missionId: mission.missionId,
      kind: 'human_homologation',
      riskTier: 'R2',
      proposalRevision: 1,
      title: `Homologação: ${mission.objective.slice(0, 56)}`,
      message: summary,
      payload: {
        missionId: mission.missionId,
        verificationEvidence: evidence
      },
      mandatory: true
    });

    return {
      mission,
      interaction: created.interaction,
      nic01: {
        mustBeLastToolCall: true,
        persistedBeforePresent: true,
        endTurnNow: true
      },
      deskProgress: {
        stage: 'awaiting_homologation',
        percent: 85
      }
    };
  }

  function resumeOrAdjustMission(ctx, { missionId, interactionId } = {}) {
    if (!missionId || !interactionId) fail('INVALID_INPUT', 'missionId and interactionId are required');
    const mission = missions.read(ctx, missionId);
    const interaction = nativeInteractions.getInteraction(ctx, interactionId);
    if (interaction.missionId && interaction.missionId !== mission.missionId) {
      fail('REVISION_CONFLICT', 'Interaction belongs to another mission', 409);
    }

    if (interaction.state === 'rejected') {
      return {
        missionId: mission.missionId,
        sameMissionPreserved: true,
        resumeAction: 'apply_adjustments_same_mission',
        adjustmentNote: interaction.note || '',
        interactionState: interaction.state,
        deskProgress: { stage: 'adjustments_requested', percent: 60 }
      };
    }

    if (interaction.state === 'approved') {
      return {
        missionId: mission.missionId,
        sameMissionPreserved: true,
        resumeAction: 'ready_to_archive',
        interactionState: interaction.state,
        deskProgress: { stage: 'approved_for_archive', percent: 95 }
      };
    }

    return {
      missionId: mission.missionId,
      sameMissionPreserved: true,
      resumeAction: 'awaiting_human_decision',
      interactionState: interaction.state,
      deskProgress: { stage: 'awaiting_decision', percent: 50 }
    };
  }

  function archiveAndSyncMission(
    ctx,
    {
      missionId,
      interactionId,
      learnedKnowledge = [],
      missionExperience = null,
      libraryData = {},
      confirmMigration = false,
      isNewProject = true
    } = {}
  ) {
    if (ctx?.kind !== 'local_user' || ctx?.principalId !== 'local-user') {
      fail('POLICY_DENIED', 'Local creator authority required to archive mission and update portable library', 403);
    }
    if (!missionId || !interactionId) {
      fail('INVALID_INPUT', 'missionId and interactionId are required');
    }

    const mission = missions.read(ctx, missionId);
    const interaction = nativeInteractions.getInteraction(ctx, interactionId);
    if (interaction.missionId && interaction.missionId !== mission.missionId) {
      fail('REVISION_CONFLICT', 'Interaction belongs to another mission', 409);
    }
    if (interaction.kind !== 'human_homologation' || interaction.state !== 'approved') {
      fail('INTERACTION_REQUIRED', `Approved human_homologation interaction required before archiving (current state: ${interaction.state})`, 409);
    }

    nativeInteractions.consumeInteraction(ctx, interactionId, {
      expectedRevision: interaction.proposalRevision,
      expectedProposalHash: interaction.proposalHash
    });

    const root = rootFor(ctx.projectId);
    const cfg = configFor(ctx.projectId) ?? {};
    const existingKnowledge = Array.isArray(libraryData.knowledge) ? [...libraryData.knowledge] : [];
    const normalizedLearned = Array.isArray(learnedKnowledge) ? learnedKnowledge : [];
    const nextKnowledge = [...existingKnowledge, ...normalizedLearned];

    const existingExp = Array.isArray(libraryData['mission-experiences'])
      ? [...libraryData['mission-experiences']]
      : [];
    const nextExp = missionExperience ? [...existingExp, missionExperience] : existingExp;

    const policy = resolveGitSyncPolicy({ config: cfg, isNewProject });
    const gitLibrarySync = exportPortableLibrary({
      root,
      dataDir,
      projectId: ctx.projectId,
      portableId: cfg.portableId ?? null,
      libraryData: {
        ...libraryData,
        knowledge: nextKnowledge,
        'mission-experiences': nextExp
      },
      policy,
      confirmMigration
    });

    return {
      archived: true,
      missionId: mission.missionId,
      homologationConsumed: true,
      knowledgeCapturedCount: normalizedLearned.length,
      gitLibrarySync,
      deskProgress: {
        stage: 'archived',
        percent: 100
      }
    };
  }

  return {
    startNaturalMission,
    presentHomologation,
    resumeOrAdjustMission,
    archiveAndSyncMission
  };
}
