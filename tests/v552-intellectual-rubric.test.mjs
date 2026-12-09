import test from 'node:test';
import assert from 'node:assert/strict';
import { hash } from '../packages/domain/index.mjs';
import { operationalEntityRubric } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { getCompetency } from '../packages/project-kit/grimoires/registry.mjs';
import { validateRenderedSkillArtifact } from '../packages/project-kit/academy/templates.mjs';

function makeBaseProposal(skillOverrides = {}, specOverrides = {}) {
  const csharp = getCompetency('tech:csharp');
  const univ = getCompetency('universal:knowledge-and-verification');
  const validBindings = [
    { skillId: univ.id, layer: 'universal', version: univ.version, contentHash: univ.contentHash, provenance: univ.provenance, resolution: univ.resolution },
    { skillId: csharp.id, layer: 'technology', version: csharp.version, contentHash: csharp.contentHash, provenance: csharp.provenance, resolution: csharp.resolution }
  ];
  const spec = {
    id: 'artifice-combat',
    role: 'builder',
    title: 'Artífice · Combat',
    systems: ['combat'],
    paths: ['Assets/Scripts/Combat'],
    symbols: ['CombatController', 'Hitbox'],
    responsibilities: ['Manter combate e hitboxes em Assets/Scripts/Combat'],
    boundaries: ['Não editar UI diretamente'],
    triggers: ['Alteração em Assets/Scripts/Combat ou CombatController'],
    mandatoryCheckers: ['knowledge-integrity'],
    grimoireLayers: { universal: [univ.id], technology: [csharp.id], domain: [], project: ['artifice-combat'] },
    skillBindings: validBindings,
    ...specOverrides
  };
  const skill = {
    id: 'artifice-combat',
    role: 'builder',
    title: 'Artífice · Combat',
    objective: 'Manter e construir fluxos de combate em Assets/Scripts/Combat preservando CombatController e Hitbox.',
    allowedScope: { systems: ['combat'], paths: ['Assets/Scripts/Combat'], keySymbols: ['CombatController', 'Hitbox'] },
    whenToUse: ['Alterações em Assets/Scripts/Combat ou no símbolo CombatController e Hitbox.'],
    whenNotToUse: ['Tarefas restritas ao módulo de inventário ou UI fora de Assets/Scripts/Combat.'],
    architecturalContext: ['Domínio Combat em Assets/Scripts/Combat com símbolos CombatController e Hitbox.'],
    extensionStrategy: ['Estender novos ataques como módulos desacoplados atrás de contrato de Hitbox em Assets/Scripts/Combat.'],
    knownPitfalls: ['Hitbox sem filtro de owner causa auto-acerto; verificar ciclo Awake/Start antes de ler dependências.'],
    intellectualProfile: {
      technologyKnowledge: ['C# 9.0 compatível com Unity 2022.3 LTS'],
      constructiveCapability: ['Projetar novos ataques modulares respeitando Hitbox'],
      diagnosticCapability: ['Isolar auto-acerto e colisões duplicadas por janela de invulnerabilidade']
    },
    preconditions: ['Inspecionar CombatController e Hitbox em Assets/Scripts/Combat antes de editar.'],
    procedure: [
      'Inspecionar declaração e chamadores de CombatController em Assets/Scripts/Combat.',
      'Validar Hitbox e executar verificador knowledge-integrity registrando limitações de Editor.'
    ],
    concreteScenarios: [
      {
        situation: 'Correção de dano duplicado em CombatController e Hitbox',
        validAction: 'Inspecionar janela de colisão de Hitbox e validar caso reproduzível em CombatController.',
        invalidAction: 'Ignorar filtro de owner ou declarar runtime aprovado sem execução real.'
      },
      {
        situation: 'Construção de nova habilidade de ataque em Assets/Scripts/Combat',
        validAction: 'Projetar novo componente modular consumindo contrato de Hitbox com caso de teste para acerto único.',
        invalidAction: 'Duplicar switch monolítico em CombatController ou editar UI fora do escopo.'
      }
    ],
    requiredVerifications: ['knowledge-integrity'],
    acceptanceCriteria: ['Verificador knowledge-integrity executado com saída observada.'],
    limitationsAndEscalation: ['Análise estática não comprova PlayMode no Unity Editor; escalar quando necessário.'],
    grimoireLayers: { universal: [univ.id], technology: [csharp.id], domain: [], project: ['artifice-combat'] },
    skillBindings: validBindings,
    rollbackPlan: 'Reverter apenas alterações próprias via patch sem tocar módulos alheios.',
    ...skillOverrides
  };
  return {
    universalCore: [
      { id: 'guild.archmage', role: 'coordinator' },
      { id: 'guild.herald', role: 'reporter' },
      { id: 'guild.chronicler', role: 'walkthrough' },
      { id: 'guild.cartographer', role: 'gdd' },
      { id: 'guild.guardian', role: 'checker' },
      { id: 'guild.council', role: 'council' }
    ],
    proposedSpecialists: [spec],
    proposedSkills: [skill],
    systemDossiers: [{ systemId: 'combat', responsibilities: ['Combate'], summary: 'Sistema de combate' }],
    knowledgeModel: {
      systems: [{ id: 'combat', rootPath: 'Assets/Scripts/Combat', fileCount: 3, keySymbols: [{ name: 'CombatController' }, { name: 'Hitbox' }], lifecycleHooks: ['Awake'] }],
      boundaryContracts: []
    },
    semanticReviewRecords: []
  };
}

