import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defs } from '../packages/mcp-server/definitions.mjs';
import { validateToolInput, McpValidationError } from '../packages/mcp-server/schema-validator.mjs';
import { openStore } from '../apps/local-service/store.mjs';
import { openMissions } from '../apps/local-service/services/missions.mjs';
import { openLearningCuration } from '../apps/local-service/services/learning-curation.mjs';
import { validateLifecycle } from '../packages/domain/lifecycle.mjs';

test('M0.3 schema: record_mission_strategy allows omitted/null expectedStrategyHash while validating 64-hex when present', () => {
  assert.doesNotThrow(() => validateToolInput('record_mission_strategy', defs.record_mission_strategy[0], {
    missionId: 'm-1',
    expectedRevision: 1,
    reason: 'Initial strategy',
    idempotencyKey: 'k-1'
  }));
  assert.doesNotThrow(() => validateToolInput('record_mission_strategy', defs.record_mission_strategy[0], {
    missionId: 'm-1',
    expectedRevision: 1,
    expectedStrategyHash: null,
    reason: 'Initial strategy nullable',
    idempotencyKey: 'k-2'
  }));
  assert.throws(
    () => validateToolInput('record_mission_strategy', defs.record_mission_strategy[0], {
      missionId: 'm-1',
      expectedRevision: 1,
      expectedStrategyHash: 'bad-hash',
      reason: 'Invalid hash',
      idempotencyKey: 'k-3'
    }),
    err => err instanceof McpValidationError && err.field === 'expectedStrategyHash'
  );
});

