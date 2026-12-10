import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { createAntigravityAdapter } from '../packages/adapter-antigravity/adapter.mjs';

test('M3.2 / M01-M02: dispatch separates native/mock programmatic invocation from cooperative handoff, enforces skill_only guard, permission revocation, cancel and host version compatibility', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m3-2-'));
  const dbPath = join(dir, 'core.sqlite');
  const store = openStore(dbPath);
  const db = store.db;

  try {
    const secretPrompt = 'SECRET_BRIEF_DO_NOT_PERSIST_IN_RECEIPT';

    // 1. Unverified Antigravity host -> honest cooperative handoff fallback + unsupported native cancel
    const unverifiedAdapter = createAntigravityAdapter({
      db,
      mode: 'antigravity_host',
      hostCapabilities: { runtimeExecutionVerified: false, hostVersion: '1.5.27' }
    });

    const coop = unverifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_1',
      specialistId: 'mage_sentinel',
      targetKind: 'custom_agent',
      brief: secretPrompt
    });
    assert.equal(coop.accepted, true);
    assert.equal(coop.dispatched, false);
    assert.equal(coop.programmaticInvocation, false);
    assert.equal(coop.executionMode, 'cooperative_handoff_only');
    assert.ok(coop.handoff?.channel === 'cooperative_prompt_handoff');

    const storedCoop = unverifiedAdapter.getDispatch('proj_m32', coop.dispatchId);
    assert.equal(storedCoop.programmaticInvocation, false);
    assert.ok(!JSON.stringify(storedCoop).includes(secretPrompt));

    assert.throws(()=>unverifiedAdapter.completeDispatch({projectId:'proj_m32',dispatchId:coop.dispatchId,summaryDigest:'a'.repeat(64),evidenceRefs:['fixture']}),{code:'CONFLICT'});
    const cancelCoop = unverifiedAdapter.cancel({ projectId: 'proj_m32', dispatchId: coop.dispatchId });
    assert.equal(cancelCoop.cancelled, true);
    assert.equal(cancelCoop.status, 'cancelled_handoff');

    const refusedUnverified = unverifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_1',
      specialistId: 'mage_sentinel',
      allowCooperativeFallback: false
    });
    assert.equal(refusedUnverified.accepted, false);
    assert.equal(refusedUnverified.executionMode, 'capability_unverified');

    // Unsupported host cancel returns explicit supported: false
    const unsupportedCancel = unverifiedAdapter.cancel({ dispatchId: 'external_unknown' });
    assert.equal(unsupportedCancel.supported, false);
    assert.equal(unsupportedCancel.reason, 'host_cancel_not_verified');

    // 2. Verified native adapter (with nativeTransport): native_verified, skill_only guard, incompatible version, revoked permission
    const nativeCalls = [];
    const verifiedAdapter = createAntigravityAdapter({
      db,
      mode: 'antigravity_host',
      hostCapabilities: {
        runtimeExecutionVerified: true,
        programmaticDispatchSupported: true,
        cancelSupported: true,
        hostVersion: '1.5.27'
      },
      verifyNativeCompletion({dispatch,status}) { return {verified:true,receiptId:'native-complete-1',externalRunRef:dispatch.acceptanceReceipt.externalRunRef,status}; },
      nativeTransport(action) {
        nativeCalls.push(action);
        if (action.type === 'dispatch') {
          return { accepted: true, receiptId: 'native-acc-1', externalRunRef: 'host-run-99' };
        }
        if (action.type === 'cancel') {
          return { supported: true, cancelled: true, receiptId: 'native-cnl-1' };
        }
        return { accepted: false };
      }
    });

    // 2a. Skill reference MUST NEVER impersonate programmatic dispatch even when host supports dispatch
    const skillRef = verifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_2',
      specialistId: 'mage_scribe',
      targetKind: 'skill_reference',
      projectionKind: 'skill_only'
    });
    assert.equal(skillRef.executionMode, 'skill_reference_only');
    assert.equal(skillRef.dispatched, false);
    assert.equal(skillRef.programmaticInvocation, false);
    assert.equal(nativeCalls.length, 0);

    // 2b. Revoked permission blocks dispatch
    const blockedPerm = verifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_2',
      specialistId: 'mage_scribe',
      permissionState: 'revoked'
    });
    assert.equal(blockedPerm.accepted, false);
    assert.equal(blockedPerm.executionMode, 'blocked_permission');
    assert.equal(blockedPerm.reason, 'permission_revoked');
    assert.equal(nativeCalls.length, 0);

    // 2c. Incompatible host version blocks dispatch
    const incompat = verifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_2',
      specialistId: 'mage_scribe',
      minHostVersion: '2.0.0'
    });
    assert.equal(incompat.accepted, false);
    assert.equal(incompat.executionMode, 'blocked_incompatible_host');
    assert.equal(incompat.reason, 'incompatible_host_version');
    assert.equal(nativeCalls.length, 0);

    // 2d. Valid verified native dispatch -> acceptance -> completion + mid-flight revocation guard
    const nativeOk = verifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_2',
      taskId: 'task_a',
      specialistId: 'mage_architect',
      targetKind: 'custom_agent',
      brief: secretPrompt
    });
    assert.equal(nativeOk.accepted, true);
    assert.equal(nativeOk.dispatched, true);
    assert.equal(nativeOk.programmaticInvocation, true);
    assert.equal(nativeOk.executionMode, 'native_verified');
    assert.equal(nativeOk.receipt.externalRunRef, 'host-run-99');
    assert.equal(nativeOk.receipt.isMock, false);
    assert.equal(nativeCalls.length, 1);

    assert.throws(() => {
      verifiedAdapter.completeDispatch({
        projectId: 'proj_m32',
        dispatchId: nativeOk.dispatchId,
        permissionState: 'revoked'
      });
    }, /permission revoked/i);

    const completed = verifiedAdapter.completeDispatch({
      projectId: 'proj_m32',
      dispatchId: nativeOk.dispatchId,
      summaryDigest: 'b'.repeat(64),
      evidenceRefs: ['tests/v6-m3-2-dispatch.test.mjs']
    });
    assert.equal(completed.completed, true);
    assert.equal(completed.status, 'completed');
    assert.equal(verifiedAdapter.completeDispatch({projectId:'proj_m32',dispatchId:nativeOk.dispatchId,summaryDigest:'b'.repeat(64),evidenceRefs:['tests/v6-m3-2-dispatch.test.mjs']}).idempotentReplay,true);

    // 2e. Cancel supported on native dispatch
    const nativeCancelTarget = verifiedAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_2',
      specialistId: 'mage_architect'
    });
    const cancelled = verifiedAdapter.cancel({ projectId: 'proj_m32', dispatchId: nativeCancelTarget.dispatchId });
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.supported, true);
    assert.equal(cancelled.status, 'cancelled');

    // Ambiguous transport effect must not repeat even with the same explicit ID.
    let attempts=0;
    const uncertain=createAntigravityAdapter({db,hostCapabilities:{runtimeExecutionVerified:true,programmaticDispatchSupported:true},nativeTransport(){attempts++;throw Error('uncertain')}});
    const request={projectId:'proj_m32',missionId:'mis_m32',runId:'run_recovery',specialistId:'mage_architect',dispatchId:'dsp-recovery'};
    assert.equal(uncertain.dispatch(request).status,'recovery_required');
    assert.equal(uncertain.dispatch(request).idempotentReplay,true);
    assert.equal(attempts,1);
    assert.throws(()=>uncertain.dispatch({...request,specialistId:'other'}),{code:'REVISION_CONFLICT'});
    const decline=createAntigravityAdapter({db,hostCapabilities:{runtimeExecutionVerified:true,programmaticDispatchSupported:true,cancelSupported:true},nativeTransport:r=>r.type==='dispatch'?{accepted:true,receiptId:'acc',externalRunRef:'run-decline'}:{supported:true,cancelled:false}});
    const target=decline.dispatch({...request,dispatchId:'dsp-decline'});
    assert.throws(()=>decline.completeDispatch({projectId:'proj_m32',dispatchId:target.dispatchId,summaryDigest:'a'.repeat(64),evidenceRefs:['fixture']}),{code:'POLICY_DENIED'});
    assert.equal(decline.cancel({projectId:'proj_m32',dispatchId:target.dispatchId}).cancelled,false);
    assert.equal(decline.getDispatch('proj_m32',target.dispatchId).status,'accepted');

    // 3. Deterministic mock mode is always tagged mock_verified (isMock: true)
    const mockAdapter = createAntigravityAdapter({
      db,
      mode: 'deterministic_mock',
      mockTransport: action => ({ accepted: true, supported: true, cancelled: action.type === 'cancel', receiptId: 'mock-1' })
    });
    const mockDisp = mockAdapter.dispatch({
      projectId: 'proj_m32',
      missionId: 'mis_m32',
      runId: 'run_3',
      specialistId: 'mage_mock',
      targetKind: 'single_execution'
    });
    assert.equal(mockDisp.executionMode, 'mock_verified');
    assert.equal(mockDisp.receipt.isMock, true);
    assert.equal(mockDisp.receipt.hostExecutionVerified, false);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
