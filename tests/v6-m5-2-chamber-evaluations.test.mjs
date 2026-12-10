import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { openEvaluations } from '../apps/local-service/services/evaluations.mjs';
import { openChamber } from '../apps/local-service/services/chamber.mjs';
import { digest } from '../packages/domain/commands.mjs';
import { hash } from '../packages/domain/index.mjs';

function stage(data, p, version, text, baseHashes = {}) {
  const candidateId = 'mage';
  const role = 'specialist';
  const targetKind = 'skill';
  const relativePath = '.agents/skills/mage/SKILL.md';
  const sha256 = hash(text);
  const packageHash = hash(JSON.stringify({
    candidateId,
    version,
    role,
    targetKind,
    baseHashes: Object.keys(baseHashes).sort().map(k => [k, baseHashes[k]]),
    files: [{ relativePath, sha256 }]
  }));
  const dir = join(data, 'staging', p, candidateId, 'v' + version);
  mkdirSync(join(dir, 'files', '.agents', 'skills', 'mage'), { recursive: true });
  writeFileSync(join(dir, 'files', relativePath), text);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
    projectId: p,
    candidateId,
    version,
    role,
    targetKind,
    baseHashes,
    files: [{ relativePath, sha256 }],
    packageHash
  }));
  return packageHash;
}

