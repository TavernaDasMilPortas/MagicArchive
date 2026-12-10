import { randomUUID } from 'node:crypto';
import { assertShape, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, shortText } from '../../../packages/domain/missions.mjs';
import { ensureProjectScope } from './scopes.mjs';

export function ensureAcademyGraduationTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_graduations (
      project_id TEXT NOT NULL,
      graduation_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      from_version INTEGER NOT NULL,
      to_version INTEGER NOT NULL,
      state TEXT NOT NULL,
      body TEXT NOT NULL,
      body_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, graduation_id)
    );
  `);
}

export function openAcademyGraduation(db, { history, evaluations, now = () => new Date().toISOString() } = {}) {
  if (!db) throw new Error('SQLite db required');
  if (!evaluations) throw new Error('evaluations service required');
  ensureAcademyGraduationTable(db);

  function user(ctx) {
    if (ctx?.kind !== 'local_user' || ctx.principalId !== 'local-user') {
      fail('POLICY_DENIED', 'Academy graduation & rollback require local_user', 403);
    }
    return identifier(ctx.projectId);
  }

  function view(row) {
    if (!row) fail('NOT_FOUND', 'Graduation record not found', 404);
    const body = JSON.parse(row.body);
    if (digest(body) !== row.body_hash) fail('INTEGRITY_FAILED', 'Graduation record tampered', 422);
    return { ...body, graduationHash: row.body_hash };
  }

  function evaluateV1ToV2(ctx, input) {
    const p = user(ctx);
    assertShape(
      input,
      [
        'graduationId',
        'entityId',
        'fromVersion',
        'toVersion',
        'baselineTrialId',
        'candidateTrialId',
        'authorPrincipalId',
        'reviewerPrincipalId',
        'evidenceProvenance',
        'confirmHumanApproval',
        'reason'
      ],
      [
        'entityId',
        'fromVersion',
        'toVersion',
        'baselineTrialId',
        'candidateTrialId',
        'authorPrincipalId',
        'reviewerPrincipalId'
      ]
    );

    const entityId = identifier(input.entityId);
    const fromVersion = Number(input.fromVersion);
    const toVersion = Number(input.toVersion);
    if (!Number.isSafeInteger(fromVersion) || fromVersion < 1 || !Number.isSafeInteger(toVersion) || toVersion <= fromVersion) {
      fail('INVALID_INPUT', 'Strict monotonic v1 -> v2 progression required (toVersion > fromVersion)');
    }

    const independence = evaluations.evaluateWithIndependence(ctx, {
      trialId: input.candidateTrialId,
      authorPrincipalId: input.authorPrincipalId,
      reviewerPrincipalId: input.reviewerPrincipalId,
      evidenceProvenance: input.evidenceProvenance
    });
    const comparison = evaluations.compare(ctx, {
      baselineTrialId: input.baselineTrialId,
      candidateTrialId: input.candidateTrialId
    });

    const regressions = Array.isArray(comparison.regressions) ? comparison.regressions : [];
    const criticalFailed = Array.isArray(comparison.criticalFailed) ? comparison.criticalFailed : [];
    const improved = Array.isArray(comparison.improved)
      ? comparison.improved
      : Array.isArray(comparison.improvements)
      ? comparison.improvements
      : [];

    if (regressions.length > 0 || criticalFailed.length > 0) {
      return {
        eligibleForGraduation: false,
        graduated: false,
        autoGraduated: false,
        reason: 'regression_or_critical_failure_detected',
        regressions,
        criticalFailed,
        genealogyLink: { entityId, parentVersion: fromVersion, childVersion: toVersion },
        activeVersion: fromVersion
      };
    }

    // Verify optional entity history archive chain if history service provided
    let historyLink = null;
    if (history) {
      const v2Archive = db
        .prepare('SELECT snapshot_hash, package_hash FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?')
        .get(p, entityId, toVersion);
      if (!v2Archive) {
        fail('NOT_FOUND', `Archived version v${toVersion} for ${entityId} not found`, 404);
      }
      historyLink = { snapshotHash: v2Archive.snapshot_hash, packageHash: v2Archive.package_hash };
    }

    const confirm = input.confirmHumanApproval === true;
    const graduationId = input.graduationId ? identifier(input.graduationId) : `grad-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const at = now();
    const state = confirm ? 'graduated_v2' : 'awaiting_human_graduation_approval';

    const record = {
      projectId: p,
      graduationId,
      entityId,
      fromVersion,
      toVersion,
      activeVersion: confirm ? toVersion : fromVersion,
      rollbackTargetVersion: fromVersion,
      state,
      autoGraduated: false,
      eligibleForGraduation: independence.eligibleForHumanPromotionDecision,
      independenceVerified: true,
      heldoutPassed: independence.heldoutCount - independence.heldoutFailed,
      heldoutCount: independence.heldoutCount,
      regressions,
      improved,
      baselineTrialId: input.baselineTrialId,
      candidateTrialId: input.candidateTrialId,
      historyLink,
      reason: input.reason ? shortText(input.reason, 500) : null,
      genealogyLink: { entityId, parentVersion: fromVersion, childVersion: toVersion },
      revision: 1,
      createdAt: at,
      updatedAt: at
    };

    const bodyJson = JSON.stringify(record);
    const bodyHash = digest(record);

    db.exec('BEGIN IMMEDIATE');
    try {
      ensureProjectScope(db, p);
      db.prepare(`
        INSERT INTO academy_graduations(project_id, graduation_id, entity_id, from_version, to_version, state, body, body_hash, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)
      `).run(p, graduationId, entityId, fromVersion, toVersion, state, bodyJson, bodyHash, at, at);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      ...record,
      graduated: confirm,
      graduationHash: bodyHash
    };
  }

  function rollbackGraduation(ctx, { graduationId, expectedHash, reason } = {}) {
    const p = user(ctx);
    const gid = identifier(graduationId);
    if (typeof reason !== 'string' || !reason.trim()) fail('INVALID_INPUT', 'Rollback reason required');

    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db.prepare('SELECT * FROM academy_graduations WHERE project_id=? AND graduation_id=?').get(p, gid);
      const cur = view(row);
      if (expectedHash && cur.graduationHash !== expectedHash) {
        fail('REVISION_CONFLICT', 'Graduation record changed before rollback', 409);
      }
      if (cur.state !== 'graduated_v2') {
        fail('INVALID_TRANSITION', `Only graduated_v2 records can be rolled back (current: ${cur.state})`, 422);
      }
      const at = now();
      const { graduationHash: _ignored, ...cleanCur } = cur;
      const updated = {
        ...cleanCur,
        state: 'rolled_back_to_v1',
        activeVersion: cur.rollbackTargetVersion,
        rolledBackReason: shortText(reason, 500),
        revision: cur.revision + 1,
        updatedAt: at
      };
      const nextHash = digest(updated);
      db.prepare(`
        UPDATE academy_graduations SET state=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND graduation_id=?
      `).run(updated.state, JSON.stringify(updated), nextHash, at, p, gid);
      db.exec('COMMIT');
      return { ...updated, graduated: false, graduationHash: nextHash };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function read(ctx, graduationId) {
    const p = user(ctx);
    return view(db.prepare('SELECT * FROM academy_graduations WHERE project_id=? AND graduation_id=?').get(p, identifier(graduationId)));
  }

  return {
    evaluateV1ToV2,
    rollbackGraduation,
    read
  };
}
