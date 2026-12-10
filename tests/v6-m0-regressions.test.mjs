import { LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateLifecycle } from '../packages/domain/lifecycle.mjs';
import { openStore } from '../apps/local-service/store.mjs';
import { openLearningCuration } from '../apps/local-service/services/learning-curation.mjs';
import { openMissions } from '../apps/local-service/services/missions.mjs';

function makeCandidateState(state = 'proposed', overrides = {}) {
  return {
    candidates: state
      ? [{
          candidateId: 'artifice-pixel-art-studio',
          state,
          proposer: 'guild.archmage',
          packageHash: 'a'.repeat(64),
          approvedHash: state === 'approved' || state === 'installed' || state === 'activated' ? 'a'.repeat(64) : undefined,
          decision: state === 'reviewed' || state === 'approved' ? 'recommend_approve' : undefined,
          ...overrides
        }]
      : [],
    questions: [],
    runs: [],
    helpRequests: [],
    decrees: []
  };
}

test('R-V6-02 / PE-08: 63-char packageHash is rejected at candidate.proposed, 64-char hex succeeds', () => {
  const baseEvent = {
    eventType: 'candidate.proposed',
    source: 'agent',
    agentDefinitionId: 'guild.archmage',
    payload: {
      candidateId: 'artifice-pixel-art-studio',
      title: 'Artifice Pixel Art Studio',
      reason: 'Synthetic pilot regression check',
      alternatives: ['artifice-editor-visual-tooling'],
      packageHash: 'a'.repeat(63)
    }
  };
  assert.throws(
    () => validateLifecycle(baseEvent, makeCandidateState(null)),
    /64-character SHA-256 hex digest/
  );

  const validEvent = {
    ...baseEvent,
    payload: { ...baseEvent.payload, packageHash: 'b'.repeat(64) }
  };
  assert.doesNotThrow(() => validateLifecycle(validEvent, makeCandidateState(null)));
});

test('R-V6-02 / PE-07: versioned successors preserve v1 identity and reject missing or stale binding', () => {
  const reproposeEvent = {
    eventType: 'candidate.proposed',
    source: 'agent',
    agentDefinitionId: 'guild.archmage',
    payload: {
      candidateId: 'artifice-pixel-art-studio',
      title: 'Artifice Pixel Art Studio v2',
      reason: 'Evolve v1 skill to v2 with updated workflow',
      alternatives: 'Keep v1 only',
      packageHash: 'c'.repeat(64)
    }
  };

  assert.doesNotThrow(() => validateLifecycle(reproposeEvent, makeCandidateState('rejected')));
  assert.doesNotThrow(() => validateLifecycle(reproposeEvent, makeCandidateState('install_failed')));

  assert.throws(()=>validateLifecycle(reproposeEvent,makeCandidateState('activated')), /recorded prior activation/);
  const active=makeCandidateState('activated',{version:1,revision:1,lastActivation:{version:1,packageHash:'a'.repeat(64)}});
  assert.throws(()=>validateLifecycle(reproposeEvent,active), /higher, distinct staged package version/);
  assert.throws(()=>validateLifecycle({...reproposeEvent,payload:{...reproposeEvent.payload,version:1}},active),/higher, distinct staged package version/);
  assert.doesNotThrow(()=>validateLifecycle({...reproposeEvent,payload:{...reproposeEvent.payload,version:2}},active));
});

test('R-V6-04 / PE-11: initial record_mission_strategy requires a plan and allows omitting expectedStrategyHash only once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m0-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });

  const store = openStore(join(data, 'magicarchive.db'));
  try {
    const pid = 'project-v6m0fixture01';
    const missions = openMissions(store.db, {
      baselineFor: () => ({ gitHead: '0'.repeat(40), dirty: false, tracked: [], untracked: [] }),
      inspectFile: () => ({ exists: false })
    });
    const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
    const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

    const created = missions.create(userCtx, {
      objective: 'Test initial strategy CAS contract',
      scope: { included: ['README.md'], excluded: [] }
    }, 'key-create-1');

    // Before a plan exists, recording strategy fails with actionable INVALID_TRANSITION
    assert.throws(
      () => missions.recordStrategy(agentCtx, created.missionId, {
        expectedRevision: created.revision,
        reason: 'No plan yet'
      }, 'k-init-strat-noplan'),
      /no current plan/i
    );

    const planned = missions.revise(agentCtx, created.missionId, {
      expectedRevision: created.revision,
      expectedVersion: 0,
      reason: 'Initial plan',
      plan: { tasks: [{ id: 't1', title: 'Task 1', weight: 1, dependsOn: [], criteria: [{ id: 'c1', description: 'Human review', type: 'human' }] }] }
    }, 'key-plan-1');

    // First strategy omits expectedStrategyHash -> succeeds in M0.3
    const first = missions.recordStrategy(agentCtx, created.missionId, {
      expectedRevision: planned.revision,
      reason: 'Initial strategy without prior hash'
    }, 'k-init-strat-1');
    assert.ok(first.strategyHash);
    assert.equal(first.executionAuthorized, false);

    // Second strategy without expectedStrategyHash -> fails REVISION_CONFLICT
    assert.throws(
      () => missions.recordStrategy(agentCtx, created.missionId, {
        expectedRevision: planned.revision,
        reason: 'Second strategy missing expectedStrategyHash'
      }, 'k-init-strat-2'),
      /expectedStrategyHash is required/i
    );
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('R-V6-01 / PE-10: store schema 40 and learning curation list work cleanly on empty/legacy DB', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m0-cur-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });

  const store = openStore(join(data, 'magicarchive.db'));
  try {
    assert.equal(store.schemaVersion(), LATEST_SCHEMA_VERSION);
    const pid = 'project-v6m0fixture02';
    const curation = openLearningCuration(store.db);
    const ctx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
    const listed = curation.list(ctx, {});
    assert.ok(Array.isArray(listed?.items));
    assert.equal(listed.items.length, 0);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
