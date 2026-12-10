import { randomUUID } from 'node:crypto';
import { assertShape, assertRevision, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, shortText } from '../../../packages/domain/missions.mjs';
import { normalizeSafeRelPath } from '../../../packages/project-kit/safe-path.mjs';
import { ensureProjectScope } from './scopes.mjs';

const CATCHALL_ROOTS = new Set(['.', 'assets', 'src', 'source', 'packages', 'lib']);

function ensureTempTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS temporary_mages (
      project_id TEXT NOT NULL,
      temporary_id TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      state TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      body TEXT NOT NULL,
      body_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, temporary_id)
    );
    CREATE TABLE IF NOT EXISTS temporary_mage_experiences (
      project_id TEXT NOT NULL,
      experience_id TEXT NOT NULL,
      temporary_id TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      run_id TEXT,
      body TEXT NOT NULL,
      body_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, experience_id)
    );
  `);
}

export function openTemporaryMages(db, { now = () => new Date().toISOString() } = {}) {
  ensureTempTables(db);

  function projectOf(ctx) {
    if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind) || ctx.principalId !== (ctx.kind === 'local_user' ? 'local-user' : 'agent:' + ctx.projectId)) {
      fail('POLICY_DENIED', 'Authenticated project actor required', 403);
    }
    return identifier(ctx.projectId);
  }

  function requireUser(ctx) {
    const p = projectOf(ctx);
    if (ctx.kind !== 'local_user') fail('POLICY_DENIED', 'Local user approval required for temporary mage ascension', 403);
    return p;
  }

  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  function readRow(p, tid) {
    const row = db.prepare('SELECT * FROM temporary_mages WHERE project_id=? AND temporary_id=?').get(p, identifier(tid));
    if (!row) fail('NOT_FOUND', 'Temporary mage not found', 404);
    const body = JSON.parse(row.body);
    if (digest(body) !== row.body_hash || body.projectId !== row.project_id || body.temporaryId !== row.temporary_id) {
      fail('INTEGRITY_FAILED', 'Temporary mage record altered', 422);
    }
    const exps = db.prepare('SELECT body FROM temporary_mage_experiences WHERE project_id=? AND temporary_id=? ORDER BY created_at ASC').all(p, row.temporary_id).map(r => JSON.parse(r.body));
    return { ...body, recordHash: row.body_hash, experiences: exps };
  }

  function spawn(ctx, input) {
    const p = projectOf(ctx);
    assertShape(input, ['temporaryId', 'missionId', 'role', 'paths', 'competencies', 'budget', 'parentDefinitionId', 'reason'], ['missionId', 'paths', 'budget', 'reason']);
    const missionId = identifier(input.missionId);
    const role = input.role ? identifier(input.role) : 'specialist';
    const reason = shortText(input.reason, 500);
    if (!Array.isArray(input.paths) || input.paths.length < 1 || input.paths.length > 20) {
      fail('INVALID_INPUT', 'Temporary mage requires 1..20 bounded paths');
    }
    const paths = [...new Set(input.paths.map(raw => {
      const n = normalizeSafeRelPath(raw);
      if (CATCHALL_ROOTS.has(n.toLowerCase())) fail('INVALID_INPUT', `Temporary mage path cannot be catch-all root "${n}"`);
      return n;
    }))].sort();

    assertShape(input.budget, ['maxTasks', 'maxRuns', 'expiresAt'], ['maxTasks', 'maxRuns']);
    if (!Number.isSafeInteger(input.budget.maxTasks) || input.budget.maxTasks < 1 || input.budget.maxTasks > 20 || !Number.isSafeInteger(input.budget.maxRuns) || input.budget.maxRuns < 1 || input.budget.maxRuns > 10) {
      fail('INVALID_INPUT', 'Temporary mage budget must bound maxTasks (1..20) and maxRuns (1..10)');
    }
    const competencies = Array.isArray(input.competencies) ? [...new Set(input.competencies.map(c => shortText(c, 80)))].slice(0, 20) : [];
    const parentDefinitionId = input.parentDefinitionId ? identifier(input.parentDefinitionId) : null;
    const temporaryId = input.temporaryId ? identifier(input.temporaryId) : `temp-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const at = now();

    return tx(() => {
      ensureProjectScope(db, p);
      if (db.prepare('SELECT 1 FROM temporary_mages WHERE project_id=? AND temporary_id=?').get(p, temporaryId)) {
        fail('REVISION_CONFLICT', 'Temporary mage ID already exists', 409);
      }
      const leaseId = `lease-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const body = {
        schemaVersion: 1,
        projectId: p,
        temporaryId,
        lifecycleKind: 'temporary',
        missionId,
        role,
        paths,
        competencies,
        budget: { maxTasks: input.budget.maxTasks, maxRuns: input.budget.maxRuns, usedTasks: 0, usedRuns: 0, expiresAt: input.budget.expiresAt ?? null },
        lease: { leaseId, state: 'leased', missionId, paths },
        genealogy: { parentDefinitionId, spawnedBy: ctx.principalId, originMissionId: missionId, promotedToPermanentId: null },
        state: 'active',
        revision: 1,
        reason,
        promotionAuthorized: false,
        ascensionProposal: null,
        createdAt: at,
        updatedAt: at
      };
      db.prepare('INSERT INTO temporary_mages VALUES(?,?,?,?,?,?,?,?,?)').run(p, temporaryId, missionId, 'active', 1, JSON.stringify(body), digest(body), at, at);
      return readRow(p, temporaryId);
    });
  }

  function recordExperience(ctx, input) {
    const p = projectOf(ctx);
    assertShape(input, ['temporaryId', 'runId', 'summary', 'evidenceRefs'], ['temporaryId', 'summary', 'evidenceRefs']);
    if (!Array.isArray(input.evidenceRefs) || input.evidenceRefs.length < 1 || input.evidenceRefs.length > 20) {
      fail('INVALID_INPUT', 'Experience requires at least 1 evidenceRef');
    }
    const summary = shortText(input.summary, 1000);
    const runId = input.runId ? identifier(input.runId) : null;
    const refs = input.evidenceRefs.map(x => shortText(x, 300));
    const at = now();

    return tx(() => {
      const cur = readRow(p, input.temporaryId);
      const expId = `texp-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const body = { experienceId: expId, projectId: p, temporaryId: cur.temporaryId, missionId: cur.missionId, runId, summary, evidenceRefs: refs, actor: ctx.principalId, at };
      db.prepare('INSERT INTO temporary_mage_experiences VALUES(?,?,?,?,?,?,?,?)').run(p, expId, cur.temporaryId, cur.missionId, runId, JSON.stringify(body), digest(body), at);
      return body;
    });
  }

  function archive(ctx, { temporaryId, expectedRevision, reason }) {
    const p = projectOf(ctx);
    assertRevision(expectedRevision);
    const cleanReason = shortText(reason, 500);
    const at = now();
    return tx(() => {
      const cur = readRow(p, temporaryId);
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Temporary mage revision changed', 409);
      if (cur.state === 'archived') return cur;
      const next = {
        ...cur,
        state: 'archived',
        revision: cur.revision + 1,
        lease: { ...cur.lease, state: 'released', releasedAt: at },
        archiveReason: cleanReason,
        archivedAt: at,
        updatedAt: at
      };
      delete next.recordHash;
      delete next.experiences;
      db.prepare('UPDATE temporary_mages SET state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND temporary_id=?')
        .run('archived', next.revision, JSON.stringify(next), digest(next), at, p, cur.temporaryId);
      return readRow(p, cur.temporaryId);
    });
  }

  function proposeAscension(ctx, { temporaryId, expectedRevision, targetPermanentId, reason, evidenceRefs }) {
    const p = projectOf(ctx);
    assertRevision(expectedRevision);
    const permId = identifier(targetPermanentId);
    const cleanReason = shortText(reason, 800);
    if (!Array.isArray(evidenceRefs) || evidenceRefs.length < 1) fail('INSUFFICIENT_EVIDENCE', 'Ascension proposal requires evidenceRefs', 422);
    const at = now();
    return tx(() => {
      const cur = readRow(p, temporaryId);
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Temporary mage revision changed', 409);
      if (cur.experiences.length < 1) fail('INSUFFICIENT_EVIDENCE', 'Cannot propose ascension without recorded mission experience', 422);
      const next = {
        ...cur,
        state: 'ascension_proposed',
        revision: cur.revision + 1,
        promotionAuthorized: false,
        ascensionProposal: { targetPermanentId: permId, reason: cleanReason, evidenceRefs: evidenceRefs.map(x => shortText(x, 300)), proposedBy: ctx.principalId, at },
        updatedAt: at
      };
      delete next.recordHash;
      delete next.experiences;
      db.prepare('UPDATE temporary_mages SET state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND temporary_id=?')
        .run('ascension_proposed', next.revision, JSON.stringify(next), digest(next), at, p, cur.temporaryId);
      return readRow(p, cur.temporaryId);
    });
  }

  function approveAscension(ctx, { temporaryId, expectedRevision, reason }) {
    const p = requireUser(ctx);
    assertRevision(expectedRevision);
    const cleanReason = shortText(reason, 800);
    const at = now();
    return tx(() => {
      const cur = readRow(p, temporaryId);
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Temporary mage revision changed', 409);
      if (cur.state !== 'ascension_proposed' || !cur.ascensionProposal) {
        fail('INVALID_TRANSITION', 'Temporary mage must have an ascension_proposed state before approval', 422);
      }
      if (cur.experiences.length < 1) fail('INSUFFICIENT_EVIDENCE', 'Ascension requires preserved experience evidence', 422);
      const permId = cur.ascensionProposal.targetPermanentId;
      const next = {
        ...cur,
        state: 'promoted_to_permanent',
        revision: cur.revision + 1,
        promotionAuthorized: true,
        genealogy: { ...cur.genealogy, promotedToPermanentId: permId, promotedAt: at, approvedBy: 'local-user', approvalReason: cleanReason },
        updatedAt: at
      };
      delete next.recordHash;
      delete next.experiences;
      db.prepare('UPDATE temporary_mages SET state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND temporary_id=?')
        .run('promoted_to_permanent', next.revision, JSON.stringify(next), digest(next), at, p, cur.temporaryId);
      return readRow(p, cur.temporaryId);
    });
  }

  function list(ctx, { missionId = null } = {}) {
    const p = projectOf(ctx);
    const rows = missionId
      ? db.prepare('SELECT temporary_id FROM temporary_mages WHERE project_id=? AND mission_id=? ORDER BY created_at ASC').all(p, identifier(missionId))
      : db.prepare('SELECT temporary_id FROM temporary_mages WHERE project_id=? ORDER BY created_at ASC').all(p);
    return rows.map(r => readRow(p, r.temporary_id));
  }

  return { spawn, recordExperience, archive, proposeAscension, approveAscension, read: (ctx, tid) => readRow(projectOf(ctx), tid), list };
}
