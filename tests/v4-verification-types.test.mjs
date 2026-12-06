import test from 'node:test';
import assert from 'node:assert/strict';
import {validateVerificationReferences} from '../packages/project-kit/foundation/verification-references.mjs';
import {evaluateFoundationQuality} from '../packages/project-kit/foundation/quality-gates.mjs';

test('skill verifications accept only registered checker identifiers', () => {
  assert.doesNotThrow(() => validateVerificationReferences([{id:'combat',requiredVerifications:['knowledge-integrity','boundary-contract-static']}]));
  for (const id of ['decree-unity-meta-integrity','unknown-checker','']) {
    assert.throws(() => validateVerificationReferences([{id:'combat',requiredVerifications:[id]}]));
  }
});

test('legacy proposal with decree in checker field fails deterministic approval gate', () => {
  const report=evaluateFoundationQuality(null,{proposedSkills:[{id:'combat',requiredVerifications:['decree-unity-meta-integrity']}]});
  assert.equal(report.foundationSummary.eligibleForApproval,false);
  assert(report.deterministicValidation.findings.some(f=>f.code==='INVALID_CHECKER_REFERENCE'));
});
