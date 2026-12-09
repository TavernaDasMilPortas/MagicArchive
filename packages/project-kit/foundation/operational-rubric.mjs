// Structural + automated intellectual heuristics (never equivalent to human review or runtime proof).
import { verifyCompetencyBinding } from '../grimoires/registry.mjs';
import { renderTemplate, validateRenderedSkillArtifact } from '../academy/templates.mjs';
import { analyzeImpact } from '../context/impact.mjs';
import { buildContextPack } from '../context/select.mjs';

const text = v => typeof v === 'string' && v.trim().length > 0;
const strings = v => Array.isArray(v) ? v.filter(text) : [];
const unique = v => new Set(strings(v).map(x => x.trim().toLowerCase())).size;
const protectedPath = p => {
  const s = String(p).replaceAll('\\', '/').replace(/\/$/, '').toLowerCase();
  return ['.agents', '.agents/plugins', '.agents/plugins/magicarchive'].includes(s) ||
    s.startsWith('.agents/plugins/magicarchive/') ||
    s.startsWith('.agents/.magicarchive-plugin-');
};

const GENERIC_BOILERPLATE_PHRASES = [
  'seguir boas praticas',
  'seguir boas práticas',
  'follow best practices',
  'manter codigo limpo',
  'manter código limpo',
  'verificar tudo',
  'testar mudancas',
  'testar mudanças',
  'sem detalhes',
  'contrato completo com evidencias independentes',
  'referencia ausente ou alteracao fora do escopo',
  'implementar melhorias gerais',
  'refatorar conforme necessario'
];

function normalizeTokens(val) {
  return String(val ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9_./-]+/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 3);
}

function collectGroundingTokens(specialist, sys, dossiers) {
  const tokens = new Set();
  const addAll = arr => {
    for (const item of arr ?? []) {
      for (const t of normalizeTokens(item)) tokens.add(t);
    }
  };
  addAll(specialist.paths);
  addAll(specialist.symbols);
  addAll(specialist.systems);
  addAll(sys?.files);
  addAll(sys?.sampleFiles);
  addAll((sys?.keySymbols ?? []).map(k => k.qualifiedName ?? k.name));
  addAll((sys?.invariants ?? []).flatMap(i => [i.component, i.property]));
  for (const d of dossiers) {
    addAll(d.entryPoints);
    addAll(d.keySymbols?.map?.(k => k.qualifiedName ?? k.name) ?? d.keySymbols);
  }
  return tokens;
}

// A limited security review is never a sufficient structural approval.
// This is a review coverage gate, not a vulnerability detector or runtime test.
export function securityBoundaryReviewFindings(proposal) {
  const records = new Map((proposal.semanticReviewRecords ?? []).map(r => [r.entityId, r]));
  const out = [];
  for (const c of proposal.knowledgeModel?.boundaryContracts ?? proposal.proposedBoundaryContracts ?? []) {
    if (c.claimRole !== 'security_risk') continue;
    const r = records.get('boundary:' + c.id);
    const paths = [...new Set([c.producer?.path, c.consumer?.path].filter(text))];
    if (r?.status !== 'reviewed' || !paths.length || paths.some(p => !(/^[a-f0-9]{64}$/.test(r.evidenceHashes?.[p] ?? '')))) {
      out.push({
        entityId: c.id,
        entityKind: 'boundary_contract',
        code: 'V5_SECURITY_REVIEW_INCOMPLETE',
        blocking: true,
        message: 'Risco de segurança exige revisão semântica sem lacuna de compreensão, com evidência atual dos dois endpoints. Runtime e aprovação humana continuam separados.'
      });
    }
  }
  return out;
}

