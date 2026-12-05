import { findSimilarSpecialists } from '../academy/staging.mjs';
import { suggestCheckersWithReasons } from '../checkers/registry.mjs';

function buildFullDefinition(spec) {
  return {
    id: spec.id,
    family: spec.family,
    role: spec.role,
    title: spec.title,
    scope: spec.scope ?? 'project',
    origin: spec.origin ?? 'foundation-proposal',
    entityKind: spec.entityKind ?? 'agent_definition',
    executionMode: spec.executionMode ?? (spec.id === 'guild.archmage' ? 'primary_agent_role' : spec.role === 'coordinator' ? 'colmeia_coordinator' : 'specialist_definition'),
    skillPath: spec.skillPath ?? (spec.scope === 'general' ? null : `.agents/skills/${spec.id}/SKILL.md`),
    objective: spec.objective,
    responsibilities: spec.responsibilities ?? [],
    boundaries: spec.boundaries ?? [],
    competencies: spec.competencies ?? [],
    systems: spec.systems ?? [],
    paths: spec.paths ?? [],
    dependencies: spec.dependencies ?? [],
    relatedSkills: spec.relatedSkills ?? [],
    relatedDecrees: spec.relatedDecrees ?? [],
    delegationCriteria: spec.delegationCriteria ?? 'Delegar apenas quando o escopo envolver arquivos deste sistema e respeitar o limite de 2 trabalhadores.',
    mandatoryCheckers: spec.mandatoryCheckers ?? ['knowledge-integrity'],
    acceptanceCriteria: spec.acceptanceCriteria ?? ['Alterações verificadas por guardiões aplicáveis e revisão proporcional.'],
    dossier: spec.dossier ?? null,
    evidence: spec.evidence ?? [],
    hostAvailability: spec.hostAvailability ?? 'registered_not_confirmed_in_host',
    reusedFromExisting: Boolean(spec.reusedFromExisting)
  };
}

function slugifyId(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'sistema';
}

