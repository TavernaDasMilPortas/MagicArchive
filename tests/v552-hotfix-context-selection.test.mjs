import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContextPack, verifyContextPack } from '../packages/project-kit/context/select.mjs';
import { analyzeImpact } from '../packages/project-kit/context/impact.mjs';

function makeFragmentosLikeReport(candidateCount = 33) {
  const systems = [
    {
      id: 'assets-scripts-momo',
      name: 'Momo',
      rootPath: 'Assets/Scripts/Momo',
      files: ['Assets/Scripts/Momo/PlayerCore.cs', 'Assets/Scripts/Momo/ManaControl.cs'],
      sampleFiles: ['Assets/Scripts/Momo/PlayerCore.cs'],
      keySymbols: [{ name: 'PlayerCore', qualifiedName: 'PlayerCore' }, { name: 'ManaControl', qualifiedName: 'ManaControl' }],
      dependencies: ['assets-scripts-interfaces'],
      investigationState: 'complete'
    },
    {
      id: 'assets-scripts-componentes-poderes',
      name: 'Poderes',
      rootPath: 'Assets/Scripts/Componentes/Poderes',
      files: ['Assets/Scripts/Componentes/Poderes/ForceField.cs', 'Assets/Scripts/Componentes/Poderes/Teleporte.cs'],
      sampleFiles: ['Assets/Scripts/Componentes/Poderes/ForceField.cs'],
      keySymbols: [{ name: 'ForceField', qualifiedName: 'ForceField' }],
      dependencies: ['assets-scripts-interfaces'],
      investigationState: 'complete'
    },
    {
      id: 'assets-scripts-inimigos',
      name: 'Inimigos',
      rootPath: 'Assets/Scripts/Inimigos',
      files: ['Assets/Scripts/Inimigos/OponenteCore.cs', 'Assets/Scripts/Inimigos/Agro.cs'],
      sampleFiles: ['Assets/Scripts/Inimigos/OponenteCore.cs'],
      keySymbols: [{ name: 'OponenteCore', qualifiedName: 'OponenteCore' }],
      dependencies: ['assets-scripts-interfaces'],
      investigationState: 'complete'
    },
    {
      id: 'assets-scripts-hub',
      name: 'Hub',
      rootPath: 'Assets/Scripts/Hub',
      files: ['Assets/Scripts/Hub/ControleInventario.cs', 'Assets/Scripts/Hub/PauseManager.cs'],
      sampleFiles: ['Assets/Scripts/Hub/ControleInventario.cs'],
      keySymbols: [{ name: 'ControleInventario', qualifiedName: 'ControleInventario' }, { name: 'PauseManager', qualifiedName: 'PauseManager' }],
      dependencies: ['assets-scripts-momo'],
      investigationState: 'complete'
    },
    {
      id: 'assets-scripts-interfaces',
      name: 'Interfaces',
      rootPath: 'Assets/Scripts/Interfaces',
      files: ['Assets/Scripts/Interfaces/IHabilidade.cs'],
      sampleFiles: ['Assets/Scripts/Interfaces/IHabilidade.cs'],
      keySymbols: [{ name: 'IHabilidade', qualifiedName: 'IHabilidade' }],
      dependencies: [],
      investigationState: 'complete'
    },
    {
      id: 'assets-editor',
      name: 'Editor',
      rootPath: 'Assets/Editor',
      files: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'],
      sampleFiles: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'],
      keySymbols: [{ name: 'MagicArchiveReferenceValidator', qualifiedName: 'Fragmentos.MagicArchive.Editor.MagicArchiveReferenceValidator' }],
      dependencies: [],
      investigationState: 'complete'
    }
  ];

  const targetSysIds = systems.map(s => s.id);
  const contractCandidates = [];
  for (let i = 0; i < candidateCount; i++) {
    const sysId = targetSysIds[i % targetSysIds.length];
    const sys = systems.find(s => s.id === sysId);
    contractCandidates.push({
      id: `cand-${String(i).padStart(4, '0')}`,
      systemId: sysId,
      path: sys.files[0],
      component: i === 0 ? 'IHabilidade' : `Component${i}`,
      property: `serializedField_${i}`,
      kind: i === 0 ? 'interface' : 'SerializeField',
      summary: `Candidate invariant ${i} on ${sysId} requiring Unity inspector and lifecycle verification ` + 'x'.repeat(240)
    });
  }

  const evidences = systems.map((s, idx) => ({
    id: `ev-${idx}`,
    path: s.files[0],
    details: { systemId: s.id },
    summary: `Observed ${s.name} entrypoint`
  }));

  return {
    stack: { engines: [{ name: 'unity' }], languages: ['csharp'] },
    systems,
    git: { headCommit: 'a'.repeat(40) },
    inventory: { files: systems.flatMap(s => s.files.map(p => ({ path: p }))) },
    completeness: { truncated: false },
    dependencyGraph: {
      edges: [
        { from: 'assets-scripts-momo', to: 'assets-scripts-interfaces', kind: 'interface_impl', confidence: 'confirmed_semantic', evidenceIds: ['ev-0'] },
        { from: 'assets-scripts-componentes-poderes', to: 'assets-scripts-interfaces', kind: 'interface_impl', confidence: 'confirmed_semantic', evidenceIds: ['ev-1'] },
        { from: 'assets-scripts-inimigos', to: 'assets-scripts-interfaces', kind: 'interface_impl', confidence: 'confirmed_semantic', evidenceIds: ['ev-2'] },
        { from: 'assets-scripts-hub', to: 'assets-scripts-momo', kind: 'static_code_dependency', confidence: 'observed_structural', evidenceIds: ['ev-3'] }
      ]
    },
    evidenceIndex: {
      investigationState: 'complete',
      evidences,
      contractCandidates
    },
    risksAndGaps: []
  };
}

