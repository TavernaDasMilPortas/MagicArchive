import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  reconcileKnowledgeModelIntegrity,
  resolveLegacySupersession
} from '../packages/project-kit/foundation/knowledge-model.mjs';
import { buildFoundationPreview } from '../packages/project-kit/foundation/ritual.mjs';

test('P0 Legacy migration: Fragmentos 1:1 mapping never collapses all legacy specialists onto first builder', () => {
  const activeBuilders = [
    {
      id: 'artifice-momo-poderes',
      role: 'builder',
      title: 'Artífice · Momo e Poderes',
      systems: ['assets-scripts-momo', 'assets-scripts-componentes-poderes'],
      paths: ['Assets/Scripts/Momo', 'Assets/Scripts/Componentes/Poderes', 'Assets/MomoTiroScript.cs'],
      reuseCandidates: [
        { id: 'artifice-jogador-habilidades', score: 14 },
        { id: 'artifice-combate-inimigos', score: 6 },
        { id: 'artifice-inventario-mundo', score: 6 }
      ]
    },
    {
      id: 'artifice-combate-oponentes',
      role: 'builder',
      title: 'Artífice · Combate e Oponentes',
      systems: ['assets-scripts-componentes-oponentes', 'assets-scripts-controles', 'assets-scripts-inimigos'],
      paths: ['Assets/Scripts/Componentes/Oponentes', 'Assets/Scripts/Controles', 'Assets/Scripts/Inimigos', 'Assets/Scripts/Efeitos'],
      reuseCandidates: [
        { id: 'artifice-combate-inimigos', score: 14 },
        { id: 'artifice-inventario-mundo', score: 6 },
        { id: 'artifice-jogador-habilidades', score: 6 }
      ]
    },
    {
      id: 'artifice-inventario-objetos',
      role: 'builder',
      title: 'Artífice · Inventario e Objetos',
      systems: ['assets-scripts-hub', 'assets-scripts-objetos', 'assets-scripts-gamemanegment'],
      paths: ['Assets/Scripts/Hub', 'Assets/Scripts/Objetos', 'Assets/Scripts/GameManegment'],
      reuseCandidates: [
        { id: 'artifice-inventario-mundo', score: 12 },
        { id: 'artifice-combate-inimigos', score: 6 },
        { id: 'artifice-jogador-habilidades', score: 6 }
      ]
    }
  ];

  const legacyDefs = [
    {
      id: 'artifice-jogador-habilidades',
      role: 'builder',
      paths: ['Assets/Scripts/Momo', 'Assets/Scripts/Componentes/Poderes', 'Assets/Scripts/Interfaces/IHabilidade.cs']
    },
    {
      id: 'artifice-combate-inimigos',
      role: 'builder',
      paths: ['Assets/Scripts/Controles', 'Assets/Scripts/Componentes/Oponentes', 'Assets/Scripts/Inimigos', 'Assets/Scripts/Efeitos', 'Assets/Scripts/Interfaces/Iataque.cs']
    },
    {
      id: 'artifice-inventario-mundo',
      role: 'builder',
      paths: ['Assets/Scripts/Hub', 'Assets/Scripts/Objetos', 'Assets/Scripts/GameManegment', 'Assets/Scripts/Interfaces/Iinteragivel.cs']
    }
  ];

  const model = {
    stack: { engines: [{ name: 'unity' }], languages: ['csharp'] },
    systems: [],
    dependencies: [],
    contracts: [],
    boundaryContracts: [],
    specialists: activeBuilders,
    skills: [],
    dossiers: [],
    decrees: [],
    verifiers: [],
    universalCore: [],
    reusedDefinitions: structuredClone(legacyDefs)
  };
  reconcileKnowledgeModelIntegrity(model, model);

  const byId = new Map(model.reusedDefinitions.map(r => [r.id, r]));
  assert.equal(byId.get('artifice-jogador-habilidades').supersededBy, 'artifice-momo-poderes');
  assert.equal(byId.get('artifice-combate-inimigos').supersededBy, 'artifice-combate-oponentes');
  assert.equal(byId.get('artifice-inventario-mundo').supersededBy, 'artifice-inventario-objetos');

  // Verify mergeExistingCatalog in buildFoundationPreview also maps 1:1 accurately
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-legcat-'));
  try {
    mkdirSync(join(root, 'docs/magicarchive'), { recursive: true });
    writeFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), JSON.stringify({
      schemaVersion: 1,
      agents: legacyDefs.map(d => ({ ...d, lifecycleState: 'active' }))
    }));
    const session = {
      projectId: 'p-leg',
      proposal: {
        proposalVersion: 2,
        proposalHash: 'a'.repeat(64),
        universalCore: [],
        proposedSpecialists: activeBuilders.map(b => ({ ...b, lifecycleState: 'active' })),
        proposedSkills: [],
        systemDossiers: [],
        proposedDecrees: [],
        reusedDefinitions: model.reusedDefinitions,
        architectureMap: { systems: [] }
      }
    };
    const preview = buildFoundationPreview(root, session);
    let mergedCatalogRaw = null;
    buildFoundationPreview(root, session, {}, { path: 'docs/magicarchive/guild-catalog.json', capture: txt => { mergedCatalogRaw = txt; } });
    assert.ok(preview.files.some(f => f.relativePath === 'docs/magicarchive/guild-catalog.json'));
    const merged = JSON.parse(mergedCatalogRaw);
    const catById = new Map(merged.agents.map(a => [a.id, a]));
    assert.equal(catById.get('artifice-jogador-habilidades').supersededBy, 'artifice-momo-poderes');
    assert.equal(catById.get('artifice-combate-inimigos').supersededBy, 'artifice-combate-oponentes');
    assert.equal(catById.get('artifice-inventario-mundo').supersededBy, 'artifice-inventario-objetos');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('P0 Legacy migration: supports 1:N split, N:1 merge, non-Unity projects, and avoids arbitrary forced matches', () => {
  // 1:N split
  const splitBuilders = [
    { id: 'artifice-auth', role: 'builder', systems: ['auth'], paths: ['src/auth'], title: 'Auth' },
    { id: 'artifice-billing', role: 'builder', systems: ['billing'], paths: ['src/billing'], title: 'Billing' }
  ];
  const monolith = {
    id: 'artifice-core-monolith',
    role: 'builder',
    systems: ['auth', 'billing'],
    paths: ['src/auth', 'src/billing']
  };
  const splitRes = resolveLegacySupersession(monolith, splitBuilders);
  assert.equal(splitRes.relation, 'split');
  assert.deepEqual(splitRes.supersededByAll.sort(), ['artifice-auth', 'artifice-billing']);

  // N:1 merge
  const mergedModel = {
    stack: { engines: [], languages: ['typescript'] },
    systems: [],
    dependencies: [],
    contracts: [],
    boundaryContracts: [],
    specialists: [{ id: 'artifice-platform', role: 'builder', systems: ['api', 'jobs'], paths: ['src/api', 'src/jobs'] }],
    skills: [],
    dossiers: [],
    decrees: [],
    verifiers: [],
    universalCore: [],
    reusedDefinitions: [
      { id: 'artifice-api-legacy', role: 'builder', systems: ['api'], paths: ['src/api'] },
      { id: 'artifice-jobs-legacy', role: 'builder', systems: ['jobs'], paths: ['src/jobs'] }
    ]
  };
  reconcileKnowledgeModelIntegrity(mergedModel, mergedModel);
  assert.equal(mergedModel.reusedDefinitions[0].supersededBy, 'artifice-platform');
  assert.equal(mergedModel.reusedDefinitions[0].supersessionRelation, 'merge');
  assert.equal(mergedModel.reusedDefinitions[1].supersededBy, 'artifice-platform');
  assert.equal(mergedModel.reusedDefinitions[1].supersessionRelation, 'merge');

  // Unrelated legacy entity must NOT be forced onto an arbitrary builder (even with generic reuseCandidates score 4 or broad '.')
  const unrelated = {
    id: 'artifice-analytics-warehouse',
    role: 'builder',
    systems: ['analytics'],
    paths: ['analytics/warehouse']
  };
  const unrelatedRes = resolveLegacySupersession(unrelated, [
    { id: 'artifice-auth', role: 'builder', systems: ['auth'], paths: ['src/auth'], reuseCandidates: [{ id: 'artifice-analytics-warehouse', score: 4 }] }
  ]);
  assert.equal(unrelatedRes.supersededBy, null);
  assert.equal(unrelatedRes.relation, 'none');
});
