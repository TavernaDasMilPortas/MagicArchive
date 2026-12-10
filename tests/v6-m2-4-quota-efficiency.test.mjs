import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../apps/local-service/store.mjs';
import {
  evaluateBudgetAndModelGovernor,
  openBudgetCheckpoints
} from '../apps/local-service/services/assisted-quota.mjs';

test('M2.4 / R-V6-12: handles unknown quota (never zero), independent profiles, limit pauses, unsupported model switch, and revocation', () => {
  // 1. Unknown quota stays 'unknown', tokens stay null (never derived from bytes), concurrency capped to 1
  const unknown = evaluateBudgetAndModelGovernor({
    efficiencyProfile: 'excellence',
    autonomyProfile: 'supervised',
    quotaSnapshot: null
  });
  assert.equal(unknown.profilesIndependent, true);
  assert.equal(unknown.quota.status, 'unknown');
  assert.equal(unknown.quota.remainingPercent, null);
  assert.equal(unknown.quota.tokens.value, null);
  assert.equal(unknown.quota.tokens.derivedFromBytes, false);
  assert.equal(unknown.concurrency.maxAllowed, 1);
  assert.equal(unknown.extraCreditsAllowed, false);

  // 2. Quota limit reached (<=5%) triggers safe checkpoint pause
  const lowQuota = evaluateBudgetAndModelGovernor({
    efficiencyProfile: 'balanced',
    quotaSnapshot: { status: 'reported_current', remainingPercent: 4 }
  });
  assert.equal(lowQuota.paused, true);
  assert.equal(lowQuota.pauseReason, 'quota_limit_reached');
  assert.equal(lowQuota.action, 'pause_safe_checkpoint');

  // 3. Unsupported model switch or unsupported model name
  const noSwitch = evaluateBudgetAndModelGovernor({
    requestedModel: 'gemini-custom',
    hostModelSwitchSupported: false
  });
  assert.equal(noSwitch.model.supported, false);
  assert.equal(noSwitch.model.status, 'model_switch_unsupported_by_host');
  assert.equal(noSwitch.action, 'require_user_model_choice');

  const unsupportedModel = evaluateBudgetAndModelGovernor({
    requestedModel: 'unknown-model',
    supportedModels: ['gemini-pro', 'gemini-flash'],
    hostModelSwitchSupported: true
  });
  assert.equal(unsupportedModel.model.supported, false);
  assert.equal(unsupportedModel.model.status, 'unsupported_model_requested');

  // 4. Approval revocation blocks resume and pauses
  const revoked = evaluateBudgetAndModelGovernor({ approvalRevoked: true });
  assert.equal(revoked.paused, true);
  assert.equal(revoked.pauseReason, 'approval_revoked');
  assert.equal(revoked.resumeCheckpointEligible, false);
});

test('M2.4: budget checkpoints pause cleanly and block resume when approval is revoked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m24-chk-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m24budget001';
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

  try {
    const checkpoints = openBudgetCheckpoints(store.db);
    const paused = checkpoints.pause(agentCtx, {
      missionId: 'm-budget-1',
      planVersion: 2,
      reason: 'Quota <= 5%, pausing safely before task-2',
      snapshot: { completedTasks: ['t1'], pendingTasks: ['t2'] }
    });
    assert.equal(paused.state, 'paused');

    assert.throws(
      () => checkpoints.resume(agentCtx, { checkpointId: paused.checkpointId, approvalRevoked: true }),
      err => err.code === 'POLICY_DENIED'
    );

    const resumed = checkpoints.resume(agentCtx, { checkpointId: paused.checkpointId, approvalRevoked: false });
    assert.equal(resumed.state, 'resumed');
    assert.deepEqual(resumed.snapshot.pendingTasks, ['t2']);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('CLOSE-06: unknown quota enforces the actual effective concurrency cap',()=>{
 const out=evaluateBudgetAndModelGovernor({efficiencyProfile:'excellence',activeConcurrency:1,quotaSnapshot:{status:'unknown',remainingPercent:90}});
 assert.equal(out.quota.status,'unknown');
 assert.equal(out.quota.remainingPercent,null);
 assert.equal(out.concurrency.maxAllowed,1);
 assert.equal(out.paused,true);
 assert.equal(out.pauseReason,'concurrency_limit_reached');
 assert.equal(out.storage.sufficient,null);
 assert.equal(evaluateBudgetAndModelGovernor({quotaSnapshot:{status:'reported_current',remainingPercent:150}}).quota.status,'unknown');
});
