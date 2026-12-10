import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizeWindowsSafePath, validateNativeHandshake } from '../packages/adapter-antigravity/native-handshake.mjs';
import { dispatchBridgeJsonRpc } from '../packages/mcp-server/pilot-app-bridge.mjs';

test('M3.4 / M11: native handshake enforces explicit version/protocol compatibility, suppresses placebo UI when degraded, and handles Windows spaces/Unicode paths', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v6-m3-4-'));
  const unicodeSpaceDir = join(dir, 'Área de Trabalho', 'Projeto Arcano V6');
  mkdirSync(unicodeSpaceDir, { recursive: true });

  const prevData = process.env.MAGICARCHIVE_DATA;
  try {
    // 1. Windows spaces + Unicode path normalization succeeds and preserves characters
    const pathCheck = normalizeWindowsSafePath(unicodeSpaceDir);
    assert.equal(pathCheck.valid, true);
    assert.equal(pathCheck.hasSpaces, true);
    assert.equal(pathCheck.hasUnicode, true);
    assert.equal(pathCheck.exists, true);

    assert.equal(normalizeWindowsSafePath('relative\\path').valid, false);
    assert.equal(normalizeWindowsSafePath('C:\\bad\npath').reason, 'control_char_in_path');

    // 2. Degraded MCP App UI suppresses placebo buttons and returns explicit guidance
    const degraded = validateNativeHandshake({
      protocolVersion: '2025-06-18',
      hostVersion: '1.5.27',
      mcpAppSupported: false,
      workspaceRoot: unicodeSpaceDir
    });
    assert.equal(degraded.compatible, true);
    assert.equal(degraded.discoveryState, 'ready_mcp_text_only');
    assert.equal(degraded.portalInteractive, false);
    assert.equal(degraded.placeboButtonsSuppressed, true);
    assert.equal(degraded.uiSurface, 'degraded_text_fallback');

    // 3. Bridge JSON-RPC initialize negotiates discovery state explicitly
    process.env.MAGICARCHIVE_DATA = unicodeSpaceDir;
    const okInit = await dispatchBridgeJsonRpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        clientInfo: { name: 'Antigravity', version: '1.5.27' },
        capabilities: { extensions: { 'io.modelcontextprotocol/ui': true } }
      }
    });
    assert.ok(okInit.result);
    assert.equal(okInit.result._meta.magicarchiveDiscovery.discoveryState, 'ready_native_portal');
    assert.equal(okInit.result._meta.magicarchiveDiscovery.portalInteractive, true);
    assert.ok(okInit.result.capabilities.resources);

    // 4. Bridge JSON-RPC initialize with MCP App UI disabled omits resources and flags placebo suppression
    const noUiInit = await dispatchBridgeJsonRpc({
      jsonrpc: '2.0',
      id: 2,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        clientInfo: { name: 'Antigravity', version: '1.5.27' },
        capabilities: { extensions: { 'io.modelcontextprotocol/ui': false } }
      }
    });
    assert.equal(noUiInit.result._meta.magicarchiveDiscovery.discoveryState, 'ready_mcp_text_only');
    assert.equal(noUiInit.result._meta.magicarchiveDiscovery.placeboButtonsSuppressed, true);
    assert.equal(noUiInit.result.capabilities.resources, undefined);

    // 5. Incompatible host version fails explicitly
    const oldHost = await dispatchBridgeJsonRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        clientInfo: { name: 'Antigravity', version: '1.2.0' }
      }
    });
    assert.equal(oldHost.error.code, -32602);
    assert.equal(oldHost.error.data.discoveryState, 'incompatible_version');

    // 6. Unsupported protocol version fails explicitly
    const badProto = await dispatchBridgeJsonRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'initialize',
      params: {
        protocolVersion: '1999-01-01',
        clientInfo: { name: 'Antigravity', version: '1.5.27' }
      }
    });
    assert.equal(badProto.error.code, -32602);
    assert.equal(badProto.error.data.discoveryState, 'incompatible_version');
  } finally {
    if (prevData === undefined) delete process.env.MAGICARCHIVE_DATA;
    else process.env.MAGICARCHIVE_DATA = prevData;
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});