const FRAGMENTOS_SENTINELS = [
  { id: 'sentinela-integracao', title: 'Sentinela Integração', skillPath: '.agents/skills/sentinela-integracao/SKILL.md', objective: 'Verificar contratos entre sistemas' },
  { id: 'sentinela-referencias', title: 'Sentinela Referências', skillPath: '.agents/skills/sentinela-referencias/SKILL.md', objective: 'Verificar referências serializadas' },
  { id: 'sentinela-ciclo-vida', title: 'Sentinela Ciclo de Vida', skillPath: '.agents/skills/sentinela-ciclo-vida/SKILL.md', objective: 'Verificar Awake/Start/OnEnable' },
  { id: 'sentinela-configuracao', title: 'Sentinela Configuração', skillPath: '.agents/skills/sentinela-configuracao/SKILL.md', objective: 'Verificar configurações Editor/ProjectSettings' }
];

test('P0 Tear Arcano: 4 Fragmentos missions receive pertinent competencies, dossiers, and sentinels within 24KB despite 33+ contract_candidate saturation', () => {
  const report = makeFragmentosLikeReport(40);
  const dossiers = report.systems.map(s => ({
    systemId: s.id,
    summary: `Dossiê técnico de ${s.name}`,
    responsibilities: [`Manter ${s.name}`],
    entryPoints: s.files
  }));

  const missions = [
    {
      name: 'A: Ferramenta Editor para poderes de Momo',
      paths: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'],
      prompt: 'Criar ferramenta no Unity Editor para auditar poderes e habilidades de Momo sem alterar runtime',
      expectedComps: ['tech:unity-editor-tooling', 'universal:knowledge-and-verification'],
      expectedSentinels: ['sentinela-configuracao']
    },
    {
      name: 'B: Ferramenta Editor para inimigos',
      paths: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'],
      prompt: 'Criar validador EditorWindow para inspecionar configuração de inimigos e hitbox',
      expectedComps: ['tech:unity-editor-tooling', 'universal:knowledge-and-verification'],
      expectedSentinels: ['sentinela-configuracao']
    },
    {
      name: 'C: Bug de ciclo de vida no inventário',
      paths: ['Assets/Scripts/Hub/ControleInventario.cs'],
      prompt: 'Corrigir bug de ciclo de vida Awake/Start no inventário e PauseManager',
      expectedComps: ['domain:unity-inventory-ui-session', 'tech:unity-lifecycle', 'universal:knowledge-and-verification'],
      expectedSentinels: ['sentinela-ciclo-vida']
    },
    {
      name: 'D: Alteração transversal de IHabilidade',
      paths: ['Assets/Scripts/Interfaces/IHabilidade.cs'],
      prompt: 'Alterar contrato compartilhado da interface IHabilidade entre Momo e componentes de poderes',
      expectedComps: ['domain:unity-gameplay-abilities', 'universal:software-engineering-architecture', 'universal:knowledge-and-verification'],
      expectedSentinels: ['sentinela-integracao']
    }
  ];

  for (const m of missions) {
    const impact = analyzeImpact(report, m.paths);
    const pack = buildContextPack({
      report,
      impact,
      prompt: m.prompt,
      maxBytes: 24000,
      reusedDefinitions: FRAGMENTOS_SENTINELS,
      dossiers,
      activeContracts: [{ id: 'mandatory-guid-contract', rule: 'Never corrupt Unity .meta GUIDs' }]
    });

    assert.equal(pack.status, 'ready', `${m.name}: pack must be ready`);
    assert.ok(pack.bytesUsed <= 24000, `${m.name}: bytesUsed ${pack.bytesUsed} > 24000`);
    assert.equal(pack.indispensableBudgetStatus, 'complete', `${m.name}: indispensable items must fit in 24KB (omitted: ${pack.contextMetrics.indispensableOmitted.join(',')})`);

    const loadedCompIds = pack.contextMetrics.competenciesLoaded.map(c => c.id);
    for (const expected of m.expectedComps) {
      assert.ok(loadedCompIds.includes(expected), `${m.name}: expected competency ${expected}, got ${loadedCompIds.join(', ')}`);
    }

    const loadedSentinelIds = pack.contextMetrics.sentinelsLoaded.map(s => s.id);
    for (const expectedSent of m.expectedSentinels) {
      assert.ok(loadedSentinelIds.includes(expectedSent), `${m.name}: expected sentinel ${expectedSent}`);
    }

    // Active contracts are mandatory & distinct from candidate_not_active
    const active = pack.selected.find(x => x.kind === 'active_contract');
    assert.ok(active && active.mandatory === true && active.data.status === 'active_mandatory');
    for (const cand of pack.selected.filter(x => x.kind === 'contract_candidate')) {
      assert.equal(cand.mandatory, false);
      assert.equal(cand.data.status, 'candidate_not_active');
    }

    // Directly affected system summaries/dossiers must be preserved
    assert.ok(pack.selected.some(x => x.kind === 'system_summary' && x.data.dossier));
  }
});

