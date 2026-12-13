/**
 * Resolves safe non-blocking fallbacks when a host surface is unsupported,
 * experimental (global), unreliable (elicitation), or lacks human-origin proof.
 */
export function createFallbackManager({ capabilityRegistry }) {
  function resolveFallback({
    requestedSurface = 'aux_pane',
    riskTier = 'R2',
    requiresLocalHumanProof = false,
    baseUrl = null,
    projectId = null,
    interactionId = null
  } = {}) {
    const auxAvailable = capabilityRegistry?.isSurfaceAvailable('aux_pane') ?? false;
    const isProtected = ['R2', 'R3', 'R4'].includes(riskTier);

    if (requiresLocalHumanProof || (isProtected && !auxAvailable)) {
      return {
        mode: 'local_authenticated_session',
        surface: 'local_authenticated_ui',
        reason: requiresLocalHumanProof ? 'protected_operation_requires_local_human_proof' : 'mcp_app_surface_unavailable',
        launcherScript: 'scripts/open-authenticated-ui.mjs',
        cleanUrl: baseUrl ? `${String(baseUrl).replace(/\/$/, '')}/` : null,
        projectId,
        interactionId,
        tokenInUrl: false
      };
    }

    if (requestedSurface === 'global' || requestedSurface === 'inline' || requestedSurface === 'elicitation') {
      if (auxAvailable) {
        return {
          mode: 'aux_pane_fallback',
          surface: 'aux_pane',
          reason: `fallback_from_${requestedSurface}`,
          projectId,
          interactionId
        };
      }
    }

    return {
      mode: 'local_authenticated_session',
      surface: 'local_authenticated_ui',
      reason: 'host_surface_unavailable',
      launcherScript: 'scripts/open-authenticated-ui.mjs',
      cleanUrl: baseUrl ? `${String(baseUrl).replace(/\/$/, '')}/` : null,
      projectId,
      interactionId,
      tokenInUrl: false
    };
  }

  return { resolveFallback };
}
