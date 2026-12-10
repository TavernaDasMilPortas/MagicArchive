import { randomUUID } from 'node:crypto';
import { fail } from '../domain/commands.mjs';
import { id } from '../domain/index.mjs';

export function ensureSwarmGateTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS adapter_swarm_gates (
      project_id TEXT NOT NULL,
      gate_id TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      requested_topology TEXT NOT NULL,
      effective_mode TEXT NOT NULL,
      swarm_verified INTEGER NOT NULL,
      degradation_reason TEXT,
      proof_json TEXT NOT NULL,
      receipt_json TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, gate_id)
    );
  `);
}

function makeGateReceiptId(prefix = 'swm') {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/**
 * Evaluates and executes native Swarm / Teamwork / Dynamic Workflow gates.
 * Never equates Orchestrator or Boost with independent Swarm execution.
 * Degrades honestly to sequential / single specialist without extra AI calls when unverified.
 */
export function createSwarmGate({ db, mode, hostCapabilities, mockTransport, nativeTransport, now }) {
  ensureSwarmGateTable(db);

  function evaluateSwarmProof(request = {}) {
    const requestedTopology = String(request.requestedTopology || 'swarm');
    const workers = Array.isArray(request.workers) ? request.workers : [];

    // Hard taxonomy rules: Orchestrator != Swarm, Boost != independent agent
    if (requestedTopology === 'orchestrator') {
      return {
        allowed: false,
        reason: 'orchestrator_is_not_swarm',
        missingProofs: ['swarm_taxonomy_mismatch']
      };
    }
    if (requestedTopology === 'boost') {
      return {
        allowed: false,
        reason: 'boost_is_not_independent_agent',
        missingProofs: ['independent_agent_identity']
      };
    }
    if (!['swarm', 'teamwork', 'dynamic_workflow'].includes(requestedTopology)) {
      return {
        allowed: false,
        reason: 'unsupported_swarm_topology',
        missingProofs: ['valid_topology']
      };
    }

    const missingProofs = [];
    if (request.permissionState === 'revoked' || request.permissionState === 'denied') {
      missingProofs.push('permission_revoked');
    }

    const isMock = mode === 'deterministic_mock';
    if (!isMock) {
      if (hostCapabilities?.runtimeExecutionVerified !== true) missingProofs.push('runtime_execution_verified');
      if (hostCapabilities?.swarmSupported !== true) missingProofs.push('host_swarm_capability');
      if (requestedTopology === 'dynamic_workflow' && hostCapabilities?.dynamicWorkflowsSupported !== true) {
        missingProofs.push('host_dynamic_workflows_capability');
      }
    }

    if (workers.length < 2) {
      missingProofs.push('multiple_independent_workers');
    }

    const seenIds = new Set();
    for (const w of workers) {
      const wid = w?.instanceId || w?.workerId || '';
      if (!wid || !w?.specialistId) {
        missingProofs.push('worker_identity');
        break;
      }
      if (seenIds.has(wid)) {
        missingProofs.push('duplicate_worker_identity');
        break;
      }
      seenIds.add(wid);
      if (w.projectionKind === 'skill_only' || w.targetKind === 'skill_reference') {
        missingProofs.push('skill_only_cannot_be_swarm_worker');
        break;
      }
      if (w.permissionState === 'revoked' || w.permissionState === 'denied') {
        missingProofs.push('worker_permission_denied');
        break;
      }
      const writes = Boolean(w.writesWorkspace);
      const validIso = writes
        ? ['share', 'branch', 'isolated_worktree'].includes(w.workspaceIsolation)
        : ['share', 'branch', 'isolated_worktree', 'read_only_inherit'].includes(w.workspaceIsolation);
      if (!validIso) {
        missingProofs.push('verified_workspace_isolation');
        break;
      }
      if (w.returnReceiptRequired !== true && request.returnReceiptRequired !== true) {
        missingProofs.push('return_receipt_contract');
        break;
      }
    }

    if (request.noExtraAiCalls !== true && hostCapabilities?.budgetGovernorAllowsExtraAgents === false) {
      missingProofs.push('extra_agent_budget_blocked');
    }

    const deduped = [...new Set(missingProofs)];
    return {
      allowed: deduped.length === 0,
      reason: deduped.length === 0 ? null : deduped[0],
      missingProofs: deduped
    };
  }

  function invokeSwarm(request = {}) {
    const projectId = id(request.projectId, 'projectId');
    const missionId = id(request.missionId, 'missionId');
    const runId = id(request.runId, 'runId');
    const requestedTopology = String(request.requestedTopology || 'swarm');
    const workers = Array.isArray(request.workers) ? request.workers : [];
    const gateId = request.gateId ? id(request.gateId, 'gateId') : makeGateReceiptId('gate');
    const at = now();

    const proof = evaluateSwarmProof(request);
    if (!proof.allowed) {
      const fallbackMode =
        hostCapabilities?.runtimeExecutionVerified === true && hostCapabilities?.programmaticDispatchSupported === true
          ? 'sequential_single_specialist'
          : 'cooperative_handoff_only';
      const sequentialPlan = workers.map((w, idx) => ({
        step: idx + 1,
        specialistId: w?.specialistId || 'single_specialist',
        scope: w?.scope || null,
        writesWorkspace: Boolean(w?.writesWorkspace),
        extraAiCalls: 0
      }));
      const receipt = {
        receiptId: makeGateReceiptId('deg'),
        provenance: 'core_swarm_gate_degraded',
        requestedTopology,
        effectiveMode: fallbackMode,
        swarmVerified: false,
        extraAiCallsTriggered: 0,
        missingProofs: proof.missingProofs,
        at
      };
      db.prepare(`
        INSERT INTO adapter_swarm_gates(
          project_id, gate_id, mission_id, run_id, requested_topology, effective_mode,
          swarm_verified, degradation_reason, proof_json, receipt_json, created_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        projectId, gateId, missionId, runId, requestedTopology, fallbackMode,
        0, proof.reason, JSON.stringify(proof), JSON.stringify(receipt), at
      );
      return {
        gateId,
        swarmVerified: false,
        nativeMultiagentAuthorized: false,
        degraded: true,
        effectiveMode: fallbackMode,
        reason: proof.reason,
        missingProofs: proof.missingProofs,
        sequentialPlan,
        extraAiCallsTriggered: 0,
        receipt
      };
    }

    const isMock = mode === 'deterministic_mock';
    const transport = isMock ? mockTransport : nativeTransport;
    if (typeof transport !== 'function') {
      fail('SERVICE_UNAVAILABLE', 'Verified swarm execution requires an explicit transport callback', 503);
    }

    const transportRes = transport({
      type: 'swarm_dispatch',
      gateId,
      projectId,
      missionId,
      runId,
      requestedTopology,
      workers: workers.map(w => ({
        workerId: w.instanceId || w.workerId,
        specialistId: w.specialistId,
        workspaceIsolation: w.workspaceIsolation,
        writesWorkspace: Boolean(w.writesWorkspace)
      }))
    });

    const workerReceipts = Array.isArray(transportRes?.workerReceipts) ? transportRes.workerReceipts : [];
    const expectedIds = new Set(workers.map(w => w.instanceId || w.workerId));
    const receivedIds = new Set(workerReceipts.filter(r => r && r.receiptId && r.workerId).map(r => r.workerId));
    const missingReturnReceipts = [...expectedIds].filter(wid => !receivedIds.has(wid));

    if (!transportRes?.accepted || missingReturnReceipts.length > 0) {
      const reason = !transportRes?.accepted
        ? (transportRes?.reason || 'swarm_transport_rejected')
        : 'missing_worker_return_receipts';
      const receipt = {
        receiptId: makeGateReceiptId('swmfail'),
        provenance: isMock ? 'deterministic_mock_swarm' : 'antigravity_host_swarm',
        isMock,
        missingReturnReceipts,
        reason,
        at
      };
      db.prepare(`
        INSERT INTO adapter_swarm_gates(
          project_id, gate_id, mission_id, run_id, requested_topology, effective_mode,
          swarm_verified, degradation_reason, proof_json, receipt_json, created_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        projectId, gateId, missionId, runId, requestedTopology, 'sequential_single_specialist',
        0, reason, JSON.stringify({ ...proof, missingReturnReceipts }), JSON.stringify(receipt), at
      );
      return {
        gateId,
        swarmVerified: false,
        nativeMultiagentAuthorized: false,
        degraded: true,
        effectiveMode: 'sequential_single_specialist',
        reason,
        missingReturnReceipts,
        receipt
      };
    }

    const effectiveMode = isMock ? 'mock_swarm_verified' : 'native_swarm_verified';
    const receipt = {
      receiptId: transportRes.receiptId || makeGateReceiptId('swmok'),
      provenance: isMock ? 'deterministic_mock_swarm' : 'antigravity_host_swarm',
      isMock,
      hostExecutionVerified: !isMock,
      requestedTopology,
      workerReceipts,
      at
    };
    db.prepare(`
      INSERT INTO adapter_swarm_gates(
        project_id, gate_id, mission_id, run_id, requested_topology, effective_mode,
        swarm_verified, degradation_reason, proof_json, receipt_json, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      projectId, gateId, missionId, runId, requestedTopology, effectiveMode,
      isMock ? 0 : 1, null, JSON.stringify(proof), JSON.stringify(receipt), at
    );

    return {
      gateId,
      swarmVerified: !isMock,
      mockVerified: isMock,
      nativeMultiagentAuthorized: true,
      degraded: false,
      effectiveMode,
      workerReceipts,
      receipt
    };
  }

  return {
    evaluateSwarmProof,
    invokeSwarm
  };
}
