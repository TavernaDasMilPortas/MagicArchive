import { id, hash } from '../../domain/index.mjs';

export const ROLES = Object.freeze({
  coordinator: {
    role: 'coordinator',
    title: 'Arquimago',
    family: 'arquimago',
    defaultKind: 'skill',
    description: 'Coordenação de planos ponderados, seleção de contexto e delegação cooperativa.'
  },
  discipline: {
    role: 'discipline',
    title: 'Mestra',
    family: 'conselho',
    defaultKind: 'skill',
    description: 'Parecer técnico de arquitetura e contratos entre sistemas.'
  },
  builder: {
    role: 'builder',
    title: 'Construtora',
    family: 'artifice',
    defaultKind: 'skill',
    description: 'Implementação especializada em escopo delimitado por sistema.'
  },
  checker: {
    role: 'checker',
    title: 'Guardião',
    family: 'guardiao',
    defaultKind: 'skill',
    description: 'Verificações determinísticas, contratos e detecção de regressões.'
  },
  reporter: {
    role: 'reporter',
    title: 'Relatora',
    family: 'arauto',
    defaultKind: 'skill',
    description: 'Síntese de evidências, critérios pendentes e fechamento proporcional.'
  },
  walkthrough: {
    role: 'walkthrough',
    title: 'Cronista',
    family: 'escriva',
    defaultKind: 'skill',
    description: 'Registro de walkthrough técnico e alterações observadas.'
  },
  gdd: {
    role: 'gdd',
    title: 'Cartógrafa',
    family: 'escriva',
    defaultKind: 'skill',
    description: 'Mapeamento de impacto em GDD, dossiês e fronteiras de sistemas.'
  },
  decree: {
    role: 'decree',
    title: 'Decreto Arcano',
    family: 'decreto',
    defaultKind: 'rule',
    description: 'Regra versionada aprovada para prevenir reincidência de incidentes.'
  }
});

const ALLOWED_KINDS = new Set(['skill', 'agent', 'rule', 'workflow', 'decree']);

function validateRelativeSafePath(p) {
  if (typeof p !== 'string' || !p.trim() || p.includes('..') || p.startsWith('/') || /^[a-zA-Z]:/.test(p) || p.includes('\\')) {
    throw new Error('Unsafe relative path in template spec: ' + p);
  }
  return p.trim();
}

function listField(arr, emptyFallback = '- (nenhum declarado; requer revisão com evidências)') {
  return Array.isArray(arr) && arr.length ? arr.map(x => `- ${String(x)}`).join('\n') : emptyFallback;
}

function numberedField(arr, emptyFallback = '1. (procedimento ainda não especificado; consultar dossiê do sistema antes de agir)') {
  return Array.isArray(arr) && arr.length
    ? arr.map((x, idx) => `${idx + 1}. ${String(x)}`).join('\n')
    : emptyFallback;
}

function formatConcreteScenarios(spec) {
  if (Array.isArray(spec.concreteScenarios) && spec.concreteScenarios.length) {
    return spec.concreteScenarios
      .map((sc, i) => {
        if (typeof sc === 'string') return `- ${sc}`;
        return [
          `### Cenário ${i + 1}: ${sc.situation ?? 'Situação de escopo'}`,
          `- **Ação válida:** ${sc.validAction ?? '(não especificada)'}`,
          `- **Ação inválida / risco:** ${sc.invalidAction ?? '(não especificada)'}`
        ].join('\n');
      })
      .join('\n\n');
  }
  if (spec.validExample || spec.invalidExample) {
    return [
      `- **Conforme:** ${spec.validExample ?? '(não informado)'}`,
      `- **Violação:** ${spec.invalidExample ?? '(não informado)'}`
    ].join('\n');
  }
  return '- (nenhuma situação concreta vinculada a símbolos/evidências; preencher via revisão semântica)';
}

