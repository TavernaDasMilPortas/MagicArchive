import { ensureV6SchemaGroup } from '../migration-v41.mjs';
import { randomUUID } from 'node:crypto';
import { assertShape, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, shortText } from '../../../packages/domain/missions.mjs';
import { ensureProjectScope } from './scopes.mjs';

export function ensureAcademyGraduationTable(db) {
  ensureV6SchemaGroup(db, 'academyGraduation');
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
    if (digest(body) !== row.body_hash || body.projectId !== row.project_id || body.graduationId !== row.graduation_id || body.entityId !== row.entity_id || body.fromVersion !== row.from_version || body.toVersion !== row.to_version || body.state !== row.state) fail('INTEGRITY_FAILED', 'Graduation record tampered', 422);
    // Historical graduation records are not installation receipts. Preserve their
    // stored bytes, but never expose an unverified activation as canonical fact.
    return { ...body, recordedState: body.state, state: 'canonical_activation_unverified', activeVersion: null, graduated: false, eligibleForGraduation: false, independenceVerified: false, activationVerified: false, graduationHash: row.body_hash };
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

    const baseline = evaluations.verifyTrial(ctx, input.baselineTrialId);
    const candidate = evaluations.verifyTrial(ctx, input.candidateTrialId);
    if (baseline.entityId !== entityId || candidate.entityId !== entityId || baseline.candidateVersion !== fromVersion || candidate.candidateVersion !== toVersion || baseline.trialId === candidate.trialId || baseline.packageHash === candidate.packageHash) {
      fail('INVALID_INPUT', 'Trials must bind to the exact distinct entity versions');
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
        activeVersion: null,
        activationVerified: false,
        independenceVerified: false
      };
    }

    // Verify optional entity history archive chain if history service provided
    let historyLink = null;
    if (history) {
      const v2Archive = db
        .prepare('SELECT snapshot_hash, package_hash, body FROM academy_entity_versions WHERE project_id=? AND entity_id=? AND version=?')
        .get(p, entityId, toVersion);
      if (!v2Archive) {
        fail('NOT_FOUND', `Archived version v${toVersion} for ${entityId} not found`, 404);
      }
      const archived = JSON.parse(v2Archive.body);
      if (digest(archived) !== v2Archive.snapshot_hash || archived.projectId !== p || archived.entityId !== entityId || archived.version !== toVersion || archived.packageHash !== candidate.packageHash || v2Archive.package_hash !== candidate.packageHash) fail('INTEGRITY_FAILED', 'Candidate trial does not bind to archived version', 422);
      historyLink = { snapshotHash: v2Archive.snapshot_hash, packageHash: v2Archive.package_hash };
    }

    const confirm = input.confirmHumanApproval === true;
    const graduationId = input.graduationId ? identifier(input.graduationId) : `grad-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const at = now();
    const state = 'canonical_activation_unverified';

    const record = {
      projectId: p,
      graduationId,
      entityId,
      fromVersion,
      toVersion,
      activeVersion: null,
      activationVerified: false,
      humanApprovalRequested: confirm,
      rollbackTargetVersion: fromVersion,
      state,
      autoGraduated: false,
      eligibleForGraduation: false,
      staticChecksPassed: independence.staticChecksPassed === true,
      independenceVerified: false,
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
      graduated: false,
      graduationHash: bodyHash
    };
  }

  function rollbackGraduation(ctx, { graduationId, expectedHash, reason } = {}) {
    const p = user(ctx);
    const gid = identifier(graduationId);
    if (typeof reason !== 'string' || !reason.trim()) fail('INVALID_INPUT', 'Rollback reason required');

    const cur = view(db.prepare('SELECT * FROM academy_graduations WHERE project_id=? AND graduation_id=?').get(p, gid));
    if (typeof expectedHash !== 'string' || expectedHash !== cur.graduationHash) fail('REVISION_CONFLICT', 'Exact graduation hash required', 409);
    // Only the canonical installation service can restore actual artifact bytes.
    fail('INVALID_TRANSITION', 'Rollback requires canonical installation and activation receipts; graduation record alone cannot restore an entity', 422);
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
