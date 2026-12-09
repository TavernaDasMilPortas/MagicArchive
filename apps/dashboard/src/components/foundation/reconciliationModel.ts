export type FileReconciliationChoice = 'preserve_existing' | 'apply_proposed';

export interface ReconciliationDecisions {
  fileDecisions: Record<string, FileReconciliationChoice>;
  applyAgentsMd: boolean;
  archiveSupersededSkills: string[];
  upgradeSkillIds: string[];
  upgradeRuleIds: string[];
}

export interface PreviewFile {
  relativePath: string;
  kind: string;
  candidateId?: string;
  action: string;
  reconciliationDecision?: FileReconciliationChoice;
  requiresHumanDecision?: boolean;
  baseHash?: string | null;
  managedHash?: string | null;
  nextHash?: string | null;
  customizedExternally?: boolean;
  diffSummary: string;
  beforeText?: string | null;
  afterText?: string | null;
  archivePath?: string;
  reversible?: boolean;
}

export interface LegacyDeactivationItem {
  entityId: string;
  supersededBy?: string | null;
  supersededByAll?: string[];
  supersessionRelation?: string;
  hostDiscoveryPath: string;
  archivePath: string;
  archiveMetadataPath: string;
  hostCompetitionActive: boolean;
  baseHash?: string | null;
  requiresHumanApproval: boolean;
  reversible: boolean;
  approvedForDeactivation: boolean;
  restoreProcedure: string;
}

export interface PreviewReconciliation {
  advisories?: PreviewFile[];
  preservedHumanCustomizations?: Array<{ relativePath: string; action: string; diffSummary: string }>;
  supersededLegacyEntities?: Array<{
    id: string;
    supersededBy?: string | null;
    supersededByAll?: string[];
    supersessionRelation?: string;
    skillPath?: string | null;
  }>;
  legacyDeactivationPlan?: LegacyDeactivationItem[];
  pendingHumanDecisions?: Array<{
    relativePath: string;
    action: string;
    diffSummary: string;
    entityId?: string;
    supersededBy?: string | null;
    archivePath?: string;
  }>;
  reconciliationDecisionsApplied?: Partial<ReconciliationDecisions>;
}

export interface PreviewData {
  proposalVersion?: number;
  proposalHash?: string;
  previewHash?: string;
  hasConflicts?: boolean;
  baseHashes?: Record<string, string | null>;
  files: PreviewFile[];
  conflicts?: PreviewFile[];
  reconciliation?: PreviewReconciliation;
}

export interface DecisionInvalidationResult {
  decisions: ReconciliationDecisions;
  invalidated: boolean;
  reason?: 'proposal_changed' | 'base_hash_changed';
  invalidatedPaths: string[];
}

export interface ReconciliationConsequences {
  blockingConflicts: PreviewFile[];
  decidedCustomFiles: PreviewFile[];
  filesToCreate: PreviewFile[];
  filesToUpdate: PreviewFile[];
  filesPreserved: PreviewFile[];
  existingRules: PreviewFile[];
  existingSkills: PreviewFile[];
  supersededSkills: LegacyDeactivationItem[];
  agentsEntry: PreviewFile | null;
  agentsMdStatus: 'not_applicable' | 'preserve_or_skip' | 'create_approved' | 'reconcile_preserving_human';
  archivedSupersededCount: number;
}

export interface EligibilityResult {
  allowed: boolean;
  reasons: string[];
}

export function emptyReconciliationDecisions(): ReconciliationDecisions {
  return {
    fileDecisions: {},
    applyAgentsMd: false,
    archiveSupersededSkills: [],
    upgradeSkillIds: [],
    upgradeRuleIds: []
  };
}

export function hasAnyReconciliationDecision(decisions: ReconciliationDecisions): boolean {
  return (
    Object.keys(decisions.fileDecisions).length > 0 ||
    decisions.applyAgentsMd === true ||
    decisions.archiveSupersededSkills.length > 0 ||
    decisions.upgradeSkillIds.length > 0 ||
    decisions.upgradeRuleIds.length > 0
  );
}

