import { digest, fail } from '../domain/commands.mjs';
import { identifier, shortText } from '../domain/missions.mjs';
import { openAuditRegistry } from './audit-registry.mjs';
import { createAuthorizationGateway } from './authorization-gateway.mjs';
import { createContinuationManager } from './continuation-manager.mjs';
import { createFallbackManager } from './fallback-manager.mjs';
import { createHostCapabilityRegistry } from './host-capability-registry.mjs';
import { openInteractionStore } from './interaction-store.mjs';
import { formatAdvisoryMessage, parseAdvisoryNotification } from './notification-bridge.mjs';
import { createSessionRecovery } from './session-recovery.mjs';
import { createSurfaceRouter } from './surface-router.mjs';

function assertProjectActor(ctx, requireLocalUser = false) {
  if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind)) {
    fail('POLICY_DENIED', 'Authenticated project or local user context required', 403);
  }
  const pid = identifier(ctx.projectId, 'projectId');
  const expectedPrincipal = ctx.kind === 'local_user' ? 'local-user' : `agent:${pid}`;
  if (ctx.principalId !== expectedPrincipal) {
    fail('POLICY_DENIED', 'Principal identity mismatch for project interaction', 403);
  }
  if (requireLocalUser && ctx.kind !== 'local_user') {
    fail('POLICY_DENIED', 'Local creator authority required for this operation', 403);
  }
  return pid;
}

/**
 * Coordinates the 11 components of the RC6 Native Interaction System.
 */
