import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { openEvaluations } from '../apps/local-service/services/evaluations.mjs';
import { openEntityHistory } from '../apps/local-service/services/entity-history.mjs';
import { openAcademyGraduation } from '../apps/local-service/services/academy-graduation.mjs';
import { hash } from '../packages/domain/index.mjs';

function stage(data, p, version, text) {
  const candidateId = 'mage_scribe';
  const role = 'specialist';
  const targetKind = 'skill';
  const relativePath = '.agents/skills/mage_scribe/SKILL.md';
  const sha256 = hash(text);
  const packageHash = hash(JSON.stringify({
    candidateId,
    version,
    role,
    targetKind,
    baseHashes: [],
    files: [{ relativePath, sha256 }]
  }));
  const dir = join(data, 'staging', p, candidateId, 'v' + version);
  mkdirSync(join(dir, 'files', '.agents', 'skills', 'mage_scribe'), { recursive: true });
  writeFileSync(join(dir, 'files', relativePath), text);
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
    projectId: p,
    candidateId,
    version,
    role,
    targetKind,
    baseHashes: {},
    files: [{ relativePath, sha256 }],
    packageHash
  }));
  return packageHash;
}

test('M6.1 / B01-B12 / R-V6-02: Academy v1->v2 graduation blocks regressions & self-review, preserves genealogy, requires human approval and supports clean rollback', () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-v6-m6-1-'));
  const store = openStore(join(data, 'core.sqlite'));

  try {
    const user = { kind: 'local_user', principalId: 'local-user', projectId: 'proj_m61' };
    const agent = { kind: 'project_agent', principalId: 'agent:proj_m61', projectId: 'proj_m61' };
    const evals = openEvaluations(store.db, data);
    const history = openEntityHistory(store.db, data);
    const academy = openAcademyGraduation(store.db, { history, evaluations: evals });

    const rel = '.agents/skills/mage_scribe/SKILL.md';
    evals.prepare(user, {
      expectedVersion: 0,
      suite: {
        suiteId: 'suite_m61',
        entityId: 'mage_scribe',
        description: 'v1 to v2 regression guard',
        cases: [
          { id: 'c_dev', split: 'development', critical: true, path: rel, check: 'not_contains', expected: 'forbidden' },
          { id: 'c_held', split: 'heldout', critical: false, path: rel, check: 'contains', expected: 'improved_v2' }
        ]
      }
    });

    const v1Hash = stage(data, 'proj_m61', 1, 'safe v1 baseline');
    const v2BadHash = stage(data, 'proj_m61', 2, 'improved_v2 forbidden regression');
    const v3GoodHash = stage(data, 'proj_m61', 3, 'clean improved_v2 without regression');

    const v1Arch = history.register(user, { entityId: 'mage_scribe', version: 1, expectedLatestVersion: 0, expectedHash: v1Hash, parents: [], reason: 'v1 initial' });
    const v2Arch = history.register(user, { entityId: 'mage_scribe', version: 2, expectedLatestVersion: 1, expectedHash: v2BadHash, parents: [{ entityId: 'mage_scribe', version: 1, snapshotHash: v1Arch.snapshotHash }], reason: 'v2 regression attempt' });
    history.register(user, { entityId: 'mage_scribe', version: 3, expectedLatestVersion: 2, expectedHash: v3GoodHash, parents: [{ entityId: 'mage_scribe', version: 2, snapshotHash: v2Arch.snapshotHash }], reason: 'v3 clean upgrade' });

    const t1 = evals.trial(user, { suiteId: 'suite_m61', suiteVersion: 1, candidateId: 'mage_scribe', candidateVersion: 1, expectedHash: v1Hash });
    const t2Bad = evals.trial(user, { suiteId: 'suite_m61', suiteVersion: 1, candidateId: 'mage_scribe', candidateVersion: 2, expectedHash: v2BadHash });
    const t3Good = evals.trial(user, { suiteId: 'suite_m61', suiteVersion: 1, candidateId: 'mage_scribe', candidateVersion: 3, expectedHash: v3GoodHash });

    // 1. Regression v1->v2Bad is blocked automatically
    const regressed = academy.evaluateV1ToV2(user, {
      entityId: 'mage_scribe',
      fromVersion: 1,
      toVersion: 2,
      baselineTrialId: t1.trialId,
      candidateTrialId: t2Bad.trialId,
      authorPrincipalId: 'mage_scribe',
      reviewerPrincipalId: 'mage_sentinel',
      confirmHumanApproval: true
    });
    assert.equal(regressed.eligibleForGraduation, false);
    assert.equal(regressed.graduated, false);
    assert.equal(regressed.activeVersion, null);

    // 2. Agents cannot self-graduate
    assert.throws(() => academy.evaluateV1ToV2(agent, {
      entityId: 'mage_scribe',
      fromVersion: 1,
      toVersion: 3,
      baselineTrialId: t1.trialId,
      candidateTrialId: t3Good.trialId,
      authorPrincipalId: 'mage_scribe',
      reviewerPrincipalId: 'mage_sentinel'
    }), { code: 'POLICY_DENIED' });

    // 3. Static success is not verified independent review or activation.
    const awaiting = academy.evaluateV1ToV2(user, {
      entityId: 'mage_scribe',
      fromVersion: 1,
      toVersion: 3,
      baselineTrialId: t1.trialId,
      candidateTrialId: t3Good.trialId,
      authorPrincipalId: 'mage_scribe',
      reviewerPrincipalId: 'mage_sentinel',
      confirmHumanApproval: false
    });
    assert.equal(awaiting.eligibleForGraduation, false);
    assert.equal(awaiting.staticChecksPassed, true);
    assert.equal(awaiting.graduated, false);
    assert.equal(awaiting.state, 'canonical_activation_unverified');
    assert.equal(awaiting.activeVersion, null);

    // 4. A declared approval cannot substitute for canonical installation/rollback.
    const graduated = academy.evaluateV1ToV2(user, {
      graduationId: 'grad_m61',
      entityId: 'mage_scribe',
      fromVersion: 1,
      toVersion: 3,
      baselineTrialId: t1.trialId,
      candidateTrialId: t3Good.trialId,
      authorPrincipalId: 'mage_scribe',
      reviewerPrincipalId: 'mage_sentinel',
      confirmHumanApproval: true,
      reason: 'Approved clean upgrade'
    });
    assert.equal(graduated.graduated, false);
    assert.equal(graduated.humanApprovalRequested, true);
    assert.equal(graduated.independenceVerified, false);
    assert.equal(graduated.autoGraduated, false);
    assert.equal(graduated.activeVersion, null);
    assert.equal(graduated.genealogyLink.parentVersion, 1);
    assert.equal(graduated.genealogyLink.childVersion, 3);

    assert.throws(() => academy.rollbackGraduation(user, {
      graduationId: 'grad_m61',
      expectedHash: graduated.graduationHash,
      reason: 'Restore v1 baseline'
    }), { code: 'INVALID_TRANSITION' });
    assert.equal(academy.read(user, 'grad_m61').activeVersion, null);
    assert.throws(() => academy.evaluateV1ToV2(user, {
      entityId: 'mage_scribe', fromVersion: 1, toVersion: 2,
      baselineTrialId: t1.trialId, candidateTrialId: t3Good.trialId,
      authorPrincipalId: 'mage_scribe', reviewerPrincipalId: 'mage_sentinel',
      confirmHumanApproval: true
    }), { code: 'INVALID_INPUT' });
  } finally {
    store.close();
    rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
