import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { startOrResumeFoundation } from '../packages/project-kit/foundation/ritual.mjs';
import { operationalEntityRubric, verifyOperationalCompetencyDelivery } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import { openRiskRegistry } from '../packages/project-kit/foundation/risk-registry.mjs';

function makeHomologationWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-homol-'));
  mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
  mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
  writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { [SerializeField] private int hp; void Awake() {} }\n');
  writeFileSync(join(root, 'Assets/Scripts/Momo/ManaControl.cs'), 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { public float mana = 10f; }\n');
  writeFileSync(join(root, 'Assets/Editor/MagicArchive/Validator.cs'), 'using UnityEditor;\npublic class Validator { [MenuItem("Tools/V")] public static void Run() {} }\n');
  return root;
}

test('P1 Operational homologation: differentiates existence/resolution/pertinence/delivery/utilization, caps starved scores & auto-registers risks', () => {
  const root = makeHomologationWorkspace();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-homoldb-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-homol', root);
    const proposal = session.proposal;

    // 1. Healthy 24KB budget delivers pertinent competencies with full retrieval proof
    const delivery = verifyOperationalCompetencyDelivery(proposal, { maxBytes: 24000 });
    assert.equal(delivery.passed, true);
    assert.ok(delivery.simulatedCount >= 2);
    for (const sim of delivery.simulations) {
      assert.equal(sim.stages.existence.passed, true);
      assert.equal(sim.stages.resolution.passed, true);
      assert.equal(sim.stages.pertinence.passed, true);
      assert.equal(sim.stages.delivery.passed, true);
      assert.equal(sim.stages.effectiveUtilization.status, 'not_proven_until_mission_run');
      assert.ok(sim.retrievalProof.packHash.length === 64);
      assert.ok(sim.retrievalProof.competencyIds.length >= 2);
    }

    // 2. Starved budget (maxBytes: 2400) delivers 0 competencies -> high intellectual prose cannot yield operational readiness!
    const starvedRubric = operationalEntityRubric(proposal, { contextMaxBytes: 2400 });
    assert.equal(starvedRubric.operationalDelivery.passed, false);
    assert.ok(starvedRubric.operationalDelivery.zeroDeliveryCount >= 1);
    assert.equal(starvedRubric.operationalReadiness.passed, false);
    assert.ok(starvedRubric.intellectualAssessment.dimensions.knowledgeAvailability <= 2);
    assert.ok(starvedRubric.findings.some(f => f.code === 'V552_COMPETENCY_DELIVERY_STARVED' && f.blocking === true));

    // 3. Partial starvation (maxBytes: 6000) still emits warning finding and auto-registers foundation risk
    const starvedQuality = evaluateFoundationQuality(root, session, { contextMaxBytes: 6000 });
    assert.equal(starvedQuality.qualityDimensions.operationalCompetencyDelivery.passed, false);
    const rr = openRiskRegistry(db);
    const synced = rr.syncDeterministicFindings('proj-homol', starvedQuality, {
      proposalVersion: proposal.proposalVersion,
      proposalHash: proposal.proposalHash
    });
    assert.ok(synced.openedCount >= 1);
    const openRisks = rr.listRisks('proj-homol', { state: 'open' });
    assert.ok(openRisks.items.some(r => r.title.includes('V552_COMPETENCY_DELIVERY_STARVED')));

    // 4. Once delivery succeeds at 24KB, the starvation risk automatically transitions to mitigated
    const healthyQuality = evaluateFoundationQuality(root, session, { contextMaxBytes: 24000 });
    assert.equal(healthyQuality.qualityDimensions.operationalCompetencyDelivery.passed, true);
    rr.syncDeterministicFindings('proj-homol', healthyQuality, {
      proposalVersion: proposal.proposalVersion,
      proposalHash: proposal.proposalHash
    });
    const remainingStarved = rr.listRisks('proj-homol', { state: 'open' }).items.filter(r => r.title.includes('V552_COMPETENCY_DELIVERY_STARVED'));
    assert.equal(remainingStarved.length, 0);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
