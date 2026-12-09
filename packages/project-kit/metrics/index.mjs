import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { id } from '../../domain/index.mjs';

const INTERNAL_CORE_READ_KINDS = new Set([
  'foundation_discover',
  'foundation_propose',
  'foundation_reconnaissance'
]);

const AGENT_RETURNED_KINDS = new Set([
  'knowledge_read',
  'system_context',
  'context_pack'
]);

export function openMetrics(dbOrPath) {
  let db;
  let ownsDb = false;
  if (typeof dbOrPath === 'string') {
    mkdirSync(dirname(dbOrPath), { recursive: true });
    db = new DatabaseSync(dbOrPath);
    ownsDb = true;
  } else {
    db = dbOrPath;
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS metrics_outcomes (
      outcome_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metrics_telemetry (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      run_id TEXT,
      at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metrics_context_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      context_key TEXT NOT NULL,
      run_id TEXT,
      at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metrics_settings (
      project_id TEXT PRIMARY KEY,
      opt_in INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_metrics_outcomes_project ON metrics_outcomes(project_id);
    CREATE INDEX IF NOT EXISTS idx_metrics_telemetry_project ON metrics_telemetry(project_id);
    CREATE INDEX IF NOT EXISTS idx_metrics_context_keys_project ON metrics_context_keys(project_id, kind, context_key);
  `);

  const insOutcome = db.prepare('INSERT INTO metrics_outcomes(outcome_id, project_id, body, created_at) VALUES(?, ?, ?, ?)');
  const selOutcomes = db.prepare('SELECT body FROM metrics_outcomes WHERE project_id = ? ORDER BY created_at ASC');
  const insTelemetry = db.prepare('INSERT INTO metrics_telemetry(project_id, kind, bytes, run_id, at) VALUES(?, ?, ?, ?, ?)');
  const selTelemetry = db.prepare('SELECT kind, bytes, run_id, at FROM metrics_telemetry WHERE project_id = ?');
  const insContextKey = db.prepare('INSERT INTO metrics_context_keys(project_id, kind, context_key, run_id, at) VALUES(?, ?, ?, ?, ?)');
  const selContextKeys = db.prepare('SELECT kind, context_key, run_id FROM metrics_context_keys WHERE project_id = ?');
  const selSetting = db.prepare('SELECT opt_in, updated_at FROM metrics_settings WHERE project_id = ?');
  const upsertSetting = db.prepare('INSERT INTO metrics_settings(project_id, opt_in, updated_at) VALUES(?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET opt_in=excluded.opt_in, updated_at=excluded.updated_at');
  const delOutcomes = db.prepare('DELETE FROM metrics_outcomes WHERE project_id = ?');
  const delTelemetry = db.prepare('DELETE FROM metrics_telemetry WHERE project_id = ?');
  const delContextKeys = db.prepare('DELETE FROM metrics_context_keys WHERE project_id = ?');

  function getOptIn(projectId) {
    id(projectId, 'projectId');
    const row = selSetting.get(projectId);
    if (!row) return true;
    return Number(row.opt_in) !== 0;
  }

  function setOptIn(projectId, enabled) {
    id(projectId, 'projectId');
    const optIn = Boolean(enabled);
    const updatedAt = new Date().toISOString();
    upsertSetting.run(projectId, optIn ? 1 : 0, updatedAt);
    return { projectId, optIn, updatedAt };
  }

  function purgeTelemetry(projectId) {
    id(projectId, 'projectId');
    const r1 = delOutcomes.run(projectId);
    const r2 = delTelemetry.run(projectId);
    const r3 = delContextKeys.run(projectId);
    return {
      projectId,
      purgedOutcomes: Number(r1.changes ?? 0),
      purgedTelemetry: Number(r2.changes ?? 0),
      purgedContextKeys: Number(r3.changes ?? 0)
    };
  }

  function recordContextBytes(projectId, kind, bytes, runId = null, contextKey = null) {
    id(projectId, 'projectId');
    if (!getOptIn(projectId)) {
      return { recorded: false, reason: 'Metrics opt-in disabled' };
    }
    const now = Date.now();
    insTelemetry.run(projectId, String(kind), Math.max(0, Number(bytes) || 0), runId, now);
    if (typeof contextKey === 'string' && contextKey.trim()) {
      insContextKey.run(projectId, String(kind), contextKey.trim().slice(0, 256), runId, now);
    }
    return { recorded: true };
  }

  function recordOutcome(projectId, input = {}) {
    id(projectId, 'projectId');
    if (!getOptIn(projectId)) {
      return { recorded: false, reason: 'Metrics opt-in disabled' };
    }
    const outcomeId = 'out-' + randomUUID().slice(0, 12);
    const now = Date.now();
    const record = {
      outcomeId,
      projectId,
      runId: input.runId ?? null,
      taskId: input.taskId ?? null,
      knowledgeId: input.knowledgeId ?? null,
      checkerExecutionId: input.checkerExecutionId ?? null,
      useful: typeof input.useful === 'boolean' ? input.useful : null,
      falsePositive: input.falsePositive === true,
      note: typeof input.note === 'string' ? input.note.slice(0, 500) : null,
      hostTokens: Number.isFinite(input.hostTokens) && input.hostTokens >= 0 ? Number(input.hostTokens) : null,
      actor: input.actor ?? 'agent',
      at: new Date(now).toISOString()
    };
    insOutcome.run(outcomeId, projectId, JSON.stringify(record), now);
    return record;
  }

  function computeMetrics(projectId, { events = [], delegations = [], incidents = [], hookDiagnostics = null, optIn } = {}) {
    id(projectId, 'projectId');
    const effectiveOptIn = optIn === undefined ? getOptIn(projectId) : (optIn && getOptIn(projectId));
    if (!effectiveOptIn) {
      return {
        optIn: false,
        projectId,
        tokens: { status: 'unavailable', value: null, reason: 'Metrics opt-in disabled' },
        quota: { status: 'unavailable', value: null, reason: 'Metrics opt-in disabled' }
      };
    }

    const runStarts = new Map();
    const runEnds = new Map();
    const missionExecStarts = new Map();
    const missionExecEnds = new Map();
    const qOpens = new Map();
    const qEnds = new Map();
    let replanCount = 0;
    let reopenedCheckpoints = 0;
    let checkerRuns = 0;
    let checkerFailures = 0;
    let checkerNotExecuted = 0;
    let knowledgeConsultedCount = 0;

    for (const e of events) {
      const ts = Date.parse(e.occurredAt ?? e.receivedAt);
      const runKey = `${e.sessionId}:${e.runId}`;
      if (e.eventType === 'run.started' && Number.isFinite(ts)) {
        if (!runStarts.has(runKey)) runStarts.set(runKey, ts);
      }
      if (['run.finished', 'run.failed'].includes(e.eventType) && Number.isFinite(ts)) {
        runEnds.set(runKey, ts);
      }
      if (e.eventType === 'mission.state_changed' && e.missionId && Number.isFinite(ts)) {
        if (e.payload?.to === 'executing' && !missionExecStarts.has(e.missionId)) {
          missionExecStarts.set(e.missionId, ts);
        } else if (missionExecStarts.has(e.missionId) && ['review', 'implemented', 'blocked', 'suspended', 'validated', 'archived'].includes(e.payload?.to)) {
          missionExecEnds.set(e.missionId, ts);
        }
      }
      if ((e.eventType === 'plan.registered' && (e.payload?.version ?? 1) > 1) || (e.eventType === 'mission.plan_revised' && (e.payload?.version ?? 1) > 1)) {
        replanCount++;
      }
      if (e.eventType === 'checkpoint.reported' && e.payload?.status === 'reopened') {
        reopenedCheckpoints++;
      }
      if (e.eventType === 'question.opened' && e.payload?.blocking && e.payload?.questionId && Number.isFinite(ts)) {
        qOpens.set(e.payload.questionId, ts);
      }
      if (['question.acknowledged', 'question.dismissed', 'question.closed'].includes(e.eventType) && e.payload?.questionId && Number.isFinite(ts)) {
        if (!qEnds.has(e.payload.questionId)) qEnds.set(e.payload.questionId, ts);
      }
      if (e.eventType === 'mission.question_opened' && e.payload?.blocking && e.payload?.questionId && Number.isFinite(ts)) {
        qOpens.set(`v2:${e.payload.questionId}`, ts);
      }
      if (['mission.question_answered', 'mission.question_acknowledged'].includes(e.eventType) && e.payload?.questionId && Number.isFinite(ts)) {
        const k = `v2:${e.payload.questionId}`;
        if (e.eventType === 'mission.question_acknowledged' || !qEnds.has(k)) {
          qEnds.set(k, ts);
        }
      }
      if (e.eventType === 'checker.completed') {
        checkerRuns++;
        if (e.payload?.status === 'failed') checkerFailures++;
        if (e.payload?.status === 'not_executed') checkerNotExecuted++;
      }
      if (e.eventType === 'entity.used') {
        knowledgeConsultedCount++;
      }
    }

    let completedWaitCount = 0;
    let openBlockingWaitCount = 0;
    let totalWaitMs = 0;
    for (const [qid, t0] of qOpens.entries()) {
      const t1 = qEnds.get(qid);
      if (t1 !== undefined && t1 >= t0) {
        totalWaitMs += t1 - t0;
        completedWaitCount++;
      } else {
        openBlockingWaitCount++;
      }
    }
    const waitingDurationMs = completedWaitCount > 0 ? totalWaitMs : null;
    const waitingDurationStatus = completedWaitCount > 0
      ? 'observed'
      : openBlockingWaitCount > 0
      ? 'awaiting_response'
      : 'unavailable_no_blocking_questions';

    let completedRunCount = 0;
    let openRunCount = 0;
    let totalRunMs = 0;
    for (const [rk, t0] of runStarts.entries()) {
      const t1 = runEnds.get(rk);
      if (t1 !== undefined && t1 >= t0) {
        totalRunMs += t1 - t0;
        completedRunCount++;
      } else {
        openRunCount++;
      }
    }
    if (completedRunCount === 0) {
      for (const [mid, t0] of missionExecStarts.entries()) {
        const t1 = missionExecEnds.get(mid);
        if (t1 !== undefined && t1 >= t0) {
          totalRunMs += t1 - t0;
          completedRunCount++;
        } else {
          openRunCount++;
        }
      }
    }
    const executionDurationMs = completedRunCount > 0
      ? Math.max(0, totalRunMs - (waitingDurationMs ?? 0))
      : null;
    const executionDurationStatus = completedRunCount > 0
      ? 'observed'
      : openRunCount > 0
      ? 'in_progress'
      : 'unavailable_no_completed_intervals';

    const outcomes = selOutcomes.all(projectId).map(r => JSON.parse(r.body));
    knowledgeConsultedCount += outcomes.filter(o => Boolean(o.knowledgeId)).length;

    const telemetry = selTelemetry.all(projectId);
    const byKind = {};
    let contextBytesReturned = 0;
    let internalCoreBytesRead = 0;
    let knowledgeReturnedCount = 0;

    for (const row of telemetry) {
      const k = String(row.kind);
      byKind[k] = (byKind[k] ?? 0) + row.bytes;
      if (INTERNAL_CORE_READ_KINDS.has(k)) {
        internalCoreBytesRead += row.bytes;
      } else {
        contextBytesReturned += row.bytes;
        if (AGENT_RETURNED_KINDS.has(k)) knowledgeReturnedCount++;
      }
    }

    const keyRows = selContextKeys.all(projectId);
    const seenKeys = new Set();
    let redundantRetrievals = 0;
    for (const kr of keyRows) {
      const composite = `${kr.kind}:${kr.run_id ?? 'global'}:${kr.context_key}`;
      if (seenKeys.has(composite)) redundantRetrievals++;
      else seenKeys.add(composite);
    }

    const delegationCorrections = delegations.reduce((s, d) => s + (d.correctionCount ?? 0), 0);
    const hasObservedCorrectionSource = delegations.length > 0 || reopenedCheckpoints > 0 || replanCount > 0;
    const correctionsTotal = hasObservedCorrectionSource
      ? delegationCorrections + reopenedCheckpoints
      : null;
    const correctionsStatus = hasObservedCorrectionSource
      ? 'observed'
      : 'unobserved_no_tracked_delegations_or_replans';

    const hostSuppliedTokens = outcomes.filter(o => o.hostTokens !== null).map(o => o.hostTokens);
    const tokens = hostSuppliedTokens.length
      ? {
          status: 'reported_unverified',
          value: hostSuppliedTokens.reduce((a, b) => a + b, 0),
          total: hostSuppliedTokens.reduce((a, b) => a + b, 0),
          samples: hostSuppliedTokens.length,
          provenance: 'legacy_outcome_claims_not_verified_host_counters'
        }
      : {
          status: 'unavailable',
          value: null,
          reason: 'Host token counters not provided; MagicArchive never fabricates or equates bytes/characters with tokens.'
        };

    return {
      optIn: true,
      projectId,
      executionDurationMs,
      executionDurationStatus,
      waitingDurationMs,
      waitingDurationStatus,
      delegationCount: delegations.length,
      replanCount,
      correctionsTotal,
      correctionsStatus,
      contextBytesReturned,
      internalCoreBytesRead,
      contextBreakdown: {
        returnedToAgent: contextBytesReturned,
        internalCoreReads: internalCoreBytesRead,
        byKind,
        redundantRetrievals,
        knowledgeReturnedCount,
        knowledgeConsultedCount
      },
      usefulResultsCount: outcomes.filter(o => o.useful === true).length,
      falsePositivesCount: outcomes.filter(o => o.falsePositive === true).length,
      checkerRuns,
      checkerFailures,
      checkerNotExecuted,
      recurringIncidentsCount: incidents.filter(i => (i.recurrenceCount ?? 1) > 1).length,
      tokens,
      quota: {
        status: 'unavailable',
        value: null,
        reason: 'Host quota counters not provided by host API.'
      },
      ...(hookDiagnostics ? { hookDiagnostics } : {}),
      privacyNote: 'Mechanical counters only; full prompts and internal agent thoughts are never captured.'
    };
  }

  return {
    getOptIn,
    setOptIn,
    purgeTelemetry,
    recordContextBytes,
    recordOutcome,
    computeMetrics,
    close: () => { if (ownsDb) db.close(); }
  };
}
