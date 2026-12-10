import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../apps/local-service/store.mjs';
import { createAntigravityAdapter } from '../packages/adapter-antigravity/adapter.mjs';

const VALID_WORKERS = [
  {
    workerId: 'w-arch',
    specialistId: 'mage_architect',
    writesWorkspace: true,
    workspaceIsolation: 'share',
    returnReceiptRequired: true
  },
  {
    workerId: 'w-verify',
    specialistId: 'mage_sentinel',
    writesWorkspace: false,
    workspaceIsolation: 'read_only_inherit',
    returnReceiptRequired: true
  }
];

test('M3.3 / O01-O05 / BL02: Swarm gate enforces Orchestrator!=Swarm, Boost!=agent, isolation/identity/receipt proofs and degrades without extra AI calls', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m3-3-'));
  const store = openStore(join(dir, 'core.sqlite'));

  try {
    const transportCalls = [];
    const verifiedAdapter = createAntigravityAdapter({
      db: store.db,
      mode: 'antigravity_host',
      hostCapabilities: {
        runtimeExecutionVerified: true,
        programmaticDispatchSupported: true,
        swarmSupported: true,
        dynamicWorkflowsSupported: true
      },
      nativeTransport(req) {
        transportCalls.push(req);
        if (req.type === 'swarm_dispatch' && req.runId === 'run_partial') {
          return {
            accepted: true,
            workerReceipts: [{ workerId: 'w-arch', receiptId: 'rcpt-1' }] // missing w-verify
          };
        }
        if (req.type === 'swarm_dispatch') {
          return {
            accepted: true,
            receiptId: 'swm-host-ok',
            workerReceipts: req.workers.map(w => ({ workerId: w.workerId, receiptId: `rcpt-${w.workerId}` }))
          };
        }
        return { accepted: false };
      }
    });

    // 1. Orchestrator != Swarm
    const orch = verifiedAdapter.invokeSwarm({
      projectId: 'proj_m33',
      missionId: 'mis_m33',
      runId: 'run_1',
      requestedTopology: 'orchestrator',
      workers: VALID_WORKERS
    });
    assert.equal(orch.swarmVerified, false);
    assert.equal(orch.degraded, true);
    assert.equal(orch.reason, 'orchestrator_is_not_swarm');
    assert.equal(orch.effectiveMode, 'sequential_single_specialist');
    assert.equal(orch.extraAiCallsTriggered, 0);
    assert.equal(transportCalls.length, 0);

    // 2. Boost != independent multiagent
    const boost = verifiedAdapter.invokeSwarm({
      projectId: 'proj_m33',
      missionId: 'mis_m33',
      runId: 'run_2',
      requestedTopology: 'boost',
      workers: VALID_WORKERS
    });
    assert.equal(boost.swarmVerified, false);
    assert.equal(boost.reason, 'boost_is_not_independent_agent');
    assert.equal(boost.extraAiCallsTriggered, 0);
    assert.equal(transportCalls.length, 0);

    // 3. Writer without isolation, duplicate ID, skill_only worker, missing return receipt
    const noIso = verifiedAdapter.evaluateSwarmProof({
      requestedTopology: 'swarm',
      workers: [
        { workerId: 'w-1', specialistId: 'mage_a', writesWorkspace: true, workspaceIsolation: 'read_only_inherit', returnReceiptRequired: true },
        { workerId: 'w-2', specialistId: 'mage_b', writesWorkspace: false, workspaceIsolation: 'read_only_inherit', returnReceiptRequired: true }
      ]
    });
    assert.equal(noIso.allowed, false);
    assert.equal(noIso.reason, 'verified_workspace_isolation');

    const dupId = verifiedAdapter.evaluateSwarmProof({
      requestedTopology: 'swarm',
      workers: [
        { workerId: 'same', specialistId: 'mage_a', writesWorkspace: false, workspaceIsolation: 'read_only_inherit', returnReceiptRequired: true },
        { workerId: 'same', specialistId: 'mage_b', writesWorkspace: false, workspaceIsolation: 'read_only_inherit', returnReceiptRequired: true }
      ]
    });
    assert.equal(dupId.allowed, false);
    assert.equal(dupId.reason, 'duplicate_worker_identity');

    const skillWorker = verifiedAdapter.evaluateSwarmProof({
      requestedTopology: 'teamwork',
      workers: [
        { workerId: 'w-1', specialistId: 'mage_a', projectionKind: 'skill_only', writesWorkspace: false, workspaceIsolation: 'read_only_inherit', returnReceiptRequired: true },
        { workerId: 'w-2', specialistId: 'mage_b', writesWorkspace: false, workspaceIsolation: 'read_only_inherit', returnReceiptRequired: true }
      ]
    });
    assert.equal(skillWorker.allowed, false);
    assert.equal(skillWorker.reason, 'skill_only_cannot_be_swarm_worker');

    // 4. Unverified host degrades honestly to cooperative_handoff_only without transport call
    const unverifiedHost = createAntigravityAdapter({
      db: store.db,
      mode: 'antigravity_host',
      hostCapabilities: { runtimeExecutionVerified: false, swarmSupported: false }
    });
    const degradedUnverified = unverifiedHost.invokeSwarm({
      projectId: 'proj_m33',
      missionId: 'mis_m33',
      runId: 'run_unv',
      requestedTopology: 'swarm',
      workers: VALID_WORKERS
    });
    assert.equal(degradedUnverified.swarmVerified, false);
    assert.equal(degradedUnverified.effectiveMode, 'cooperative_handoff_only');
    assert.equal(degradedUnverified.extraAiCallsTriggered, 0);

    // 5. Partial worker return receipts fail the gate safely
    const partial = verifiedAdapter.invokeSwarm({
      projectId: 'proj_m33',
      missionId: 'mis_m33',
      runId: 'run_partial',
      requestedTopology: 'swarm',
      workers: VALID_WORKERS
    });
    assert.equal(partial.swarmVerified, false);
    assert.equal(partial.reason, 'missing_worker_return_receipts');
    assert.deepEqual(partial.missingReturnReceipts, ['w-verify']);

    // 6. Complete proof + all return receipts -> native_swarm_verified
    const ok = verifiedAdapter.invokeSwarm({
      projectId: 'proj_m33',
      missionId: 'mis_m33',
      runId: 'run_ok',
      requestedTopology: 'dynamic_workflow',
      workers: VALID_WORKERS
    });
    assert.equal(ok.swarmVerified, true);
    assert.equal(ok.nativeMultiagentAuthorized, true);
    assert.equal(ok.degraded, false);
    assert.equal(ok.effectiveMode, 'native_swarm_verified');
    assert.equal(ok.workerReceipts.length, 2);

    // 7. Mock swarm keeps mockVerified separate from swarmVerified (BL02)
    const mockAdapter = createAntigravityAdapter({
      db: store.db,
      mode: 'deterministic_mock',
      mockTransport: req => ({
        accepted: true,
        workerReceipts: req.workers.map(w => ({ workerId: w.workerId, receiptId: `mock-${w.workerId}` }))
      })
    });
    const mockRes = mockAdapter.invokeSwarm({
      projectId: 'proj_m33',
      missionId: 'mis_m33',
      runId: 'run_mock',
      requestedTopology: 'swarm',
      workers: VALID_WORKERS
    });
    assert.equal(mockRes.effectiveMode, 'mock_swarm_verified');
    assert.equal(mockRes.mockVerified, true);
    assert.equal(mockRes.swarmVerified, false);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