export function composeGuildProposal(discovery, existingCatalog, _opts = {}) {
  const existingAgents = Array.isArray(existingCatalog?.agents) ? existingCatalog.agents : [];
  const projectAgents = existingAgents.filter(
    a => a.scope === 'project' || a.origin?.includes('colmeia') || a.origin === 'docs/magicarchive/guild-catalog.json'
  );
  const colmeiaPresent = Boolean(discovery.existingAgents?.colmeiaPresent);
  const isUnity = discovery.stack.engines.some(e => e.name === 'unity');
  const affectedPaths = [
    ...discovery.systems.flatMap(s => s.sampleFiles.slice(0, 3)),
    ...discovery.configs.slice(0, 5)
  ];
  const rawGuardians = suggestCheckersWithReasons(
    affectedPaths.length ? affectedPaths : ['docs/'],
    { closing: false }
  );
  const suggestedGuardians = isUnity
    ? rawGuardians
    : rawGuardians.filter(g => !g.checkerId.startsWith('unity-'));
  if (!suggestedGuardians.some(g => g.checkerId === 'regression-incidents') && !discovery.isEmptyProject) {
    suggestedGuardians.push({
      checkerId: 'regression-incidents',
      category: 'regression',
      priority: 2,
      reason: 'Verificação de regressões e incidentes conhecidos no fechamento'
    });
  }

  const universalCore = [];
  const reusedDefinitions = [];
  const proposedSpecialists = [];
  const proposedDecrees = [];

  // 1. Reuse existing project-scoped agents (including full Fragmentos Colmeia)
  for (const a of projectAgents) {
    reusedDefinitions.push(buildFullDefinition({
      id: a.id,
      family: a.family ?? a.role,
      role: a.role,
      title: a.title,
      scope: a.scope,
      origin: a.origin,
      entityKind: a.entityKind ?? 'agent_definition',
      executionMode: a.executionMode,
      skillPath: a.skillPath ?? null,
      hostAvailability: a.hostAvailability,
      objective: a.description || `Preservar especialista existente "${a.title}" do projeto.`,
      responsibilities: [`Atuar em ${(a.paths ?? []).join(', ') || 'escopo declarado no catálogo do projeto'}`],
      boundaries: a.exclusions ?? ['Não alterar sistemas fora dos caminhos declarados.'],
      competencies: a.competencies ?? [],
      systems: a.paths ?? [],
      paths: a.paths ?? [],
      dependencies: a.dependencies ?? [],
      relatedSkills: a.skillPath ? [a.id] : [],
      relatedDecrees: [],
      mandatoryCheckers: a.tests?.length ? a.tests : ['knowledge-integrity'],
      dossier: a.dossier ?? null,
      evidence: [`Importado de ${a.origin}`],
      reusedFromExisting: true
    }));
  }

  // Import pre-configured .agents skills/rules that aren't already represented
  for (const skillPath of discovery.existingAgents?.installedSkills ?? []) {
    const skillId = skillPath.split('/').slice(-2, -1)[0];
    if (!skillId || reusedDefinitions.some(d => d.id === skillId)) continue;
    reusedDefinitions.push(buildFullDefinition({
      id: skillId,
      family: 'skill',
      role: 'skill',
      entityKind: 'skill_only',
      executionMode: 'skill_reference_only',
      skillPath,
      title: `Skill · ${skillId}`,
      scope: 'project',
      origin: skillPath,
      objective: `Preservar skill pré-instalada em ${skillPath} (não convertida automaticamente em mago executável).`,
      responsibilities: [`Executar protocolo definido em ${skillPath} quando referenciada explicitamente`],
      boundaries: ['Não sobrescrever skill existente durante a fundação; não registrar como subagente executável sem definição explícita.'],
      competencies: [skillId],
      paths: [skillPath],
      relatedSkills: [skillId],
      evidence: [`Descoberto em ${skillPath}`],
      reusedFromExisting: true
    }));
  }

  // 2. Universal core roles (reusing Colmeia equivalents; NEVER duplicating coordinator)
  const hasCoordinator = colmeiaPresent || reusedDefinitions.some(d => d.role === 'coordinator' || d.id === 'abelha-rainha' || d.id === 'guild.archmage');
  const universalSpecs = [
    {
      id: 'guild.archmage',
      role: 'coordinator',
      family: 'arquimago',
      title: 'Arquimago',
      executionMode: 'primary_agent_role',
      hostAvailability: 'primary_agent_role',
      skipIf: hasCoordinator,
      objective: 'Atuar como papel do agente principal no Antigravity coordenando a Biblioteca Arcana, análise semântica e delegação cooperativa sem sobreposição.',
      responsibilities: ['Consultar inventário e contexto mínimo', 'Registrar revisão semântica da fundação', 'Decompor planos e delegar apenas quando justificável'],
      boundaries: ['Papel do agente principal no host (ou definição instalada se explícita); nunca criar 2º coordenador quando houver Colmeia'],
      competencies: ['planejamento', 'arquitetura', 'delegacao'],
      mandatoryCheckers: ['knowledge-integrity'],
      evidence: ['Papel universal obrigatório de coordenação']
    },
    {
      id: 'guild.herald',
      role: 'reporter',
      family: 'arauto',
      title: 'Relatora',
      skipIf: reusedDefinitions.some(d => d.role === 'reporter' || d.id === 'abelha-relatora'),
      objective: 'Consolidar pareceres, riscos residuais e critérios de aceite ao encerrar missões.',
      responsibilities: ['Verificar evidências independentes', 'Emitir parecer proporcional'],
      boundaries: ['Não validar código sem execução real do guardião'],
      competencies: ['parecer', 'evidencia', 'fechamento'],
      mandatoryCheckers: ['regression-incidents'],
      evidence: ['Papel universal de fechamento']
    },
    {
      id: 'guild.chronicler',
      role: 'walkthrough',
      family: 'escriva',
      title: 'Cronista',
      skipIf: reusedDefinitions.some(d => d.role === 'walkthrough' || d.id === 'escriva-cronista'),
      objective: 'Manter walkthroughs e registro histórico coerentes com alterações observadas.',
      responsibilities: ['Atualizar dossiês após mudanças verificadas'],
      boundaries: ['Não inventar comportamento não observado'],
      competencies: ['documentacao', 'changelog', 'walkthrough'],
      mandatoryCheckers: ['knowledge-integrity'],
      evidence: ['Papel universal de crônica']
    },
    {
      id: 'guild.cartographer',
      role: 'gdd',
      family: 'escriva',
      title: 'Cartógrafa',
      skipIf: reusedDefinitions.some(d => d.role === 'gdd' || d.id === 'escriva-cartografa'),
      objective: 'Manter o mapa de fronteiras entre sistemas, dependências e documentos de design.',
      responsibilities: ['Atualizar mapa arquitetônico e impactos entre sistemas'],
      boundaries: ['Não alterar mecânicas ou design sem decisão explícita'],
      competencies: ['cartografia', 'dependencias', 'dossies'],
      mandatoryCheckers: ['knowledge-integrity'],
      evidence: ['Papel universal de cartografia']
    },
    {
      id: 'guild.guardian',
      role: 'checker',
      family: 'guardiao',
      title: 'Guardião',
      skipIf: reusedDefinitions.some(d => d.role === 'checker' || d.id === 'guardiao-referencias'),
      objective: 'Executar verificadores determinísticos e registrar limitações honestas de ambiente.',
      responsibilities: ['Rodar guardiões allowlisted', 'Reportar falhas com arquivo e evidência'],
      boundaries: ['Nunca forjar status passed quando o ambiente estiver indisponível'],
      competencies: ['verificacao', 'contratos', 'regressao'],
      mandatoryCheckers: suggestedGuardians.slice(0, 3).map(g => g.checkerId),
      evidence: ['Papel universal de verificação determinística']
    }
  ];

  for (const u of universalSpecs) {
    if (u.skipIf) continue;
    universalCore.push(buildFullDefinition({
      ...u,
      scope: 'general',
      origin: 'universal-foundation',
      paths: discovery.systems.slice(0, 3).map(s => s.rootPath)
    }));
  }

  // 3. Adaptive project-specific specialists justified by real discovered systems (no fixed count, no narrative by default)
  const significantSystems = discovery.systems.filter(s => s.fileCount >= 2 || Boolean(s.asmdef));
  const maxSpecialists = Math.min(64, Math.max(1, Number(_opts.maxSpecialists ?? 24) || 24));
  const mergedCatalogForSimilarity = [...reusedDefinitions, ...universalCore];
  const omittedSystems = [];

  for (let i = 0; i < significantSystems.length; i++) {
    const sys = significantSystems[i];
    const slug = slugifyId(sys.id ?? sys.name);
    const candidateId = `artifice-${slug}`;
    if (reusedDefinitions.some(d => d.id === candidateId || (d.paths ?? []).some(p => p.toLowerCase() === sys.rootPath.toLowerCase()))) {
      continue;
    }

    const similar = findSimilarSpecialists(mergedCatalogForSimilarity, {
      role: 'builder',
      title: `Artífice · ${sys.name}`,
      competencies: [slug, ...(isUnity ? ['unity'] : [])],
      paths: [sys.rootPath]
    });
    if (similar.some(m => m.score >= 6)) continue;

    if (proposedSpecialists.length >= maxSpecialists) {
      omittedSystems.push({ id: sys.id, name: sys.name, rootPath: sys.rootPath, reason: `Limite maxSpecialists (${maxSpecialists}) atingido` });
      continue;
    }

    const sysCheckers = suggestCheckersWithReasons(sys.sampleFiles, { closing: false }).map(c => c.checkerId);
    const specialist = buildFullDefinition({
      id: candidateId,
      family: 'artifice',
      role: 'builder',
      title: `Artífice · ${sys.name}`,
      objective: `Manter e evoluir o sistema ${sys.name} preservando seus contratos e dependências.`,
      responsibilities: [
        `Implementar e corrigir módulos em ${sys.rootPath}`,
        `Preservar contratos com ${sys.dependencies.join(', ') || 'sistemas vizinhos'}`
      ],
      boundaries: [`Não modificar diretamente código fora de ${sys.rootPath} sem coordenação.`],
      competencies: [slug, ...discovery.stack.languages],
      systems: [sys.id],
      paths: [sys.rootPath],
      dependencies: sys.dependencies,
      relatedSkills: [candidateId],
      relatedDecrees: isUnity ? ['decree-unity-meta-integrity'] : ['decree-verify-before-close'],
      mandatoryCheckers: sysCheckers.length ? sysCheckers : ['knowledge-integrity'],
      acceptanceCriteria: [
        `Todos os verificadores aplicáveis (${sysCheckers.join(', ') || 'knowledge-integrity'}) executados após mudança.`,
        `Dossiê docs/magicarchive/dossiers/${slug}.md revisado.`
      ],
      dossier: `docs/magicarchive/dossiers/${slug}.md`,
      evidence: [
        `Sistema detectado com ${sys.fileCount} arquivos em ${sys.rootPath}`,
        ...(sys.asmdef ? [`Assembly Definition: ${sys.asmdef}`] : []),
        ...(sys.entryPoints.length ? [`Pontos de entrada: ${sys.entryPoints.slice(0, 3).join(', ')}`] : [])
      ]
    });
    proposedSpecialists.push(specialist);
  }

  // Add specialized Unity Guardian only when Unity multi-system or .asmdef/.meta structure is confirmed
  if (isUnity && significantSystems.length >= 2 && !reusedDefinitions.some(d => d.id.includes('guardiao-unity'))) {
    proposedSpecialists.push(buildFullDefinition({
      id: 'guardiao-unity-contratos',
      family: 'guardiao',
      role: 'checker',
      title: 'Guardião · Contratos Unity',
      objective: 'Proteger GUIDs .meta, dependências .asmdef, referências serializadas e execução EditMode/PlayMode autorizada.',
      responsibilities: ['Verificar duplicidade de GUIDs', 'Detectar ciclos de .asmdef', 'Sinalizar riscos de SerializeField'],
      boundaries: ['Nunca executar Unity batchmode sem autorização explícita no projeto'],
      competencies: ['unity', 'guid', 'asmdef', 'serialized-references'],
      systems: significantSystems.map(s => s.id),
      paths: ['Assets', 'ProjectSettings'],
      dependencies: [],
      relatedSkills: ['guardiao-unity-contratos'],
      relatedDecrees: ['decree-unity-meta-integrity'],
      mandatoryCheckers: ['unity-duplicate-guid', 'unity-asmdef-dependencies', 'unity-contract-json'],
      acceptanceCriteria: ['Checkers estáticos aprovados e limitações de Unity Editor registradas honestamente.'],
      dossier: 'docs/magicarchive/architecture-map.json',
      evidence: [`Projeto Unity detectado (versão ${discovery.stack.engines.find(e => e.name === 'unity')?.version ?? 'desconhecida'}) com ${significantSystems.length} sistemas`]
    }));
  }

  // 4. Propose Decrees grounded in discovered stack
  if (isUnity) {
    proposedDecrees.push({
      id: 'decree-unity-meta-integrity',
      title: 'Preservar GUIDs .meta e Contratos Serializados Unity',
      reason: 'Evitar quebra de referências em prefabs e cenas durante edições em Assets/.',
      paths: ['Assets', 'ProjectSettings']
    });
  }
  proposedDecrees.push({
    id: 'decree-verify-before-close',
    title: 'Encerramento Proporcional com Evidência Independente',
    reason: 'Separar marcos relatados pelo agente de validações executadas por guardiões ou usuário.',
    paths: ['docs/']
  });

  // 5. Generate initial system dossier drafts separating facts, intentions & hypotheses
  const reviewedCommit = discovery.git.headCommit ?? 'nogit';
  const systemDossiers = significantSystems.map(sys => {
    const slug = slugifyId(sys.id ?? sys.name);
    const incoming = discovery.dependencyGraph.edges.filter(e => e.to === sys.id).map(e => e.from);
    const outgoing = discovery.dependencyGraph.edges.filter(e => e.from === sys.id).map(e => e.to);
    return {
      systemId: sys.id,
      slug,
      title: `Dossiê · ${sys.name}`,
      dossierPath: `docs/magicarchive/dossiers/${slug}.md`,
      reviewedCommit,
      observedFacts: [
        `Diretório raiz observado: ${sys.rootPath} (${sys.fileCount} arquivo(s) de código).`,
        ...(sys.asmdef ? [`Assembly Definition identificado: ${sys.asmdef}.`] : []),
        ...(sys.entryPoints.length ? [`Pontos de entrada observados: ${sys.entryPoints.join(', ')}.`] : ['Nenhum ponto de entrada padrão identificado por nome.']),
        `Testes detectados neste escopo: ${sys.testFiles.length}.`
      ],
      documentedIntentions: discovery.docs
        .filter(d => !d.path.startsWith('docs/magicarchive/dossiers/'))
        .slice(0, 3)
        .map(d => `Referência documental existente: ${d.title} (${d.path}).`),
      hypotheses: [
        ...(sys.testFiles.length === 0 ? ['Hipótese de risco: ausência de testes locais aumenta chance de regressão silenciosa.'] : []),
        ...(outgoing.length > 0 ? [`Acoplamento sugerido pelas importações com: ${outgoing.join(', ')}.`] : [])
      ],
      dependencies: { incoming, outgoing },
      paths: [sys.rootPath],
      sampleFiles: sys.sampleFiles
    };
  });

  // 6. Determine proportional initial library profile
  const totalVisibleAgents = reusedDefinitions.length + universalCore.length + proposedSpecialists.length;
  const libraryProfile = discovery.isEmptyProject || totalVisibleAgents <= 4
    ? 'compact'
    : totalVisibleAgents <= 9
    ? 'standard'
    : 'expanded';

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    colmeiaPreserved: colmeiaPresent,
    libraryProfile,
    universalCore,
    reusedDefinitions,
    proposedSpecialists,
    selectedGuardians: suggestedGuardians,
    proposedDecrees,
    systemDossiers,
    omittedSystems,
    completeness: discovery.completeness,
    architectureMap: {
      reviewedCommit,
      stack: discovery.stack,
      nodes: discovery.dependencyGraph.nodes,
      edges: discovery.dependencyGraph.edges
    },
    risksAndGaps: discovery.risksAndGaps
  };
}