export function verifyOperationalCompetencyDelivery(proposal, { maxBytes = 24000 } = {}) {
  const builders = (proposal?.proposedSpecialists ?? []).filter(
    s => ['builder', 'specialist', 'constructor'].includes(s.role) &&
      s.entityKind !== 'skill_only' &&
      !['superseded', 'historical'].includes(s.lifecycleState) &&
      s.routingEligible !== false
  );
  const model = proposal?.knowledgeModel ?? {};
  const systems = (model.systems ?? []).length
    ? model.systems
    : builders.flatMap(b => (b.systems ?? []).map((sid, idx) => {
        const rp = b.paths?.[idx] ?? b.paths?.[0] ?? null;
        if (!rp) return null;
        return {
          id: sid,
          name: sid,
          rootPath: rp,
          files: [],
          sampleFiles: [],
          dependencies: b.dependencies ?? [],
          investigationState: 'complete'
        };
      }).filter(Boolean));

  const report = {
    stack: model.stack ?? {},
    systems: systems.map(s => ({
      ...s,
      files: s.files?.length ? s.files : (s.sampleFiles?.length ? s.sampleFiles : [s.rootPath])
    })),
    git: { headCommit: model.reviewedCommit ?? '0'.repeat(40) },
    inventory: { files: [] },
    completeness: model.completeness ?? { truncated: false },
    dependencyGraph: {
      edges: (model.dependencies ?? []).map(d => ({
        from: d.from,
        to: d.to,
        kind: d.kind ?? 'static_code_dependency',
        confidence: d.confidence ?? 'observed_structural',
        evidenceIds: d.evidenceIds ?? []
      }))
    },
    evidenceIndex: {
      investigationState: model.investigationState ?? 'complete',
      evidences: model.evidences ?? [],
      contractCandidates: model.contracts ?? proposal?.proposedContracts ?? []
    },
    risksAndGaps: []
  };

  const dossiers = proposal?.systemDossiers ?? model.dossiers ?? [];
  const reusedDefinitions = proposal?.reusedDefinitions ?? model.reusedDefinitions ?? [];
  const simulations = [];

  const runScenario = ({ spec, scenarioKind, promptText, missionPaths, expectSingleDomain = false }) => {
    let impact;
    try {
      impact = analyzeImpact(report, missionPaths);
    } catch {
      return;
    }
    const pack = buildContextPack({
      report,
      impact,
      proposalHash: proposal?.proposalHash ?? null,
      specialist: spec,
      prompt: promptText,
      maxBytes,
      reusedDefinitions,
      dossiers
    });

    const bindings = Array.isArray(spec?.skillBindings) ? spec.skillBindings : [];
    const resolvedBindings = bindings.filter(b =>
      verifyCompetencyBinding(b, {
        proposedSkills: proposal?.proposedSkills ?? [],
        reusedDefinitions
      }).valid
    );
    const loadedComps = pack.contextMetrics?.competenciesLoaded ?? [];
    const indispensableOmitted = pack.contextMetrics?.indispensableOmitted ?? [];
    const projectSystemsLoaded = pack.contextMetrics?.projectSystemsLoaded ?? [];
    const pertinentDomainOrTech = loadedComps.filter(c => c.layer === 'domain' || c.layer === 'technology');
    const deliveredDomainIds = loadedComps.filter(c => c.layer === 'domain').map(c => c.id);
    const onDemandDomains = spec?.grimoireLayers?.onDemand ?? [];
    const pollutedOnDemand = expectSingleDomain
      ? deliveredDomainIds.filter(id => onDemandDomains.includes(id))
      : [];

    const hasProjectContext = projectSystemsLoaded.length > 0;
    const deliveryPassed =
      loadedComps.length > 0 &&
      hasProjectContext &&
      pack.indispensableBudgetStatus !== 'insufficient' &&
      pollutedOnDemand.length === 0;

    simulations.push({
      specialistId: spec?.id ?? 'cross-domain',
      scenarioKind,
      missionPath: missionPaths[0],
      missionPaths,
      prompt: promptText,
      packHash: pack.packHash,
      packStatus: pack.status,
      bytesUsed: pack.bytesUsed,
      maxBytes,
      stages: {
        existence: { declaredBindings: bindings.length, passed: spec ? bindings.length > 0 : true },
        resolution: { resolvedBindings: resolvedBindings.length, passed: spec ? resolvedBindings.length > 0 : true },
        pertinence: {
          domainOrTechDelivered: pertinentDomainOrTech.length,
          pollutedOnDemand,
          passed: pertinentDomainOrTech.length > 0 && pollutedOnDemand.length === 0
        },
        delivery: {
          deliveredCount: loadedComps.length,
          projectSystemsLoaded,
          projectContextDelivered: hasProjectContext,
          competenciesDelivered: loadedComps.map(c => ({
            id: c.id,
            layer: c.layer,
            selectionRole: c.selectionRole,
            retrievalMode: c.retrievalMode,
            bytes: c.bytes,
            contentHash: c.contentHash
          })),
          sentinelsDelivered: (pack.contextMetrics?.sentinelsLoaded ?? []).map(s => s.id),
          indispensableBudgetStatus: pack.indispensableBudgetStatus ?? 'complete',
          indispensableOmitted,
          progressiveComplete: pack.progressiveRetrieval?.complete ?? true,
          contractCandidatesLoaded: pack.contextMetrics?.contractCandidatesLoaded ?? 0,
          contractCandidatesOmitted: pack.contextMetrics?.contractCandidatesOmitted ?? 0,
          passed: deliveryPassed
        },
        effectiveUtilization: {
          status: 'not_proven_until_mission_run',
          note: 'Entrega de contexto no Tear Arcano comprovada; utilização efetiva requer execução real de missão.'
        }
      },
      retrievalProof: {
        packHash: pack.packHash,
        competencyIds: loadedComps.map(c => c.id),
        competencyHashes: Object.fromEntries(loadedComps.map(c => [c.id, c.contentHash])),
        projectSystemIds: projectSystemsLoaded
      }
    });
  };

  const primaryPaths = [];
  for (const spec of builders) {
    const ownedSys = report.systems.find(sys => (spec.systems ?? []).includes(sys.id));
    const candidatePath = ownedSys?.sampleFiles?.[0] || ownedSys?.files?.[0] || spec.paths?.[0] || ownedSys?.rootPath;
    if (!candidatePath) continue;
    primaryPaths.push({ spec, ownedSys, candidatePath });

    const isEditorSpec = ownedSys?.scopeKind === 'editor_tooling' || /(?:^|\/)Editor(?:\/|$)/i.test(candidatePath);
    const sysLabel = ownedSys?.name ?? spec.id;
    // Independent, natural, representative scenario (never using full spec.objective which may mention external domains/contracts)
    const naturalPrompt = isEditorSpec
      ? `Criar e validar ferramenta de Editor para ${sysLabel} em ${candidatePath}`
      : `Corrigir comportamento e verificar invariantes de ${sysLabel} em ${candidatePath}`;
    runScenario({
      spec,
      scenarioKind: isEditorSpec ? 'tool_creation' : 'maintenance',
      promptText: naturalPrompt,
      missionPaths: [candidatePath],
      expectSingleDomain: !isEditorSpec
    });
  }

  // Add one representative consultation scenario and one cross-domain scenario when applicable
  if (primaryPaths.length >= 1) {
    const first = primaryPaths[0];
    runScenario({
      spec: first.spec,
      scenarioKind: 'consultation',
      promptText: `Consultar arquitetura, pontos de entrada e dependências de ${first.ownedSys?.name ?? first.spec.id} em ${first.candidatePath}`,
      missionPaths: [first.candidatePath],
      expectSingleDomain: true
    });
  }
  if (primaryPaths.length >= 2) {
    const a = primaryPaths[0];
    const b = primaryPaths[1];
    runScenario({
      spec: null,
      scenarioKind: 'cross_domain',
      promptText: `Alteração transversal coordenando contrato entre ${a.ownedSys?.name ?? a.spec.id} e ${b.ownedSys?.name ?? b.spec.id}`,
      missionPaths: [a.candidatePath, b.candidatePath],
      expectSingleDomain: false
    });
  }

  const starvedMissions = simulations.filter(sim => !sim.stages.delivery.passed);
  const zeroDeliveryMissions = simulations.filter(sim => sim.stages.delivery.deliveredCount === 0);
  const vacuousFailure = builders.length > 0 && simulations.length === 0;
  return {
    schemaVersion: 2,
    maxBytes,
    builderCount: builders.length,
    simulatedCount: simulations.length,
    passed: builders.length === 0 ? true : (!vacuousFailure && starvedMissions.length === 0),
    vacuousFailure,
    ...(vacuousFailure ? { vacuousReason: 'no_valid_operational_scenarios_executed' } : {}),
    zeroDeliveryCount: zeroDeliveryMissions.length,
    starvedCount: starvedMissions.length,
    starvedMissions: starvedMissions.map(s => ({
      specialistId: s.specialistId,
      scenarioKind: s.scenarioKind,
      missionPath: s.missionPath,
      deliveredCount: s.stages.delivery.deliveredCount,
      projectContextDelivered: s.stages.delivery.projectContextDelivered,
      pollutedOnDemand: s.stages.pertinence.pollutedOnDemand,
      indispensableOmitted: s.stages.delivery.indispensableOmitted,
      packStatus: s.packStatus
    })),
    simulations
  };
}

