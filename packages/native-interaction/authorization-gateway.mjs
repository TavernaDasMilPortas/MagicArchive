import { digest, fail } from '../domain/commands.mjs';

const PROTECTED_RISKS = new Set(['R2', 'R3', 'R4']);

/**
 * Separates UI rendering / submission (visibility: ["app"]) from cryptographic/local
 * human authorization for protected operations (R2/R3/R4).
 */
export function createAuthorizationGateway({ now = () => Date.now() } = {}) {
  function assertMutableInteraction({ interaction, projectId, expectedRevision, expectedProposalHash }) {
    if (!interaction) fail('NOT_FOUND', 'Native interaction not found', 404);
    if (interaction.projectId !== projectId) {
      fail('SCOPE_DENIED', 'Cross-project interaction access rejected', 403);
    }
    if (interaction.state === 'expired' || interaction.derivedExpired || now() >= interaction.expiresAt) {
      fail('INTERACTION_EXPIRED', 'Native interaction has expired', 409);
    }
    if (interaction.state === 'cancelled') {
      fail('INTERACTION_CANCELLED', 'Native interaction was cancelled', 409);
    }
    if (['approved', 'rejected', 'consumed'].includes(interaction.state)) {
      fail('DUPLICATE_DECISION_BLOCKED', `Interaction already finalized in state '${interaction.state}'`, 409);
    }
    if (
      expectedRevision !== undefined &&
      Number(expectedRevision) !== interaction.proposalRevision
    ) {
      fail('REVISION_CONFLICT', 'Proposal revision mismatch', 409);
    }
    if (
      expectedProposalHash !== undefined &&
      String(expectedProposalHash) !== interaction.proposalHash
    ) {
      fail('REVISION_CONFLICT', 'Proposal hash mismatch', 409);
    }
  }

  function evaluateUiSubmission({
    interaction,
    actor,
    decision,
    note = '',
    expectedRevision,
    expectedProposalHash,
    source = 'mcp_app_ui'
  }) {
    if (!['approved', 'rejected'].includes(decision)) {
      fail('INVALID_INPUT', "Decision must be 'approved' or 'rejected'");
    }
    assertMutableInteraction({
      interaction,
      projectId: actor?.projectId,
      expectedRevision,
      expectedProposalHash
    });

    const isProtected = PROTECTED_RISKS.has(interaction.riskTier);
    const isLocalUser = actor?.kind === 'local_user';

    if (isProtected && !isLocalUser && source === 'agent_direct') {
      fail('POLICY_DENIED', 'Direct agent authorization of protected interaction is forbidden', 403);
    }

    // Rejection from UI immediately records rejection safely.
    if (decision === 'rejected') {
      const at = new Date(now()).toISOString();
      return {
        nextState: 'rejected',
        authorized: isLocalUser || !isProtected,
        requiresLocalConfirmation: false,
        reason: isLocalUser ? 'local_user_rejected' : 'ui_rejected',
        decision: 'rejected',
        note,
        receipt: {
          decisionHash: digest({ id: interaction.interactionId, decision: 'rejected', rev: interaction.proposalRevision, at }),
          decidedAt: at,
          actorKind: actor?.kind ?? 'unknown'
        }
      };
    }

    // For R2/R3/R4, visibility: ["app"] or project_agent is NEVER sufficient to approve.
    if (isProtected && !isLocalUser) {
      const at = new Date(now()).toISOString();
      return {
        nextState: 'awaiting_local_authorization',
        authorized: false,
        requiresLocalConfirmation: true,
        reason: 'visibility_app_is_not_human_proof',
        decision: null,
        note,
        uiSubmission: {
          requestedDecision: 'approved',
          note,
          submittedAt: at,
          actorKind: actor?.kind ?? 'project_agent'
        },
        receipt: null
      };
    }

    const at = new Date(now()).toISOString();
    return {
      nextState: 'approved',
      authorized: true,
      requiresLocalConfirmation: false,
      reason: isLocalUser ? 'local_user_authorized' : 'low_risk_ui_approved',
      decision: 'approved',
      note,
      receipt: {
        kind: isLocalUser ? 'local_user_interaction_authorization' : 'low_risk_ui_decision',
        decisionHash: digest({
          id: interaction.interactionId,
          proposalHash: interaction.proposalHash,
          proposalRevision: interaction.proposalRevision,
          decision: 'approved',
          at
        }),
        authorizedAt: at,
        actorKind: actor?.kind ?? 'local_user'
      }
    };
  }

  function evaluateLocalAuthorization({
    interaction,
    actor,
    decision,
    note = '',
    expectedRevision,
    expectedProposalHash
  }) {
    if (!['approved', 'rejected'].includes(decision)) {
      fail('INVALID_INPUT', "Decision must be 'approved' or 'rejected'");
    }
    if (!actor || actor.kind !== 'local_user' || actor.principalId !== 'local-user') {
      fail('POLICY_DENIED', 'Protected interaction authorization strictly requires local_user authority', 403);
    }
    assertMutableInteraction({
      interaction,
      projectId: actor.projectId,
      expectedRevision,
      expectedProposalHash
    });

    const at = new Date(now()).toISOString();
    return {
      nextState: decision,
      authorized: decision === 'approved',
      decision,
      note,
      receipt: {
        kind: 'local_user_interaction_authorization',
        decisionHash: digest({
          id: interaction.interactionId,
          proposalHash: interaction.proposalHash,
          proposalRevision: interaction.proposalRevision,
          decision,
          at
        }),
        authorizedAt: at,
        actorKind: 'local_user'
      }
    };
  }

  return { assertMutableInteraction, evaluateUiSubmission, evaluateLocalAuthorization };
}
