import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {createHash} from 'node:crypto';
import {ensureProjectScope} from './services/scopes.mjs';
import { normalize, project, id } from '../../packages/domain/index.mjs';
import { validateLifecycle } from '../../packages/domain/lifecycle.mjs';
import { applyMigrations, getSchemaVersion } from './migrations.mjs';

const sha = body => createHash('sha256').update(body).digest('hex');
const canonical = value => JSON.stringify(value, (_key, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
function requestBody(e) { const { receivedAt, ...body } = e; return body; }

export function openStore(file, { demo = false } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try { applyMigrations(db); } catch (err) { db.close(); throw err; }

  const all = db.prepare('SELECT e.cursor,e.body,e.scope_id,r.scope_id AS receipt_scope,r.provenance,r.body AS receipt_body FROM events e LEFT JOIN evidence r ON r.event_id=e.event_id WHERE e.project=? AND e.cursor>? ORDER BY e.cursor LIMIT ?');
  const row = db.prepare('SELECT cursor, project, body FROM events WHERE event_id = ?');
  const insert = db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)');
  const receipt = db.prepare('INSERT INTO evidence(evidence_id,scope_id,event_id,kind,provenance,baseline_digest,body) VALUES(?,?,?,?,?,?,?)');
  const projects = db.prepare('SELECT DISTINCT project FROM events WHERE project IS NOT NULL ORDER BY project');

  function list(p, c = 0, limit = 1000) {
    return all.all(id(p), c, limit).map(r => {
      const e=JSON.parse(r.body);
      if(e.authority){
        let proof=null;try{proof=JSON.parse(r.receipt_body??'null')}catch{}
        if(r.scope_id!==r.receipt_scope||r.provenance!==e.authority||proof?.eventId!==e.eventId||proof?.eventDigest!==sha(r.body)){
          delete e.authority; e.legacyAuthority='legacy_unverified';
        }
      }
      return {cursor:r.cursor,...e};
    });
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
      const scopeId=ensureProjectScope(db,e.projectId);
      const serialized=JSON.stringify(e);
      const r=insert.run(e.projectId,scopeId,e.eventId,serialized);
      if(authority){
        receipt.run('receipt:'+e.eventId,scopeId,e.eventId,authority==='core_receipt_v1'?'checker_observation':'human_decision',authority,typeof e.payload?.fingerprint==='string'?e.payload.fingerprint:null,JSON.stringify({eventId:e.eventId,eventDigest:sha(serialized),executionId:e.payload?.executionId??e.payload?.checkerExecutionId??null,limitations:['Transport provenance only; not a complete version-bound acceptance gate']}));
      }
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
