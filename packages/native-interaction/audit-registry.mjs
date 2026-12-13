import { createHash } from 'node:crypto';
import { fail } from '../domain/commands.mjs';
import { identifier } from '../domain/missions.mjs';

const SECRET_KEY_RE = /(?:token|secret|password|authorization|apikey|api_key|credential|bearer|prompt)/i;
const BEARER_RE = /Bearer\s+[A-Za-z0-9._-]{16,}/gi;

function sha256(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function sanitizeAuditPayload(value) {
  if (Array.isArray(value)) return value.map(sanitizeAuditPayload);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEY_RE.test(k) ? '[REDACTED]' : sanitizeAuditPayload(v);
    }
    return out;
  }
  if (typeof value === 'string') {
    return value.replace(BEARER_RE, 'Bearer [REDACTED]');
  }
  return value;
}

/**
 * Hash-chained, secret-free audit ledger for Native Interaction lifecycle events.
 */
export function openAuditRegistry(db, { now = () => new Date().toISOString() } = {}) {
  const selectLast = db.prepare(
    'SELECT entry_hash FROM native_interaction_audit WHERE project_id=? AND interaction_id=? ORDER BY seq DESC LIMIT 1'
  );
  const insertStmt = db.prepare(`
    INSERT INTO native_interaction_audit(
      project_id, interaction_id, event_type, actor_kind, prev_hash, entry_hash, payload, at
    ) VALUES (?,?,?,?,?,?,?,?)
  `);
  const listStmt = db.prepare(
    'SELECT * FROM native_interaction_audit WHERE project_id=? AND interaction_id=? ORDER BY seq ASC LIMIT ?'
  );

  function append({ projectId, interactionId, eventType, actorKind, payload = {} }) {
    const pid = identifier(projectId, 'projectId');
    const iid = identifier(interactionId, 'interactionId');
    const evt = String(eventType || '').trim();
    const actor = String(actorKind || 'system').trim();
    if (!evt) fail('INVALID_INPUT', 'Audit eventType is required');

    const prev = selectLast.get(pid, iid);
    const prevHash = prev?.entry_hash ?? '0'.repeat(64);
    const sanitized = JSON.stringify(sanitizeAuditPayload(payload));
    const at = now();
    const entryHash = sha256(JSON.stringify([prevHash, pid, iid, evt, actor, sanitized, at]));

    insertStmt.run(pid, iid, evt, actor, prevHash, entryHash, sanitized, at);
    return { projectId: pid, interactionId: iid, eventType: evt, actorKind: actor, prevHash, entryHash, at };
  }

  function list(projectId, interactionId, { limit = 100 } = {}) {
    const pid = identifier(projectId, 'projectId');
    const iid = identifier(interactionId, 'interactionId');
    const bounded = Math.max(1, Math.min(500, Number(limit) || 100));
    return listStmt.all(pid, iid, bounded).map(r => ({
      seq: r.seq,
      projectId: r.project_id,
      interactionId: r.interaction_id,
      eventType: r.event_type,
      actorKind: r.actor_kind,
      prevHash: r.prev_hash,
      entryHash: r.entry_hash,
      payload: JSON.parse(r.payload),
      at: r.at
    }));
  }

  function verifyChain(projectId, interactionId) {
    const rows = list(projectId, interactionId, { limit: 500 });
    let expectedPrev = '0'.repeat(64);
    for (const row of rows) {
      if (row.prevHash !== expectedPrev) return false;
      const expectedHash = sha256(
        JSON.stringify([
          row.prevHash,
          row.projectId,
          row.interactionId,
          row.eventType,
          row.actorKind,
          JSON.stringify(row.payload),
          row.at
        ])
      );
      if (row.entryHash !== expectedHash) return false;
      expectedPrev = row.entryHash;
    }
    return true;
  }

  return { append, list, verifyChain };
}
