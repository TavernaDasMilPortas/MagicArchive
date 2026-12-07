import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createUnityRegressionFixture } from './helpers/v55-fixtures.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import { buildUnifiedKnowledgeModel } from '../packages/project-kit/foundation/knowledge-model.mjs';
import {
  deduplicateSkillContent,
  sanitizeEntityForCrossProjectLeaks
} from '../packages/project-kit/foundation/model/entity-composition.mjs';
import { validateBoundaryContract } from '../packages/project-kit/foundation/boundary-contracts.mjs';
import { expandSerializedContractGroups } from '../packages/project-kit/foundation/semantic-review.mjs';
import { getChecker, resolveCanonicalCheckerId } from '../packages/project-kit/checkers/registry.mjs';
import {
  normalizeVerificationReferences,
  validateVerificationReferences
} from '../packages/project-kit/foundation/verification-references.mjs';

test('M4: 3-layer grimoires, real SkillBinding reuse by (skillId, version, contentHash), dossier dependsOn/entryPoints, and operational universal roles', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m4-'));
  createUnityRegressionFixture(root);
  try {
    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    const existingCatalog = {
      agents: [],
      skills: [
        {
          id: 'existing-combat-guard',
          version: '1.2.0',
          contentHash: 'abc123def456',
          systems: ['assets-scripts-combat'],
          paths: ['Assets/Scripts/Combat'],
          skillPath: '.agents/skills/existing-combat-guard/SKILL.md'
        }
      ]
    };

    const model = buildUnifiedKnowledgeModel(discovery, existingCatalog, { projectRoot: root });

    // Multi-skill mages & 3-layer grimoires
    const combatSpec = model.specialists.find(s => s.paths.some(p => p.includes('Combat')));
    assert.ok(combatSpec, 'Combat specialist must exist');
    assert.ok(combatSpec.grimoireLayers?.universal?.length >= 1);
    assert.ok(combatSpec.grimoireLayers?.technology?.length >= 1);
    assert.ok(combatSpec.grimoireLayers?.project?.length >= 1);
    const reusedBinding = combatSpec.skillBindings.find(b => b.reused === true && b.skillId === 'existing-combat-guard');
    assert.ok(reusedBinding, 'Existing project skill must be bound via SkillBinding');
    assert.equal(reusedBinding.version, '1.2.0');
    assert.equal(reusedBinding.contentHash, 'abc123def456');

    const combatSkill = model.skills.find(s => s.id === combatSpec.id);
    assert.equal(combatSkill.reusedFromExisting, true);
    assert.equal(combatSkill.reusedSkillId, 'existing-combat-guard');

    // Dossier dependsOn excludes inferred_unconfirmed and populates entryPoints
    const combatDossier = model.dossiers.find(d => d.systemId === combatSpec.systems[0]);
    assert.ok(combatDossier);
    assert.ok(Array.isArray(combatDossier.dependsOn));
    assert.ok(Array.isArray(combatDossier.entryPoints));
    assert.ok(combatDossier.dependsOn.every(dep =>
      !model.dependencies.some(r => r.from === combatDossier.systemId && r.to === dep && r.kind === 'inferred_unconfirmed' &&
        !model.dependencies.some(c => c.from === combatDossier.systemId && c.to === dep && c.kind !== 'inferred_unconfirmed'))
    ));

    // Operational universal roles (all 6 present with convocationCriteria, expectedOutputs, escalationPolicy)
    for (const id of ['guild.archmage', 'guild.herald', 'guild.chronicler', 'guild.cartographer', 'guild.guardian', 'guild.council']) {
      const role = model.universalCore.find(u => u.id === id);
      assert.ok(role, `Universal role ${id} must be present`);
      assert.ok(Array.isArray(role.triggers) && role.triggers.length >= 1);
      assert.ok(Array.isArray(role.convocationCriteria) && role.convocationCriteria.length >= 1);
      assert.ok(Array.isArray(role.expectedOutputs) && role.expectedOutputs.length >= 1);
      assert.ok(typeof role.escalationPolicy === 'string' && role.escalationPolicy.length > 0);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M4: skill step/scenario deduplication and cross-project leak sanitization', () => {
  const deduped = deduplicateSkillContent({
    procedure: ['Step A', '  step   a ', 'Step B'],
    whenToUse: ['Edit combat', 'EDIT COMBAT'],
    concreteScenarios: [
      { situation: 'HP change', validAction: 'Test HP', invalidAction: 'Skip' },
      { situation: '  hp   change ', validAction: 'Dup', invalidAction: 'Skip' }
    ]
  });
  assert.deepEqual(deduped.procedure, ['Step A', 'Step B']);
  assert.deepEqual(deduped.whenToUse, ['Edit combat']);
  assert.equal(deduped.concreteScenarios.length, 1);

  const leak = sanitizeEntityForCrossProjectLeaks(
    { summary: 'Reference to Celestial Cross combat loop and Fragmentos inventory' },
    'Unity project Assets/Scripts/Combat'
  );
  assert.ok(!leak.entity.summary.includes('Celestial Cross'));
  assert.ok(!leak.entity.summary.includes('Fragmentos'));
  assert.deepEqual(leak.detectedLeaks.sort(), ['celestial cross', 'fragmentos']);

  // Allowed when genuinely present in active project corpus
  const legitimate = sanitizeEntityForCrossProjectLeaks(
    { summary: 'Update Fragmentos dialogue registry' },
    'Fragmentos dialogue docs/gdd/fragmentos.md'
  );
  assert.ok(legitimate.entity.summary.includes('Fragmentos'));
  assert.equal(legitimate.detectedLeaks.length, 0);
});

test('M4: intra-domain contracts, security_risk separation, SerializeField grouped expansion, and canonical verifier aliases', () => {
  const intra = validateBoundaryContract({
    id: 'intra-combat-hud',
    name: 'CombatController updates DamagePopup',
    scope: 'intra_domain',
    kind: 'data_exchange',
    state: 'observed_static',
    invariant: 'Damage event passes non-negative payload',
    claimRole: 'observed_behavior',
    claimRationale: 'Static call observed in CombatController.cs',
    claimVerification: 'structural_only',
    producer: { systemId: 'combat', symbol: 'CombatController', path: 'Assets/Scripts/Combat/CombatController.cs' },
    consumer: { systemId: 'combat', symbol: 'DamagePopup', path: 'Assets/Scripts/Combat/DamagePopup.cs' },
    evidenceRefs: ['Assets/Scripts/Combat/CombatController.cs'],
    verification: { kind: 'csharp_field_signals', notes: 'Signals checked', fields: [{ name: 'damage', type: 'int' }] }
  });
  assert.equal(intra.scope, 'intra_domain');

  // Security risk cannot be disguised as proposed_invariant
  assert.throws(() => validateBoundaryContract({
    id: 'unsafe-token-log',
    name: 'Logs unredacted token',
    scope: 'inter_domain',
    kind: 'api_call',
    state: 'observed_static',
    severity: 'security_risk',
    invariant: 'Keep logging tokens',
    claimRole: 'proposed_invariant',
    claimRationale: 'Observed logging',
    claimVerification: 'behavioral_test_required',
    producer: { systemId: 'combat', symbol: 'CombatController', path: 'Assets/Scripts/Combat/CombatController.cs' },
    consumer: { systemId: 'telemetry', symbol: 'LogSink', path: 'Assets/Scripts/Telemetry/LogSink.cs' },
    evidenceRefs: ['Assets/Scripts/Combat/CombatController.cs'],
    verification: { kind: 'manual_runtime', notes: 'Needs audit' }
  }), /Security risk or hypothesis cannot be declared a proposed invariant/);

  // Grouped SerializeField expansion (P35)
  const expanded = expandSerializedContractGroups([
    {
      groupId: 'grp-combat-stats',
      systemId: 'combat',
      component: 'CombatController',
      fields: ['maxHp', 'attackPower', 'critChance'],
      summary: 'Initialized in inspector/prefab',
      evidenceRefs: ['Assets/Scripts/Combat/CombatController.cs']
    }
  ]);
  assert.equal(expanded.length, 3);
  assert.equal(expanded[0].entityId, 'contract:maxHp');
  assert.equal(expanded[0].parentGroupId, 'grp-combat-stats');
  assert.equal(expanded[0].groupedExpansion, true);

  // Canonical checker IDs & alias resolution (P33)
  assert.equal(resolveCanonicalCheckerId('duplicate-guid'), 'unity-duplicate-guid');
  assert.equal(getChecker('asmdef').checkerId, 'unity-asmdef-dependencies');
  const norm = normalizeVerificationReferences([{ id: 'sk-1', requiredVerifications: ['knowledge', 'serialization', 'knowledge-integrity'] }]);
  assert.deepEqual(norm[0].requiredVerifications, ['knowledge-integrity', 'unity-serialization-signals']);
  assert.doesNotThrow(() => validateVerificationReferences([{ id: 'sk-1', requiredVerifications: ['duplicate-guid', 'lifecycle'] }]));
});
