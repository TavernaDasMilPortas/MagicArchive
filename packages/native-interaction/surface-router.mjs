import { fail } from '../domain/commands.mjs';

export const CONTINUOUS_WORKSPACES = new Set([
  'desk',
  'library',
  'academy',
  'council',
  'forge',
  'observatory',
  'settings',
  'diagnostics',
  'recovery'
]);

export const INLINE_DECISION_KINDS = new Set([
  'project_consent',
  'mission_approval',
  'critical_operation',
  'human_homologation',
  'adjustment_request',
  'knowledge_approval',
  'mage_ascension',
  'contract_change',
  'git_sync',
  'conflict_resolution'
]);

/**
 * Routes interactions to the appropriate Antigravity surface under RC6 host contracts:
 * - aux_pane for continuous workspaces
 * - inline (with NIC-01) for point-in-time human decisions
 * - never elicitation; never depends on global
 */
export function createSurfaceRouter({ capabilityRegistry }) {
  function routeSurface({
    kind,
    interactive = true,
    continuous = false,
    preferInline = false,
    requestedSurface = null
  } = {}) {
    if (!kind || typeof kind !== 'string') {
      fail('INVALID_INPUT', 'Interaction kind is required for surface routing');
    }
    if (requestedSurface === 'elicitation') {
      fail('UNSUPPORTED_SURFACE', 'MCP Elicitation is disabled in RC6 due to observed host failure');
    }

    const isContinuous = continuous || CONTINUOUS_WORKSPACES.has(kind);
    const isInlineKind = INLINE_DECISION_KINDS.has(kind);
    const auxAvailable = capabilityRegistry?.isSurfaceAvailable('aux_pane') ?? true;
    const inlineAvailable = capabilityRegistry?.isSurfaceAvailable('inline') ?? true;

    if (requestedSurface === 'global') {
      return {
        surface: auxAvailable ? 'aux_pane' : 'local_authenticated_fallback',
        requestedSurface: 'global',
        experimentalIgnored: true,
        reason: 'global_surface_experimental_fallback_to_aux_pane',
        nic01: null
      };
    }

    if (!interactive) {
      return {
        surface: 'text_summary',
        reason: 'non_interactive_status',
        nic01: null
      };
    }

    if (isContinuous && !preferInline) {
      return {
        surface: auxAvailable ? 'aux_pane' : 'local_authenticated_fallback',
        reason: auxAvailable ? 'continuous_workspace_aux_pane' : 'aux_pane_unavailable',
        nic01: null
      };
    }

    if ((isInlineKind || preferInline) && inlineAvailable) {
      return {
        surface: 'inline',
        reason: 'point_in_time_decision_nic01',
        nic01: {
          mustBeLastToolCall: true,
          persistBeforePresent: true,
          endTurnAfterPresent: true,
          sendMessageAdvisoryOnly: true
        }
      };
    }

    if (auxAvailable) {
      return {
        surface: 'aux_pane',
        reason: 'fallback_to_aux_pane',
        nic01: null
      };
    }

    return {
      surface: 'local_authenticated_fallback',
      reason: 'no_mcp_app_surface_available',
      nic01: null
    };
  }

  return { routeSurface };
}