function formatKnowledgeRefs(spec) {
  const refs = Array.isArray(spec.knowledgeToConsult) ? spec.knowledgeToConsult : [];
  const docRefs = refs.map(r => {
    if (typeof r === 'string') return `- \`${r}\` (ler via MCP \`ler_conhecimento\` ou \`get_system_context\`)`;
    return `- \`${r.id ?? r.path}\` (\`${r.path ?? r.id}\`) — ${r.hint ?? 'consultar seletivamente via MCP'}`;
  });
  if (!docRefs.length && spec.dossier) {
    docRefs.push(`- \`${spec.dossier}\` (recuperar apenas seções pertinentes via MCP \`ler_conhecimento\` / \`get_system_context\`, sem duplicar conteúdo aqui)`);
  }
  return docRefs.length ? docRefs.join('\n') : '- (nenhum dossiê vinculado; usar `buscar_conhecimento` sob demanda)';
}

function formatGrimoireBindings(spec) {
  const layers = spec.grimoireLayers ?? null;
  const bindings = Array.isArray(spec.skillBindings) ? spec.skillBindings : [];
  if (!layers && !bindings.length) {
    return '- (nenhuma camada de grimório vinculada; executar recomposição/recuperação)';
  }
  const lines = [];
  if (layers) {
    for (const layerName of ['universal', 'technology', 'domain', 'project']) {
      const ids = Array.isArray(layers[layerName]) ? layers[layerName] : [];
      if (ids.length) lines.push(`- **Camada \`${layerName}\`:** ${ids.map(id => `\`${id}\``).join(', ')}`);
    }
  }
  for (const b of bindings) {
    const shortHash = b.contentHash ? String(b.contentHash).slice(0, 12) : 'sem-hash';
    const src = b.provenance?.source ?? b.sourcePath ?? 'grimoire-registry';
    const tool = b.resolution?.mcpTool ?? 'ler_conhecimento';
    lines.push(`- \`${b.skillId}\` (\`${b.layer}\`, v${b.version ?? '1.0.0'}, sha256:\`${shortHash}\`, origem: \`${src}\`) — recuperar sob demanda via \`${tool}(id: "${b.skillId}")\``);
  }
  lines.push('- _Nota: Conteúdos universais, tecnológicos e de domínio não são duplicados neste SKILL.md; são carregados sob demanda por ID e verificados por hash._');
  return lines.join('\n');
}

function formatSentinels(spec) {
  const related = Array.isArray(spec.relatedReusedDefinitions) ? spec.relatedReusedDefinitions : [];
  const sentinels = related.filter(id => String(id).toLowerCase().includes('sentinela') || String(id).toLowerCase().includes('guardiao'));
  if (!sentinels.length) return null;
  return sentinels.map(id => `- \`${id}\` — recuperar checklist sob demanda via \`ler_conhecimento(id: "${id}")\``).join('\n');
}

