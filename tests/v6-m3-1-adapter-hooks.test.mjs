import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../apps/local-service/store.mjs';
import { createAntigravityAdapter } from '../packages/adapter-antigravity/adapter.mjs';

test('M3.1 / R-V6-05: isolates 2 chats and 2 missions without temporal inference, enforces hook allowlist/dedupe/reorder, and replays offline queue across restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m31-adp-'));
  const data = join(dir, 'data');
  const queueDir = join(data, 'queue');
  const dbPath = join(data, 'events.sqlite');
  mkdirSync(data, { recursive: true });
  const pid = 'project-m31adapter01';

  let store = openStore(dbPath);
  try {
    let adapter = createAntigravityAdapter({ db: store.db, queueDir, mode: 'antigravity_host' });
    assert.equal(adapter.capabilities().isMock, false);
    assert.equal(adapter.capabilities().hostExecutionVerified, false);

    // 1. Bind Chat A -> Mission 1 and Chat B -> Mission 2 explicitly
    adapter.bindSessionRun({ projectId: pid, sessionId: 'chat-A', missionId: 'mission-1', runId: 'run-1', taskId: 't-1', instanceId: 'inst-1' });
    adapter.bindSessionRun({ projectId: pid, sessionId: 'chat-B', missionId: 'mission-2', runId: 'run-2', taskId: 't-2', instanceId: 'inst-2' });

    // 2. Unbound chat C stays unattributed (never inferred from temporal proximity to chat-A or chat-B!)
    const unbound = adapter.ingestHook({ projectId: pid, conversationId: 'chat-C', hookEventName: 'PreToolUse', toolCall: { id: 'tc-c1', name: 'read_file' }, stepIdx: 1 });
    assert.equal(unbound.event.missionId, null);
    assert.equal(unbound.event.runId, 'unattributed');
    assert.equal(unbound.event.attribution, 'unattributed');

    // 3. Reject disallowed hook
    assert.throws(
      () => adapter.ingestHook({ projectId: pid, conversationId: 'chat-A', hookEventName: 'ArbitraryShellHook' }),
      err => err.code === 'POLICY_DENIED'
    );

    // 4. Reordered & duplicate events on chat-A (step 2 arrives before step 1, step 2 duplicated)
    const s2 = adapter.ingestHook({ projectId: pid, conversationId: 'chat-A', hookEventName: 'PostToolUse', toolCall: { id: 'tc-a2', name: 'write_file' }, stepIdx: 2, occurredAt: '2026-12-10T01:00:02.000Z' });
    const s2Dup = adapter.ingestHook({ projectId: pid, conversationId: 'chat-A', hookEventName: 'PostToolUse', toolCall: { id: 'tc-a2', name: 'write_file' }, stepIdx: 2, occurredAt: '2026-12-10T01:00:02.000Z' });
    const s1 = adapter.ingestHook({ projectId: pid, conversationId: 'chat-A', hookEventName: 'PreToolUse', toolCall: { id: 'tc-a1', name: 'read_file' }, stepIdx: 1, occurredAt: '2026-12-10T01:00:05.000Z' });
    assert.equal(s2.duplicate, false);
    assert.equal(s2Dup.duplicate, true);
    assert.equal(s1.event.missionId, 'mission-1');

    // Explicit conflicting identity cannot be treated as a current execution.
    const mismatched = adapter.ingestHook({projectId:pid,sessionId:'chat-A',missionId:'mission-2',hookEventName:'PreInvocation',eventId:'misbound'});
    assert.equal(mismatched.event.attribution,'unattributed');
    assert.equal(mismatched.event.missionId,null);
    assert.equal(mismatched.event.observationOnly,true);
    assert.throws(()=>adapter.ingestHook({projectId:pid,sessionId:'chat-B',hookEventName:'PreInvocation',eventId:'misbound'}),err=>err.code==='REVISION_CONFLICT');
    assert.throws(()=>adapter.ingestHook({projectId:pid,sessionId:'chat-A',hookEventName:'Stop',eventId:'misbound'}),err=>err.code==='REVISION_CONFLICT');

    // 5. Offline queue when Core is unavailable -> survives restart -> flushes with dedupe
    const queued = adapter.ingestHook(
      { projectId: pid, conversationId: 'chat-B', hookEventName: 'PreToolUse', toolCall: { id: 'tc-b1', name: 'run_command' }, stepIdx: 1 },
      { coreAvailable: false }
    );
    assert.equal(queued.queued, true);
    assert.equal(queued.accepted, false);

    // Restart DB and adapter
    store.close();
    store = openStore(dbPath);
    adapter = createAntigravityAdapter({ db: store.db, queueDir, mode: 'antigravity_host' });
    const flushed = adapter.flushQueue();
    assert.equal(flushed.accepted, 1);
    assert.equal(flushed.remaining, 0);

    // Replay Mission 1 (ordered by sequence 1 -> 2, no leakage from Chat B or Chat C)
    const m1Events = adapter.replayBoundEvents({ projectId: pid, missionId: 'mission-1' });
    assert.equal(m1Events.length, 2);
    assert.deepEqual(m1Events.map(e => e.sequence), [1, 2]);
    assert.ok(m1Events.every(e => e.sessionId === 'chat-A' && e.instanceId === 'inst-1'));

    // Replay Mission 2 (only Chat B's flushed offline event)
    const m2Events = adapter.replayBoundEvents({ projectId: pid, missionId: 'mission-2' });
    assert.equal(m2Events.length, 1);
    assert.equal(m2Events[0].sessionId, 'chat-B');
    assert.equal(m2Events[0].runId, 'run-2');

    // Deterministic mock adapter is strictly separated from host adapter
    const mock = createAntigravityAdapter({
      db: store.db,
      mode: 'deterministic_mock',
      mockTransport: ({ request }) => ({ accepted: true, mockEcho: request.taskId })
    });
    assert.equal(mock.capabilities().isMock, true);
    assert.equal(mock.dispatch({ taskId: 't-1' }).mockEcho, 't-1');
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
