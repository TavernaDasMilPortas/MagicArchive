import { digest, fail } from '../../domain/commands.mjs';

/**
 * Evaluates independent guardian/checker verdicts against a pinned baselineDigest.
 * Never permits self-acceptance (author === reviewer) or incomplete checker coverage.
 */
export function evaluateGuardianGate({
  requiredCheckers = [],
  results = [],
  expectedBaselineDigest,
  authorPrincipalId = null,
  reviewerPrincipalId = null
} = {}) {
  if (!expectedBaselineDigest || typeof expectedBaselineDigest !== 'string') {
    fail('INVALID_INPUT', 'expectedBaselineDigest required for guardian gate evaluation');
  }
  if (authorPrincipalId && reviewerPrincipalId && authorPrincipalId === reviewerPrincipalId) {
    return {
      passed: false,
      acceptanceAuthorized: false,
      reason: 'self_acceptance_forbidden',
      details: 'Author principal cannot act as its own independent guardian/reviewer.'
    };
  }

  const byChecker = new Map();
  for (const r of results) {
    if (r && r.checkerId) byChecker.set(r.checkerId, r);
  }

  const missingCheckers = [];
  const staleCheckers = [];
  const incompleteCoverage = [];
  const failedCheckers = [];

  for (const cid of requiredCheckers) {
    const r = byChecker.get(cid);
    if (!r) {
      missingCheckers.push(cid);
      continue;
    }
    if (r.baselineDigest !== expectedBaselineDigest) {
      staleCheckers.push(cid);
    }
    if (r.coverage?.complete === false || r.status === 'incomplete_coverage' || r.status === 'partial') {
      incompleteCoverage.push(cid);
    }
    if (!['pass', 'passed'].includes(String(r.verdict || r.status || '').toLowerCase())) {
      failedCheckers.push(cid);
    }
  }

  const reasons = [];
  if (missingCheckers.length) reasons.push('missing_required_checkers');
  if (staleCheckers.length) reasons.push('stale_baseline_digest');
  if (incompleteCoverage.length) reasons.push('incomplete_checker_coverage');
  if (failedCheckers.length) reasons.push('checker_verdict_not_pass');

  const gateSummary = {
    passed: reasons.length === 0,
    acceptanceAuthorized: false,
    readyForHumanReview: reasons.length === 0,
    reason: reasons[0] ?? null,
    reasons,
    expectedBaselineDigest,
    missingCheckers,
    staleCheckers,
    incompleteCoverage,
    failedCheckers,
    trustClass: 'observed_not_acceptance'
  };

  return {
    ...gateSummary,
    gateDigest: digest(gateSummary)
  };
}
