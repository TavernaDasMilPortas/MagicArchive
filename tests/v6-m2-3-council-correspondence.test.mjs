import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../apps/local-service/store.mjs';
import { openCouncil } from '../apps/local-service/services/council.mjs';

test('M2.3 / R-V6-06: 4-tier Council preserves divergences, rejects simulated consensus and insufficient evidence, enforces non-bypassable gates, appeals and timeouts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m23-cnl-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m23council01';
  const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

  try {
    // Explicit synthetic evidence resolver: production resolves current Core receipts.
    const council = openCouncil(store.db,{resolveEvidence:(_ctx,_request,refs)=>refs.filter(r=>r==='roslyn:check-1')});

    // 1. Technical tier conflict between two specialists (preserves divergence, blocks empty evidence, supports appeal to Supreme)
    const techReq = council.openRequest(agentCtx, {
      requestId: 'cnl-tech-1',
      tier: 'technical',
      missionId: 'm-1',
      taskId: 't-1',
      requesterId: 'artifice-ui',
      sessionId: 's1',
      runId: 'r1',
      question: 'Choose pure C# buffer vs Odin dependency',
      participants: ['artifice-ui', 'guardiao-contratos'],
      riskLevel: 'R2',
      evidenceRefs: ['Assets/Tools/Core.cs']
    });

    // Same-session/requester opinion classified as simulated_by_primary_agent (never independent!)
    const simOp = council.submitOpinion(agentCtx, {
      requestId: techReq.requestId,
      authorId: 'artifice-ui',
      sessionId: 's1',
      runId: 'r1',
      recommendation: 'Use Odin everywhere',
      evidenceRefs: ['note-1']
    });
    assert.equal(simOp.opinions[0].independentEvaluation, false);
    assert.equal(simOp.opinions[0].effectiveProvenance, 'simulated_by_primary_agent');

    // Distinct specialist opinion with divergence preserved
    const distOp = council.submitOpinion(agentCtx, {
      requestId: techReq.requestId,
      authorId: 'guardiao-contratos',
      sessionId: 's2',
      runId: 'r2',
      recommendation: 'Isolate pure C# core without Odin',
      divergence: 'Odin fallback cannot run in headless Roslyn check',
      evidenceRefs: ['roslyn:check-1']
    });
    assert.equal(distOp.opinions[1].independentEvaluation, false);
    assert.equal(distOp.opinions[1].effectiveProvenance,'reported_unverified');
    assert.equal(distOp.divergences.length, 1);

    // Cannot resolve without evidenceRefs when opinions also lack evidence (test empty request)
    const emptyReq = council.openRequest(agentCtx, {
      requestId: 'cnl-no-ev',
      tier: 'technical',
      requesterId: 'artifice-ui',
      question: 'Resolve without evidence?'
    });
    assert.throws(
      () => council.resolveRequest(userCtx, {
        requestId: emptyReq.requestId,
        expectedRevision: emptyReq.revision,
        actorId: 'guild.archmage',
        decision: 'approve',
        reason: 'Guessing'
      }),
      err => err.code === 'INSUFFICIENT_EVIDENCE'
    );

    // Claimed coordinator identity is not authenticated by a project token.
    assert.throws(()=>council.resolveRequest(agentCtx,{requestId:techReq.requestId,expectedRevision:distOp.revision,actorId:'guild.archmage',decision:'approve',reason:'claimed authority',evidenceRefs:['roslyn:check-1']}),{code:'POLICY_DENIED'});
    assert.throws(()=>council.resolveRequest(userCtx,{requestId:techReq.requestId,expectedRevision:distOp.revision,decision:'approve',reason:'unknown evidence',evidenceRefs:['invented']}),{code:'INSUFFICIENT_EVIDENCE'});
    const resolvedTech = council.resolveRequest(userCtx, {
      requestId: techReq.requestId,
      expectedRevision: distOp.revision,
      actorId: 'guild.archmage',
      decision: 'adopt_pure_csharp_core',
      criteriaUsed: ['roslyn_external_testability'],
      reason: 'Preserve pure C# boundary',
      evidenceRefs: ['roslyn:check-1']
    });
    assert.equal(resolvedTech.state, 'resolved');
    assert.equal(resolvedTech.resolution.preservedDivergencesCount, 1);
    assert.equal(resolvedTech.resolution.appealAvailable, true);
    assert.equal(resolvedTech.resolution.independentOpinionsCount,0);
    assert.equal(resolvedTech.resolution.acceptanceAuthorized,false);
    assert.throws(()=>council.resolveRequest(userCtx,{requestId:techReq.requestId,expectedRevision:resolvedTech.revision,decision:'overwrite',reason:'terminal',evidenceRefs:['roslyn:check-1']}),{code:'INVALID_TRANSITION'});
    assert.equal(council.listRequests(agentCtx,{missionId:'m-1'}).items.length,1);

    const appealed = council.appealDecision(userCtx, {
      requestId: techReq.requestId,
      expectedRevision: resolvedTech.revision,
      reason: 'Escalate to Supreme Council for final arbitration'
    });
    assert.equal(appealed.tier, 'supreme');
    assert.equal(appealed.state, 'open');

    // 2. Non-bypassable gate: agent/coordinator CANNOT resolve Supreme tier or R3/R4 gate
    assert.throws(
      () => council.resolveRequest(agentCtx, {
        requestId: appealed.requestId,
        expectedRevision: appealed.revision,
        actorId: 'guild.archmage',
        decision: 'bypass_supreme',
        reason: 'Agent attempting supreme resolution',
        evidenceRefs: ['ev-1']
      }),
      err => err.code === 'POLICY_DENIED'
    );

    const supremeResolved = council.resolveRequest(userCtx, {
      requestId: appealed.requestId,
      expectedRevision: appealed.revision,
      decision: 'confirm_pure_csharp_and_odin_fallback',
      reason: 'Creator Supreme Council ruling',
      evidenceRefs: ['roslyn:check-1']
    });
    assert.equal(supremeResolved.state, 'resolved');
    assert.equal(supremeResolved.resolution.authority, 'local_user');

    // 3. Timeout expires cleanly without auto-approval
    const timedReq = council.openRequest(agentCtx, {
      requestId: 'cnl-timeout',
      tier: 'assistance',
      requesterId: 'artifice-ui',
      question: 'Need quick check',
      deadlineAt: '2026-01-01T00:00:00.000Z'
    });
    const { expired } = council.checkTimeouts(agentCtx, { asOf: '2026-12-10T00:00:00.000Z' });
    assert.equal(expired.length, 1);
    assert.equal(expired[0].state, 'timed_out');
    assert.equal(expired[0].resolution.decision, 'expired_without_auto_approval');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('M2.3: Arcane Correspondence records out-of-ownership findings durably without writing to foreign system', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m23-cor-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m23corresp01';
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

  try {
    const council = openCouncil(store.db);

    // Foreign write attempt is denied
    assert.throws(
      () => council.sendCorrespondence(agentCtx, {
        senderId: 'artifice-ui',
        senderOwnershipPaths: ['Assets/UI'],
        targetOwnerId: 'artifice-combat',
        discoveredPath: 'Assets/Combat/Hitbox.cs',
        summary: 'NullRef when UI calls Hitbox',
        applyForeignWrite: true
      }),
      err => err.code === 'OWNERSHIP_VIOLATION'
    );

    // Valid persistent correspondence created without auto-worker or foreign write
    const cor = council.sendCorrespondence(agentCtx, {
      senderId: 'artifice-ui',
      senderOwnershipPaths: ['Assets/UI'],
      targetOwnerId: 'artifice-combat',
      discoveredPath: 'Assets/Combat/Hitbox.cs',
      summary: 'Hitbox exposes null Bounds when initialized lazily',
      evidenceRefs: ['stacktrace:hitbox-1']
    });
    assert.equal(cor.state, 'pending_delivery');
    assert.equal(cor.writeToForeignSystemAuthorized, false);
    assert.equal(cor.autoWorkerDispatched, false);

    const inbox = council.listCorrespondence(agentCtx, { targetOwnerId: 'artifice-combat' });
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].correspondenceId, cor.correspondenceId);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
