import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { id } from '../../domain/index.mjs';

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
    CREATE TABLE IF NOT EXISTS metrics_settings (
      project_id TEXT PRIMARY KEY,
      opt_in INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_metrics_outcomes_project ON metrics_outcomes(project_id);
    CREATE INDEX IF NOT EXISTS idx_metrics_telemetry_project ON metrics_telemetry(project_id);
  `);

  const insOutcome = db.prepare('INSERT INTO metrics_outcomes(outcome_id, project_id, body, created_at) VALUES(?, ?, ?, ?)');
  const selOutcomes = db.prepare('SELECT body FROM metrics_outcomes WHERE project_id = ? ORDER BY created_at ASC');
  const insTelemetry = db.prepare('INSERT INTO metrics_telemetry(project_id, kind, bytes, run_id, at) VALUES(?, ?, ?, ?, ?)');
  const selTelemetry = db.prepare('SELECT kind, bytes, run_id, at FROM metrics_telemetry WHERE project_id = ?');
  const selSetting = db.prepare('SELECT opt_in, updated_at FROM metrics_settings WHERE project_id = ?');
  const upsertSetting = db.prepare('INSERT INTO metrics_settings(project_id, opt_in, updated_at) VALUES(?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET opt_in=excluded.opt_in, updated_at=excluded.updated_at');
  const delOutcomes = db.prepare('DELETE FROM metrics_outcomes WHERE project_id = ?');
  const delTelemetry = db.prepare('DELETE FROM metrics_telemetry WHERE project_id = ?');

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
    return {
      projectId,
      purgedOutcomes: Number(r1.changes ?? 0),
      purgedTelemetry: Number(r2.changes ?? 0)
    };
  }

  function recordContextBytes(projectId, kind, bytes, runId = null) {
    id(projectId, 'projectId');
    if (!getOptIn(projectId)) {
      return { recorded: false, reason: 'Metrics opt-in disabled' };
    }
    insTelemetry.run(projectId, String(kind), Math.max(0, Number(bytes) || 0), runId, Date.now());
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

  function computeMetrics(projectId, { events = [], delegations = [], incidents = [], optIn } = {}) {
    id(projectId, 'projectId');
    const effectiveOptIn = optIn === undefined ? getOptIn(projectId) : (optIn && getOptIn(projectId));
    if (!effectiveOptIn) {
      return {
        optIn: false,
        projectId,
        tokens: { status: 'unavailable', reason: 'Metrics opt-in disabled' }
      };
    }

    const runStarts = new Map();
    const runEnds = new Map();
    const qOpens = new Map();
    const qEnds = new Map();
    let replanCount = 0;
    let checkerRuns = 0;
    let checkerFailures = 0;
    let checkerNotExecuted = 0;

    for (const e of events) {
      const ts = Date.parse(e.occurredAt ?? e.receivedAt);
      const runKey = `${e.sessionId}:${e.runId}`;
      if (e.eventType === 'run.started' && Number.isFinite(ts)) {
        if (!runStarts.has(runKey)) runStarts.set(runKey, ts);
      }
      if (['run.finished', 'run.failed'].includes(e.eventType) && Number.isFinite(ts)) {
        runEnds.set(runKey, ts);
      }
      if (e.eventType === 'plan.registered' && (e.payload?.version ?? 1) > 1) {
        replanCount++;
      }
      if (e.eventType === 'question.opened' && e.payload?.blocking && e.payload?.questionId && Number.isFinite(ts)) {
        qOpens.set(e.payload.questionId, ts);
      }
      if (['question.acknowledged', 'question.dismissed', 'question.closed'].includes(e.eventType) && e.payload?.questionId && Number.isFinite(ts)) {
        if (!qEnds.has(e.payload.questionId)) qEnds.set(e.payload.questionId, ts);
      }
      if (e.eventType === 'checker.completed') {
        checkerRuns++;
        if (e.payload?.status === 'failed') checkerFailures++;
        if (e.payload?.status === 'not_executed') checkerNotExecuted++;
      }
    }

    let waitingDurationMs = 0;
    for (const [qid, t0] of qOpens.entries()) {
      const t1 = qEnds.get(qid);
      if (t1 !== undefined && t1 >= t0) waitingDurationMs += t1 - t0;
    }

    let totalRunMs = 0;
    for (const [rk, t0] of runStarts.entries()) {
      const t1 = runEnds.get(rk);
      if (t1 !== undefined && t1 >= t0) totalRunMs += t1 - t0;
    }
    const executionDurationMs = Math.max(0, totalRunMs - waitingDurationMs);

    const outcomes = selOutcomes.all(projectId).map(r => JSON.parse(r.body));
    const telemetry = selTelemetry.all(projectId);
    const contextBytesReturned = telemetry.reduce((s, r) => s + r.bytes, 0);

    const hostSuppliedTokens = outcomes.filter(o => o.hostTokens !== null).map(o => o.hostTokens);
    const tokens = hostSuppliedTokens.length
      ? {
          status: 'reported_unverified',
          total: hostSuppliedTokens.reduce((a, b) => a + b, 0),
          samples: hostSuppliedTokens.length,
          provenance: 'legacy_outcome_claims_not_verified_host_counters'
        }
      : {
          status: 'unavailable',
          reason: 'Host token counters not provided; MagicArchive never fabricates or equates bytes/characters with tokens.'
        };

    return {
      optIn: true,
      projectId,
      executionDurationMs,
      waitingDurationMs,
      delegationCount: delegations.length,
      replanCount,
      correctionsTotal: delegations.reduce((s, d) => s + (d.correctionCount ?? 0), 0),
      contextBytesReturned,
      usefulResultsCount: outcomes.filter(o => o.useful === true).length,
      falsePositivesCount: outcomes.filter(o => o.falsePositive === true).length,
      checkerRuns,
      checkerFailures,
      checkerNotExecuted,
      recurringIncidentsCount: incidents.filter(i => (i.recurrenceCount ?? 1) > 1).length,
      tokens,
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