export function validateRenderedSkillArtifact(skillDef, renderedMarkdown) {
  const md = String(renderedMarkdown ?? '');
  const missingSections = [];
  const missingBindings = [];
  const duplicatedCompetencyBodies = [];

  const requireHeading = (heading, required) => {
    if (required && !md.includes(heading)) missingSections.push(heading);
  };

  requireHeading('## Objetivo', Boolean(skillDef?.objective));
  requireHeading('## Quando utilizar', Array.isArray(skillDef?.whenToUse) && skillDef.whenToUse.length > 0);
  requireHeading('## Quando não utilizar', Array.isArray(skillDef?.whenNotToUse) && skillDef.whenNotToUse.length > 0);
  requireHeading('## Contexto Arquitetural', Array.isArray(skillDef?.architecturalContext) && skillDef.architecturalContext.length > 0);
  requireHeading('## Estratégia de Extensão e Construção', Array.isArray(skillDef?.extensionStrategy) && skillDef.extensionStrategy.length > 0);
  requireHeading('## Armadilhas Conhecidas e Diagnóstico', Array.isArray(skillDef?.knownPitfalls) && skillDef.knownPitfalls.length > 0);
  requireHeading('## Camadas do Grimório e Competências Vinculadas', Boolean(skillDef?.grimoireLayers || skillDef?.skillBindings?.length));
  requireHeading('## Procedimento acionável', Array.isArray(skillDef?.procedure) && skillDef.procedure.length > 0);
  requireHeading('## Situações concretas', Array.isArray(skillDef?.concreteScenarios) && skillDef.concreteScenarios.length > 0);
  requireHeading('## Verificações necessárias', Array.isArray(skillDef?.requiredVerifications) && skillDef.requiredVerifications.length > 0);
  requireHeading('## Plano de reversão', Boolean(skillDef?.rollbackPlan));

  for (const item of skillDef?.architecturalContext ?? []) {
    const probe = String(item).slice(0, 32);
    if (probe && !md.includes(probe)) {
      missingSections.push(`architecturalContext:${probe}`);
      break;
    }
  }
  for (const item of skillDef?.extensionStrategy ?? []) {
    const probe = String(item).slice(0, 32);
    if (probe && !md.includes(probe)) {
      missingSections.push(`extensionStrategy:${probe}`);
      break;
    }
  }
  for (const item of skillDef?.knownPitfalls ?? []) {
    const probe = String(item).slice(0, 32);
    if (probe && !md.includes(probe)) {
      missingSections.push(`knownPitfalls:${probe}`);
      break;
    }
  }

  for (const b of skillDef?.skillBindings ?? []) {
    if (!md.includes(b.skillId)) missingBindings.push(b.skillId);
    if (b.contentHash && !md.includes(String(b.contentHash).slice(0, 12))) {
      missingBindings.push(`${b.skillId}:hash`);
    }
  }

  // Ensure universal/technology competency full bodies are not duplicated verbatim into each specialist SKILL.md
  if (md.includes('## Modelo Mental e Fundamentos') && md.includes('## Referências Técnicas Confiáveis')) {
    duplicatedCompetencyBodies.push('full_grimoire_body_duplicated');
  }

  return {
    valid: missingSections.length === 0 && missingBindings.length === 0 && duplicatedCompetencyBodies.length === 0,
    missingSections,
    missingBindings,
    duplicatedCompetencyBodies,
    bytes: Buffer.byteLength(md, 'utf8')
  };
}

function resolveDecreeFrontmatter(spec, candidateId, description, paths) {
  const hostCaps = spec.hostCapabilities ?? {};
  const supportedTriggers = Array.isArray(hostCaps.supportedRuleTriggers)
    ? new Set(hostCaps.supportedRuleTriggers)
    : new Set(['always_on', 'glob', 'model_decision', 'manual']);

  let trigger = String(spec.hostTriggerMode ?? spec.trigger ?? (paths.length ? 'glob' : 'always_on'));
  if (!supportedTriggers.has(trigger)) {
    trigger = supportedTriggers.has('always_on') ? 'always_on' : 'manual';
  }

  const lines = ['---', `trigger: ${trigger}`];
  if (trigger === 'glob') {
    const globs = Array.isArray(spec.globs) && spec.globs.length
      ? spec.globs
      : paths.map(p => (p.includes('*') || p.includes('.')) ? p : `${p.replace(/\/$/, '')}/**/*`);
    if (globs.length) {
      lines.push('globs:');
      for (const g of globs) lines.push(`  - ${JSON.stringify(String(g))}`);
    }
  }
  lines.push(`description: ${JSON.stringify(description.replace(/\r?\n/g, ' '))}`);
  lines.push(`id: ${candidateId}`);
  lines.push('---');
  return lines.join('\n');
}