export function sanitizeReconciliationPayload(decisions: ReconciliationDecisions): ReconciliationDecisions {
  return {
    fileDecisions: { ...decisions.fileDecisions },
    applyAgentsMd: Boolean(decisions.applyAgentsMd),
    archiveSupersededSkills: [...new Set(decisions.archiveSupersededSkills)].sort(),
    upgradeSkillIds: [...new Set(decisions.upgradeSkillIds)].sort(),
    upgradeRuleIds: [...new Set(decisions.upgradeRuleIds)].sort()
  };
}

function resolveFileBaseHash(preview: PreviewData, path: string): string | null {
  if (preview.baseHashes && Object.hasOwn(preview.baseHashes, path)) {
    return preview.baseHashes[path] ?? null;
  }
  const inFiles = preview.files.find(f => f.relativePath === path);
  if (inFiles) return inFiles.baseHash ?? null;
  const inAdv = preview.reconciliation?.advisories?.find(f => f.relativePath === path);
  if (inAdv) return inAdv.baseHash ?? null;
  return null;
}

export function invalidateIncompatibleDecisions(
  prevDecisions: ReconciliationDecisions,
  prevPreview: PreviewData | null,
  nextPreview: PreviewData | null
): DecisionInvalidationResult {
  if (!prevPreview || !nextPreview) {
    return { decisions: prevDecisions, invalidated: false, invalidatedPaths: [] };
  }
  const hadAny = hasAnyReconciliationDecision(prevDecisions);
  if (
    prevPreview.proposalHash &&
    nextPreview.proposalHash &&
    prevPreview.proposalHash !== nextPreview.proposalHash
  ) {
    return {
      decisions: emptyReconciliationDecisions(),
      invalidated: hadAny,
      reason: hadAny ? 'proposal_changed' : undefined,
      invalidatedPaths: []
    };
  }

  const invalidatedPaths: string[] = [];
  const nextFileDecisions: Record<string, FileReconciliationChoice> = {};
  for (const [path, choice] of Object.entries(prevDecisions.fileDecisions)) {
    const prevBase = resolveFileBaseHash(prevPreview, path);
    const nextBase = resolveFileBaseHash(nextPreview, path);
    const nextExists = nextPreview.files.some(f => f.relativePath === path);
    if (!nextExists || prevBase !== nextBase) {
      invalidatedPaths.push(path);
    } else {
      nextFileDecisions[path] = choice;
    }
  }

  let nextApplyAgentsMd = prevDecisions.applyAgentsMd;
  if (prevDecisions.applyAgentsMd) {
    const prevAgentsBase = resolveFileBaseHash(prevPreview, 'AGENTS.md');
    const nextAgentsBase = resolveFileBaseHash(nextPreview, 'AGENTS.md');
    if (prevAgentsBase !== nextAgentsBase) {
      nextApplyAgentsMd = false;
      invalidatedPaths.push('AGENTS.md');
    }
  }

  const nextUpgradeRuleIds = prevDecisions.upgradeRuleIds.filter(id => {
    const prevRule = prevPreview.files.find(f => f.kind === 'academy_rule' && f.candidateId === id);
    const nextRule = nextPreview.files.find(f => f.kind === 'academy_rule' && f.candidateId === id);
    if (!nextRule || !prevRule || (prevRule.baseHash ?? null) !== (nextRule.baseHash ?? null)) {
      invalidatedPaths.push(nextRule?.relativePath ?? prevRule?.relativePath ?? `.agents/rules/${id}.md`);
      return false;
    }
    return true;
  });

  const nextUpgradeSkillIds = prevDecisions.upgradeSkillIds.filter(id => {
    const prevSkill = prevPreview.files.find(f => f.kind === 'academy_skill' && f.candidateId === id);
    const nextSkill = nextPreview.files.find(f => f.kind === 'academy_skill' && f.candidateId === id);
    if (!nextSkill || !prevSkill || (prevSkill.baseHash ?? null) !== (nextSkill.baseHash ?? null)) {
      invalidatedPaths.push(nextSkill?.relativePath ?? prevSkill?.relativePath ?? `.agents/skills/${id}/SKILL.md`);
      return false;
    }
    return true;
  });

  const nextArchiveSuperseded = prevDecisions.archiveSupersededSkills.filter(id => {
    const prevLeg = prevPreview.reconciliation?.legacyDeactivationPlan?.find(p => p.entityId === id);
    const nextLeg = nextPreview.reconciliation?.legacyDeactivationPlan?.find(p => p.entityId === id);
    if (!nextLeg || !nextLeg.hostCompetitionActive || !prevLeg || (prevLeg.baseHash ?? null) !== (nextLeg.baseHash ?? null)) {
      invalidatedPaths.push(nextLeg?.hostDiscoveryPath ?? prevLeg?.hostDiscoveryPath ?? id);
      return false;
    }
    return true;
  });

  const uniquePaths = [...new Set(invalidatedPaths)];
  return {
    decisions: {
      fileDecisions: nextFileDecisions,
      applyAgentsMd: nextApplyAgentsMd,
      archiveSupersededSkills: nextArchiveSuperseded,
      upgradeSkillIds: nextUpgradeSkillIds,
      upgradeRuleIds: nextUpgradeRuleIds
    },
    invalidated: uniquePaths.length > 0,
    reason: uniquePaths.length > 0 ? 'base_hash_changed' : undefined,
    invalidatedPaths: uniquePaths
  };
}

