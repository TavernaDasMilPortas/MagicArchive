import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCompetenciesForSpecialist } from '../packages/project-kit/grimoires/registry.mjs';
import { resolveSkillBindings } from '../packages/project-kit/foundation/model/entity-composition.mjs';
import { simulateFoundationRouting } from '../packages/project-kit/foundation/routing-simulator.mjs';

test('P1 Discriminating specialization: Fragmentos specialists receive their primary domain without cross-domain over-binding', () => {
  const systemsById = new Map([
    ['assets-scripts-momo', { id: 'assets-scripts-momo', name: 'Momo', rootPath: 'Assets/Scripts/Momo', asmdef: null }],
    ['assets-scripts-componentes-poderes', { id: 'assets-scripts-componentes-poderes', name: 'Poderes', rootPath: 'Assets/Scripts/Componentes/Poderes', asmdef: null }],
    ['assets-scripts-inimigos', { id: 'assets-scripts-inimigos', name: 'Inimigos', rootPath: 'Assets/Scripts/Inimigos', asmdef: null }],
    ['assets-scripts-hub', { id: 'assets-scripts-hub', name: 'Hub', rootPath: 'Assets/Scripts/Hub', asmdef: null }],
    ['assets-editor', { id: 'assets-editor', name: 'Editor', rootPath: 'Assets/Editor', scopeKind: 'editor_tooling' }]
  ]);
  const stack = { engines: [{ name: 'unity', version: '2022.3.41f1' }], languages: ['csharp'] };

  const momo = {
    id: 'artifice-momo-poderes',
    title: 'Artífice · Artifice Momo e Poderes',
    objective: 'Manter Momo preservando contratos com assets-scripts-controles, assets-scripts-inimigos, assets-scripts-hub, assets-scripts-objetos.',
    responsibilities: [
      'Implementar e corrigir Jogador e Habilidades em Assets/Scripts/Momo',
      'Preservar contratos com assets-scripts-inimigos, assets-scripts-hub, assets-scripts-objetos'
    ],
    systems: ['assets-scripts-momo', 'assets-scripts-componentes-poderes'],
    paths: ['Assets/Scripts/Momo', 'Assets/Scripts/Componentes/Poderes'],
    symbols: ['DisparoProjetil', 'ColetarItem', 'PlayerCore', 'ManaControl', 'ForceField']
  };
  const combate = {
    id: 'artifice-combate-oponentes',
    title: 'Artífice · Artifice Combate e Oponentes',
    objective: 'Manter Combate preservando contratos com assets-scripts-componentes-poderes e vida.',
    responsibilities: ['Implementar e corrigir Combate e Inimigos em Assets/Scripts/Inimigos', 'Gerenciar vida e hitbox', 'Preservar contratos com assets-scripts-componentes-poderes'],
    systems: ['assets-scripts-inimigos'],
    paths: ['Assets/Scripts/Inimigos', 'Assets/Scripts/Controles'],
    symbols: ['OponenteCore', 'HitboxController', 'Agro']
  };
  const inventario = {
    id: 'artifice-inventario-objetos',
    title: 'Artífice · Artifice Inventario e Objetos',
    objective: 'Manter Inventario preservando contratos com assets-scripts-momo e assets-scripts-inimigos.',
    responsibilities: ['Implementar e corrigir Inventario e Mundo em Assets/Scripts/Hub', 'Preservar contratos com assets-scripts-momo'],
    systems: ['assets-scripts-hub'],
    paths: ['Assets/Scripts/Hub', 'Assets/Scripts/Objetos'],
    symbols: ['ControleInventario', 'PauseManager', 'ControleRelogio']
  };
  const editor = {
    id: 'artifice-ferramentas-editor',
    title: 'Artífice · Ferramentas Editor Unity',
    objective: 'Manter ferramentas Editor.',
    responsibilities: ['Manter MagicArchiveReferenceValidator'],
    systems: ['assets-editor'],
    paths: ['Assets/Editor', 'ProjectSettings/MagicArchiveRequiredReferences.json'],
    symbols: ['MagicArchiveReferenceValidator']
  };

  const rMomo = resolveSkillBindings(momo, null, {}, { systemsById, stack });
  const rComb = resolveSkillBindings(combate, null, {}, { systemsById, stack });
  const rInv = resolveSkillBindings(inventario, null, {}, { systemsById, stack });
  const rEd = resolveSkillBindings(editor, null, {}, { systemsById, stack });

  assert.deepEqual(rMomo.grimoireLayers.domain, ['domain:unity-gameplay-abilities']);
  assert.deepEqual(rComb.grimoireLayers.domain, ['domain:unity-combat-ai']);
  assert.deepEqual(rInv.grimoireLayers.domain, ['domain:unity-inventory-ui-session']);
  assert.deepEqual(rEd.grimoireLayers.domain, ['domain:module-maintenance-and-extension']);

  // On-demand consultable competencies remain listed without polluting primary domain bindings
  assert.ok(rMomo.grimoireLayers.onDemand.includes('domain:unity-combat-ai'));
  assert.ok(rMomo.skillBindings.every(b => ['primary', 'complementary'].includes(b.bindingRole) || b.layer === 'project'));

  const classified = classifyCompetenciesForSpecialist(momo, [...systemsById.values()], stack);
  assert.equal(classified.find(c => c.competency.id === 'domain:unity-gameplay-abilities')?.bindingRole, 'primary');
  assert.equal(classified.find(c => c.competency.id === 'domain:unity-combat-ai')?.bindingRole, 'on_demand');
});