export function openNativeInteractionSystem(
  db,
  { capabilityRegistry = createHostCapabilityRegistry(), now = () => Date.now() } = {}
) {
  const isoClock = () => new Date(now()).toISOString();
  const store = openInteractionStore(db, { now });
  const audit = openAuditRegistry(db, { now: isoClock });
  const gateway = createAuthorizationGateway({ now });
  const surfaceRouter = createSurfaceRouter({ capabilityRegistry });
  const continuation = createContinuationManager({ store, now });
  const recovery = createSessionRecovery({ store, audit, now });
  const fallback = createFallbackManager({ capabilityRegistry });

  function runTx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function createInteraction(ctx, input = {}) {
    const projectId = assertProjectActor(ctx);
    const route = surfaceRouter.routeSurface({
      kind: input.kind,
      interactive: input.interactive !== false,
      continuous: Boolean(input.continuous),
      preferInline: Boolean(input.preferInline),
      requestedSurface: input.requestedSurface ?? null
    });

    const proposalHash = input.proposalHash ?? digest(input.payload ?? {});
    const { record, created } = runTx(() => {
      const res = store.create({
        projectId,
        missionId: input.missionId ?? null,
        idempotencyKey: input.idempotencyKey,
        kind: input.kind,
        surface: route.surface,
        riskTier: input.riskTier ?? 'R2',
        proposalRevision: input.proposalRevision ?? 1,
        proposalHash,
        title: input.title,
        message: input.message,
        payload: input.payload ?? {},
        mandatory: input.mandatory !== false,
        ttlMs: input.ttlMs,
        nic01: route.nic01
      });
      if (res.created) {
        audit.append({
          projectId,
          interactionId: res.record.interactionId,
          eventType: 'interaction.created',
          actorKind: ctx.kind,
          payload: {
            kind: res.record.kind,
            surface: res.record.surface,
            riskTier: res.record.riskTier,
            proposalRevision: res.record.proposalRevision,
            proposalHash: res.record.proposalHash
          }
        });
      }
      return res;
    });

    return { interaction: record, created, routing: route };
  }

  function getInteraction(ctx, interactionId) {
    const projectId = assertProjectActor(ctx);
    const record = store.get(projectId, interactionId);
    if (!record) fail('NOT_FOUND', 'Native interaction not found', 404);
    return record;
  }

  function listInteractions(ctx, opts = {}) {
    const projectId = assertProjectActor(ctx);
    return store.list(projectId, opts);
  }

  function submitUiDecision(ctx, interactionId, input = {}) {
    const projectId = assertProjectActor(ctx);
    const source = input.source ?? 'mcp_app_ui';
    const result = runTx(() => {
      const current = store.get(projectId, interactionId);
      if (!current) fail('NOT_FOUND', 'Native interaction not found', 404);
      let evalRes;
      try {
        evalRes = gateway.evaluateUiSubmission({
          interaction: current,
          actor: { ...ctx, projectId },
          decision: input.decision,
          note: typeof input.note === 'string' && input.note.trim() ? shortText(input.note, 500) : '',
          expectedRevision: input.expectedRevision,
          expectedProposalHash: input.expectedProposalHash,
          source
        });
      } catch (err) {
        if (err.code === 'DUPLICATE_DECISION_BLOCKED') {
          const bumped = store.saveUpdate({
            ...current,
            duplicateAttempts: (current.duplicateAttempts || 0) + 1
          });
          audit.append({
            projectId,
            interactionId: bumped.interactionId,
            eventType: 'interaction.duplicate_blocked',
            actorKind: ctx.kind,
            payload: { duplicateAttempts: bumped.duplicateAttempts }
          });
        }
        throw err;
      }

      const nextRecord = store.saveUpdate({
        ...current,
        state: evalRes.nextState,
        decision: evalRes.decision,
        note: evalRes.note,
        ...(evalRes.uiSubmission ? { uiSubmission: evalRes.uiSubmission } : {}),
        ...(evalRes.receipt ? { authorization: evalRes.receipt } : {})
      });
      audit.append({
        projectId,
        interactionId: nextRecord.interactionId,
        eventType: evalRes.authorized ? 'interaction.ui_approved' : evalRes.requiresLocalConfirmation ? 'interaction.awaiting_local_authorization' : 'interaction.ui_rejected',
        actorKind: ctx.kind,
        payload: {
          state: nextRecord.state,
          authorized: evalRes.authorized,
          reason: evalRes.reason
        }
      });

      return {
        interaction: nextRecord,
        authorized: evalRes.authorized,
        requiresLocalConfirmation: evalRes.requiresLocalConfirmation,
        reason: evalRes.reason,
        advisoryNotification: formatAdvisoryMessage({
          interactionId: nextRecord.interactionId,
          kind: nextRecord.kind,
          decision: input.decision,
          summary: nextRecord.title
        })
      };
    });
    if (source === 'mcp_app_ui') {
      capabilityRegistry.markProven('callServerTool');
      if (result.interaction?.surface === 'inline' || result.interaction?.surface === 'aux_pane') {
        capabilityRegistry.markProven(result.interaction.surface);
      }
    }
    return result;
  }

  function authorizeInteraction(ctx, interactionId, input = {}) {
    const projectId = assertProjectActor(ctx, true);
    return runTx(() => {
      const current = store.get(projectId, interactionId);
      if (!current) fail('NOT_FOUND', 'Native interaction not found', 404);
      let evalRes;
      try {
        evalRes = gateway.evaluateLocalAuthorization({
          interaction: current,
          actor: { ...ctx, projectId },
          decision: input.decision,
          note: typeof input.note === 'string' && input.note.trim() ? shortText(input.note, 500) : (current.note ?? ''),
          expectedRevision: input.expectedRevision,
          expectedProposalHash: input.expectedProposalHash
        });
      } catch (err) {
        if (err.code === 'DUPLICATE_DECISION_BLOCKED') {
          const bumped = store.saveUpdate({
            ...current,
            duplicateAttempts: (current.duplicateAttempts || 0) + 1
          });
          audit.append({
            projectId,
            interactionId: bumped.interactionId,
            eventType: 'interaction.duplicate_blocked',
            actorKind: ctx.kind,
            payload: { duplicateAttempts: bumped.duplicateAttempts }
          });
        }
        throw err;
      }

      const nextRecord = store.saveUpdate({
        ...current,
        state: evalRes.nextState,
        decision: evalRes.decision,
        note: evalRes.note,
        authorization: evalRes.receipt
      });
      audit.append({
        projectId,
        interactionId: nextRecord.interactionId,
        eventType: `interaction.local_${evalRes.decision}`,
        actorKind: 'local_user',
        payload: {
          decisionHash: evalRes.receipt.decisionHash,
          proposalRevision: nextRecord.proposalRevision
        }
      });

      return {
        interaction: nextRecord,
        authorized: evalRes.authorized,
        receipt: evalRes.receipt
      };
    });
  }

  function consumeInteraction(ctx, interactionId, { expectedRevision, expectedProposalHash } = {}) {
    const projectId = assertProjectActor(ctx);
    return runTx(() => {
      const current = store.get(projectId, interactionId);
      if (!current) fail('NOT_FOUND', 'Native interaction not found', 404);
      if (current.state === 'consumed') {
        fail('DUPLICATE_DECISION_BLOCKED', 'Interaction authorization already consumed', 409);
      }
      if (current.state !== 'approved' || !current.authorization?.decisionHash) {
        fail('INVALID_TRANSITION', `Cannot consume interaction in state '${current.state}'`, 409);
      }
      if (expectedRevision !== undefined && Number(expectedRevision) !== current.proposalRevision) {
        fail('REVISION_CONFLICT', 'Proposal revision changed before consumption', 409);
      }
      if (expectedProposalHash !== undefined && String(expectedProposalHash) !== current.proposalHash) {
        fail('REVISION_CONFLICT', 'Proposal hash changed before consumption', 409);
      }
      const nextRecord = store.saveUpdate({
        ...current,
        state: 'consumed',
        consumedAt: isoClock()
      });
      audit.append({
        projectId,
        interactionId: nextRecord.interactionId,
        eventType: 'interaction.consumed',
        actorKind: ctx.kind,
        payload: { consumedAt: nextRecord.consumedAt }
      });
      return nextRecord;
    });
  }

  function cancelInteraction(ctx, interactionId, { reason = 'cancelled_by_actor' } = {}) {
    const projectId = assertProjectActor(ctx);
    return runTx(() => {
      const current = store.get(projectId, interactionId);
      if (!current) fail('NOT_FOUND', 'Native interaction not found', 404);
      if (!['pending', 'awaiting_local_authorization'].includes(current.state) || current.derivedExpired) {
        fail('INVALID_TRANSITION', `Cannot cancel interaction in state '${current.derivedExpired ? 'expired' : current.state}'`, 409);
      }
      const nextRecord = store.saveUpdate({
        ...current,
        state: 'cancelled',
        note: shortText(reason, 300)
      });
      audit.append({
        projectId,
        interactionId: nextRecord.interactionId,
        eventType: 'interaction.cancelled',
        actorKind: ctx.kind,
        payload: { reason: nextRecord.note }
      });
      return nextRecord;
    });
  }

  function hydrateSession(ctx, opts = {}) {
    const projectId = assertProjectActor(ctx);
    return runTx(() => recovery.hydrateProjectSession(projectId, opts));
  }

  function assertCanAdvance(ctx, missionId = null) {
    const projectId = assertProjectActor(ctx);
    return continuation.assertCanAdvance(projectId, missionId);
  }

  function getResumptionState(ctx, interactionId) {
    const projectId = assertProjectActor(ctx);
    return continuation.getResumptionState(projectId, interactionId);
  }

  function getAuditTrail(ctx, interactionId, opts = {}) {
    const projectId = assertProjectActor(ctx);
    return {
      items: audit.list(projectId, interactionId, opts),
      chainValid: audit.verifyChain(projectId, interactionId)
    };
  }

  return {
    createInteraction,
    getInteraction,
    listInteractions,
    submitUiDecision,
    authorizeInteraction,
    consumeInteraction,
    cancelInteraction,
    hydrateSession,
    assertCanAdvance,
    getResumptionState,
    getAuditTrail,
    routeSurface: surfaceRouter.routeSurface,
    resolveFallback: fallback.resolveFallback,
    formatAdvisoryMessage,
    parseAdvisoryNotification,
    capabilityRegistry
  };
}