export function summarizeReconciliationConsequences(
  preview: PreviewData | null,
  decisions: ReconciliationDecisions
): ReconciliationConsequences {
  if (!preview) {
    return {
      blockingConflicts: [],
      decidedCustomFiles: [],
      filesToCreate: [],
      filesToUpdate: [],
      filesPreserved: [],
      existingRules: [],
      existingSkills: [],
      supersededSkills: [],
      agentsEntry: null,
      agentsMdStatus: 'not_applicable',
      archivedSupersededCount: 0
    };
  }

  const blockingConflicts = Array.isArray(preview.conflicts)
    ? preview.conflicts
    : preview.files.filter(
        f =>
          f.action === 'conflict_customized' ||
          (f.kind === 'document_or_config' && Boolean(f.customizedExternally) && !f.reconciliationDecision)
      );

  const decidedCustomFiles = preview.files.filter(
    f =>
      f.kind === 'document_or_config' &&
      (Boolean(f.reconciliationDecision) || Object.hasOwn(decisions.fileDecisions, f.relativePath))
  );

  const filesToCreate = preview.files.filter(f => f.action === 'create' || f.action === 'create_approved');
  const filesToUpdate = preview.files.filter(f =>
    ['update', 'apply_approved_reconciliation', 'update_approved_skill', 'update_approved_rule'].includes(f.action)
  );
  const filesPreserved = preview.files.filter(f =>
    ['preserve_existing_doc', 'preserve_existing_skill', 'preserve_existing_rule'].includes(f.action)
  );
  const existingRules = preview.files.filter(f => f.kind === 'academy_rule' && f.baseHash !== null && f.baseHash !== undefined);
  const existingSkills = preview.files.filter(f => f.kind === 'academy_skill' && f.baseHash !== null && f.baseHash !== undefined);
  const supersededSkills = (preview.reconciliation?.legacyDeactivationPlan ?? []).filter(
    p => p.hostCompetitionActive
  );

  const agentsEntry =
    preview.files.find(f => f.relativePath === 'AGENTS.md') ??
    preview.reconciliation?.advisories?.find(f => f.relativePath === 'AGENTS.md') ??
    null;

  let agentsMdStatus: ReconciliationConsequences['agentsMdStatus'] = 'not_applicable';
  if (agentsEntry) {
    if (!decisions.applyAgentsMd) {
      agentsMdStatus = 'preserve_or_skip';
    } else if (agentsEntry.baseHash == null) {
      agentsMdStatus = 'create_approved';
    } else {
      agentsMdStatus = 'reconcile_preserving_human';
    }
  }

  const archivedSupersededCount = supersededSkills.filter(s =>
    decisions.archiveSupersededSkills.includes(s.entityId)
  ).length;

  return {
    blockingConflicts,
    decidedCustomFiles,
    filesToCreate,
    filesToUpdate,
    filesPreserved,
    existingRules,
    existingSkills,
    supersededSkills,
    agentsEntry,
    agentsMdStatus,
    archivedSupersededCount
  };
}

