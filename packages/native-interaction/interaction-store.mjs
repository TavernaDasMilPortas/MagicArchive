import { randomUUID } from 'node:crypto';
import { digest, fail } from '../domain/commands.mjs';
import { hashValue, identifier, shortText } from '../domain/missions.mjs';

const VALID_STATES = new Set([
  'pending',
  'awaiting_local_authorization',
  'approved',
  'rejected',
  'cancelled',
  'expired',
  'consumed'
]);

const VALID_SURFACES = new Set(['aux_pane', 'inline', 'local_authenticated_fallback', 'text_summary']);
const VALID_RISKS = new Set(['R0', 'R1', 'R2', 'R3', 'R4']);
const DEFAULT_TTL_MS = 15 * 60 * 1000;

/**
 * Durable SQLite-backed store for Native Interactions with eager persistence,
 * hash integrity checks, idempotency deduplication, and expiration evaluation.
 */
export function openInteractionStore(db, { now = () => Date.now() } = {}) {
  const selectById = db.prepare('SELECT * FROM native_interactions WHERE project_id=? AND interaction_id=?');
  const selectByKey = db.prepare('SELECT * FROM native_interactions WHERE project_id=? AND idempotency_key=?');
  const listByProject = db.prepare(
    'SELECT * FROM native_interactions WHERE project_id=? ORDER BY updated_at DESC, rowid DESC LIMIT ?'
  );
  const listByMission = db.prepare(
    'SELECT * FROM native_interactions WHERE project_id=? AND mission_id=? ORDER BY updated_at DESC, rowid DESC LIMIT ?'
  );

  function verifyAndParse(row) {
    if (!row) return null;
    const body = JSON.parse(row.body);
    if (
      digest(body) !== row.body_hash ||
      body.projectId !== row.project_id ||
      body.interactionId !== row.interaction_id ||
      body.idempotencyKey !== row.idempotency_key ||
      body.state !== row.state
    ) {
      fail('INTEGRITY_FAILED', 'Native interaction integrity check failed', 422);
    }
    const isExpired =
      (body.state === 'pending' || body.state === 'awaiting_local_authorization') &&
      now() >= body.expiresAt;
    return isExpired ? { ...body, state: 'expired', derivedExpired: true } : body;
  }

  function create({
    projectId,
    missionId = null,
    idempotencyKey,
    kind,
    surface,
    riskTier = 'R2',
    proposalRevision = 1,
    proposalHash,
    title,
    message,
    payload = {},
    mandatory = true,
    ttlMs = DEFAULT_TTL_MS,
    nic01 = null
  }) {
    const pid = identifier(projectId, 'projectId');
    const mid = missionId ? identifier(missionId, 'missionId') : null;
    const key = identifier(idempotencyKey, 'idempotencyKey');
    const cleanKind = identifier(kind, 'kind');
    if (!VALID_SURFACES.has(surface)) fail('INVALID_INPUT', `Unsupported interaction surface: ${surface}`);
    if (!VALID_RISKS.has(riskTier)) fail('INVALID_INPUT', `Unsupported risk tier: ${riskTier}`);
    if (!Number.isSafeInteger(proposalRevision) || proposalRevision < 1) {
      fail('INVALID_INPUT', 'proposalRevision must be a positive integer');
    }
    const cleanProposalHash = hashValue(proposalHash);
    const boundedTtl = Math.max(1000, Math.min(7 * 24 * 3600 * 1000, Number(ttlMs) || DEFAULT_TTL_MS));

    const requestFingerprint = digest({
      projectId: pid,
      missionId: mid,
      kind: cleanKind,
      surface,
      riskTier,
      proposalRevision,
      proposalHash: cleanProposalHash,
      title: shortText(title, 200),
      message: shortText(message, 1000),
      payload
    });

    const existingRow = selectByKey.get(pid, key);
    if (existingRow) {
      const existing = verifyAndParse(existingRow);
      if (existing.requestFingerprint !== requestFingerprint) {
        fail('IDEMPOTENCY_CONFLICT', 'Idempotency key reused with a different interaction payload', 409);
      }
      return { record: existing, created: false };
    }

    const t = now();
    const iso = new Date(t).toISOString();
    const interactionId = `int-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const record = {
      schemaVersion: 1,
      interactionId,
      projectId: pid,
      missionId: mid,
      idempotencyKey: key,
      kind: cleanKind,
      surface,
      riskTier,
      proposalRevision,
      proposalHash: cleanProposalHash,
      requestFingerprint,
      title: shortText(title, 200),
      message: shortText(message, 1000),
      payload,
      mandatory: Boolean(mandatory),
      nic01: nic01 ? { ...nic01 } : null,
      state: 'pending',
      decision: null,
      note: '',
      uiSubmission: null,
      authorization: null,
      duplicateAttempts: 0,
      expiresAt: t + boundedTtl,
      consumedAt: null,
      createdAt: iso,
      updatedAt: iso
    };

    const bodyJson = JSON.stringify(record);
    const bodyHash = digest(record);

    db.prepare(`
      INSERT INTO native_interactions(
        project_id, interaction_id, mission_id, idempotency_key, kind, surface,
        risk_tier, proposal_revision, proposal_hash, state, expires_at, consumed_at,
        body, body_hash, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      pid,
      interactionId,
      mid,
      key,
      cleanKind,
      surface,
      riskTier,
      proposalRevision,
      cleanProposalHash,
      record.state,
      record.expiresAt,
      null,
      bodyJson,
      bodyHash,
      iso,
      iso
    );

    return { record, created: true };
  }

  function get(projectId, interactionId) {
    const pid = identifier(projectId, 'projectId');
    const iid = identifier(interactionId, 'interactionId');
    const row = selectById.get(pid, iid);
    return verifyAndParse(row);
  }

  function list(projectId, { missionId = null, limit = 100 } = {}) {
    const pid = identifier(projectId, 'projectId');
    const bounded = Math.max(1, Math.min(200, Number(limit) || 100));
    const rows = missionId
      ? listByMission.all(pid, identifier(missionId, 'missionId'), bounded)
      : listByProject.all(pid, bounded);
    return rows.map(verifyAndParse);
  }

  function saveUpdate(record) {
    if (!VALID_STATES.has(record.state)) fail('INVALID_STATE', `Invalid state: ${record.state}`);
    const clean = { ...record };
    delete clean.derivedExpired;
    clean.updatedAt = new Date(now()).toISOString();
    const bodyJson = JSON.stringify(clean);
    const bodyHash = digest(clean);
    const info = db.prepare(`
      UPDATE native_interactions
      SET state=?, consumed_at=?, body=?, body_hash=?, updated_at=?
      WHERE project_id=? AND interaction_id=?
    `).run(
      clean.state,
      clean.consumedAt ?? null,
      bodyJson,
      bodyHash,
      clean.updatedAt,
      clean.projectId,
      clean.interactionId
    );
    if (info.changes !== 1) fail('NOT_FOUND', 'Interaction no longer exists', 404);
    return clean;
  }

  return { create, get, list, saveUpdate };
}
