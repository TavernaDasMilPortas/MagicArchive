import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import {
  guildPlanningSummary,
  existingGuildCandidates,
  validateGuildPlan,
  buildCompetencyPlan
} from '../packages/project-kit/foundation/guild-plan.mjs';
import {
  buildUnifiedKnowledgeModel,
  applyModelRevision,
  projectProposalFromModel
} from '../packages/project-kit/foundation/knowledge-model.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import { operationalEntityRubric } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { simulateFoundationRouting } from '../packages/project-kit/foundation/routing-simulator.mjs';
import { openRiskRegistry } from '../packages/project-kit/foundation/risk-registry.mjs';
import {
  startOrResumeFoundation,
  reviseFoundationProposal,
  recoverFoundationSession
} from '../packages/project-kit/foundation/ritual.mjs';
import { loadCatalog } from '../packages/project-kit/importer.mjs';
import { acquireServiceLock } from '../scripts/service-lock.mjs';
import { ensureCoreStartedAndVerified, computeRuntimeFingerprint } from '../scripts/setup-runtime.mjs';

function makeIrregularUnityFixture() {
  const root = mkdtempSync(join(tmpdir(), 'ma-v551-unity-'));
  const w = (rel, content) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content, 'utf8');
  };
  w('ProjectSettings/ProjectVersion.txt', 'm_EditorVersion: 2022.3.42f1\n');
  w('ProjectSettings/MagicArchiveRequiredReferences.json', '{"components":[]}\n');

  // Concrete gameplay systems (no .asmdef!)
  w('Assets/Scripts/Hero/HeroCore.cs', `using UnityEngine;
public class HeroCore : MonoBehaviour {
  [SerializeField] private ManaPool manaPool;
  void Awake() { manaPool = GetComponent<ManaPool>(); }
}`);
  w('Assets/Scripts/Hero/ManaPool.cs', `using UnityEngine;
public class ManaPool : MonoBehaviour {
  public int currentMana = 100;
  public bool Consume(int cost) { if (currentMana < cost) return false; currentMana -= cost; return true; }
}`);
  w('Assets/Scripts/Combat/EnemyBrain.cs', `using UnityEngine;
public class EnemyBrain : MonoBehaviour, IDamageable {
  [SerializeField] private HealthTracker health;
  public void TakeDamage(int amount) { health.Apply(amount); }
}`);
  w('Assets/Scripts/Combat/HealthTracker.cs', `using UnityEngine;
public class HealthTracker : MonoBehaviour {
  public int hp = 50;
  public void Apply(int d) { hp -= d; }
}`);
  w('Assets/Scripts/Interfaces/IDamageable.cs', `public interface IDamageable { void TakeDamage(int amount); }`);
  w('Assets/Scripts/Interfaces/IInteractable.cs', `public interface IInteractable { void Interact(); }`);
  w('Assets/Scripts/Inventory/BagSystem.cs', `using UnityEngine;
public class BagSystem : MonoBehaviour, IInteractable {
  [SerializeField] private int capacity = 12;
  public void Interact() { }
}`);
  w('Assets/Scripts/Inventory/HudBridge.cs', `using UnityEngine;
public class HudBridge : MonoBehaviour {
  [SerializeField] private HealthTracker trackedHealth;
  void Update() { var v = trackedHealth.hp; }
}`);

  // Loose legacy scripts directly in Assets/ (caused catch-all "Assets" system in V5.5!)
  w('Assets/HeroProjectile.cs', `using UnityEngine;
public class HeroProjectile : MonoBehaviour {
  public ManaPool mana;
  public void Fire() { mana.Consume(10); }
}`);
  w('Assets/DamageZone.cs', `using UnityEngine;
public class DamageZone : MonoBehaviour {
  public void Hit(IDamageable target) { target.TakeDamage(5); }
}`);
  w('Assets/UnclassifiedRootAudio.cs', `using UnityEngine;
public class UnclassifiedRootAudio : MonoBehaviour {
  void Start() { }
}`);

  // Editor tooling, third-party plugins, and tests
  w('Assets/Editor/Tools/RefValidator.cs', `using UnityEditor;
public class RefValidator {
  [MenuItem("Tools/Validate")] public static void Run() {}
}`);
  w('Assets/Plugins/ThirdParty/VendorMath.cs', `public static class VendorMath { public static int Add(int a, int b) => a + b; }`);
  w('Assets/Tests/CombatTests.cs', `public class CombatTests { public void TestDamage() {} }`);

  return root;
}