export function evaluateApprovalEligibility(params: {
  readOnly: boolean;
  busy: string | null;
  jobActive: boolean;
  guidancePending: boolean;
  session: {
    stage?: string;
    humanDecision?: { decision?: string } | null;
    qualityReport?: { foundationSummary?: { eligibleForApproval?: boolean } };
  } | null;
  proposal: { proposalHash?: string } | null;
  preview: PreviewData | null;
  decisions: ReconciliationDecisions;
  consequencesConfirmed: boolean;
}): EligibilityResult {
  const reasons: string[] = [];
  if (params.readOnly) reasons.push('Modo somente leitura ativo.');
  if (params.busy) reasons.push('Operação em andamento.');
  if (params.jobActive) reasons.push('Há uma revisão persistente em andamento.');
  if (params.guidancePending) reasons.push('Delimitação guiada pendente.');
  if (!params.session || !['composition', 'rolled_back'].includes(params.session.stage ?? '')) {
    reasons.push('A sessão não está em estágio aprovável.');
  }
  if (['request_changes', 'defer', 'reject'].includes(params.session?.humanDecision?.decision ?? '')) {
    reasons.push('Decisão do criador bloqueia aprovação até reabertura.');
  }
  if (!params.session?.qualityReport?.foundationSummary?.eligibleForApproval) {
    reasons.push('Relatório de qualidade ainda não está elegível para aprovação.');
  }
  if (!params.preview || !params.preview.previewHash) {
    reasons.push('Prévia de materialização indisponível.');
  } else {
    if (!params.proposal?.proposalHash || params.preview.proposalHash !== params.proposal.proposalHash) {
      reasons.push('Hash da prévia não corresponde à proposta atual.');
    }
    const consequences = summarizeReconciliationConsequences(params.preview, params.decisions);
    if (params.preview.hasConflicts || consequences.blockingConflicts.length > 0) {
      reasons.push(
        `Existem ${Math.max(1, consequences.blockingConflicts.length)} conflito(s) bloqueante(s) sem decisão explícita.`
      );
    }
  }
  if (!params.consequencesConfirmed) {
    reasons.push('Confirme o resumo de consequências antes de aprovar.');
  }
  return { allowed: reasons.length === 0, reasons };
}

export function evaluateMaterializationEligibility(params: {
  readOnly: boolean;
  busy: string | null;
  jobActive: boolean;
  guidancePending: boolean;
  session: {
    stage?: string;
    approval?: { proposalHash?: string; previewHash?: string } | null;
  } | null;
  proposal: { proposalHash?: string } | null;
  preview: PreviewData | null;
  materializeConfirmed: boolean;
}): EligibilityResult {
  const reasons: string[] = [];
  if (params.readOnly) reasons.push('Modo somente leitura ativo.');
  if (params.busy) reasons.push('Operação em andamento.');
  if (params.jobActive) reasons.push('Há uma revisão persistente em andamento.');
  if (params.guidancePending) reasons.push('Delimitação guiada pendente.');
  if (params.session?.stage !== 'approval') {
    reasons.push('Aprove a proposta antes de materializar.');
  }
  if (!params.preview || !params.preview.previewHash) {
    reasons.push('Prévia de materialização indisponível.');
  } else {
    if (!params.proposal?.proposalHash || params.preview.proposalHash !== params.proposal.proposalHash) {
      reasons.push('Hash da prévia não corresponde à proposta atual.');
    }
    if (params.session?.approval?.proposalHash !== params.proposal?.proposalHash) {
      reasons.push('Aprovação registrada pertence a outra versão da proposta.');
    }
    if (params.session?.approval?.previewHash !== params.preview.previewHash) {
      reasons.push('A prévia mudou desde a aprovação; revise e aprove novamente antes de materializar.');
    }
    if (params.preview.hasConflicts) {
      reasons.push('Existem conflitos bloqueantes não resolvidos na prévia.');
    }
  }
  if (!params.materializeConfirmed) {
    reasons.push('Confirme explicitamente a materialização após a aprovação.');
  }
  return { allowed: reasons.length === 0, reasons };
}