test('M5.2 / A09 / BL06 / R-V6-06 / R-V6-08: evaluations & chamber block author==reviewer and simulated provenance while preserving heldout & human gate', () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-v6-m5-2-'));
  const store = openStore(join(data, 'core.sqlite'));

  try {
    const evals = openEvaluations(store.db, data);
    const user = { kind: 'local_user', principalId: 'local-user', projectId: 'proj_m52' };
    const path = '.agents/skills/mage/SKILL.md';
    const suite = {
      suiteId: 'suite_m52',
      entityId: 'mage',
      description: 'Anti-simulation & heldout checks',
      cases: [
        { id: 'dev_clean', split: 'development', critical: true, path, check: 'not_contains', expected: 'forbidden' },
        { id: 'held_pass', split: 'heldout', critical: false, path, check: 'contains', expected: 'verified' }
      ]
    };
    evals.prepare(user, { expectedVersion: 0, suite });

    const passHash = stage(data, 'proj_m52', 1, 'verified safe content');
    const passTrial = evals.trial(user, {
      suiteId: 'suite_m52',
      suiteVersion: 1,
      candidateId: 'mage',
      candidateVersion: 1,
      expectedHash: passHash
    });

    const failHash = stage(data, 'proj_m52', 2, 'only dev clean missing heldout');
    const failTrial = evals.trial(user, {
      suiteId: 'suite_m52',
      suiteVersion: 1,
      candidateId: 'mage',
      candidateVersion: 2,
      expectedHash: failHash
    });

    // 1. Author == reviewer blocked (INDEPENDENT_REVIEWER_REQUIRED)
    assert.throws(() => evals.evaluateWithIndependence(user, {
      trialId: passTrial.trialId,
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_author'
    }), { code: 'INDEPENDENT_REVIEWER_REQUIRED' });

    // 2. Simulated / self_attested / mock / synthetic provenance blocked (ANTI_SIMULATION_BLOCKED)
    for (const fakeProv of ['simulated', 'self_attested', 'mock', 'synthetic']) {
      assert.throws(() => evals.evaluateWithIndependence(user, {
        trialId: passTrial.trialId,
        authorPrincipalId: 'mage_author',
        reviewerPrincipalId: 'mage_reviewer',
        evidenceProvenance: fakeProv
      }), { code: 'ANTI_SIMULATION_BLOCKED' });
    }

    // 3. Valid independent evaluation of heldout-passing trial keeps acceptanceAuthorized=false, promotion=blocked
    const okEval = evals.evaluateWithIndependence(user, {
      trialId: passTrial.trialId,
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_reviewer',
      evidenceProvenance: 'core_static_artifact_checks'
    });
    assert.equal(okEval.independenceVerified, false);
    assert.equal(okEval.staticChecksPassed, true);
    assert.equal(okEval.reviewProvenance, 'declared_distinct_principals_unverified');
    assert.equal(okEval.heldoutCount, 1);
    assert.equal(okEval.heldoutFailed, 0);
    assert.equal(okEval.eligibleForHumanPromotionDecision, false);
    assert.equal(okEval.acceptanceAuthorized, false);
    assert.equal(okEval.promotion, 'blocked');

    // 4. Heldout failure prevents eligibility
    const heldFail = evals.evaluateWithIndependence(user, {
      trialId: failTrial.trialId,
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_reviewer'
    });
    assert.equal(heldFail.heldoutFailed, 1);
    assert.equal(heldFail.eligibleForHumanPromotionDecision, false);
    assert.equal(heldFail.acceptanceAuthorized, false);

    // 5. Chamber anti-simulation & independence gate
    const planHash = 'a'.repeat(64);
    const chamber = openChamber(store.db, {
      missions: {
        read: () => ({
          state: 'executing',
          plan: { version: 1, hash: planHash, baseline: { status: 'observed', commit: 'b'.repeat(40) } }
        })
      },
      worktrees: {}
    });

    const prep = chamber.prepare(user, {
      chamberId: 'chm_m52',
      missionId: 'mis_m52',
      planVersion: 1,
      planHash,
      alternatives: [
        { id: 'alt_a', approach: 'Approach Alpha' },
        { id: 'alt_b', approach: 'Approach Beta' }
      ],
      allowDirtySource: false
    });
    assert.equal(prep.state, 'prepared');

    // Non-compared chamber blocked
    assert.throws(() => chamber.recommendChamberChoice(user, {
      chamberId: 'chm_m52',
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_reviewer',
      preferredAlternativeId: 'alt_a'
    }), { code: 'INVALID_TRANSITION' });

    // Author == reviewer blocked
    assert.throws(() => chamber.recommendChamberChoice(user, {
      chamberId: 'chm_m52',
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_author',
      preferredAlternativeId: 'alt_a'
    }), { code: 'INDEPENDENT_REVIEWER_REQUIRED' });

    // Simulated verdict blocked
    assert.throws(() => chamber.recommendChamberChoice(user, {
      chamberId: 'chm_m52',
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_reviewer',
      preferredAlternativeId: 'alt_a',
      evidenceProvenance: 'simulated'
    }), { code: 'ANTI_SIMULATION_BLOCKED' });

    // Inject canonical compared revision matching Chamber view integrity check
    const revRow = store.db.prepare("SELECT revision, body FROM chamber_revisions WHERE project_id=? AND chamber_id='chm_m52' ORDER BY revision DESC LIMIT 1").get(user.projectId);
    const comparedBody = {
      ...JSON.parse(revRow.body),
      revision: revRow.revision + 1,
      state: 'compared',
      comparison: {
        environmentHash: 'e'.repeat(64),
        planHash,
        results: [],
        criteriaCoverage: 'all_exact_file_criteria_observed',
        eligibleForTechnicalReview: ['alt_a'],
        acceptanceAuthorized: false,
        mergeAuthorized: false
      }
    };
    store.db.prepare('INSERT INTO chamber_revisions VALUES(?,?,?,?,?)').run(
      user.projectId, 'chm_m52', comparedBody.revision, JSON.stringify(comparedBody), digest(comparedBody)
    );

    const rec = chamber.recommendChamberChoice(user, {
      chamberId: 'chm_m52',
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_reviewer',
      preferredAlternativeId: 'alt_a',
      evidenceProvenance: 'observed_worktree_comparison'
    });
    assert.equal(rec.staticReviewEligible, true);
    assert.equal(rec.independenceVerified, false);
    assert.equal(rec.recommendedEligible, false);
    assert.equal(rec.acceptanceAuthorized, false);
    assert.equal(rec.mergeAuthorized, false);
    assert.equal(rec.requiresLocalUserApproval, true);
  } finally {
    store.close();
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
