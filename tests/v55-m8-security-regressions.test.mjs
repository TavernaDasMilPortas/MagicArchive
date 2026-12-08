import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { openRiskRegistry } from '../packages/project-kit/foundation/risk-registry.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import { normalizeOwnershipScope } from '../packages/project-kit/foundation/model/ownership-scope.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import {
  buildUnifiedKnowledgeModel,
  projectProposalFromModel,
  applyModelRevision
} from '../packages/project-kit/foundation/knowledge-model.mjs';
import { retainSemanticReviews } from '../packages/project-kit/foundation/semantic-review.mjs';
import { operationalEntityRubric } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { simulateFoundationRouting } from '../packages/project-kit/foundation/routing-simulator.mjs';
import { sanitizeEntityForCrossProjectLeaks } from '../packages/project-kit/foundation/model/entity-composition.mjs';
import {
  createUnityRegressionFixture,
  createNonUnityFixture
} from './helpers/v55-fixtures.mjs';

test('M8 security: redacts tokens/secrets, rejects consent bypass and blocks traversal/symlinks', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-m8-sec-'));
  const dbPath = join(tmp, 'events.sqlite');
  let db;
  try {
    db = new DatabaseSync(dbPath);
    applyMigrations(db);

    const rr = openRiskRegistry(db);
    const risk = rr.upsertRisk('project-1111222233334444', {
      title: 'Secret leakage test',
      summary: 'Found Authorization: Bearer mySecretToken_XYZ_123 and api_key=topSecretKey99',
      severity: 'critical'
    });
    assert.ok(!risk.summary.includes('mySecretToken_XYZ_123'));
    assert.ok(!risk.summary.includes('topSecretKey99'));
    assert.ok(risk.summary.includes('[REDACTED_SECRET]'));

    const act = openProjectActivations(db, { dataDir: tmp });
    const req = act.beginConsentRequest('project-1111222233334444', tmp, { ttlSeconds: 300 });
    // Public status never exposes nonce
    const status = act.getActivation('project-1111222233334444', tmp);
    assert.equal(status.consentNonce, undefined);
    // Agent cannot confirm consent
    assert.throws(
      () => act.confirmConsentLocal('project-1111222233334444', tmp, { consentNonce: req.consentNonce, actor: 'agent' }),
      err => err.code === 'CONSENT_ACTOR_FORBIDDEN'
    );

    // Traversal and junction escapes blocked
    assert.throws(() => normalizeOwnershipScope({ primaryOwner: 'a', include: ['.'] }), err => err.code === 'OWNERSHIP_ROOT_CATCHALL');
    assert.throws(() => normalizeOwnershipScope({ primaryOwner: 'a', include: ['../outside'] }), err => err.code === 'OWNERSHIP_PATH_TRAVERSAL');
    const outside = join(tmp, 'outside');
    const proj = join(tmp, 'proj');
    mkdirSync(outside, { recursive: true });
    mkdirSync(join(proj, 'Assets'), { recursive: true });
    symlinkSync(outside, join(proj, 'Assets', 'Escape'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(
      () => normalizeOwnershipScope({ primaryOwner: 'a', include: ['Assets/Escape'] }, { projectRoot: proj }),
      err => err.code === 'OWNERSHIP_SYMLINK_REJECTED' || err.code === 'OWNERSHIP_PATH_ESCAPE'
    );
  } finally {
    db?.close?.();
    rmSync(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
});

test('M8 regressions: Celestial Cross lessons (P19, P22, P28, P29, P38, P39) hold via synthetic fixtures', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m8-cc-'));
  createUnityRegressionFixture(root);
  try {
    // Inject explicit numeric += regression alongside valid event subscription
    writeFileSync(
      join(root, 'Assets/Scripts/Combat/NumericAccum.cs'),
      'namespace Game.Combat {\n  public class NumericAccum {\n    private int hp = 100;\n    public void Tick(int dmg) { hp += -dmg; }\n  }\n}\n'
    );

    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    // P28: numeric += did not emit event_subscription
    const evs = (discovery.evidenceIndex?.evidences ?? []).filter(
      e => e.path === 'Assets/Scripts/Combat/NumericAccum.cs' && e.type === 'event_subscription'
    );
    assert.equal(evs.length, 0);

    // P39 & P19: Editor tooling separated, root '.' not promoted to authored domain
    assert.ok(discovery.systems.some(s => s.scopeKind === 'editor_tooling'));
    assert.ok(!discovery.systems.some(s => s.rootPath === '.' && s.scopeKind !== 'workspace_hygiene'));

    // P38 leak check
    const leak = sanitizeEntityForCrossProjectLeaks(
      { notes: 'Migration note citing Celestial Cross combat' },
      'Game.Combat Inventory'
    );
    assert.ok(!leak.entity.notes.includes('Celestial Cross'));

    // P22 & P38: authored objective + unrelated reviews preserved on paths patch
    const model = buildUnifiedKnowledgeModel(discovery, { agents: [], skills: [] }, { projectRoot: root });
    const specs = model.specialists;
    assert.ok(specs.length >= 2);
    const authored = applyModelRevision(model, {
      specialistOverrides: [{
        id: specs[0].id,
        action: 'update',
        objective: 'Preserved combat objective',
        justification: 'Authorial test',
        evidence: [specs[0].paths[0]]
      }]
    });
    const baseProp = projectProposalFromModel(authored);
    baseProp.semanticReviewRecords = authored.specialists.map(s => ({
      entityId: s.id,
      status: 'reviewed',
      summary: 'Ok',
      scenarios: ['S1', 'S2'],
      evidenceRefs: s.paths
    }));
    const patched = applyModelRevision(authored, {
      specialistOverrides: [{
        id: specs[0].id,
        action: 'update',
        paths: [...specs[0].paths, 'Assets/Data'],
        justification: 'Path refinement',
        evidence: [specs[0].paths[0]]
      }]
    });
    const nextProp = projectProposalFromModel(patched);
    assert.equal(patched.specialists.find(s => s.id === specs[0].id).objective, 'Preserved combat objective');
    const impact = retainSemanticReviews(baseProp, nextProp);
    assert.ok(impact.retained.some(r => r.entityId === specs[1].id));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M8 generality: non-Unity TypeScript/Node workspace completes Foundation model, rubric (>=85) and routing simulation without Unity assumptions', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m8-nonunity-'));
  createNonUnityFixture(root);
  try {
    writeFileSync(join(root, 'packages/shared/src/types.ts'), 'export interface RoleContract { id: string; }\n');
    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    assert.equal(discovery.stack.engines.some(e => e.name === 'unity'), false);
    const model = buildUnifiedKnowledgeModel(discovery, { agents: [], skills: [] }, { projectRoot: root });
    const proposal = projectProposalFromModel(model);
    assert.ok(proposal.proposedSpecialists.length >= 2);
    assert.ok(proposal.proposedSkills.every(sk => !(sk.requiredVerifications ?? []).some(v => v.startsWith('unity-'))));

    const rubric = operationalEntityRubric(proposal);
    assert.ok(rubric.weightedScore >= 85, `Expected non-Unity rubric >=85, got ${rubric.weightedScore}`);
    assert.equal(rubric.rubricPassed, true);

    const sim = simulateFoundationRouting(proposal);
    assert.equal(sim.passed, true);
    assert.ok(sim.unambiguousAccuracy >= 0.9);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
