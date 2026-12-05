import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { normalize, project, id } from '../../packages/domain/index.mjs';
import { validateLifecycle } from '../../packages/domain/lifecycle.mjs';
import { applyMigrations, getSchemaVersion } from './migrations.mjs';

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

  return {
    append(input) {
      const e = normalize(input, { demo });
      const old = row.get(e.eventId);
      if (old) {
        if (old.project !== e.projectId) throw new Error('Event ID collision');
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
      return { duplicate: false, cursor: Number(r.lastInsertRowid), event: e };
    },
    list,
    replay,
    projects: () => projects.all().map(x => x.project),
    schemaVersion: () => getSchemaVersion(db),
    db,
    close: () => db.close()
  };
}
