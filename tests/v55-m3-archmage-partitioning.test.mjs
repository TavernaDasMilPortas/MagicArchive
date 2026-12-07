import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createUnityRegressionFixture, createNonUnityFixture } from './helpers/v55-fixtures.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import {
  normalizeOwnershipScope,
  resolveOwnershipUniverse,
  validateOwnershipScopes
} from '../packages/project-kit/foundation/model/ownership-scope.mjs';
import {
  computeDomainArchitectureIndicators,
  generatePartitionAlternatives
} from '../packages/project-kit/foundation/split-partition.mjs';
import {
  significantGuildSystems,
  buildCompetencyPlan
} from '../packages/project-kit/foundation/guild-plan.mjs';
import {
  buildUnifiedKnowledgeModel,
  deriveOmittedSystems
} from '../packages/project-kit/foundation/knowledge-model.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { ARCHMAGE_PHASES, openFoundationGuidance } from '../packages/project-kit/foundation/guidance.mjs';

test('M3: generatePartitionAlternatives produces >=2 alternatives for monolithic/residual domains and detects anti-patterns', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m3-partition-'));
  createUnityRegressionFixture(root);
  try {
    // Add two tiny 1-file residual systems to trigger micro-agent consolidation alternative
    mkdirSync(join(root, 'Assets/Game/TinyA'), { recursive: true });
    mkdirSync(join(root, 'Assets/Game/TinyB'), { recursive: true });
    writeFileSync(join(root, 'Assets/Game/TinyA/HelperA.cs'), 'namespace Game.TinyA { public class HelperA {} }\n');
    writeFileSync(join(root, 'Assets/Game/TinyB/HelperB.cs'), 'namespace Game.TinyB { public class HelperB {} }\n');

    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    const plan = generatePartitionAlternatives(discovery);

    assert.equal(plan.ambiguousDomainsFound, true);
    assert.ok(plan.alternatives.length >= 2, `Expected >=2 alternatives, got ${plan.alternatives.length}`);
    assert.ok(plan.alternatives.some(a => a.recommended && a.strategy === 'domain_cohesive_with_editor_separation'));
    assert.ok(plan.antiPatterns.some(a => a.kind === 'unnecessary_micro_agents'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M3: trivial coherent project does not invent fake splits in generatePartitionAlternatives', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m3-trivial-'));
  try {
    mkdirSync(join(root, 'src/Auth'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'trivial-auth', version: '1.0.0' }));
    writeFileSync(join(root, 'src/Auth/AuthService.ts'), 'export class AuthService { validate() { return true; } }\n');
    writeFileSync(join(root, 'src/Auth/AuthPolicy.ts'), 'export class AuthPolicy { allow() { return true; } }\n');

    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    const ind = computeDomainArchitectureIndicators(discovery.systems.find(s => s.rootPath === 'src/Auth') ?? discovery.systems[0], discovery);
    assert.equal(ind.isMonolithicCandidate, false);
    const plan = generatePartitionAlternatives({
      ...discovery,
      systems: discovery.systems.filter(s => s.rootPath !== '.'),
      dependencyGraph: { edges: [] }
    });
    assert.equal(plan.ambiguousDomainsFound, false);
    assert.equal(plan.alternatives.length, 1);
    assert.equal(plan.alternatives[0].strategy, 'one_specialist_per_coherent_domain');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M3: OwnershipScope rejects ".", traversal, symlinks/junctions, and Windows case-insensitive exclusive conflicts while allowing explicit_shared', () => {
  assert.throws(() => normalizeOwnershipScope({ primaryOwner: 'artifice-a', include: ['.'] }), err => err.code === 'OWNERSHIP_ROOT_CATCHALL');
  assert.throws(() => normalizeOwnershipScope({ primaryOwner: 'artifice-a', include: ['./'] }), err => err.code === 'OWNERSHIP_ROOT_CATCHALL');
  assert.throws(() => normalizeOwnershipScope({ primaryOwner: 'artifice-a', include: ['**/*'] }), err => err.code === 'OWNERSHIP_ROOT_CATCHALL');
  assert.throws(() => normalizeOwnershipScope({ primaryOwner: 'artifice-a', include: ['Assets/../Outside'] }), err => err.code === 'OWNERSHIP_PATH_TRAVERSAL');

  const tmp = mkdtempSync(join(tmpdir(), 'v55-m3-junction-'));
  try {
    const outside = join(tmp, 'outside');
    const proj = join(tmp, 'proj');
    mkdirSync(outside, { recursive: true });
    mkdirSync(join(proj, 'Assets'), { recursive: true });
    writeFileSync(join(outside, 'secret.txt'), 'secret\n');
    symlinkSync(outside, join(proj, 'Assets', 'Linked'), process.platform === 'win32' ? 'junction' : 'dir');

    assert.throws(
      () => normalizeOwnershipScope({ primaryOwner: 'artifice-a', include: ['Assets/Linked'] }, { projectRoot: proj }),
      err => err.code === 'OWNERSHIP_SYMLINK_REJECTED' || err.code === 'OWNERSHIP_PATH_ESCAPE'
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const universe = ['Assets/Combat/CombatController.cs'];
  const exclusiveConflict = validateOwnershipScopes([
    { primaryOwner: 'artifice-a', include: ['Assets/Combat'], writableAuthority: 'primary_exclusive' },
    { primaryOwner: 'artifice-b', include: ['assets/combat'], writableAuthority: 'primary_exclusive' }
  ], { filesUniverse: universe, platform: 'win32' });
  assert.equal(exclusiveConflict.valid, false);
  assert.equal(exclusiveConflict.conflicts[0].code, 'OWNERSHIP_WRITE_CONFLICT');

  const sharedAllowed = validateOwnershipScopes([
    { primaryOwner: 'artifice-a', include: ['Assets/Combat'], writableAuthority: 'explicit_shared' },
    { primaryOwner: 'artifice-b', include: ['assets/combat'], writableAuthority: 'explicit_shared' }
  ], { filesUniverse: universe, platform: 'win32' });
  assert.equal(sharedAllowed.valid, true);
  assert.equal(sharedAllowed.conflicts.length, 0);

  const resolved = resolveOwnershipUniverse({ primaryOwner: 'artifice-a', include: ['Assets/Combat'], exclude: ['Assets/Combat/Editor'] }, [
    'Assets/Combat/CombatController.cs',
    'Assets/Combat/Editor/CombatInspector.cs'
  ]);
  assert.deepEqual(resolved.resolvedFiles, ['Assets/Combat/CombatController.cs']);
});

test('M3: Council universal role, CompetencyPlan, nested Editor & hygiene handling in KnowledgeModel and QualityGates', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m3-model-'));
  createUnityRegressionFixture(root);
  try {
    writeFileSync(join(root, 'README.md'), '# Root hygiene\n');
    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    const sig = significantGuildSystems(discovery.systems);
    assert.ok(!sig.some(s => s.rootPath === '.' || s.scopeKind === 'workspace_hygiene'), 'Root "." / workspace_hygiene must be excluded from significant systems');
    assert.ok(sig.some(s => s.scopeKind === 'editor_tooling'), 'Nested Editor tooling should remain a significant subsystem');

    const comp = buildCompetencyPlan(discovery, null, { projectRoot: root });
    assert.ok(comp.profiles.length >= 2);
    assert.equal(comp.ownershipValidation.valid, true);

    const model = buildUnifiedKnowledgeModel(discovery, { importedCount: 0, definitions: [], docs: [], skills: [] }, { projectRoot: root });
    const council = model.universalCore.find(u => u.id === 'guild.council');
    assert.ok(council, 'guild.council (Conselho) must be present in universalCore');
    assert.equal(council.role, 'council');
    assert.ok(Array.isArray(council.convocationCriteria) && council.convocationCriteria.length >= 3);
    assert.ok(Array.isArray(model.ownershipScopes) && model.ownershipScopes.length >= 1);

    const omitted = deriveOmittedSystems(model);
    assert.deepEqual(omitted, [], 'All significant non-hygiene systems should have owners');

    const validGates = evaluateFoundationQuality(root, { knowledgeModel: model, omittedSystems: [] });
    assert.ok(!validGates.deterministicValidation.findings.some(f => f.code === 'OWNERSHIP_WRITE_CONFLICT' || f.code === 'OWNERSHIP_ROOT_CATCHALL'));

    const brokenGates = evaluateFoundationQuality(root, {
      knowledgeModel: {
        ...model,
        guildPlan: model.guildPlan ?? { groups: [] },
        ownershipScopes: [
          { primaryOwner: 'artifice-a', include: ['Assets/Scripts/Combat'], writableAuthority: 'primary_exclusive' },
          { primaryOwner: 'artifice-b', include: ['Assets/Scripts/Combat'], writableAuthority: 'primary_exclusive' }
        ]
      },
      omittedSystems: [{ id: 'combat', name: 'Combat' }]
    });
    assert.ok(brokenGates.deterministicValidation.findings.some(f => f.code === 'V4_SYSTEM_WITHOUT_OWNER' && f.classification === 'blocking'));
    assert.ok(brokenGates.deterministicValidation.findings.some(f => f.code === 'OWNERSHIP_WRITE_CONFLICT' && f.classification === 'blocking'));

    const rootCatchAllGates = evaluateFoundationQuality(root, {
      knowledgeModel: {
        ...model,
        ownershipScopes: [{ primaryOwner: 'artifice-a', include: ['.'], writableAuthority: 'primary_exclusive' }]
      },
      omittedSystems: []
    });
    assert.ok(rootCatchAllGates.deterministicValidation.findings.some(f => f.code === 'OWNERSHIP_ROOT_CATCHALL' && f.classification === 'blocking'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M3: Resumable 9-phase Archmage guidance validates phases and throws GUIDANCE_STALE_SESSION / GUIDANCE_CAS_CONFLICT explicitly', () => {
  assert.equal(ARCHMAGE_PHASES.length, 9);
  const root = mkdtempSync(join(tmpdir(), 'v55-m3-guidance-'));
  createNonUnityFixture(root);
  const dataDir = mkdtempSync(join(tmpdir(), 'v55-m3-db-'));
  let db;
  try {
    db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    const guidance = openFoundationGuidance(db);

    const started = guidance.begin('proj-m3', root, { requireGuildPlan: true, requireQualityRubric: true });
    assert.equal(started.archmagePhase, 'reconnaissance');

    const p2 = guidance.advancePhase('proj-m3', root, {
      guidanceId: started.guidanceId,
      expectedGuidanceHash: started.guidanceHash,
      phase: 'cartography',
      deliverable: { confirmedEdges: 2 }
    });
    assert.equal(p2.archmagePhase, 'cartography');
    assert.equal(p2.phaseDeliverables.cartography.payload.confirmedEdges, 2);

    assert.throws(
      () => guidance.advancePhase('proj-m3', root, { guidanceId: 'guide-stale', expectedGuidanceHash: p2.guidanceHash, phase: 'critique', deliverable: {} }),
      err => err.code === 'GUIDANCE_STALE_SESSION'
    );
    assert.throws(
      () => guidance.advancePhase('proj-m3', root, { guidanceId: started.guidanceId, expectedGuidanceHash: started.guidanceHash, phase: 'critique', deliverable: {} }),
      err => err.code === 'GUIDANCE_CAS_CONFLICT'
    );
  } finally {
    db?.close?.();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
