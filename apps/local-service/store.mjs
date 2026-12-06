import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { normalize, project, id } from '../../packages/domain/index.mjs';
import { validateLifecycle } from '../../packages/domain/lifecycle.mjs';
import { applyMigrations, getSchemaVersion } from './migrations.mjs';

const canonical = value => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
function requestBody(e) { const { receivedAt, ...body } = e; return body; }

export function openStore(file, { demo = false } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  applyMigrations(db);

  const all = db.prepare('SELECT cursor, body FROM events WHERE project = ? AND cursor > ? ORDER BY cursor LIMIT ?');
  const row = db.prepare('SELECT cursor, project, body FROM events WHERE event_id = ?');
  const insert = db.prepare('INSERT INTO events(project, event_id, body) VALUES(?, ?, ?)');
  const projects = db.prepare('SELECT DISTINCT project FROM events ORDER BY project');

  function list(p, c = 0, limit = 1000) {
    return all.all(id(p), c, limit).map(r => ({ cursor: r.cursor, ...JSON.parse(r.body) }));
  }

  function replay(p, through = Infinity) {
    const events = [];
    let cursor = 0;
    for (;;) {
      const batch = list(p, cursor).filter(e => e.cursor <= through);
      if (!batch.length) break;
      events.push(...batch);
      cursor = batch.at(-1).cursor;
      if (cursor >= through) break;
    }
    return { cursor, ...project(events) };
  }

  // Only the service's checker/user workflow calls these privileged methods.
  // Legacy rows are not rewritten or retroactively upgraded to trusted receipts.
  function append(input, authority = null) {
      const e = normalize(input, { demo });
      if (e.source === 'checker' && authority !== 'core_receipt_v1') throw Error('Checker receipt must come from internal executor');
      if (authority) e.authority = authority;
      db.exec('BEGIN IMMEDIATE');
      try {
      const old = row.get(e.eventId);
      if (old) {
        const stored = JSON.parse(old.body);
        const retry = requestBody(e);
        if (input.occurredAt == null) retry.occurredAt = stored.occurredAt;
        if (old.project !== e.projectId || canonical(requestBody(stored)) !== canonical(retry)) {
          const error = Error('Event ID collision: different event body');
          error.code = 'EVENT_ID_CONFLICT';
          throw error;
        }
        db.exec('COMMIT');
        return { duplicate: true, cursor: old.cursor };
      }
      if (/^(question\.|candidate\.|decree\.|delegation\.|help\.|entity\.)/.test(e.eventType)) {
        validateLifecycle(e, replay(e.projectId));
      }
      if (e.eventType === 'plan.registered') {
        const prior = replay(e.projectId).runs.find(r => r.id === e.runId && r.sessionId === e.sessionId)?.plan;
        if (prior && e.payload.version <= prior.version) throw new Error('Plan version must increase');
      }
      if (e.eventType === 'checkpoint.reported') {
        const r = replay(e.projectId).runs.find(x => x.id === e.runId && x.sessionId === e.sessionId);
        const task = r?.plan?.tasks.find(x => x.id === e.taskId);
        if (!r?.plan || r.plan.version !== e.payload.planVersion || !task?.milestones.some(x => x.id === e.payload.milestoneId)) {
          throw new Error('Checkpoint does not match current plan');
        }
      }
      const r = insert.run(e.projectId, e.eventId, JSON.stringify(e));
      db.exec('COMMIT');
      return { duplicate: false, cursor: Number(r.lastInsertRowid), event: e };
      } catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  return {
    append: input => append(input),
    appendTrustedReceipt(input) {
      if (demo || input?.source !== 'checker' ||
          !['checker.completed', 'checkpoint.reported'].includes(input.eventType)) {
        throw Error('Invalid internal checker receipt');
      }
      if (input.eventType === 'checkpoint.reported' &&
          (!input.payload?.checkerExecutionId || !input.evidenceRefs?.length)) {
        throw Error('Checkpoint receipt requires execution and evidence');
      }
      return append(input, 'core_receipt_v1');
    },
    appendUserDecision(input) {
      if (demo || input?.source !== 'user') throw Error('Invalid local user decision');
      return append(input, 'local_user_decision_v1');
    },
    list,
    replay,
    projects: () => projects.all().map(x => x.project),
    schemaVersion: () => getSchemaVersion(db),
    db,
    close: () => db.close()
  };
}
