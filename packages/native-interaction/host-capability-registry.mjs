/**
 * Tracks host capabilities while strictly separating announced capabilities from
 * experimentally proven, experimental, or empirically failed ones.
 */
export function createHostCapabilityRegistry({ hostInfo = null } = {}) {
  const state = {
    hostInfo: hostInfo ? { ...hostInfo } : null,
    clientInfo: null,
    clientCapabilities: null,
    uiCapabilities: null,
    hostContext: null,
    surfaces: {
      aux_pane: { announced: false, proven: false, status: 'not_tested', primary: true },
      inline: { announced: false, proven: false, status: 'not_tested', nic01Required: true },
      global: { announced: false, proven: false, status: 'experimental_unproven', experimental: true },
      elicitation: { announced: false, proven: false, status: 'failed_unreliable', disabled: true, reason: 'host_elicitation_unreliable_hub_2_36_0' }
    },
    uiPrimitives: {
      callServerTool: { announced: false, proven: false },
      sendMessage: { announced: false, proven: false, advisoryOnly: true },
      updateModelContext: { announced: false, proven: false },
      openLink: { announced: false, proven: false }
    },
    persistence: {
      iframeStorageReliable: false,
      resourceTeardownSupported: false,
      eagerCorePersistenceRequired: true
    }
  };

  function recordInitialize(clientInfo = null, clientCapabilities = {}) {
    state.clientInfo = clientInfo ? { ...clientInfo } : null;
    state.clientCapabilities = clientCapabilities ? structuredClone(clientCapabilities) : {};

    const extensions = clientCapabilities?.extensions ?? {};
    const uiExt = extensions['io.modelcontextprotocol/ui'];
    const agyUi = extensions['com.google.antigravity/ui'];
    const hasUiExtension = Boolean(uiExt || agyUi);

    if (hasUiExtension) {
      state.surfaces.aux_pane.announced = true;
      state.surfaces.aux_pane.status = 'supported';
      state.surfaces.inline.announced = true;
      state.surfaces.inline.status = 'supported';
      state.surfaces.global.announced = true;
      state.surfaces.global.status = 'experimental_unproven';
    }

    if (clientCapabilities && 'elicitation' in clientCapabilities && clientCapabilities.elicitation) {
      state.surfaces.elicitation.announced = true;
      // Never mark elicitation as supported/primary even if announced in initialize.
      state.surfaces.elicitation.status = 'failed_unreliable';
      state.surfaces.elicitation.disabled = true;
    }
    return snapshot();
  }

  function recordUiCapabilities(uiCapabilities = {}, hostContext = {}) {
    state.uiCapabilities = uiCapabilities ? structuredClone(uiCapabilities) : {};
    state.hostContext = hostContext ? structuredClone(hostContext) : {};

    if (uiCapabilities?.serverTools) state.uiPrimitives.callServerTool.announced = true;
    if (uiCapabilities?.message) state.uiPrimitives.sendMessage.announced = true;
    if (uiCapabilities?.updateModelContext) state.uiPrimitives.updateModelContext.announced = true;
    if (uiCapabilities?.openLinks) state.uiPrimitives.openLink.announced = true;

    if (hostContext?.displayMode === 'inline') {
      state.surfaces.inline.announced = true;
      state.surfaces.inline.status = 'supported';
    }
    return snapshot();
  }

  function markProven(key) {
    if (key === 'aux_pane' || key === 'inline') {
      state.surfaces[key].proven = true;
      state.surfaces[key].status = 'proven';
    } else if (Object.hasOwn(state.uiPrimitives, key)) {
      state.uiPrimitives[key].proven = true;
    }
  }

  function snapshot() {
    return structuredClone(state);
  }

  return {
    recordInitialize,
    recordUiCapabilities,
    markProven,
    snapshot,
    isSurfaceAvailable(surface) {
      if (surface === 'elicitation') return false;
      if (surface === 'global') return false;
      const entry = state.surfaces[surface];
      return Boolean(entry && (entry.announced || entry.proven));
    }
  };
}
