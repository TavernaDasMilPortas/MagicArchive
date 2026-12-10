import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../apps/local-service/store.mjs';
import {
  authorizeOperation,
  computeRiskLevel,
  evaluateAuthorization,
  openPolicyApprovals, requireCoreAction, corePolicyDigest, corePolicyVersion
} from '../apps/local-service/services/policy.mjs';

test('M2.1 / R-V6-06: Core computes R1-R4 risk independently and ignores clientDeclaredRisk escalation bypass', () => {
  assert.equal(computeRiskLevel({ operationKind: 'workspace.inspect' }), 'R0');
  assert.equal(computeRiskLevel({ operationKind: 'mission.plan' }), 'R1');
  assert.equal(computeRiskLevel({ operationKind: 'temporary_mage.spawn' }), 'R2');
  assert.equal(computeRiskLevel({ operationKind: 'scope.expand', scopeChanged: true }), 'R3');
  assert.equal(computeRiskLevel({ operationKind: 'mission.plan', targetPaths: ['ProjectSettings/TagManager.asset'] }), 'R3');
  assert.equal(computeRiskLevel({ operationKind: 'mission.plan', targetPaths: ['apps/local-service/services/policy.mjs'] }), 'R4');

  const agent = { kind: 'project_agent', principalId: 'agent:p1', projectId: 'p1' };

  // Client claims R1 under expedition profile -> Core still computes R3 and blocks without approval
  const r3Blocked = evaluateAuthorization({
    actor: agent,
    operationKind: 'scope.expand',
    scopeChanged: true,
    autonomyProfile: 'expedition',
    efficiencyProfile: 'economic',
    clientDeclaredRisk: 'R1'
  });
  assert.equal(r3Blocked.computedRisk, 'R3');
  assert.equal(r3Blocked.clientDeclaredRiskIgnored, true);
  assert.equal(r3Blocked.authorized, false);
  assert.equal(r3Blocked.requiresApproval, true);

  // Supervised blocks R2 without approval, whereas balanced allows R2
  const r2Supervised = evaluateAuthorization({
    actor: agent,
    operationKind: 'temporary_mage.spawn',
    autonomyProfile: 'supervised'
  });
  assert.equal(r2Supervised.authorized, false);
  const r2Balanced = evaluateAuthorization({
    actor: agent,
    operationKind: 'temporary_mage.spawn',
    autonomyProfile: 'balanced'
  });
  assert.equal(r2Balanced.authorized, true);

  // R4 requires BOTH approval AND independent review (BL06/A09)
  const user = { kind: 'local_user', principalId: 'local-user', projectId: 'p1' };
  const r4NoReview = evaluateAuthorization({
    actor: user,
    operationKind: 'policy.update',
    independentReviewSatisfied: false
  });
  assert.equal(r4NoReview.computedRisk, 'R4');
  assert.equal(r4NoReview.authorized, false);
  assert.equal(r4NoReview.requiresIndependentReview, true);

  const r4WithReview = evaluateAuthorization({
    actor: user,
    operationKind: 'policy.update',
    independentReviewSatisfied: true
  });
  assert.equal(r4WithReview.authorized, true);

  // Legacy authorizeOperation contract preserved
  assert.equal(authorizeOperation(agent, 'workspace.inspect').risk, 'R0');
});

test('M2.1 / R-V6-06: versioned approvals bind targetHash/planVersion, reject agent grants and stale/revoked approvals', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m21-pol-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m21policy001';
  const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };
  const targetHash = 'a'.repeat(64);

  try {
    const approvals = openPolicyApprovals(store.db);

    // Agent cannot grant policy approvals
    assert.throws(
      () => approvals.grant(agentCtx, { operationKind: 'foundation.materialize', targetHash, planVersion: 2, reason: 'Self-approve', computedRisk: 'R3' }),
      err => err.code === 'POLICY_DENIED'
    );

    const granted = approvals.grant(userCtx, {
      operationKind: 'foundation.materialize',
      targetHash,
      planVersion: 2,
      missionId: 'm-1',
      reason: 'Creator approved materialization v2',
      computedRisk: 'R3'
    });
    assert.equal(granted.state, 'approved');
    assert.equal(granted.policyDigest,corePolicyDigest);
    assert.equal(granted.policyVersion,corePolicyVersion);

    // Valid matching approval authorizes R3
    const ok = evaluateAuthorization({
      actor: agentCtx,
      operationKind: 'foundation.materialize',
      targetHash,
      planVersion: 2,
      missionId:'m-1',
      approval: granted
    });
    assert.equal(ok.authorized, true);
    assert.equal(evaluateAuthorization({actor:agentCtx,operationKind:'foundation.materialize',targetHash,planVersion:2,missionId:'m-1',approval:{...granted,policyDigest:'legacy'}}).authorized,false);
    const req={operationKind:'foundation.materialize',targetHash,planVersion:2,missionId:'m-1'};
    assert.equal(approvals.evaluate(agentCtx,req,{approvalId:granted.approvalId}).authorized,true);
    assert.equal(evaluateAuthorization({actor:agentCtx,...req,missionId:'another-mission',approval:granted}).authorized,false);
    assert.equal(evaluateAuthorization({actor:agentCtx,...req,targetHash:null,approval:granted}).authorized,false);
    assert.equal(evaluateAuthorization({actor:{kind:'project_agent',principalId:'agent:other',projectId:'other'},...req,approval:granted}).authorized,false);
    assert.equal(evaluateAuthorization({actor:null,operationKind:'mission.plan'}).authorized,false);

    // Stale targetHash or planVersion rejected
    const staleHash = evaluateAuthorization({
      actor: agentCtx,
      operationKind: 'foundation.materialize',
      targetHash: 'b'.repeat(64),
      planVersion: 2,
      missionId:'m-1',
      approval: granted
    });
    assert.equal(staleHash.authorized, false);

    const stalePlan = evaluateAuthorization({
      actor: agentCtx,
      operationKind: 'foundation.materialize',
      targetHash,
      planVersion: 3,
      missionId:'m-1',
      approval: granted
    });
    assert.equal(stalePlan.authorized, false);

    // Revoke approval -> authorization immediately denied
    const revoked = approvals.revoke(userCtx, {
      approvalId: granted.approvalId,
      expectedRevision: granted.revision,
      reason: 'Scope changed, revoking'
    });
    assert.equal(revoked.state, 'revoked');
    const afterRevoke = evaluateAuthorization({
      actor: agentCtx,
      operationKind: 'foundation.materialize',
      targetHash,
      planVersion: 2,
      missionId:'m-1',
      approval: revoked
    });
    assert.equal(afterRevoke.authorized, false);
    assert.equal(approvals.evaluate(agentCtx,req,{approvalId:granted.approvalId}).authorized,false);
    assert.equal(approvals.evaluate(userCtx,req,{approvalId:granted.approvalId}).authorized,false,'revoked grant cannot be reused even by creator');
    assert.equal(requireCoreAction(agentCtx,{operationKind:'delegation.reserve',targetPaths:['Assets/Scripts/Combat.cs']}).computedRisk,'R2');
    assert.throws(()=>requireCoreAction(agentCtx,{operationKind:'delegation.reserve',targetPaths:['Assets/Player.prefab']}),{code:'POLICY_DENIED'});
    assert.throws(()=>requireCoreAction(userCtx,{operationKind:'delegation.reserve',targetPaths:['.github/workflows/ci.yml']}),{code:'POLICY_DENIED'});
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