test('P0 Tear Arcano scale & varied budgets: 300 contract_candidates never evict competencies; tight budget explicitly reports insufficiency & progressive guidance', () => {
  const report = makeFragmentosLikeReport(300);
  const wideImpact = analyzeImpact(report, ['Assets/Scripts/Interfaces/IHabilidade.cs']);
  const impact = analyzeImpact(report, ['Assets/Scripts/Inimigos/OponenteCore.cs']);

  // 1. Large 64KB budget on wide dependency graph fits competencies + sentinels + candidates without dropping indispensable knowledge
  const pack64 = buildContextPack({
    report,
    impact: wideImpact,
    prompt: 'Atualizar contrato IHabilidade e impacto nos consumidores',
    maxBytes: 64000,
    reusedDefinitions: FRAGMENTOS_SENTINELS
  });
  assert.equal(pack64.status, 'ready');
  assert.equal(pack64.indispensableBudgetStatus, 'complete');
  assert.ok(pack64.contextMetrics.competenciesLoaded.some(c => c.id === 'universal:software-engineering-architecture'));
  assert.ok(pack64.contextMetrics.contractCandidatesOmitted > 100);

  // 2. Tight 6KB budget cannot fit all indispensable competencies -> explicit insufficiency + progressive guidance
  const pack6 = buildContextPack({
    report,
    impact,
    prompt: 'Corrigir NavMesh e ataque de inimigos em OponenteCore',
    maxBytes: 6000,
    reusedDefinitions: FRAGMENTOS_SENTINELS
  });
  assert.equal(pack6.status, 'ready');
  assert.equal(pack6.indispensableBudgetStatus, 'insufficient');
  assert.ok(pack6.budgetGuidance.insufficientForIndispensable);
  assert.ok(pack6.budgetGuidance.strategies.includes('paginated_retrieval'));
  assert.ok(pack6.budgetGuidance.strategies.includes('progressive_loading'));
  assert.ok(pack6.budgetGuidance.strategies.includes('subdivide_task_by_system'));
  assert.ok(pack6.budgetGuidance.progressiveRetrievalCommands.length > 0);
  assert.ok(pack6.limitations.some(l => l.includes('budgetGuidance')));
  // Even at 6KB, no contract_candidate can steal space from competencies
  assert.equal(pack6.contextMetrics.contractCandidatesLoaded, 0);

  // 3. Varied project (Python) selects Python tech competency cleanly
  const pyReport = {
    stack: { engines: [], languages: ['python'] },
    systems: [{ id: 'src-ml', name: 'ML', rootPath: 'src/ml', files: ['src/ml/train.py'], keySymbols: [], sampleFiles: ['src/ml/train.py'], dependencies: [], investigationState: 'complete' }],
    git: { headCommit: 'b'.repeat(40) },
    inventory: { files: [{ path: 'src/ml/train.py' }] },
    completeness: { truncated: false },
    dependencyGraph: { edges: [] },
    evidenceIndex: {
      investigationState: 'complete',
      evidences: [{ id: 'py-1', path: 'src/ml/train.py', details: { systemId: 'src-ml' }, summary: 'train' }],
      contractCandidates: Array.from({ length: 120 }, (_, i) => ({ id: `py-cand-${i}`, systemId: 'src-ml', path: 'src/ml/train.py', summary: 'x'.repeat(200) }))
    },
    risksAndGaps: []
  };
  const pyImpact = analyzeImpact(pyReport, ['src/ml/train.py']);
  const pyPack = buildContextPack({ report: pyReport, impact: pyImpact, prompt: 'Fix training loop in Python', maxBytes: 12000 });
  assert.equal(pyPack.status, 'ready');
  assert.equal(pyPack.indispensableBudgetStatus, 'complete');
  assert.ok(pyPack.contextMetrics.competenciesLoaded.some(c => c.id === 'tech:python'));
  assert.equal(verifyContextPack(pyPack, pyPack.packHash).status, 'matches_bounded_snapshot');
});
