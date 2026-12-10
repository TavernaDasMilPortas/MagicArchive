import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runChecker, evaluateGuardianGate } from '../packages/project-kit/checkers/runner.mjs';

test('M5.1 / P01-P05 / R-V6-08: checkers emit baselineDigest, trustClass=observed_not_acceptance, complete coverage and block self-acceptance or stale baselines', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m5-1-'));
  mkdirSync(join(dir, 'Assets', 'Scripts'), { recursive: true });
  writeFileSync(join(dir, 'Assets', 'Scripts', 'Player.cs'), 'class Player {}');
  writeFileSync(join(dir, 'Assets', 'Scripts', 'Player.cs.meta'), 'fileFormatVersion: 2\nguid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n');

  try {
    // 1. Self-acceptance blocked inside runner
    const selfBlocked = await runChecker(dir, 'unity-duplicate-guid', {
      projectId: 'proj_m51',
      authorPrincipalId: 'mage_author',
      checkerPrincipalId: 'mage_author'
    });
    assert.equal(selfBlocked.status, 'blocked_self_acceptance');
    assert.equal(selfBlocked.verdict, 'not_executed');
    assert.equal(selfBlocked.acceptanceAuthorized, false);

    // 2. Valid independent checker execution
    const res = await runChecker(dir, 'unity-duplicate-guid', {
      projectId: 'proj_m51',
      authorPrincipalId: 'mage_author',
      checkerPrincipalId: 'mage_sentinel'
    });
    assert.equal(res.verdict, 'passed');
    assert.equal(res.trustClass, 'observed_not_acceptance');
    assert.equal(res.acceptanceAuthorized, false);
    assert.equal(res.coverage.complete, true);
    assert.match(res.baselineDigest, /^[a-f0-9]{64}$/);

    // 3. Guardian gate enforces distinct reviewer, exact baselineDigest, complete coverage
    const selfGate = evaluateGuardianGate({
      requiredCheckers: ['unity-duplicate-guid'],
      results: [res],
      expectedBaselineDigest: res.baselineDigest,
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_author'
    });
    assert.equal(selfGate.passed, false);
    assert.equal(selfGate.reason, 'self_acceptance_forbidden');

    const staleGate = evaluateGuardianGate({
      requiredCheckers: ['unity-duplicate-guid'],
      results: [res],
      expectedBaselineDigest: 'f'.repeat(64),
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_sentinel'
    });
    assert.equal(staleGate.passed, false);
    assert.equal(staleGate.reason, 'stale_baseline_digest');

    const partialGate = evaluateGuardianGate({
      requiredCheckers: ['unity-duplicate-guid'],
      results: [{ ...res, coverage: { complete: false } }],
      expectedBaselineDigest: res.baselineDigest,
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_sentinel'
    });
    assert.equal(partialGate.passed, false);
    assert.equal(partialGate.reason, 'incomplete_checker_coverage');

    const okGate = evaluateGuardianGate({
      requiredCheckers: ['unity-duplicate-guid'],
      results: [res],
      expectedBaselineDigest: res.baselineDigest,
      authorPrincipalId: 'mage_author',
      reviewerPrincipalId: 'mage_sentinel'
    });
    assert.equal(okGate.passed, true);
    assert.equal(okGate.readyForHumanReview, true);
    assert.equal(okGate.acceptanceAuthorized, false);
    assert.equal(okGate.trustClass, 'observed_not_acceptance');
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