export function operationalEntityRubric(proposal, opts = {}) {
  const findings = securityBoundaryReviewFindings(proposal);
  const builders = (proposal.proposedSpecialists ?? []).filter(s => ['builder', 'specialist', 'constructor'].includes(s.role) && s.entityKind !== 'skill_only');
  const skills = new Map((proposal.proposedSkills ?? []).map(s => [s.id, s]));
  const systems = new Map((proposal.knowledgeModel?.systems ?? []).map(s => [s.id, s]));
  const dossiersBySys = new Map(((proposal.systemDossiers ?? proposal.knowledgeModel?.dossiers ?? []).map(d => [d.systemId, d])));
  const issue = (s, code, message, blocking = true, entityKind = 'specialist') =>
    findings.push({ entityId: s.id, entityKind, code, message, blocking });

  const specScores = [];
  const depthScores = [];
  const actionScores = [];
  const coherenceScores = [];
  const dimBuckets = {
    contextualGrounding: [],
    technologicalDepth: [],
    constructiveRepertoire: [],
    diagnosticCapability: [],
    verificationRigor: [],
    knowledgeAvailability: [],
    artifactOperationalUtility: []
  };
  const superficialEntities = [];

  const OPERATIONAL_ACTION_VERBS_RE = /\b(inspecionar|verificar|validar|conferir|mapear|preservar|testar|executar|registrar|estender|implementar|isolar|escalar|reverter|checar|projetar|construir|criar|inspect|verify|validate|check|map|preserve|test|run|extend|implement|isolate|escalate|rollback|refactor|design|build|create)\b/i;
  const CONSTRUCTIVE_CUE_RE = /\b(nova ferramenta|novo recurso|nova capacidade|extens[aã]o|constru[cç][aã]o|evolu[cç][aã]o|projetar|build|create|new tool|new feature|extend|extension)\b/i;

  for (const s of builders) {
    const paths = strings(s.paths);
    if (!paths.length) issue(s, 'V5_SCOPE_REQUIRED', 'Defina escopo explícito do especialista, fundamentado em sistemas observados.');
    if (paths.some(protectedPath)) issue(s, 'V5_MANAGED_INFRASTRUCTURE_SCOPE', 'Infraestrutura gerenciada do MagicArchive não é responsabilidade autoral de um Artífice do projeto.');
    if (paths.some(p => p === '.' || p === './')) issue(s, 'V5_BROAD_ROOT_SCOPE', 'Escopo raiz exige revisão humana e exclusões específicas; prefira arquivos/diretórios delimitados.', false);
    if (!strings(s.responsibilities).length || !strings(s.boundaries).length) issue(s, 'V5_RESPONSIBILITY_BOUNDARIES', 'Declare responsabilidades e limites de atuação.');
    const owned = (s.systems ?? []).map(id => systems.get(id)).filter(Boolean);
    const count = owned.reduce((n, x) => n + (x.fileCount ?? 0), 0);
    if (count >= 200) issue(s, 'V5_LARGE_SPECIALIST_REVIEW', 'Domínio com ' + count + ' arquivos: justifique coesão ou refine subdomínios; quantidade isolada não determina especialização.', false);

    const sk = skills.get(s.id);
    if (!sk) {
      issue(s, 'V5_OPERATIONAL_SKILL_MISSING', 'Especialista proposto sem skill operacional correspondente.');
      specScores.push(0);
      depthScores.push(0);
      actionScores.push(0);
      coherenceScores.push(0);
      for (const k of Object.keys(dimBuckets)) dimBuckets[k].push(0);
      continue;
    }

    const posTriggers = strings(sk.whenToUse);
    const negTriggers = strings(sk.whenNotToUse);
    if (!posTriggers.length || !negTriggers.length) {
      issue(sk, 'V5_ROUTING_CRITERIA', 'Skill precisa de gatilhos positivos e negativos.', true, 'skill');
    }

    const cases = (sk.concreteScenarios ?? []).filter(c => text(c.situation) && text(c.validAction) && text(c.invalidAction));
    if (unique(cases.map(c => c.situation)) < 2) {
      issue(sk, 'V5_DISTINCT_OPERATIONAL_SCENARIOS', 'Apresente dois cenários distintos com situação, ação válida e ação inválida, vinculados a evidência real. Não duplique exemplos.', true, 'skill');
    }
    if (cases.length >= 2 && (unique(cases.map(c => c.validAction)) < 2 || unique(cases.map(c => c.invalidAction)) < 2)) {
      issue(sk, 'V5_REPEATED_SCENARIO_ACTIONS', 'Ações repetidas entre cenários exigem revisão de especificidade; não confundir texto distinto com competência.', false, 'skill');
    }
    const steps = strings(sk.procedure);
    const verifications = strings(sk.requiredVerifications);
    const criteria = strings(sk.acceptanceCriteria);
    if (unique(steps) < 2 || !criteria.length || !verifications.length) {
      issue(sk, 'V5_ACTION_AND_VERIFICATION', 'Skill precisa de procedimento, critérios de aceite e verificações aplicáveis.', true, 'skill');
    }

    // --- Intellectual Assessment (non-structural indicators, clearly separated from structural gate) ---
    const relatedDossiers = owned.map(sys => dossiersBySys.get(sys.id)).filter(Boolean);
    const grounding = collectGroundingTokens(s, owned[0], relatedDossiers);
    const skillCorpus = [
      ...steps,
      ...cases.flatMap(c => [c.situation, c.validAction, c.invalidAction]),
      ...posTriggers
    ].join(' ').toLowerCase();

    const hitsBoilerplate = GENERIC_BOILERPLATE_PHRASES.some(phrase => skillCorpus.includes(phrase));
    const matchedGrounding = [...grounding].filter(tok => skillCorpus.includes(tok));
    let spScore = 10;
    if (hitsBoilerplate || (grounding.size > 0 && matchedGrounding.length < Math.min(2, grounding.size))) {
      spScore -= hitsBoilerplate ? 5 : 4;
      issue(
        sk,
        'V55_GENERIC_SKILL_BOILERPLATE',
        'Skill pouco fundamentada nos símbolos, caminhos ou contratos observados do domínio; evitar texto genérico.',
        false,
        'skill'
      );
    }
    const posSet = new Set(posTriggers.map(t => t.toLowerCase()));
    const overlapsNeg = negTriggers.some(t => posSet.has(t.toLowerCase()));
    if (overlapsNeg || !negTriggers.some(t => t.trim().length >= 18)) {
      spScore -= 3;
      issue(
        sk,
        'V55_NON_DISCRIMINATING_EXCLUSIONS',
        'Gatilhos negativos (whenNotToUse) insuficientes para evitar captura indevida de missões fora de escopo.',
        false,
        'skill'
      );
    }
    specScores.push(Math.max(0, spScore));

    // Depth: 3-layer grimoire, distinct rich scenarios (>=25 chars valid/invalid actions), limitations & escalation,
    // plus M5 architectural awareness, extension strategy & pitfalls
    let dScore = 10;
    const hasLayers = Boolean(sk.grimoireLayers && (sk.skillBindings?.length ?? 0) >= 2);
    if (!hasLayers) dScore -= 3;
    const shallowScenarios = cases.length < 2 || cases.some(c => c.validAction.trim().length < 20 || c.invalidAction.trim().length < 20);
    if (shallowScenarios) dScore -= 3;
    if (!strings(sk.limitationsAndEscalation).length) dScore -= 2;
    const hasPitfallsOrExtension = strings(sk.knownPitfalls).length > 0 || strings(sk.extensionStrategy).length > 0 || strings(sk.architecturalContext).length > 0;
    if (!hasPitfallsOrExtension && owned.some(sys => (sys.keySymbols?.length ?? 0) > 0 || (sys.lifecycleHooks?.length ?? 0) > 0)) {
      dScore -= 1;
    }
    if (dScore < 7) {
      issue(
        sk,
        'V55_SHALLOW_SKILL_DEPTH',
        'Profundidade limitada: recomende grimório em 3 camadas, ações detalhadas por cenário e limites de escalonamento.',
        false,
        'skill'
      );
    }
    depthScores.push(Math.max(0, dScore));

    // M5: Detect superficially complete but operationally useless entities (file/keyword enumeration without actionable reasoning)
    const stepsWithOperationalReasoning = steps.filter(st => OPERATIONAL_ACTION_VERBS_RE.test(st) && st.trim().length >= 24);
    const isSuperficialEnumeration =
      (steps.length >= 2 && stepsWithOperationalReasoning.length === 0) ||
      (hitsBoilerplate && matchedGrounding.length < 2) ||
      (cases.length >= 2 && cases.every(c => c.validAction.trim().length < 22 && c.invalidAction.trim().length < 22));
    if (isSuperficialEnumeration) {
      superficialEntities.push({
        entityId: s.id,
        reasons: [
          ...(stepsWithOperationalReasoning.length === 0 ? ['procedure_lacks_operational_verbs'] : []),
          ...(hitsBoilerplate ? ['contains_generic_boilerplate'] : []),
          ...(matchedGrounding.length < 2 ? ['weak_domain_grounding'] : [])
        ]
      });
      issue(
        sk,
        'V55_SUPERFICIAL_ENTITY_ENUMERATION',
        'Entidade superficialmente preenchida: procedimento/cenários enumeram arquivos ou texto genérico sem orientação arquitetural acionável.',
        false,
        'skill'
      );
    }

    // Actionability: concrete detailed steps, verifier references, preconditions, rollbackPlan
    let aScore = 10;
    const detailedSteps = steps.filter(st => st.trim().length >= 22);
    if (detailedSteps.length < 2) aScore -= 4;
    if (!strings(sk.preconditions).length) aScore -= 2;
    if (!text(sk.rollbackPlan)) aScore -= 2;
    if (aScore < 7) {
      issue(
        sk,
        'V55_WEAK_ACTIONABILITY',
        'Acionabilidade fraca: passos do procedimento muito curtos ou ausentes de pré-condições/plano de reversão.',
        false,
        'skill'
      );
    }
    actionScores.push(Math.max(0, aScore));

    // Coherence: specialist vs skill scope, verifiers, and dossier consistency
    let cScore = 10;
    const skPaths = new Set(strings(sk.allowedScope?.paths));
    const pathMismatch = paths.length > 0 && skPaths.size > 0 && !paths.some(p => skPaths.has(p));
    const checkerSet = new Set(verifications);
    const spCheckers = strings(s.mandatoryCheckers);
    const verifierMismatch = spCheckers.length > 0 && !spCheckers.some(c => checkerSet.has(c));
    if (pathMismatch || verifierMismatch) {
      cScore -= 5;
      issue(
        s,
        'V55_ENTITY_COHERENCE_MISMATCH',
        'Divergência entre escopo/verificadores do Artífice e da Skill vinculada.',
        false,
        'specialist'
      );
    }
    if (owned.length > 0 && relatedDossiers.length === 0) {
      cScore -= 3;
      issue(s, 'V55_SHALLOW_DOSSIER', 'Sistema owned sem dossiê estruturado correspondente.', false, 'dossier');
    } else if (relatedDossiers.some(d => !strings(d.responsibilities).length && !text(d.summary))) {
      cScore -= 3;
      issue(s, 'V55_SHALLOW_DOSSIER', 'Dossiê estruturado sem responsabilidades nem resumo técnico.', false, 'dossier');
    }
    coherenceScores.push(Math.max(0, cScore));

    // --- V5.5.2 Independent 7-Dimension Intellectual Evaluation (never using word count) ---
    const bindings = Array.isArray(sk.skillBindings) ? sk.skillBindings : (Array.isArray(s.skillBindings) ? s.skillBindings : []);
    let availScore = 10;
    let unresolvableCount = 0;
    let hashWithoutContentCount = 0;
    if (!bindings.length) {
      availScore = 0;
      issue(sk, 'V552_UNRESOLVABLE_COMPETENCY_BINDING', 'Especialista/skill não possui skillBindings verificáveis.', false, 'skill');
    } else {
      for (const b of bindings) {
        const res = verifyCompetencyBinding(b, {
          proposedSkills: proposal.proposedSkills ?? [],
          reusedDefinitions: proposal.reusedDefinitions ?? []
        });
        if (!res.valid) {
          if (res.reason === 'hash_without_content') hashWithoutContentCount += 1;
          else unresolvableCount += 1;
        }
      }
      if (hashWithoutContentCount > 0) {
        availScore -= Math.min(8, hashWithoutContentCount * 4);
        issue(
          sk,
          'V552_HASH_WITHOUT_CONTENT',
          `${hashWithoutContentCount} competência(s) possuem apenas identificador+hash sem conteúdo recuperável.`,
          false,
          'skill'
        );
      }
      if (unresolvableCount > 0) {
        availScore -= Math.min(8, unresolvableCount * 3);
        issue(
          sk,
          'V552_UNRESOLVABLE_COMPETENCY_BINDING',
          `${unresolvableCount} competência(s) vinculada(s) em skillBindings não são recuperáveis nem verificáveis.`,
          false,
          'skill'
        );
      }
    }
    availScore = Math.max(0, availScore);

    // Technological depth: verified technology bindings matching domain/stack
    const techBindings = bindings.filter(b => b.layer === 'technology');
    const validTechBindings = techBindings.filter(b =>
      verifyCompetencyBinding(b, { proposedSkills: proposal.proposedSkills ?? [], reusedDefinitions: proposal.reusedDefinitions ?? [] }).valid
    );
    let techScore = 10;
    if (techBindings.length === 0) {
      techScore -= 5;
      issue(sk, 'V552_MISSING_TECHNOLOGY_COMPETENCY', 'Nenhuma competência tecnológica (layer: technology) vinculada.', false, 'skill');
    } else if (validTechBindings.length < techBindings.length) {
      techScore -= 5;
    }
    if (!(sk.intellectualProfile?.technologyKnowledge?.length)) techScore -= 1;
    techScore = Math.max(0, techScore);

    // Constructive repertoire: ability to build NEW tools/features/systems, not only maintain existing files
    const extItems = strings(sk.extensionStrategy);
    const hasConstructiveScenario = cases.some(c => CONSTRUCTIVE_CUE_RE.test(`${c.situation} ${c.validAction}`));
    const hasConstructiveProfile = Boolean(sk.intellectualProfile?.constructiveCapability?.length);
    let constrScore = 10;
    if (!extItems.length) constrScore -= 4;
    if (!hasConstructiveScenario) constrScore -= 3;
    if (!hasConstructiveProfile) constrScore -= 2;
    if (constrScore < 7) {
      issue(
        sk,
        'V552_WEAK_CONSTRUCTIVE_REPERTOIRE',
        'Repertório construtivo insuficiente: falta estratégia de extensão ou cenário de criação de novas ferramentas/sistemas.',
        false,
        'skill'
      );
    }
    constrScore = Math.max(0, constrScore);

    // Diagnostic capability
    let diagScore = 10;
    if (!strings(sk.knownPitfalls).length) diagScore -= 4;
    if (!strings(sk.intellectualProfile?.diagnosticCapability).length) diagScore -= 2;
    if (cases.every(c => c.invalidAction.trim().length < 20)) diagScore -= 2;
    diagScore = Math.max(0, diagScore);

    // Verification rigor
    let verifScore = 10;
    if (!verifications.length) verifScore -= 4;
    if (!criteria.length) verifScore -= 3;
    if (!text(sk.rollbackPlan)) verifScore -= 2;
    if (!strings(sk.limitationsAndEscalation).length) verifScore -= 1;
    verifScore = Math.max(0, verifScore);

    // Artifact operational utility: validate actual rendered SKILL.md delivered to host
    let artifactScore = 10;
    try {
      const rendered = renderTemplate({
        candidateId: s.id,
        role: s.role,
        targetKind: 'skill',
        title: s.title,
        description: sk.objective ?? s.objective,
        competencies: s.competencies ?? [],
        grimoireLayers: sk.grimoireLayers ?? s.grimoireLayers ?? null,
        skillBindings: bindings,
        intellectualProfile: sk.intellectualProfile ?? null,
        architecturalContext: sk.architecturalContext ?? [],
        extensionStrategy: sk.extensionStrategy ?? [],
        knownPitfalls: sk.knownPitfalls ?? [],
        relatedReusedDefinitions: s.relatedReusedDefinitions ?? [],
        triggers: s.triggers ?? [],
        whenToUse: sk.whenToUse ?? s.triggers ?? [],
        whenNotToUse: sk.whenNotToUse ?? [],
        exclusions: s.boundaries ?? [],
        systems: s.systems ?? [],
        keySymbols: sk.allowedScope?.keySymbols ?? s.symbols ?? [],
        knowledgeToConsult: sk.knowledgeToConsult ?? [],
        preconditions: sk.preconditions ?? [],
        procedure: sk.procedure ?? [],
        concreteScenarios: sk.concreteScenarios ?? [],
        contractsToPreserve: sk.contractsToPreserve ?? [],
        requiredVerifications: sk.requiredVerifications ?? s.mandatoryCheckers ?? [],
        limitationsAndEscalation: sk.limitationsAndEscalation ?? [],
        evidenceIds: sk.evidenceIds ?? s.evidenceIds ?? [],
        dossier: s.dossier,
        paths: s.paths ?? [],
        acceptanceCriteria: sk.acceptanceCriteria ?? s.acceptanceCriteria ?? [],
        rollbackPlan: sk.rollbackPlan
      });
      const md = rendered.files?.[0]?.content ?? '';
      const fidelity = validateRenderedSkillArtifact(sk, md);
      if (fidelity.missingSections.length || fidelity.missingBindings.length) {
        artifactScore -= 4;
        issue(
          sk,
          'V552_ARTIFACT_FIDELITY_GAP',
          `SKILL.md entregue ao host omitiu informações presentes na definição (${[...fidelity.missingSections, ...fidelity.missingBindings].slice(0, 4).join(', ')}).`,
          false,
          'skill'
        );
      }
      if (fidelity.duplicatedCompetencyBodies.length) {
        artifactScore -= 3;
        issue(
          sk,
          'V552_COMPETENCY_DUPLICATION',
          'SKILL.md duplicou conteúdo integral universal/tecnológico em vez de referenciar por ID e recuperar sob demanda.',
          false,
          'skill'
        );
      }
    } catch {
      artifactScore = 4;
    }
    artifactScore = Math.max(0, artifactScore);

    const groundingScore = Math.max(0, spScore - (isSuperficialEnumeration ? 3 : 0));
    dimBuckets.contextualGrounding.push(groundingScore);
    dimBuckets.technologicalDepth.push(techScore);
    dimBuckets.constructiveRepertoire.push(constrScore);
    dimBuckets.diagnosticCapability.push(diagScore);
    dimBuckets.verificationRigor.push(verifScore);
    dimBuckets.knowledgeAvailability.push(availScore);
    dimBuckets.artifactOperationalUtility.push(artifactScore);
  }

  const operationalDelivery = verifyOperationalCompetencyDelivery(proposal, {
    maxBytes: opts?.contextMaxBytes ?? 24000
  });
  for (const sim of operationalDelivery.simulations) {
    if (!sim.stages.delivery.passed) {
      const zeroDelivered = sim.stages.delivery.deliveredCount === 0;
      findings.push({
        entityId: sim.specialistId,
        entityKind: 'specialist',
        code: 'V552_COMPETENCY_DELIVERY_STARVED',
        blocking: zeroDelivered,
        message: zeroDelivered
          ? `Simulação de missão (${sim.missionPath}) entregou 0 competências dentro de ${sim.maxBytes} B; rubrica intelectual não autoriza prontidão operacional.`
          : `Conhecimento indispensável omitido por orçamento (${sim.stages.delivery.indispensableOmitted.join(', ')}) na simulação de ${sim.missionPath}.`
      });
    }
  }

  const robustScore = arr => {
    if (!arr.length) return 10;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const min = Math.min(...arr);
    return Number((mean * 0.4 + min * 0.6).toFixed(2));
  };
  const specificityScore10 = robustScore(specScores);
  const depthScore10 = robustScore(depthScores);
  const actionabilityScore10 = robustScore(actionScores);
  const coherenceScore10 = robustScore(coherenceScores);
  const rawAvail10 = robustScore(dimBuckets.knowledgeAvailability);
  const cappedAvail10 = operationalDelivery.zeroDeliveryCount > 0
    ? Math.min(rawAvail10, 2)
    : operationalDelivery.starvedCount > 0
      ? Math.min(rawAvail10, 6)
      : rawAvail10;
  const dimensions = {
    contextualGrounding: robustScore(dimBuckets.contextualGrounding),
    technologicalDepth: robustScore(dimBuckets.technologicalDepth),
    constructiveRepertoire: robustScore(dimBuckets.constructiveRepertoire),
    diagnosticCapability: robustScore(dimBuckets.diagnosticCapability),
    verificationRigor: robustScore(dimBuckets.verificationRigor),
    knowledgeAvailability: cappedAvail10,
    artifactOperationalUtility: robustScore(dimBuckets.artifactOperationalUtility)
  };
  const dimValues = Object.values(dimensions);
  const intellectualComposite10 = Number((dimValues.reduce((a, b) => a + b, 0) / dimValues.length).toFixed(2));

  const targets = new Set((proposal.semanticReviewRecords ?? []).map(r => r.entityId));
  const buildersCount = Math.max(1, builders.length);
  const scopeIssues = findings.filter(f => ['V5_SCOPE_REQUIRED', 'V5_MANAGED_INFRASTRUCTURE_SCOPE', 'OWNERSHIP_ROOT_CATCHALL', 'OWNERSHIP_WRITE_CONFLICT'].includes(f.code)).length;
  const coherenceIssues = findings.filter(f => ['V55_ENTITY_COHERENCE_MISMATCH', 'V55_SHALLOW_DOSSIER'].includes(f.code)).length;
  const skillStructuralIssues = findings.filter(f => ['V5_OPERATIONAL_SKILL_MISSING', 'V5_ROUTING_CRITERIA', 'V5_DISTINCT_OPERATIONAL_SCENARIOS', 'V5_REPEATED_SCENARIO_ACTIONS', 'V5_ACTION_AND_VERIFICATION'].includes(f.code)).length;
  const intellectualSkillIssues = findings.filter(f => [
    'V55_GENERIC_SKILL_BOILERPLATE',
    'V55_SHALLOW_SKILL_DEPTH',
    'V55_WEAK_ACTIONABILITY',
    'V552_HASH_WITHOUT_CONTENT',
    'V552_UNRESOLVABLE_COMPETENCY_BINDING',
    'V552_ARTIFACT_FIDELITY_GAP',
    'V552_WEAK_CONSTRUCTIVE_REPERTOIRE'
  ].includes(f.code)).length;
  const contractIssues = findings.filter(f => ['V5_SECURITY_REVIEW_INCOMPLETE', 'SECURITY_RISK_AS_INVARIANT'].includes(f.code)).length;
  const routingTriggersCount = builders.filter(b => strings(b.triggers).length > 0 && (skills.get(b.id) ? strings(skills.get(b.id).whenToUse).length > 0 : false)).length;
  const universalRolesPresent = new Set([
    ...(proposal.universalCore ?? proposal.knowledgeModel?.universalCore ?? []).map(u => u.role ?? u.id),
    ...(proposal.reusedDefinitions ?? []).filter(r => ['coordinator', 'reporter', 'walkthrough', 'gdd', 'checker', 'council'].includes(r.role)).map(r => r.role)
  ]);
  const universalCount = universalRolesPresent.size;

  const clamp10 = v => Math.max(0, Math.min(10, Number(v.toFixed(2))));
  const baseCompetency10 = clamp10(10 - skillStructuralIssues * (8 / buildersCount) - intellectualSkillIssues * 2.5 - (operationalDelivery.zeroDeliveryCount > 0 ? 5 : operationalDelivery.starvedCount > 0 ? 2 : 0));
  const competencyBlended10 = builders.length ? clamp10(Math.min(baseCompetency10, intellectualComposite10)) : 10;
  const exclusionPenaltyCount = findings.filter(f => f.code === 'V55_NON_DISCRIMINATING_EXCLUSIONS').length;
  const routingScore10 = clamp10(((routingTriggersCount / buildersCount) * 10) - (exclusionPenaltyCount * 4));

  const weightedBreakdown = {
    scopePrecision: { weight: 25, score10: clamp10(10 - scopeIssues * (10 / buildersCount) - coherenceIssues * 2.5), anchor: 'OwnershipScope explícito sem "." e sem conflitos' },
    competencyDepth: { weight: 25, score10: competencyBlended10, anchor: 'Skills 3 camadas, especificidade em símbolos/caminhos e >=2 cenários acionáveis' },
    contractRigor: { weight: 20, score10: clamp10(10 - contractIssues * 5), anchor: 'Fronteiras classificadas separando risco/dívida de invariante' },
    verificationCoverage: { weight: 15, score10: clamp10((builders.filter(b => strings(b.mandatoryCheckers).length > 0).length / buildersCount) * 10), anchor: 'Verificadores canônicos vinculados sem falsa aprovação' },
    routingClarity: { weight: 10, score10: routingScore10, anchor: 'Gatilhos positivos e negativos discriminantes sem ambiguidade' },
    roleCompleteness: { weight: 5, score10: clamp10(universalCount >= 6 ? 10 : (universalCount / 6) * 10), anchor: 'Papéis universais operacionais (incluindo Conselho)' }
  };
  const weightedScore = Number(Object.values(weightedBreakdown).reduce((acc, d) => acc + (d.score10 / 10) * d.weight, 0).toFixed(2));
  const eliminatoryCodes = new Set(['OWNERSHIP_ROOT_CATCHALL', 'OWNERSHIP_WRITE_CONFLICT', 'V4_SYSTEM_WITHOUT_OWNER', 'V5_MANAGED_INFRASTRUCTURE_SCOPE', 'SECURITY_RISK_AS_INVARIANT', 'V5_SECURITY_REVIEW_INCOMPLETE']);
  const eliminatoryBlockers = findings.filter(f => f.blocking && eliminatoryCodes.has(f.code));
  const rubricPassed = weightedScore >= 85 && eliminatoryBlockers.length === 0 && findings.filter(x => x.blocking).length === 0;

  const intellectualFindingCodes = new Set([
    'V55_GENERIC_SKILL_BOILERPLATE',
    'V55_NON_DISCRIMINATING_EXCLUSIONS',
    'V55_SHALLOW_SKILL_DEPTH',
    'V55_WEAK_ACTIONABILITY',
    'V55_ENTITY_COHERENCE_MISMATCH',
    'V55_SHALLOW_DOSSIER',
    'V55_SUPERFICIAL_ENTITY_ENUMERATION',
    'V552_HASH_WITHOUT_CONTENT',
    'V552_UNRESOLVABLE_COMPETENCY_BINDING',
    'V552_MISSING_TECHNOLOGY_COMPETENCY',
    'V552_WEAK_CONSTRUCTIVE_REPERTOIRE',
    'V552_ARTIFACT_FIDELITY_GAP',
    'V552_COMPETENCY_DUPLICATION'
  ]);

  return {
    profile: 'v5_operational_entities_v1',
    builderCount: builders.length,
    findings,
    blockingCount: findings.filter(x => x.blocking).length,
    warningCount: findings.filter(x => !x.blocking).length,
    reviewRecords: targets.size,
    weightedScore,
    passingThreshold: 85,
    weightedBreakdown,
    eliminatoryBlockers,
    rubricPassed,
    structuralQuality: {
      passed: findings.filter(x => x.blocking).length === 0 && eliminatoryBlockers.length === 0,
      blockingCount: findings.filter(x => x.blocking).length,
      eliminatoryCount: eliminatoryBlockers.length
    },
    intellectualAssessment: {
      specificityScore10,
      depthScore10,
      actionabilityScore10,
      coherenceScore10,
      dimensions,
      compositeScore10: intellectualComposite10,
      usesWordCountAsPrimaryMetric: false,
      automatedIndicatorsOnly: true,
      certifiesIntellectualQuality: false,
      requiresHumanReview: true,
      superficialEntities,
      findings: findings.filter(f => intellectualFindingCodes.has(f.code))
    },
    behavioralQuality: {
      runtimeProof: 'not_inferred',
      note: 'Indicadores estáticos/intelectuais automatizados não comprovam execução nem comportamento em runtime.'
    },
    operationalDelivery,
    operationalReadiness: {
      passed: operationalDelivery.passed && findings.filter(x => x.blocking).length === 0,
      intellectualScore10: intellectualComposite10,
      deliveryPassed: operationalDelivery.passed,
      effectiveUtilization: 'not_proven_until_mission_run'
    },
    intellectualQuality: 'requires_human_review',
    runtimeProof: 'not_inferred',
    securityAssessment: 'requires_semantic_review'
  };
}
