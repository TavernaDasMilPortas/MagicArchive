import { fail } from '../domain/commands.mjs';

const BLOCKING_STATES = new Set(['pending', 'awaiting_local_authorization']);

/**
 * Enforces NIC-01 / human-gate continuation fences:
 * protected operations cannot advance while mandatory human decisions are pending.
 */
export function createContinuationManager({ store, now = () => Date.now() } = {}) {
  function getBlockingInteractions(projectId, missionId = null) {
    const items = store.list(projectId, { missionId, limit: 200 });
    return items.filter(it => {
      if (!it.mandatory) return false;
      if (it.derivedExpired || now() >= it.expiresAt) return false;
      return BLOCKING_STATES.has(it.state);
    });
  }

  function assertCanAdvance(projectId, missionId = null) {
    const blockers = getBlockingInteractions(projectId, missionId);
    if (blockers.length > 0) {
      const err = fail(
        'BLOCKED_PENDING_HUMAN_DECISION',
        `Execution blocked: ${blockers.length} mandatory human decision(s) pending`,
        409
      );
      err.blockingInteractionIds = blockers.map(b => b.interactionId);
      throw err;
    }
    return { canAdvance: true, blockingCount: 0 };
  }

  function getResumptionState(projectId, interactionId) {
    const record = store.get(projectId, interactionId);
    if (!record) fail('NOT_FOUND', 'Native interaction not found', 404);

    if (record.state === 'approved') {
      return {
        interactionId: record.interactionId,
        state: 'approved',
        action: 'ready_to_consume_and_resume',
        canResume: true,
        authorized: Boolean(record.authorization?.decisionHash)
      };
    }
    if (record.state === 'consumed') {
      return {
        interactionId: record.interactionId,
        state: 'consumed',
        action: 'already_consumed',
        canResume: false,
        authorized: true
      };
    }
    if (record.state === 'rejected') {
      return {
        interactionId: record.interactionId,
        state: 'rejected',
        action: 'halt_or_adjust_plan',
        canResume: false,
        authorized: false
      };
    }
    if (record.state === 'expired' || record.derivedExpired || record.state === 'cancelled') {
      return {
        interactionId: record.interactionId,
        state: record.derivedExpired ? 'expired' : record.state,
        action: 're_request_interaction',
        canResume: false,
        authorized: false
      };
    }
    return {
      interactionId: record.interactionId,
      state: record.state,
      action: record.state === 'awaiting_local_authorization' ? 'await_local_human_confirmation' : 'await_human_decision',
      canResume: false,
      authorized: false
    };
  }

  return { getBlockingInteractions, assertCanAdvance, getResumptionState };
}