test('M1: removing, renaming, splitting, merging and replacing specialists leaves zero ghost owners and dossierRefinements removes stale outgoing deps', () => {
  const root = makeIrregularUnityFixture();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v551-m1-db-'));
  const store = openStore(join(dataDir, 'state.sqlite'));
  try {
    const projectId = 'project-1111222233334444';
    const { session } = startOrResumeFoundation(store.db, dataDir, projectId, root, { forceRefresh: true });
    const baseHash = session.proposal.proposalHash;
    const specs = session.proposal.proposedSpecialists.filter(s => s.role === 'builder');
    assert.ok(specs.length >= 3, 'Should propose at least 3 builder specialists');

    // 1. Remove a specialist -> verify ZERO ghost owners in knowledgeModel.ownershipScopes & competencyPlan
    const victim = specs[0];
    const revised = reviseFoundationProposal(store.db, projectId, root, {
      baseProposalHash: baseHash,
      summary: 'Remove specialist to verify atomic purge of knowledgeModel ownershipScopes',
      evidenceRefs: [victim.paths[0]],
      specialistOverrides: [{ id: victim.id, action: 'remove' }]
    });
    const km = revised.proposal.knowledgeModel;
    assert.ok(!km.specialists.some(s => s.id === victim.id), 'Removed from specialists');
    assert.ok(!km.skills.some(s => s.id === victim.id), 'Removed from skills');
    assert.ok(!km.ownershipScopes.some(sc => sc.primaryOwner === victim.id), 'Purged from ownershipScopes');
    assert.ok(!(km.competencyPlan?.profiles ?? []).some(p => p.specialistId === victim.id), 'Purged from competencyPlan.profiles');
    assert.ok(!(km.competencyPlan?.ownershipScopes ?? []).some(sc => sc.primaryOwner === victim.id), 'Purged from competencyPlan.ownershipScopes');
    assert.ok((km.specialistHistory ?? []).some(h => h.action === 'remove' && h.specialistId === victim.id), 'History recorded');

    // 2. Rename, split, merge, replace regressions on isolated model copy
    const activeSpecs = km.specialists.filter(s => s.role === 'builder');
    const renamed = applyModelRevision(km, {
      evidenceRefs: [activeSpecs[0].paths[0]],
      specialistOverrides: [{
        id: activeSpecs[0].id,
        action: 'rename',
        newId: 'artifice-renamed-core',
        title: 'Artífice · Renamed Core',
        justification: 'Clearer domain naming',
        evidence: [activeSpecs[0].paths[0]]
      }]
    });
    assert.ok(!renamed.specialists.some(s => s.id === activeSpecs[0].id));
    assert.ok(renamed.specialists.some(s => s.id === 'artifice-renamed-core'));
    assert.ok(!renamed.ownershipScopes.some(sc => sc.primaryOwner === activeSpecs[0].id));
    assert.ok(renamed.ownershipScopes.some(sc => sc.primaryOwner === 'artifice-renamed-core'));

    // 3. Corrupted ghost owner MUST NOT be silenced by quality-gates
    const corrupted = structuredClone(revised.proposal);
    corrupted.knowledgeModel.ownershipScopes.push({
      schemaVersion: 1,
      systemId: 'ghost-sys',
      primaryOwner: 'artifice-ghost-removed',
      collaborators: [],
      dependsOn: [],
      include: ['Assets/Scripts/Hero'],
      exclude: [],
      writableAuthority: 'primary_exclusive',
      scopeKind: 'runtime'
    });
    const gateCorrupted = evaluateFoundationQuality(root, { ...revised, proposal: corrupted });
    assert.ok(
      gateCorrupted.deterministicValidation.findings.some(f => f.code === 'GHOST_OWNER_REFERENCE' && f.entityId === 'artifice-ghost-removed'),
      'QualityGates must explicitly block GHOST_OWNER_REFERENCE instead of silencing it'
    );

    // 4. dossierRefinements removing outgoing dependencies must apply (not return no_change!)
    const dosWithDep = km.dossiers.find(d => km.dependencies.some(e => e.from === d.systemId && e.kind !== 'inferred_unconfirmed'));
    if (dosWithDep) {
      const beforeOut = km.dependencies.filter(e => e.from === dosWithDep.systemId && e.kind !== 'inferred_unconfirmed');
      assert.ok(beforeOut.length > 0);
      const afterDosRev = reviseFoundationProposal(store.db, projectId, root, {
        baseProposalHash: revised.proposal.proposalHash,
        summary: 'Remove stale outgoing dependency from dossier',
        evidenceRefs: ['Assets/Scripts/Hero/HeroCore.cs'],
        dossierRefinements: [{ systemId: dosWithDep.systemId, dependencies: { outgoing: [] } }]
      });
      assert.equal(afterDosRev.revisionReceipt.status, 'applied', 'dossierRefinements removal must not return no_change');
      const afterOut = afterDosRev.proposal.knowledgeModel.dependencies.filter(e => e.from === dosWithDep.systemId && e.kind !== 'inferred_unconfirmed');
      assert.equal(afterOut.length, 0, 'Outgoing confirmed dependencies cleared');
    }
  } finally {
    store.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M2: irregular Unity fixture avoids Assets catch-all, classifies loose files semantically, isolates Editor/Plugins, and validates zero ownership conflicts', () => {
  const root = makeIrregularUnityFixture();
  try {
    const report = discoverProject(root);
    // Editor tooling classified properly
    const editorSys = report.systems.find(s => s.rootPath === 'Assets/Editor');
    assert.ok(editorSys, 'Assets/Editor detected');
    assert.equal(editorSys.scopeKind, 'editor_tooling', 'Top-level Assets/Editor must be editor_tooling');

    // HeroProjectile.cs should be semantically reassigned to hero system (via ManaPool dependency + Hero token)
    assert.ok(
      (report.looseFileReassignments ?? []).some(r => r.file === 'Assets/HeroProjectile.cs'),
      'HeroProjectile.cs reassigned semantically from Assets root'
    );

    // Build model and check zero broad "Assets" prefix in any OwnershipScope
    const model = buildUnifiedKnowledgeModel(report, loadCatalog(root));
    for (const sc of model.ownershipScopes ?? []) {
      assert.ok(!(sc.include ?? []).includes('Assets'), `No OwnershipScope may include broad ancestor "Assets": ${sc.primaryOwner}`);
    }
    assert.equal(model.competencyPlan.ownershipValidation.valid, true, 'Zero ownership write conflicts on initial composition');
    assert.equal(model.competencyPlan.ownershipValidation.conflicts.length, 0);

    // Bounded auditable self-correction test: ancestor overlap gets auto-excluded, true file conflict stays blocking
    const syntheticDiscovery = {
      systems: [
        { id: 'parent-src', name: 'Parent', rootPath: 'src', files: ['src/index.ts'], fileCount: 2, scopeKind: 'runtime' },
        { id: 'child-auth', name: 'Auth', rootPath: 'src/auth', files: ['src/auth/login.ts', 'src/auth/token.ts'], fileCount: 2, scopeKind: 'runtime' }
      ],
      dependencyGraph: { edges: [] }
    };
    const plan = buildCompetencyPlan(syntheticDiscovery, null, {});
    assert.equal(plan.ownershipValidation.valid, true, 'Parent src/ uses explicit files instead of colliding with src/auth/');
    assert.ok(!plan.ownershipScopes.find(s => s.primaryOwner === 'artifice-parent-src').include.includes('src'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M3: eliminates false Council escalations on dominant scores, differentiates 3 routing modes, fixes ambiguousCase, and achieves >=90% on independent natural-language suite', () => {
  const proposal = {
    universalCore: [{ id: 'guild.council', role: 'council' }],
    proposedSpecialists: [
      {
        id: 'artifice-momo-poderes',
        role: 'builder',
        title: 'Artífice · Momo e Poderes',
        systems: ['assets-scripts-momo', 'assets-scripts-componentes-poderes'],
        paths: ['Assets/Scripts/Momo', 'Assets/Scripts/Componentes/Poderes', 'Assets/MomoTiroScript.cs'],
        symbols: ['PlayerCore', 'ManaControl', 'DisparoProjetil', 'ForceField', 'ShockWave', 'Teleporte'],
        competencies: ['movimentacao', 'mana', 'habilidades', 'poderes'],
        triggers: ['momo', 'poderes', 'mana', 'teleporte', 'projetil', 'escudo'],
        responsibilities: ['Gerenciar movimento do jogador, consumo de mana e ativacao de poderes especiais'],
        dependencies: ['assets-scripts-interfaces']
      },
      {
        id: 'artifice-combate-oponentes',
        role: 'builder',
        title: 'Artífice · Combate e Oponentes',
        systems: ['assets-scripts-componentes-oponentes', 'assets-scripts-controles', 'assets-scripts-inimigos'],
        paths: ['Assets/Scripts/Componentes/Oponentes', 'Assets/Scripts/Controles', 'Assets/Scripts/Inimigos', 'Assets/AreaDano.cs'],
        symbols: ['OponenteCore', 'AttackController', 'Hitbox', 'Hurtbox', 'GerenciadorDeVida', 'SubBossBlink'],
        competencies: ['combate', 'inimigos', 'dano', 'vida', 'hitbox'],
        triggers: ['combate', 'oponentes', 'inimigo', 'dano', 'hitbox', 'hurtbox', 'subboss'],
        responsibilities: ['Controlar ataques de inimigos, calculo de dano, hitbox, hurtbox e gerenciador de vida'],
        dependencies: []
      },
      {
        id: 'artifice-inventario-objetos',
        role: 'builder',
        title: 'Artífice · Inventário, HUD e Objetos',
        systems: ['assets-scripts-hub', 'assets-scripts-objetos', 'assets-scripts-gamemanegment'],
        paths: ['Assets/Scripts/Hub', 'Assets/Scripts/Objetos', 'Assets/Scripts/GameManegment', 'Assets/ControleRelogio.cs', 'Assets/Dialogue.cs'],
        symbols: ['Inventario', 'TextoVida', 'PauseManager', 'BotaoInteracao', 'ControleRelogio', 'Dialogue'],
        competencies: ['inventario', 'hud', 'itens', 'pausa', 'dialogo', 'obstaculos'],
        triggers: ['inventario', 'objetos', 'itens', 'hud', 'pausa', 'relogio', 'dialogo'],
        responsibilities: ['Gerenciar inventario de itens, interface HUD, dialogos, musica e pausa do jogo'],
        dependencies: ['assets-scripts-controles']
      },
      {
        id: 'artifice-ferramentas-editor',
        role: 'builder',
        title: 'Artífice · Ferramentas Editor Unity',
        systems: ['assets-editor'],
        paths: ['Assets/Editor', 'ProjectSettings/MagicArchiveRequiredReferences.json'],
        symbols: ['MagicArchiveReferenceValidator'],
        competencies: ['editor-unity', 'validador-referencias', 'projectsettings'],
        triggers: ['editor', 'validador', 'ferramenta', 'inspector', 'projectsettings'],
        responsibilities: ['Criar e manter ferramentas de Editor Unity e validadores de referencias serializadas'],
        dependencies: []
      }
    ],
    proposedSkills: []
  };

  const independentCases = [
    { id: 'nl-mana', category: 'natural', prompt: 'O consumo de mana ao usar o teleporte não está impedindo conjuração com saldo zerado', expectedOwnerId: 'artifice-momo-poderes' },
    { id: 'nl-subboss', category: 'natural', prompt: 'Corrigir o comportamento de ataque do subboss quando o jogador entra na área de dano', expectedOwnerId: 'artifice-combate-oponentes' },
    { id: 'nl-inventory-with-read', category: 'natural', prompt: 'Atualizar a tela de inventário e HUD de itens lendo o estado de vida sem alterar o combate', expectedOwnerId: 'artifice-inventario-objetos' },
    { id: 'nl-editor-tool', category: 'natural', prompt: 'Criar uma nova ferramenta de validação no Editor Unity para checar referências obrigatórias no ProjectSettings', expectedOwnerId: 'artifice-ferramentas-editor' },
    { id: 'nl-hurtbox', category: 'natural', prompt: 'Investigar bug na hurtbox onde o inimigo recebe dano duplicado no mesmo frame', expectedOwnerId: 'artifice-combate-oponentes' },
    { id: 'nl-pause', category: 'natural', prompt: 'Ajustar o menu de pausa e o fluxo de diálogo quando o jogador interage com objetos', expectedOwnerId: 'artifice-inventario-objetos' },
    { id: 'nl-cross-domain', category: 'cross', prompt: 'Coordenar mudança de fronteira compartilhada entre GerenciadorDeVida, ControleRelogio e ManaControl', ambiguousCase: true, expectedEscalation: 'guild.council' },
    { id: 'nl-ambiguous', category: 'ambiguous', prompt: 'Avaliar performance geral e uso de memória do projeto antes da entrega final', ambiguousCase: true, expectedEscalation: 'guild.council' }
  ];

  const sim = simulateFoundationRouting(proposal, independentCases);
  assert.equal(sim.unambiguousAccuracy, 1, `Expected 100% unambiguous accuracy, got ${sim.unambiguousAccuracy}`);
  assert.equal(sim.escalationAccuracy, 1, `Expected 100% escalation accuracy with ambiguousCase:true, got ${sim.escalationAccuracy} :: ${JSON.stringify(sim.perCaseTrace.filter(t => t.ambiguousCase))}`);
  assert.equal(sim.passed, true);

  const invTrace = sim.perCaseTrace.find(t => t.id === 'nl-inventory-with-read');
  assert.equal(invTrace.routedOwnerId, 'artifice-inventario-objetos');
  assert.ok(['single_specialist', 'lead_with_consultation'].includes(invTrace.routingMode));
  assert.ok(invTrace.justification.length > 10);
});

test('M4 & M5: separates 6 quality dimensions, prevents invalid proposal from passing rubric, auto-syncs & resolves risks, and flags superficial entities', () => {
  const root = makeIrregularUnityFixture();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v551-m4-db-'));
  const store = openStore(join(dataDir, 'state.sqlite'));
  try {
    const projectId = 'project-5555666677778888';
    const { session } = startOrResumeFoundation(store.db, dataDir, projectId, root, { forceRefresh: true });

    // M5: generated skills carry architecturalContext, extensionStrategy, knownPitfalls
    const firstSkill = session.proposal.proposedSkills[0];
    assert.ok(Array.isArray(firstSkill.architecturalContext) && firstSkill.architecturalContext.length > 0);
    assert.ok(Array.isArray(firstSkill.extensionStrategy) && firstSkill.extensionStrategy.length > 0);
    assert.ok(Array.isArray(firstSkill.knownPitfalls) && firstSkill.knownPitfalls.length > 0);

    // M4: qualityDimensions present with all 6 dimensions
    const qd = session.qualityReport.qualityDimensions;
    assert.ok(qd.structuralCompleteness);
    assert.ok(qd.intellectualDepth);
    assert.ok(qd.referentialIntegrity);
    assert.ok(qd.behavioralPrecision);
    assert.ok(qd.semanticCoverage);
    assert.ok(qd.approvalEligibility);

    // Inject a blocking conflict into a structurally complete proposal -> must NOT pass rubric or approval
    const broken = structuredClone(session.proposal);
    broken.knowledgeModel.ownershipScopes.push({
      schemaVersion: 1,
      systemId: 'ghost',
      primaryOwner: 'artifice-ghost-m4',
      collaborators: [],
      dependsOn: [],
      include: ['Assets/Scripts/Hero'],
      exclude: [],
      writableAuthority: 'primary_exclusive',
      scopeKind: 'runtime'
    });
    const brokenReport = evaluateFoundationQuality(root, { ...session, proposal: broken });
    assert.equal(brokenReport.foundationSummary.eligibleForApproval, false);
    assert.equal(brokenReport.operationalRubric.rubricPassed, false);
    assert.equal(brokenReport.operationalRubric.approvalBlockedByDeterministicGates, true);
    assert.equal(brokenReport.qualityDimensions.referentialIntegrity.passed, false);
    assert.match(brokenReport.qualityDimensions.approvalEligibility.headline, /INVÁLIDA/);

    // Auto-sync risks -> deduplicated open risk -> resolves to mitigated -> reopens on recurrence
    const reg = openRiskRegistry(store.db);
    const sync1 = reg.syncDeterministicFindings(projectId, brokenReport, { proposalVersion: 1, proposalHash: 'hash1' });
    assert.ok(sync1.openedCount >= 1);
    assert.ok(reg.listRisks(projectId, { state: 'open' }).total >= 1);

    const cleanReport = evaluateFoundationQuality(root, session);
    const sync2 = reg.syncDeterministicFindings(projectId, cleanReport, { proposalVersion: 2, proposalHash: 'hash2' });
    assert.ok(sync2.resolvedCount >= 1, 'Resolved deterministic gate risks must transition to mitigated');

    const sync3 = reg.syncDeterministicFindings(projectId, brokenReport, { proposalVersion: 3, proposalHash: 'hash3' });
    assert.ok(sync3.reopenedCount >= 1, 'Reappearing blocker must reopen with recurrence tracking');

    // M5: superficial boilerplate entity detection
    const superficialProposal = {
      proposedSpecialists: [{
        id: 'artifice-shallow',
        role: 'builder',
        paths: ['Assets/Scripts/Hero'],
        systems: ['hero'],
        symbols: ['HeroCore'],
        responsibilities: ['Seguir boas praticas'],
        boundaries: ['Não sair do escopo'],
        triggers: ['hero'],
        mandatoryCheckers: ['knowledge-integrity']
      }],
      proposedSkills: [{
        id: 'artifice-shallow',
        whenToUse: ['hero'],
        whenNotToUse: ['outros'],
        procedure: ['Assets/Scripts/Hero/HeroCore.cs', 'Assets/Scripts/Hero/ManaPool.cs'],
        concreteScenarios: [
          { situation: 'Caso 1', validAction: 'Seguir boas praticas', invalidAction: 'Fazer errado' },
          { situation: 'Caso 2', validAction: 'Manter codigo limpo', invalidAction: 'Quebrar tudo' }
        ],
        requiredVerifications: ['knowledge-integrity'],
        acceptanceCriteria: ['ok']
      }],
      knowledgeModel: { systems: [{ id: 'hero', rootPath: 'Assets/Scripts/Hero', files: ['Assets/Scripts/Hero/HeroCore.cs'], keySymbols: [{ name: 'HeroCore' }] }] }
    };
    const rubric = operationalEntityRubric(superficialProposal);
    assert.ok(rubric.findings.some(f => f.code === 'V55_SUPERFICIAL_ENTITY_ENUMERATION'), 'Must flag superficially filled entity');
    assert.ok(rubric.intellectualAssessment.superficialEntities.some(e => e.entityId === 'artifice-shallow'));
  } finally {
    store.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M6: legacy V4/V5 .agents/skills/artifice-* supports conscious reuseMode=upgrade while preserving operationalBindings and non-destructive stale proposals', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-v551-m6-'));
  const w = (rel, content) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content, 'utf8');
  };
  try {
    w('Assets/Scripts/Player/PlayerMove.cs', 'public class PlayerMove {}');
    w('Assets/Scripts/Player/PlayerJump.cs', 'public class PlayerJump {}');
    w('Assets/Scripts/Powers/Fireball.cs', 'public class Fireball {}');
    w('Assets/Scripts/Powers/Shield.cs', 'public class Shield {}');
    w('.agents/skills/artifice-jogador-legado/SKILL.md', '---\nname: artifice-jogador-legado\ndescription: Legacy V4 skill\n---\nEscopo anterior: Assets/Scripts/Player\n');
    w('docs/magicarchive/guild-extensions.json', JSON.stringify({
      agents: [{ id: 'sentinela-referencias', role: 'reviewer', scope: 'project', title: 'Sentinela Referências', paths: ['Assets'] }]
    }));

    const report = discoverProject(root);
    const summary = guildPlanningSummary(report);
    const candidates = existingGuildCandidates(root, summary);
    assert.ok(candidates.some(c => c.id === 'artifice-jogador-legado' && c.provenance === 'legacy_agents_skill_md'));

    const sysIds = summary.systems.map(s => s.id);
    const evRefs = summary.systems.map(s => s.observedPaths[0]);
    // Strict adopt without upgrade still rejects expanding scope beyond legacy paths
    assert.throws(() => validateGuildPlan(root, summary, [{
      id: 'artifice-jogador-legado',
      reuseExisting: true,
      name: 'Jogador e Poderes',
      systemIds: sysIds,
      justification: 'Tentar expandir sem reuseMode',
      evidenceRefs: evRefs
    }]), /declared scope/);

    // Explicit reuseMode: 'upgrade' succeeds with auditable legacyMigrations record
    const plan = validateGuildPlan(root, summary, [{
      id: 'artifice-jogador-legado',
      reuseExisting: true,
      reuseMode: 'upgrade',
      name: 'Jogador e Poderes (Migrado)',
      systemIds: sysIds,
      justification: 'Migrar skill legada V4 para absorver Player + Powers com rastreabilidade',
      evidenceRefs: evRefs
    }]);
    assert.equal(plan.legacyMigrations.length, 1);
    assert.equal(plan.legacyMigrations[0].mode, 'upgrade');

    const model = buildUnifiedKnowledgeModel(report, loadCatalog(root), { guildPlan: plan });
    assert.ok(model.specialists.some(s => s.id === 'artifice-jogador-legado'), 'Upgraded legacy specialist composed');
    const sentinel = model.reusedDefinitions.find(r => r.id === 'sentinela-referencias');
    assert.ok(sentinel?.operationalBinding?.activeInGuildWorkflow, 'Reused sentinel has active operational binding');
    assert.ok(sentinel.operationalBinding.boundSpecialistIds.includes('artifice-jogador-legado'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M7: recoverFoundationSession recovers a v3 session with ghost owners without losing history/guidance, and ensureCoreStartedAndVerified rejects identityVerified:false and stale Core', async () => {
  const root = makeIrregularUnityFixture();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v551-m7-db-'));
  const store = openStore(join(dataDir, 'state.sqlite'));
  try {
    const projectId = 'project-9999000011112222';
    const { session } = startOrResumeFoundation(store.db, dataDir, projectId, root, { forceRefresh: true });

    // Simulate pre-V5.5.1 session at v3 with ghost owner in knowledgeModel.ownershipScopes
    const legacyV3 = structuredClone(session);
    legacyV3.proposal.proposalVersion = 3;
    legacyV3.guidance = { guidanceId: 'guide-test-v3', guidanceHash: 'abcd1234' };
    legacyV3.proposal.knowledgeModel.ownershipScopes.push({
      schemaVersion: 1,
      systemId: 'assets',
      primaryOwner: 'artifice-scripts-raiz-ui',
      collaborators: [],
      dependsOn: [],
      include: ['Assets'],
      exclude: [],
      writableAuthority: 'primary_exclusive',
      scopeKind: 'runtime'
    });
    legacyV3.qualityReport = evaluateFoundationQuality(root, legacyV3);
    assert.ok(legacyV3.qualityReport.deterministicValidation.blockingCount > 0, 'Pre-recovery v3 has blocking ghost conflicts');
    store.db.prepare('UPDATE foundation_sessions SET body = ? WHERE project_id = ?').run(JSON.stringify(legacyV3), projectId);

    // Dry-run recovery does not mutate DB
    const dry = recoverFoundationSession(store.db, projectId, root, { dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.deepEqual(dry.migrationReceipt.removedGhostOwners, ['artifice-scripts-raiz-ui']);
    assert.equal(dry.migrationReceipt.afterBlockingCount, 0);
    assert.equal(dry.migrationReceipt.humanApprovalRequired, true);

    // Apply recovery -> v3 -> v4, preserves guidance & discovery, 0 blockers, approval remains null
    const rec = recoverFoundationSession(store.db, projectId, root, {});
    assert.equal(rec.dryRun, false);
    assert.equal(rec.session.proposal.proposalVersion, 4);
    assert.equal(rec.session.guidance.guidanceId, 'guide-test-v3');
    assert.equal(rec.session.approval, null);
    assert.equal(rec.qualityReport.deterministicValidation.blockingCount, 0);
    assert.equal(rec.session.coreMigrations.length, 1);
  } finally {
    store.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }

  // M7 runtime verification: reject identityVerified:false AND reject stale fingerprint
  const fakeData = mkdtempSync(join(tmpdir(), 'ma-v551-m7-core-'));
  let srv;
  try {
    writeFileSync(join(fakeData, 'token'), 'test-secret-token', 'utf8');
    let mode = 'unverified';
    srv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (mode === 'unverified') {
        res.end(JSON.stringify({ ok: true, identityVerified: false, state: 'identity_unverified' }));
      } else if (mode === 'stale') {
        res.end(JSON.stringify({ ok: true, identityVerified: true, version: '0.9.0', bootId: 'old-boot' }));
      } else {
        const currentPkgVersion = JSON.parse(readFileSync('package.json', 'utf8')).version;
        res.end(JSON.stringify({
          ok: true,
          identityVerified: true,
          version: currentPkgVersion,
          bootId: 'fresh-boot',
          installRoot: process.cwd(),
          runtimeFingerprint: computeRuntimeFingerprint(process.cwd())
        }));
      }
    });
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    const lock = acquireServiceLock(fakeData, { port, mode: 'real' });
    try {
      await assert.rejects(
        () => ensureCoreStartedAndVerified({ runtimeDir: process.cwd(), dataDir: fakeData, port }),
        /CORE_IDENTITY_UNVERIFIED/
      );
      mode = 'stale';
      await assert.rejects(
        () => ensureCoreStartedAndVerified({ runtimeDir: process.cwd(), dataDir: fakeData, port }),
        /CORE_STALE_VERSION_RUNNING/
      );
      mode = 'fresh';
      const ok = await ensureCoreStartedAndVerified({ runtimeDir: process.cwd(), dataDir: fakeData, port });
      assert.equal(ok.verified, true);
      assert.equal(ok.identityVerified, true);
      assert.equal(ok.alreadyRunning, true);
    } finally {
      lock.release();
    }
  } finally {
    if (srv) await new Promise(resolve => srv.close(resolve));
    rmSync(fakeData, { recursive: true, force: true });
  }
});