test('M5: rubric exposes 7 independent intellectual dimensions without using word count as primary metric', () => {
  const res = operationalEntityRubric(makeBaseProposal());
  const dims = res.intellectualAssessment.dimensions;
  assert.equal(res.intellectualAssessment.usesWordCountAsPrimaryMetric, false);
  for (const key of ['contextualGrounding', 'technologicalDepth', 'constructiveRepertoire', 'diagnosticCapability', 'verificationRigor', 'knowledgeAvailability', 'artifactOperationalUtility']) {
    assert.equal(dims[key], 10, `Expected dimension ${key} === 10`);
  }
  assert.equal(res.weightedBreakdown.roleCompleteness.score10, 10);
});

test('M5: detects hash-without-content, unresolvable bindings, generic boilerplate, superficial enumeration and weak constructive repertoire', () => {
  // 1. Hash without content (ID-only SHA-256)
  const hashOnly = operationalEntityRubric(makeBaseProposal({
    skillBindings: [
      { skillId: 'universal:knowledge-and-verification', layer: 'universal', version: '1.0.0', contentHash: hash('universal:knowledge-and-verification:v1'), sourcePath: null }
    ]
  }));
  assert.ok(hashOnly.findings.some(f => f.code === 'V552_HASH_WITHOUT_CONTENT'));
  assert.ok(hashOnly.intellectualAssessment.dimensions.knowledgeAvailability < 10);

  // 2. Unresolvable competency reference
  const unresolvable = operationalEntityRubric(makeBaseProposal({
    skillBindings: [
      { skillId: 'tech:ghost-framework', layer: 'technology', version: '1.0.0', contentHash: hash('ghost'), sourcePath: null }
    ]
  }));
  assert.ok(unresolvable.findings.some(f => f.code === 'V552_UNRESOLVABLE_COMPETENCY_BINDING'));

  // 3. Superficially complete & verbose generic entity (high word count, zero operational depth)
  const filler = 'arquivo '.repeat(80);
  const superficial = operationalEntityRubric(makeBaseProposal({
    procedure: [
      `Seguir boas praticas e manter codigo limpo nos arquivos: ${filler}`,
      `Testar mudancas e verificar tudo conforme necessario em: ${filler}`
    ],
    extensionStrategy: [],
    intellectualProfile: null,
    concreteScenarios: [
      { situation: 'Manutenção A', validAction: 'Validar tudo OK.', invalidAction: 'Sem detalhes.' },
      { situation: 'Manutenção B', validAction: 'Verificar tudo OK.', invalidAction: 'Fazer errado.' }
    ]
  }));
  assert.ok(superficial.findings.some(f => f.code === 'V55_SUPERFICIAL_ENTITY_ENUMERATION'));
  assert.ok(superficial.findings.some(f => f.code === 'V55_GENERIC_SKILL_BOILERPLATE'));
  assert.ok(superficial.findings.some(f => f.code === 'V552_WEAK_CONSTRUCTIVE_REPERTOIRE'));
  assert.ok(superficial.intellectualAssessment.dimensions.constructiveRepertoire < 7);
});

test('M4/M5: validateRenderedSkillArtifact catches missing architectural/grimoire sections and full competency duplication', () => {
  const base = makeBaseProposal().proposedSkills[0];
  const brokenMd = '# Artífice\n\n## Objetivo\nManter combate.\n';
  const brokenCheck = validateRenderedSkillArtifact(base, brokenMd);
  assert.equal(brokenCheck.valid, false);
  assert.ok(brokenCheck.missingSections.includes('## Contexto Arquitetural'));
  assert.ok(brokenCheck.missingSections.includes('## Camadas do Grimório e Competências Vinculadas'));
  assert.ok(brokenCheck.missingBindings.includes('tech:csharp'));

  const duplicatedMd = [
    '## Objetivo\nManter.',
    '## Modelo Mental e Fundamentos\nDuplicado.',
    '## Referências Técnicas Confiáveis\nDuplicado.'
  ].join('\n');
  const dupCheck = validateRenderedSkillArtifact(base, duplicatedMd);
  assert.ok(dupCheck.duplicatedCompetencyBodies.includes('full_grimoire_body_duplicated'));
});