test('M0.3 schema & service: capture_learning_proposal oneOf is mutually exclusive and preserves both forms', () => {
  // Valid mission_experience without proposalKind (legacy)
  assert.doesNotThrow(() => validateToolInput('capture_learning_proposal', defs.capture_learning_proposal[0], {
    targetKind: 'skill',
    epistemicStatus: 'fact',
    title: 'Pure C# test separation',
    summary: 'Keep core C# testable outside Unity.',
    evidenceRefs: ['roslyn:6-passed']
  }));

  // Valid mission_experience with explicit proposalKind + proposalId
  assert.doesNotThrow(() => validateToolInput('capture_learning_proposal', defs.capture_learning_proposal[0], {
    proposalKind: 'mission_experience',
    proposalId: 'exp-custom-1',
    targetKind: 'specialist',
    epistemicStatus: 'hypothesis',
    title: 'Split studio specialist',
    summary: 'Needs independent verification.',
    evidenceRefs: []
  }));

  // Valid core_receipt
  assert.doesNotThrow(() => validateToolInput('capture_learning_proposal', defs.capture_learning_proposal[0], {
    sourceId: 'obs-1',
    sourceHash: 'a'.repeat(64),
    proposalId: 'b'.repeat(64)
  }));

  // Mixed payload (both core_receipt and mission_experience fields) MUST fail clearly
  assert.throws(
    () => validateToolInput('capture_learning_proposal', defs.capture_learning_proposal[0], {
      sourceId: 'obs-1',
      sourceHash: 'a'.repeat(64),
      proposalId: 'b'.repeat(64),
      targetKind: 'skill',
      epistemicStatus: 'fact',
      title: 'Mixed',
      summary: 'Mixed fields should fail',
      evidenceRefs: ['ref-1']
    }),
    err => err instanceof McpValidationError && err.code === 'INVALID_INPUT'
  );

  // Service-level check also rejects mixed payloads
  const dir = mkdtempSync(join(tmpdir(), 'ma-m03-cur-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'magicarchive.db'));
  try {
    const curation = openLearningCuration(store.db);
    const ctx = { kind: 'project_agent', principalId: 'agent:proj-a', projectId: 'proj-a' };
    assert.throws(
      () => curation.capture(ctx, {
        sourceId: 'obs-1',
        sourceHash: 'a'.repeat(64),
        proposalId: 'b'.repeat(64),
        targetKind: 'skill',
        epistemicStatus: 'fact',
        title: 'Mixed',
        summary: 'Mixed',
        evidenceRefs: ['ref-1']
      }),
      /Ambiguous proposal/
    );
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('M0.3 schema & lifecycle: record_entity_usage accepts integer >= 1 and semver entityVersion and enforces executionMode enum', () => {
  assert.doesNotThrow(() => validateToolInput('record_entity_usage', defs.record_entity_usage[0], {
    sessionId: 's1',
    runId: 'r1',
    entityId: 'artifice-ui',
    entityVersion: 2,
    entityHash: 'a'.repeat(64),
    executionMode: 'skill_reference_only',
    entityKind: 'skill'
  }));

  assert.doesNotThrow(() => validateToolInput('record_entity_usage', defs.record_entity_usage[0], {
    sessionId: 's1',
    runId: 'r1',
    entityId: 'artifice-ui',
    entityVersion: '1.2.0',
    entityHash: 'a'.repeat(64),
    executionMode: 'primary_agent_role',
    entityKind: 'primary_agent_role'
  }));

  assert.throws(
    () => validateToolInput('record_entity_usage', defs.record_entity_usage[0], {
      sessionId: 's1',
      runId: 'r1',
      entityId: 'artifice-ui',
      entityVersion: 'invalid-ver',
      entityHash: 'a'.repeat(64)
    }),
    err => err instanceof McpValidationError
  );

  // Domain lifecycle checks
  assert.doesNotThrow(() => validateLifecycle({
    eventType: 'entity.used',
    payload: { entityId: 'artifice-ui', entityVersion: '1.2.0', entityHash: 'a'.repeat(64), executionMode: 'skill_reference_only', entityKind: 'skill' }
  }, {}));

  assert.throws(
    () => validateLifecycle({
      eventType: 'entity.used',
      payload: { entityId: 'artifice-ui', entityVersion: 0, entityHash: 'a'.repeat(64) }
    }, {}),
    /entityVersion/
  );

  assert.throws(
    () => validateLifecycle({
      eventType: 'entity.used',
      payload: { entityId: 'artifice-ui', entityVersion: 1, entityHash: 'a'.repeat(64), executionMode: 'invented_mode' }
    }, {}),
    /Invalid entity executionMode/
  );
});

test('M0.3 service: recordStrategy CAS supports initial omitted hash, idempotent retry, stale CAS, and cross-project isolation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m03-strat-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'magicarchive.db'));
  try {
    const pidA = 'project-a-m03';
    const pidB = 'project-b-m03';
    const missions = openMissions(store.db, {
      baselineFor: () => ({ gitHead: '1'.repeat(40), dirty: false, tracked: [], untracked: [] }),
      inspectFile: () => ({ exists: false })
    });
    const userA = { kind: 'local_user', principalId: 'local-user', projectId: pidA };
    const agentA = { kind: 'project_agent', principalId: `agent:${pidA}`, projectId: pidA };
    const agentB = { kind: 'project_agent', principalId: `agent:${pidB}`, projectId: pidB };

    const m = missions.create(userA, {
      objective: 'M0.3 strategy CAS test',
      scope: { included: ['src'], excluded: [] }
    }, 'create-a');
    const planned = missions.revise(agentA, m.missionId, {
      expectedRevision: m.revision,
      expectedVersion: 0,
      reason: 'Initial plan',
      plan: { tasks: [{ id: 't1', title: 'Task', weight: 1, dependsOn: [], criteria: [{ id: 'c1', description: 'Check', type: 'human' }] }] }
    }, 'plan-a');

    // 1. Initial strategy with null expectedStrategyHash succeeds
    const s1 = missions.recordStrategy(agentA, m.missionId, {
      expectedRevision: planned.revision,
      expectedStrategyHash: null,
      reason: 'Initial strategy'
    }, 'strat-1');
    assert.ok(s1.strategyHash);

    // 2. Idempotent retry returns exact same eventId
    const s1Retry = missions.recordStrategy(agentA, m.missionId, {
      expectedRevision: planned.revision,
      expectedStrategyHash: null,
      reason: 'Initial strategy'
    }, 'strat-1');
    assert.equal(s1Retry.eventId, s1.eventId);

    // 3. Subsequent strategy with matching hash succeeds
    const s2 = missions.recordStrategy(agentA, m.missionId, {
      expectedRevision: planned.revision,
      expectedStrategyHash: s1.strategyHash,
      reason: 'Confirm strategy with hash'
    }, 'strat-2');
    assert.notEqual(s2.eventId, s1.eventId);

    // 4. Stale hash fails 409 REVISION_CONFLICT
    assert.throws(
      () => missions.recordStrategy(agentA, m.missionId, {
        expectedRevision: planned.revision,
        expectedStrategyHash: 'f'.repeat(64),
        reason: 'Stale hash'
      }, 'strat-stale'),
      err => err.code === 'REVISION_CONFLICT'
    );

    // 5. Cross-project access denied (404 NOT_FOUND in project B)
    assert.throws(
      () => missions.recordStrategy(agentB, m.missionId, {
        expectedRevision: planned.revision,
        expectedStrategyHash: s1.strategyHash,
        reason: 'Cross-project attempt'
      }, 'strat-cross'),
      err => err.code === 'NOT_FOUND'
    );
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