export function renderTemplate(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Template specification required');
  const candidateId = id(spec.candidateId ?? spec.id, 'candidateId');
  const roleKey = spec.role ?? 'checker';
  const roleMeta = ROLES[roleKey];
  if (!roleMeta) throw new Error('Unsupported template role: ' + roleKey);

  const targetKind = spec.targetKind ?? roleMeta.defaultKind;
  if (!ALLOWED_KINDS.has(targetKind)) throw new Error('Unsupported targetKind: ' + targetKind);

  const title = String(spec.title ?? roleMeta.title).trim();
  if (!title) throw new Error('Template title required');

  const description = String(spec.description ?? spec.objective ?? spec.reason ?? roleMeta.description).trim();
  const scope = spec.scope === 'general' ? 'general' : 'project';
  const paths = (Array.isArray(spec.paths) ? spec.paths : []).map(validateRelativeSafePath);
  const competencies = Array.isArray(spec.competencies) ? spec.competencies.map(String) : [];
  const triggers = Array.isArray(spec.triggers) ? spec.triggers.map(String) : [];
  const whenToUse = Array.isArray(spec.whenToUse) && spec.whenToUse.length ? spec.whenToUse.map(String) : triggers;
  const whenNotToUse = Array.isArray(spec.whenNotToUse) ? spec.whenNotToUse.map(String) : [];
  const exclusions = Array.isArray(spec.exclusions) ? spec.exclusions.map(String) : [];
  const systems = Array.isArray(spec.systems) ? spec.systems.map(String) : [];
  const keySymbols = Array.isArray(spec.keySymbols) ? spec.keySymbols.map(String) : [];
  const preconditions = Array.isArray(spec.preconditions) ? spec.preconditions.map(String) : [];
  const procedure = Array.isArray(spec.procedure) ? spec.procedure.map(String) : [];
  const contractsToPreserve = Array.isArray(spec.contractsToPreserve) ? spec.contractsToPreserve.map(String) : [];
  const requiredVerifications = Array.isArray(spec.requiredVerifications)
    ? spec.requiredVerifications.map(String)
    : Array.isArray(spec.mandatoryCheckers)
    ? spec.mandatoryCheckers.map(String)
    : [];
  const acceptance = Array.isArray(spec.acceptanceCriteria)
    ? spec.acceptanceCriteria.map(String)
    : Array.isArray(spec.acceptance)
    ? spec.acceptance.map(String)
    : spec.acceptance
    ? [String(spec.acceptance)]
    : [];
  const architecturalContext = Array.isArray(spec.architecturalContext) ? spec.architecturalContext.map(String) : [];
  const extensionStrategy = Array.isArray(spec.extensionStrategy) ? spec.extensionStrategy.map(String) : [];
  const knownPitfalls = Array.isArray(spec.knownPitfalls) ? spec.knownPitfalls.map(String) : [];
  const limitationsAndEscalation = Array.isArray(spec.limitationsAndEscalation) ? spec.limitationsAndEscalation.map(String) : [];
  const sentinelBlock = formatSentinels(spec);
  const evidenceIds = Array.isArray(spec.evidenceIds) ? spec.evidenceIds.map(String) : [];
  const rollbackPlan = String(spec.rollbackPlan ?? 'Reverter operação registrada no journal da Academia sem alterar arquivos alheios.').trim();
  const generatorVersion = String(spec.generatorVersion ?? '0.8.0');

  const files = [];
  const portableNote = targetKind === 'agent'
    ? 'Formato portável para revisão humana; confirmar suporte e discovery nativo de definições de agente no host Antigravity antes de declarar ativação.'
    : 'Materialização compatível com estrutura local `.agents/` (discovery no host depende de validação real).';

  if (targetKind === 'skill') {
    const allowedScopeLines = [
      ...paths.map(p => `- Caminho: \`${p}\``),
      ...(systems.length ? [`- Sistemas: ${systems.map(s => `\`${s}\``).join(', ')}`] : []),
      ...(keySymbols.length ? [`- Símbolos principais: ${keySymbols.map(s => `\`${s}\``).join(', ')}`] : [])
    ];
    const skillMd = [
      '---',
      `name: ${candidateId}`,
      `description: ${JSON.stringify(description.replace(/\r?\n/g, ' '))}`,
      `generatorVersion: ${generatorVersion}`,
      '---',
      '',
      `# ${title} (${roleMeta.title})`,
      '',
      `- **ID:** \`${candidateId}\``,
      `- **Escopo:** \`${scope}\``,
      `- **Família / Papel:** \`${roleMeta.family}\` / \`${roleMeta.role}\``,
      '',
      '## Objetivo',
      description,
      '',
      '## Quando utilizar',
      listField(whenToUse, '- (gatilhos de uso não especificados; validar aplicabilidade antes de acionar)'),
      '',
      '## Quando não utilizar',
      listField([...whenNotToUse, ...exclusions], '- (nenhuma exclusão explícita registrada)'),
      '',
      '## Escopo permitido',
      allowedScopeLines.length ? allowedScopeLines.join('\n') : '- (nenhum caminho ou símbolo vinculado)',
      '',
      '## Competências',
      listField(competencies),
      '',
      '## Camadas do Grimório e Competências Vinculadas',
      formatGrimoireBindings(spec),
      '',
      '## Contexto Arquitetural',
      listField(architecturalContext, '- Consultar fronteiras e consumidores no dossiê do sistema via MCP.'),
      '',
      '## Estratégia de Extensão e Construção',
      listField([
        ...extensionStrategy,
        ...((spec.intellectualProfile?.constructiveCapability ?? []).filter(x => !extensionStrategy.includes(x)))
      ], '- Estender de forma modular preservando contratos públicos e testes reproduzíveis.'),
      '',
      '## Armadilhas Conhecidas e Diagnóstico',
      listField(knownPitfalls, '- Inspecionar ciclo de vida, serialização e consumidores antes de editar.'),
      '',
      '## Conhecimentos que devem ser consultados',
      formatKnowledgeRefs(spec),
      ...(sentinelBlock ? ['', '## Sentinelas e Revisores Sob Demanda', sentinelBlock] : []),
      '',
      '## Pré-condições',
      listField(preconditions, '- Consultar contexto mínimo do sistema via MCP antes de editar.'),
      '',
      '## Procedimento acionável',
      numberedField(procedure),
      '',
      '## Situações concretas',
      formatConcreteScenarios(spec),
      '',
      '## Contratos que devem ser preservados',
      listField(contractsToPreserve, '- (nenhum contrato específico registrado; verificar dossiê do sistema)'),
      '',
      '## Verificações necessárias',
      listField(requiredVerifications, '- `knowledge-integrity` (verificação determinística mínima)'),
      '',
      '## Critérios de aceite',
      listField(acceptance, '- (critérios de aceite não especificados)'),
      '',
      '## Limitações e condições de escalonamento',
      listField(limitationsAndEscalation, '- Escalar ao coordenador caso o impacto ultrapasse o escopo permitido.'),
      ...(evidenceIds.length ? ['', '## Evidências vinculadas', listField(evidenceIds.map(e => `\`${e}\``))] : []),
      '',
      '## Plano de reversão',
      rollbackPlan,
      ''
    ].join('\n');
    files.push({
      relativePath: `.agents/skills/${candidateId}/SKILL.md`,
      content: skillMd
    });
  } else if (targetKind === 'rule' || targetKind === 'decree') {
    const rationale = String(spec.rationale ?? description).trim();
    const expectedBehavior = Array.isArray(spec.expectedBehavior) ? spec.expectedBehavior.map(String) : [];
    const violations = Array.isArray(spec.violations) ? spec.violations.map(String) : [];
    const exceptions = Array.isArray(spec.exceptions) ? spec.exceptions.map(String) : [];
    const verification = String(spec.verification ?? 'Executar verificadores determinísticos aplicáveis e registrar evidências.').trim();
    const concrete = spec.concreteExamples ?? null;
    const exampleLines = concrete
      ? [
          `- **Conforme:** ${concrete.valid ?? '(não informado)'}`,
          `- **Violação:** ${concrete.invalid ?? '(não informado)'}`
        ]
      : spec.validExample || spec.invalidExample
      ? [
          `- **Conforme:** ${spec.validExample ?? '(não informado)'}`,
          `- **Violação:** ${spec.invalidExample ?? '(não informado)'}`
        ]
      : ['- (nenhum exemplo concreto registrado)'];

    const ruleMd = [
      resolveDecreeFrontmatter(spec, candidateId, description, paths),
      '',
      `# ${title}`,
      '',
      `- **ID:** \`${candidateId}\``,
      `- **Tipo:** \`${targetKind}\``,
      `- **Escopo:** ${spec.scopeText ?? `\`${scope}\` (${paths.join(', ') || 'repositório'})`}`,
      '',
      '## Justificativa',
      rationale,
      '',
      '## Gatilho de aplicação e escopo',
      listField([...triggers, ...paths.map(p => `Caminho: \`${p}\``)]),
      '',
      '## Comportamento esperado',
      listField(expectedBehavior, `- ${description}`),
      '',
      '## Violações',
      listField(violations, '- (nenhuma violação típica listada)'),
      '',
      '## Exceções',
      listField(exceptions, '- (nenhuma exceção automática; alterações fora do padrão exigem decisão explícita)'),
      '',
      '## Exemplos pertinentes',
      ...exampleLines,
      '',
      '## Forma de verificação',
      verification,
      ...(evidenceIds.length ? ['', '## Evidências vinculadas', listField(evidenceIds.map(e => `\`${e}\``))] : []),
      '',
      '## Reversão',
      rollbackPlan,
      ''
    ].join('\n');
    files.push({
      relativePath: `.agents/rules/${candidateId}.md`,
      content: ruleMd
    });
  } else if (targetKind === 'workflow') {
    const wfMd = [
      '---',
      `description: ${JSON.stringify(description.replace(/\r?\n/g, ' '))}`,
      '---',
      '',
      `# ${title}`,
      '',
      '## Passos obrigatórios',
      numberedField(procedure.length ? procedure : acceptance),
      '',
      '## Escopo de caminhos',
      listField(paths),
      ''
    ].join('\n');
    files.push({
      relativePath: `.agents/workflows/${candidateId}.md`,
      content: wfMd
    });
  } else if (targetKind === 'agent') {
    const defJson = JSON.stringify({
      schemaVersion: 2,
      id: candidateId,
      role: roleMeta.role,
      family: roleMeta.family,
      title,
      scope,
      description,
      responsibilities: spec.responsibilities ?? [],
      exclusions,
      competencies,
      systems,
      symbols: keySymbols,
      dependencies: spec.dependencies ?? [],
      triggers,
      risks: spec.risks ?? [],
      relatedKnowledge: spec.relatedKnowledge ?? (spec.dossier ? [spec.dossier] : []),
      delegationCriteria: spec.delegationCriteria ?? null,
      mandatoryCheckers: requiredVerifications,
      paths,
      acceptance,
      evidenceIds,
      rollbackPlan,
      note: portableNote
    }, null, 2) + '\n';
    files.push({
      relativePath: `docs/magicarchive/agents/${candidateId}.json`,
      content: defJson
    });
    files.push({
      relativePath: `docs/magicarchive/agents/${candidateId}.md`,
      content: [
        `# ${title}`,
        '',
        portableNote,
        '',
        `- **ID:** \`${candidateId}\``,
        `- **Papel:** \`${roleMeta.role}\``,
        `- **Sistemas:** ${systems.join(', ') || '(nenhum)'}`,
        `- **Símbolos:** ${keySymbols.join(', ') || '(nenhum)'}`,
        '',
        description,
        '',
        '## Responsabilidades',
        listField(spec.responsibilities ?? []),
        '',
        '## Exclusões',
        listField(exclusions),
        ''
      ].join('\n')
    });
  }

  const fileEntries = files.map(f => ({
    relativePath: f.relativePath,
    content: f.content,
    sha256: hash(f.content),
    bytes: Buffer.byteLength(f.content, 'utf8')
  }));

  return {
    candidateId,
    role: roleMeta.role,
    targetKind,
    title,
    scope,
    portableNote,
    files: fileEntries
  };
}
