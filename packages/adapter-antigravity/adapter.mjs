import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { digest, fail } from '../domain/commands.mjs';
import { id } from '../domain/index.mjs';
import { enqueue, drain, queueStats } from './queue.mjs';
import { createDispatchManager } from './dispatch.mjs';
import { createSwarmGate } from './swarm-gate.mjs';

export const HOOK_ALLOWLIST = Object.freeze([
  'SessionStart',
  'PreToolUse',
  'PostToolUse',
  'Stop',
  'PreInvocation',
  'PostInvocation'
]);

const HOOK_TO_EVENT_TYPE = Object.freeze({
  SessionStart: 'session.started',
  PreToolUse: 'tool.started',
  PostToolUse: 'tool.finished',
  Stop: 'checkpoint.host_stopped',
  PreInvocation: 'host.invocation_observation',
  PostInvocation: 'host.invocation_observation'
});

function ensureAdapterTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS adapter_explicit_bindings (
      project_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      run_id TEXT,
      task_id TEXT,
      instance_id TEXT,
      bound_at TEXT NOT NULL,
      PRIMARY KEY (project_id, session_id)
    );
    CREATE TABLE IF NOT EXISTS adapter_hook_events (
      project_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      mission_id TEXT,
      run_id TEXT NOT NULL,
      task_id TEXT,
      instance_id TEXT,
      hook_name TEXT NOT NULL,
      sequence_num INTEGER,
      occurred_at TEXT NOT NULL,
      body TEXT NOT NULL,
      PRIMARY KEY (project_id, event_id)
    );
  `);
}

export function createAntigravityAdapter({
  db,
  queueDir = null,
  mode = 'antigravity_host',
  hostCapabilities = null,
  mockTransport = null,
  nativeTransport = null,
  now = () => new Date().toISOString()
} = {}) {
  if (!db) throw new Error('SQLite db required for Antigravity adapter');
  if (!['antigravity_host', 'deterministic_mock'].includes(mode)) {
    fail('INVALID_INPUT', `Unsupported adapter mode: ${mode}`);
  }
  if (mode === 'deterministic_mock' && typeof mockTransport !== 'function') {
    fail('INVALID_INPUT', 'deterministic_mock mode requires explicit mockTransport function');
  }
  ensureAdapterTables(db);
  if (queueDir) mkdirSync(queueDir, { recursive: true });

  function capabilities() {
    if (mode === 'deterministic_mock') {
      return {
        adapterMode: 'deterministic_mock',
        isMock: true,
        hostExecutionVerified: false,
        surfaces: { app: 'mock_only', ide: 'mock_only', cli: 'mock_only' },
        limitations: ['Deterministic test mock; never counts as real Antigravity host proof (BL02).']
      };
    }
    return {
      adapterMode: 'antigravity_host',
      isMock: false,
      hostExecutionVerified: Boolean(hostCapabilities?.runtimeExecutionVerified === true),
      surfaces: hostCapabilities?.surfaces ?? { app: 'not_tested', ide: 'not_tested', cli: 'not_tested' },
      limitations: ['Host discovery and programmatic dispatch remain unverified until real host probe receipts are recorded.']
    };
  }

  function bindSessionRun({ projectId, sessionId, missionId, runId = null, taskId = null, instanceId = null }) {
    const p = id(projectId, 'projectId');
    const s = id(sessionId, 'sessionId');
    const m = id(missionId, 'missionId');
    const r = runId ? id(runId, 'runId') : null;
    const t = taskId ? id(taskId, 'taskId') : null;
    const inst = instanceId ? id(instanceId, 'instanceId') : null;
    const at = now();
    db.prepare(`
      INSERT INTO adapter_explicit_bindings(project_id, session_id, mission_id, run_id, task_id, instance_id, bound_at)
      VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(project_id, session_id) DO UPDATE SET
        mission_id=excluded.mission_id,
        run_id=excluded.run_id,
        task_id=excluded.task_id,
        instance_id=excluded.instance_id,
        bound_at=excluded.bound_at
    `).run(p, s, m, r, t, inst, at);
    return { projectId: p, sessionId: s, missionId: m, runId: r, taskId: t, instanceId: inst, attribution: 'explicit', boundAt: at };
  }

  function getBinding(projectId, sessionId) {
    return db.prepare('SELECT * FROM adapter_explicit_bindings WHERE project_id=? AND session_id=?').get(id(projectId, 'projectId'), id(sessionId, 'sessionId')) ?? null;
  }

  function normalizeHookEvent(raw) {
    if (!raw || typeof raw !== 'object') fail('INVALID_INPUT', 'Hook payload object required');
    const hookName = raw.hookEventName;
    if (!HOOK_ALLOWLIST.includes(hookName)) {
      fail('POLICY_DENIED', `Hook "${String(hookName)}" is not in allowlist`, 403);
    }
    const projectId = id(raw.projectId, 'projectId');
    const sessionId = id(raw.sessionId ?? raw.conversationId, 'sessionId');
    const seq = Number.isSafeInteger(raw.sequence) ? raw.sequence : (Number.isSafeInteger(raw.stepIdx) ? raw.stepIdx : null);
    const dedupeKey = raw.eventId
      ? id(raw.eventId, 'eventId')
      : createHash('sha256').update(JSON.stringify([
          projectId,
          sessionId,
          hookName,
          raw.toolCall?.id ?? null,
          raw.invocationNum ?? null,
          seq
        ])).digest('hex');

    const binding = getBinding(projectId, sessionId);
    // Strict explicit binding only — NEVER infer from temporal proximity across chats/missions!
    const eventType = hookName === 'PostToolUse' && raw.error ? 'tool.failed' : HOOK_TO_EVENT_TYPE[hookName];
    const occurredAt = typeof raw.occurredAt === 'string' && Number.isFinite(Date.parse(raw.occurredAt))
      ? new Date(raw.occurredAt).toISOString()
      : now();

    return {
      schemaVersion: 1,
      eventId: dedupeKey,
      eventType,
      hookName,
      projectId,
      sessionId,
      missionId: binding?.mission_id ?? null,
      runId: binding?.run_id ?? 'unattributed',
      taskId: binding?.task_id ?? null,
      instanceId: binding?.instance_id ?? null,
      attribution: binding ? 'explicit_session_binding' : 'unattributed',
      sequence: seq,
      occurredAt,
      payload: {
        hook: hookName,
        toolId: raw.toolCall?.id ?? null,
        toolName: raw.toolCall?.name ?? null,
        invocationNum: Number.isSafeInteger(raw.invocationNum) ? raw.invocationNum : null,
        modelName: typeof raw.modelName === 'string' ? raw.modelName : null
      }
    };
  }

  function persistNormalized(ev) {
    const existing = db.prepare('SELECT body FROM adapter_hook_events WHERE project_id=? AND event_id=?').get(ev.projectId, ev.eventId);
    if (existing) {
      return { accepted: true, duplicate: true, queued: false, event: JSON.parse(existing.body) };
    }
    db.prepare(`
      INSERT INTO adapter_hook_events(project_id, event_id, session_id, mission_id, run_id, task_id, instance_id, hook_name, sequence_num, occurred_at, body)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      ev.projectId, ev.eventId, ev.sessionId, ev.missionId, ev.runId, ev.taskId, ev.instanceId, ev.hookName, ev.sequence, ev.occurredAt, JSON.stringify(ev)
    );
    return { accepted: true, duplicate: false, queued: false, event: ev };
  }

  function ingestHook(raw, { coreAvailable = true } = {}) {
    const ev = normalizeHookEvent(raw);
    if (!coreAvailable) {
      if (!queueDir) fail('SERVICE_UNAVAILABLE', 'Core unavailable and no offline queueDir configured', 503);
      const qRes = enqueue(queueDir, ev);
      return { accepted: false, duplicate: false, queued: true, queueFile: qRes.file, event: ev };
    }
    return persistNormalized(ev);
  }

  function flushQueue() {
    if (!queueDir || !existsSync(queueDir)) return { accepted: 0, duplicate: 0, failed: 0, remaining: 0 };
    let accepted = 0;
    let duplicate = 0;
    const drainRes = drain(queueDir, ev => {
      const res = persistNormalized(ev);
      if (res.duplicate) duplicate++;
      else accepted++;
    });
    const stats = queueStats(queueDir);
    return { ...drainRes, accepted, duplicate, remaining: stats.pending };
  }

  function replayBoundEvents({ projectId, missionId = null, sessionId = null } = {}) {
    const p = id(projectId, 'projectId');
    let rows;
    if (missionId) {
      rows = db.prepare('SELECT body FROM adapter_hook_events WHERE project_id=? AND mission_id=?').all(p, id(missionId, 'missionId'));
    } else if (sessionId) {
      rows = db.prepare('SELECT body FROM adapter_hook_events WHERE project_id=? AND session_id=?').all(p, id(sessionId, 'sessionId'));
    } else {
      rows = db.prepare('SELECT body FROM adapter_hook_events WHERE project_id=?').all(p);
    }
    return rows
      .map(r => JSON.parse(r.body))
      .sort((a, b) => {
        if (a.sessionId === b.sessionId && a.sequence != null && b.sequence != null && a.sequence !== b.sequence) {
          return a.sequence - b.sequence;
        }
        return a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId);
      });
  }

  const dispatchManager = createDispatchManager({
    db,
    mode,
    hostCapabilities,
    mockTransport,
    nativeTransport,
    now
  });
  const swarmGate = createSwarmGate({
    db,
    mode,
    hostCapabilities,
    mockTransport,
    nativeTransport,
    now
  });

  function dispatch(request) {
    return dispatchManager.dispatch(request);
  }

  function completeDispatch(completion) {
    return dispatchManager.completeDispatch(completion);
  }

  function cancel(target) {
    return dispatchManager.cancel(target);
  }

  function getDispatch(projectId, dispatchId) {
    return dispatchManager.getDispatch(projectId, dispatchId);
  }

  function evaluateSwarmProof(request) {
    return swarmGate.evaluateSwarmProof(request);
  }

  function invokeSwarm(request) {
    return swarmGate.invokeSwarm(request);
  }

  return {
    mode,
    capabilities,
    bindSessionRun,
    getBinding,
    ingestHook,
    flushQueue,
    replayBoundEvents,
    dispatch,
    completeDispatch,
    cancel,
    getDispatch,
    evaluateSwarmProof,
    invokeSwarm
  };
}
