import { existsSync } from 'node:fs';
import { isAbsolute, normalize, resolve } from 'node:path';

export const SUPPORTED_MCP_PROTOCOLS = Object.freeze([
  '2024-11-05',
  '2025-03-26',
  '2025-06-18',
  '2025-11-25'
]);

export const MIN_VERIFIED_AGY_VERSION = '1.5.20';
export const MIN_ANTIGRAVITY_APP_VERSION = '2.34.0';
export const MCP_APP_MIME = 'text/html;profile=mcp-app';
// Negotiation is a rendering capability, never authentication or human presence.
export function negotiatePortalCapability(params={}) {
  const ext=params.capabilities?.extensions?.['io.modelcontextprotocol/ui'];
  const client=typeof params.clientInfo?.name==='string'?params.clientInfo.name.toLowerCase():'';
  const antigravity=client.includes('antigravity');
  const textual=antigravity&&/\b(?:cli|ide)\b/.test(client);
  const mime=Boolean(ext&&typeof ext==='object'&&Array.isArray(ext.mimeTypes)&&ext.mimeTypes.includes(MCP_APP_MIME));
  const google=params.capabilities?.extensions?.['com.google.antigravity/ui'];
  const entrypoints=Array.isArray(google?.entrypoints)?['global','aux_pane','file','inline'].filter(x=>google.entrypoints.includes(x)):[];
  // The advertised standard MIME capability, not a release number or client
  // name, determines rendering. This is never proof of human authority.
  return {supported:mime,extensionAdvertised:ext!==undefined,mimeSupported:mime,entrypoints,googleExtensionAdvertised:google!==undefined,reason:mime?'negotiated':ext===undefined?'extension_not_advertised':'mime_not_advertised',clientClass:textual?'textual':antigravity?'antigravity_app_claim':'other_client',humanAuthorityVerified:false};
}

function compareSemver(a, b) {
  const pa = String(a || '').split('.').map(n => Number.parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

/**
 * Validates path safety for Windows paths containing spaces and Unicode characters.
 * Rejects control characters or unresolved relative traversal sequences.
 */
export function normalizeWindowsSafePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') {
    return { valid: false, reason: 'missing_path', normalized: null };
  }
  if (/[\r\n\0]/.test(rawPath)) {
    return { valid: false, reason: 'control_char_in_path', normalized: null };
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { valid: false, reason: 'empty_path', normalized: null };
  }
  const normalized = normalize(resolve(trimmed));
  const windowsDriveOrUnc = /^[A-Za-z]:[\\/]/.test(trimmed) || /^\\\\/.test(trimmed);
  if (!isAbsolute(trimmed) && !windowsDriveOrUnc) {
    return { valid: false, reason: 'relative_path_not_allowed', normalized };
  }
  return {
    valid: true,
    normalized,
    hasSpaces: /\s/.test(normalized),
    hasUnicode: /[^\x00-\x7F]/.test(normalized),
    exists: existsSync(normalized)
  };
}

/**
 * Explicit handshake and discovery evaluator between Antigravity host and MagicArchive MCP / Portal UI.
 * Never returns placebo controls when UI surface or version compatibility fails.
 */
export function validateNativeHandshake({
  protocolVersion = '2025-06-18',
  hostVersion = null,
  minHostVersion = MIN_VERIFIED_AGY_VERSION,
  mcpAppSupported = null,
  portalAssetPath = null,
  workspaceRoot = null,
  installRoot = null,
  activationStatus = 'consented_active'
} = {}) {
  const issues = [];

  const protocolNegotiated = SUPPORTED_MCP_PROTOCOLS.includes(protocolVersion)
    ? protocolVersion
    : null;
  if (!protocolNegotiated) {
    issues.push({
      code: 'UNSUPPORTED_MCP_PROTOCOL',
      severity: 'blocking',
      message: `Protocolo MCP '${protocolVersion}' nao suportado; suportados: ${SUPPORTED_MCP_PROTOCOLS.join(', ')}.`,
      actionHint: 'Atualize o cliente MCP/host Antigravity para suportar MCP 2024-11-05 .. 2025-11-25.'
    });
  }

  let versionCompatible = true;
  if (hostVersion && minHostVersion && compareSemver(hostVersion, minHostVersion) < 0) {
    versionCompatible = false;
    issues.push({
      code: 'INCOMPATIBLE_HOST_VERSION',
      severity: 'blocking',
      message: `Versao do host Antigravity (${hostVersion}) abaixo do minimo (${minHostVersion}).`,
      actionHint: `Atualize o Antigravity para >= ${minHostVersion} antes de habilitar o Portal nativo.`
    });
  }

  const workspaceCheck = workspaceRoot ? normalizeWindowsSafePath(workspaceRoot) : null;
  if (workspaceCheck && !workspaceCheck.valid) {
    issues.push({
      code: 'INVALID_WORKSPACE_PATH',
      severity: 'blocking',
      message: `Caminho de workspace invalido (${workspaceCheck.reason}).`,
      actionHint: 'Forneca um caminho absoluto valido (suporta espacos e Unicode no Windows).'
    });
  }

  const installCheck = installRoot ? normalizeWindowsSafePath(installRoot) : null;
  if (installCheck && !installCheck.valid) {
    issues.push({
      code: 'INVALID_INSTALL_PATH',
      severity: 'blocking',
      message: `Caminho de instalacao invalido (${installCheck.reason}).`,
      actionHint: 'Reinstale o plugin em um diretorio absoluto valido.'
    });
  }

  const portalAssetOk = portalAssetPath ? existsSync(portalAssetPath) : true;
  const portalInteractive = Boolean(
    protocolNegotiated &&
    versionCompatible &&
    mcpAppSupported === true &&
    portalAssetOk &&
    activationStatus === 'consented_active'
  );

  if (mcpAppSupported !== true || !portalAssetOk) {
    issues.push({
      code: 'PORTAL_UI_UNAVAILABLE',
      severity: 'degraded',
      message: !portalAssetOk
        ? 'Artefato HTML do Portal MCP App nao encontrado no pacote.'
        : 'Superficie MCP App nao anunciada pelo host; degradando para modo textual MCP sem botoes placebo.',
      actionHint: 'Use ferramentas MCP textuais e a confirmação gráfica local confiável quando necessária.'
    });
  }

  const hasBlocking = issues.some(i => i.severity === 'blocking');
  let discoveryState = 'ready_native_portal';
  if (!protocolNegotiated || !versionCompatible) discoveryState = 'incompatible_version';
  else if (hasBlocking) discoveryState = 'blocked_invalid_path';
  else if (activationStatus !== 'consented_active') discoveryState = 'activation_required';
  else if (!portalInteractive) discoveryState = 'ready_mcp_text_only';

  return {
    compatible: !hasBlocking,
    discoveryState,
    negotiatedProtocolVersion: protocolNegotiated ?? '2025-06-18',
    hostVersion,
    minHostVersion,
    portalInteractive,
    humanAuthorityVerified:false,
    placeboButtonsSuppressed: !portalInteractive,
    uiSurface: portalInteractive ? 'native_mcp_app_portal' : 'degraded_text_fallback',
    paths: {
      workspace: workspaceCheck,
      install: installCheck
    },
    issues
  };
}