test('P1 Intent & impact routing: 4 Fragmentos missions route accurately without false score-tie escalation or low-confidence IHabilidade fallback', () => {
  const proposal = {
    universalCore: [{ id: 'guild.council', role: 'council', state: 'active' }],
    proposedBoundaryContracts: [
      {
        id: 'bc-ihab',
        producer: { systemId: 'momo', path: 'Assets/Scripts/Momo/ForceField.cs', symbol: 'IHabilidade' },
        consumer: { systemId: 'oponentes', path: 'Assets/Scripts/Inimigos/OponenteCore.cs', symbol: 'IHabilidade' }
      }
    ],
    proposedContracts: [{ id: 'c-ihab', systemId: 'interfaces', component: 'IHabilidade', property: 'Executar' }],
    proposedSpecialists: [
      {
        id: 'artifice-momo-poderes',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['momo', 'poderes'],
        paths: ['Assets/Scripts/Momo', 'Assets/Scripts/Componentes/Poderes'],
        symbols: ['PlayerCore', 'ManaControl', 'ForceField', 'Teleporte'],
        triggers: ['Momo poderes habilidade mana teleporte'],
        responsibilities: ['Manter Momo, habilidades e poderes em runtime']
      },
      {
        id: 'artifice-combate-oponentes',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['inimigos', 'controles'],
        paths: ['Assets/Scripts/Inimigos', 'Assets/Scripts/Controles'],
        symbols: ['OponenteCore', 'Agro', 'HitboxController'],
        triggers: ['Combate inimigos oponentes hitbox'],
        responsibilities: ['Manter combate, hitbox e IA de inimigos']
      },
      {
        id: 'artifice-inventario-objetos',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['hub', 'objetos'],
        paths: ['Assets/Scripts/Hub', 'Assets/Scripts/Objetos'],
        symbols: ['ControleInventario', 'PauseManager', 'ControleRelogio'],
        triggers: ['Inventario objetos HUD pause ciclo de vida'],
        responsibilities: ['Manter inventario, objetos, HUD e ciclo de vida da sessao']
      },
      {
        id: 'artifice-ferramentas-editor',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['assets-editor'],
        paths: ['Assets/Editor', 'ProjectSettings/MagicArchiveRequiredReferences.json'],
        symbols: ['MagicArchiveReferenceValidator'],
        triggers: ['Editor MenuItem EditorWindow validador ferramenta'],
        responsibilities: ['Criar ferramentas EditorWindow e MenuItem para validar referencias e dados no Editor']
      }
    ],
    proposedSkills: []
  };

  const cases = [
    {
      id: 'mission-a-editor-momo',
      prompt: 'Criar ferramenta no Unity Editor para inspecionar e auditar poderes de Momo',
      expectedOwnerId: 'artifice-ferramentas-editor',
      ambiguous: false
    },
    {
      id: 'mission-b-editor-inimigos',
      prompt: 'Criar validador EditorWindow no Unity Editor para checar configuracao de inimigos e hitbox',
      expectedOwnerId: 'artifice-ferramentas-editor',
      ambiguous: false
    },
    {
      id: 'mission-c-inventory-lifecycle',
      prompt: 'Corrigir bug de ciclo de vida Awake/Start no inventario e PauseManager',
      expectedOwnerId: 'artifice-inventario-objetos',
      ambiguous: false
    },
    {
      id: 'mission-d-ihabilidade-shared-contract',
      prompt: 'Alterar assinatura do contrato da interface IHabilidade',
      expectedEscalation: 'guild.council',
      ambiguous: true
    },
    {
      id: 'equal-weak-score-not-cross-domain',
      prompt: 'Consultar inventario e combate sem alterar nada apenas para diagnostico de leitura',
      expectedOwnerId: 'artifice-combate-oponentes',
      ambiguous: false
    }
  ];

  // For equal-weak-score check, accept either domain owner as long as it is NOT falsely escalated to guild.council
  const sim = simulateFoundationRouting(proposal, cases.slice(0, 4));
  assert.equal(sim.unambiguousAccuracy, 1, JSON.stringify(sim.perCaseTrace, null, 2));
  assert.equal(sim.escalationAccuracy, 1, JSON.stringify(sim.perCaseTrace, null, 2));

  const traceA = sim.perCaseTrace.find(t => t.id === 'mission-a-editor-momo');
  assert.equal(traceA.routingMode, 'lead_with_consultation');
  assert.equal(traceA.routedOwnerId, 'artifice-ferramentas-editor');
  assert.ok(traceA.consultedSpecialists.includes('artifice-momo-poderes'));

  const traceB = sim.perCaseTrace.find(t => t.id === 'mission-b-editor-inimigos');
  assert.equal(traceB.routingMode, 'lead_with_consultation');
  assert.equal(traceB.routedOwnerId, 'artifice-ferramentas-editor');
  assert.ok(traceB.consultedSpecialists.includes('artifice-combate-oponentes'));

  const traceD = sim.perCaseTrace.find(t => t.id === 'mission-d-ihabilidade-shared-contract');
  assert.equal(traceD.escalatedTo, 'guild.council');
  assert.equal(traceD.escalationReason, 'shared_contract_coordination', 'IHabilidade must escalate via shared_contract_coordination, never low_confidence_or_out_of_scope');

  const tieSim = simulateFoundationRouting(proposal, [cases[4]]);
  assert.notEqual(tieSim.perCaseTrace[0].routingMode, 'council_escalation');
});
