import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { startOrResumeFoundation, buildFoundationPreview } from '../packages/project-kit/foundation/ritual.mjs';
import { simulateFoundationRouting } from '../packages/project-kit/foundation/routing-simulator.mjs';
import { rankSpecialists } from '../packages/project-kit/context/impact.mjs';
import { openKnowledge } from '../packages/project-kit/index-cache.mjs';

function makeContinuityFixture() {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-m67-'));
  mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
  mkdirSync(join(root, 'Assets/Scripts/Oponentes'), { recursive: true });
  mkdirSync(join(root, 'Assets/Scripts/Hub'), { recursive: true });
  mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
  mkdirSync(join(root, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(root, 'docs/magicarchive'), { recursive: true });

  writeFileSync(join(root, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: 2022.3.41f1\n');
  writeFileSync(join(root, 'ProjectSettings/MagicArchiveRequiredReferences.json'), '{"rules":[]}');
  writeFileSync(join(root, 'AGENTS.md'), '# Regras Customizadas do Criador\nPreservar esta regra humana.\n');

  writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { public void UsarPoder() {} }');
  writeFileSync(join(root, 'Assets/Scripts/Momo/ForceField.cs'), 'using UnityEngine;\npublic class ForceField : MonoBehaviour, IHabilidade { public void Ativar() {} }');
  writeFileSync(join(root, 'Assets/Scripts/Oponentes/DisparoProjetil.cs'), 'using UnityEngine;\npublic class DisparoProjetil : MonoBehaviour, IHabilidade { public void Ativar() {} }');
  writeFileSync(join(root, 'Assets/Scripts/Oponentes/GerenciarVida.cs'), 'using UnityEngine;\npublic class GerenciarVida : MonoBehaviour { public int vidaAtual = 100; }');
  writeFileSync(join(root, 'Assets/Scripts/Hub/TextoNaTela.cs'), 'using UnityEngine;\npublic class TextoNaTela : MonoBehaviour {}');
  writeFileSync(join(root, 'Assets/Scripts/Hub/ControleRelogio.cs'), 'using UnityEngine;\npublic class ControleRelogio : MonoBehaviour {}');
  writeFileSync(join(root, 'Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'), 'using UnityEditor;\npublic class MagicArchiveReferenceValidator {}');

  // Legacy guild catalog + 5 sentinels + legacy skill + custom decree
  writeFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), JSON.stringify({
    schemaVersion: 1,
    agents: [
      { id: 'guild.archmage', role: 'coordinator', family: 'arquimago', title: 'Arquimago', customNotes: 'Nota humana preservada' },
      { id: 'artifice-jogador-habilidades', role: 'builder', family: 'artifice', title: 'Legacy Jogador', paths: ['Assets/Scripts/Momo'] },
      { id: 'sentinela-ciclo-vida', role: 'reviewer', family: 'sentinela', title: 'Sentinela Ciclo de Vida', paths: ['Assets'] }
    ]
  }, null, 2));
  writeFileSync(join(root, 'docs/magicarchive/architecture-map.json'), JSON.stringify({ schemaVersion: 2, humanAnnotation: true, nodes: [], edges: [] }, null, 2));

  for (const s of ['sentinela-ciclo-vida', 'sentinela-configuracao', 'sentinela-integracao', 'sentinela-referencias', 'sentinela-serializacao']) {
    mkdirSync(join(root, `.agents/skills/${s}`), { recursive: true });
    writeFileSync(join(root, `.agents/skills/${s}/SKILL.md`), `---\nname: ${s}\ndescription: "Checklist legado ${s}"\n---\n\n# ${s}\n\n## Checklist\n- Verificar invariantes de ${s}.\n`);
  }
  mkdirSync(join(root, '.agents/rules'), { recursive: true });
  writeFileSync(join(root, '.agents/rules/decree-verify-before-close.md'), '# Regra Customizada pelo Usuário\nNão sobrescrever!\n');

  return root;
}

test('M6: all 6 universal roles are active without requiring subagents, and all 5 legacy sentinels resolve on demand', () => {
  const root = makeContinuityFixture();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-m67-db-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-m6', root);
    const uIds = session.proposal.universalCore.map(u => u.id);
    for (const id of ['guild.archmage', 'guild.herald', 'guild.chronicler', 'guild.cartographer', 'guild.guardian', 'guild.council']) {
      const role = session.proposal.universalCore.find(u => u.id === id);
      assert.ok(role, `Expected universal role ${id}`);
      assert.equal(role.state, 'active');
      assert.equal(role.lifecycleState, 'active');
      assert.ok(Array.isArray(role.inputs) && role.inputs.length > 0);
      assert.ok(Array.isArray(role.outputs) && role.outputs.length > 0);
      assert.ok(Array.isArray(role.executionEvidence) && role.executionEvidence.length > 0);
      assert.ok(['primary_agent_role', 'service_checker_role'].includes(role.executionMode));
    }
    const council = session.proposal.universalCore.find(u => u.id === 'guild.council');
    assert.equal(council.executionMode, 'primary_agent_role');
    assert.equal(council.state, 'active');
    assert.equal(session.qualityReport.operationalRubric.weightedBreakdown.roleCompleteness.score10, 10);

    // On-demand retrieval of all 5 legacy sentinels
    const k = openKnowledge(join(dataDir, 'knowledge.sqlite'));
    for (const s of ['sentinela-ciclo-vida', 'sentinela-configuracao', 'sentinela-integracao', 'sentinela-referencias', 'sentinela-serializacao']) {
      const doc = k.read('proj-m6', root, s);
      assert.match(doc.content, new RegExp(s));
    }
    k.close();
    assert.equal(uIds.length, 6);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M6: routing differentiates shared-contract write/refactor (Council) vs read-only consultation (lead_with_consultation)', () => {
  const proposal = {
    universalCore: [{ id: 'guild.council', role: 'council' }],
    proposedBoundaryContracts: [
      { id: 'contract-ihab', producer: { systemId: 'momo', symbol: 'IHabilidade' }, consumer: { systemId: 'oponentes', symbol: 'DisparoProjetil' } },
      { id: 'contract-vida', producer: { systemId: 'oponentes', symbol: 'GerenciarVida' }, consumer: { systemId: 'hub', symbol: 'TextoNaTela' } }
    ],
    proposedSpecialists: [
      {
        id: 'artifice-momo-poderes',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['momo'],
        paths: ['Assets/Scripts/Momo'],
        symbols: ['PlayerCore', 'ForceField', 'IHabilidade'],
        triggers: ['Momo poderes habilidade ForceField'],
        responsibilities: ['Manter Momo e poderes ForceField e IHabilidade']
      },
      {
        id: 'artifice-combate-oponentes',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['oponentes'],
        paths: ['Assets/Scripts/Oponentes'],
        symbols: ['OponenteCore', 'DisparoProjetil', 'GerenciarVida'],
        triggers: ['Combate oponentes DisparoProjetil GerenciarVida'],
        responsibilities: ['Manter combate de oponentes e GerenciarVida']
      },
      {
        id: 'artifice-inventario-objetos',
        role: 'builder',
        lifecycleState: 'active',
        systems: ['hub'],
        paths: ['Assets/Scripts/Hub'],
        symbols: ['TextoNaTela', 'ControleRelogio'],
        triggers: ['HUD TextoNaTela ControleRelogio'],
        responsibilities: ['Manter HUD TextoNaTela e ControleRelogio'],
        dependencies: ['oponentes']
      },
      {
        id: 'artifice-jogador-habilidades',
        role: 'builder',
        lifecycleState: 'superseded',
        supersededBy: 'artifice-momo-poderes',
        routingEligible: false,
        systems: ['momo'],
        paths: ['Assets/Scripts/Momo'],
        symbols: ['PlayerCore', 'ForceField'],
        triggers: ['Jogador habilidades'],
        responsibilities: ['Legado']
      }
    ],
    proposedSkills: []
  };

  const cases = [
    { id: 'write-ihab', prompt: 'Alterar IHabilidade impactando ForceField e DisparoProjetil', expectedEscalation: 'guild.council', ambiguous: true },
    { id: 'write-vida', prompt: 'Refatorar GerenciarVida alterando PlayerCore, TextoNaTela e ControleRelogio', expectedEscalation: 'guild.council', ambiguous: true },
    { id: 'read-ihab', prompt: 'Atualizar ForceField apenas consultando IHabilidade via interface sem modificar DisparoProjetil', expectedOwnerId: 'artifice-momo-poderes', ambiguous: false },
    { id: 'read-vida', prompt: 'Atualizar ControleRelogio e TextoNaTela lendo GerenciarVida sem alterar o combate', expectedOwnerId: 'artifice-inventario-objetos', ambiguous: false }
  ];

  const sim = simulateFoundationRouting(proposal, cases);
  assert.equal(sim.unambiguousAccuracy, 1, JSON.stringify(sim.perCaseTrace, null, 2));
  assert.equal(sim.escalationAccuracy, 1, JSON.stringify(sim.perCaseTrace, null, 2));
  assert.equal(sim.perCaseTrace.find(t => t.id === 'write-ihab').escalationReason, 'shared_contract_coordination');
  assert.equal(sim.perCaseTrace.find(t => t.id === 'write-vida').escalationReason, 'shared_contract_coordination');
  assert.equal(sim.perCaseTrace.find(t => t.id === 'read-ihab').routingMode, 'lead_with_consultation');
  assert.equal(sim.perCaseTrace.find(t => t.id === 'read-vida').routingMode, 'lead_with_consultation');

  // Superseded specialist never competes in routing or rankSpecialists
  assert.ok(!sim.perCaseTrace.some(t => t.routedOwnerId === 'artifice-jogador-habilidades' || t.consultedSpecialists.includes('artifice-jogador-habilidades')));
  const ranked = rankSpecialists(
    { agents: proposal.proposedSpecialists },
    { affected: [{ systemId: 'momo', distance: 0 }], paths: ['Assets/Scripts/Momo/ForceField.cs'] }
  );
  assert.deepEqual(ranked.candidates.map(c => c.id), ['artifice-momo-poderes']);
});

test('M7: 1-file assets-editor gets structured dossier and preview reconciles catalog, arch-map, AGENTS.md, decrees & skills safely', () => {
  const root = makeContinuityFixture();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-m7-db-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-m7', root, { isRegeneration: true });
    const editorDossier = session.proposal.systemDossiers.find(d => d.systemId === 'assets-editor');
    assert.ok(editorDossier, '1-file assets-editor must receive a structured dossier');
    assert.equal(editorDossier.dossierPath, 'docs/magicarchive/dossiers/assets-editor.md');

    const preview = buildFoundationPreview(root, session);
    const catalogEntry = preview.files.find(f => f.relativePath === 'docs/magicarchive/guild-catalog.json');
    assert.equal(catalogEntry.action, 'conflict_customized');
    const mergedCatalog = JSON.parse(catalogEntry.afterText.endsWith('[prévia truncada]') ? readPreviewFull(root, session, 'docs/magicarchive/guild-catalog.json') : catalogEntry.afterText);
    const superseded = mergedCatalog.agents.find(a => a.id === 'artifice-jogador-habilidades');
    assert.equal(superseded.lifecycleState, 'superseded');
    assert.equal(superseded.routingEligible, false);
    assert.ok(superseded.supersededBy);

    // Reconciliation preserves AGENTS.md, customized decree, and customized architecture-map
    assert.ok(preview.reconciliation.advisories.some(a => a.relativePath === 'AGENTS.md' && a.action === 'reconcile_requires_decision'));
    assert.ok(preview.reconciliation.preservedHumanCustomizations.some(p => p.relativePath === '.agents/rules/decree-verify-before-close.md'));
    assert.ok(preview.reconciliation.preservedHumanCustomizations.some(p => p.relativePath === 'docs/magicarchive/architecture-map.json'));
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

function readPreviewFull(root, session, rel) {
  let content = null;
  buildFoundationPreview(root, session, {}, { path: rel, capture: txt => { content = txt; } });
  return content;
}
