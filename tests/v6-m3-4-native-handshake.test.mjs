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
        clientInfo: { name: 'Antigravity App', version: '2.34.0' },
        capabilities: { extensions: { 'io.modelcontextprotocol/ui': {mimeTypes:['text/html;profile=mcp-app']} } }
      }
    });
    assert.ok(okInit.result);
    assert.equal(okInit.result._meta.magicarchiveDiscovery.discoveryState, 'ready_native_portal');
    assert.equal(okInit.result._meta.magicarchiveDiscovery.portalInteractive, true);
    assert.ok(okInit.result.capabilities.resources);
    assert.equal(okInit.result._meta.magicarchiveDiscovery.humanAuthorityVerified,false);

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

    // 5. An independently supplied host version can fail explicit validation.
    // MCP clientInfo.version is NOT that version. Reproduce RC2 host report.
    const oldHost = await dispatchBridgeJsonRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        clientInfo: { name: 'Antigravity', version: '1.0.0' }
      }
    });
    assert.ok(oldHost.result);
    assert.equal(oldHost.result._meta.magicarchiveDiscovery.discoveryState,'ready_mcp_text_only');
    assert.equal(oldHost.result._meta.magicarchiveDiscovery.hostVersionVerified,false);
    assert.equal(oldHost.result._meta.magicarchiveDiscovery.clientVersion,'1.0.0');
    assert.equal(oldHost.result.capabilities.resources,undefined);
    const actualOldHost=validateNativeHandshake({hostVersion:'1.2.0',mcpAppSupported:false});
    assert.equal(actualOldHost.compatible,false);
    assert.equal(actualOldHost.discoveryState,'incompatible_version');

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

 test('N1: unnegotiated and textual clients never acquire portal resources or human authority',async()=>{
 const prior=process.env.MAGICARCHIVE_DATA;process.env.MAGICARCHIVE_DATA=tmpdir();
 try{
  for(const params of [
   {clientInfo:{name:'Antigravity',version:'1.0.0'}},
   {clientInfo:{name:'Antigravity App',version:'2.34.0'}},
   {clientInfo:{name:'Antigravity CLI',version:'2.34.0'}},
   {clientInfo:{name:'Antigravity App',version:'2.34.0'},capabilities:{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/plain']}}}}
  ]){
   const session={portalNegotiated:false};
   const call=(method,p={})=>dispatchBridgeJsonRpc({jsonrpc:'2.0',id:1,method,params:p},session);
   const init=await call('initialize',params);
   assert.equal(init.result._meta.magicarchiveDiscovery.portalInteractive,false);
   assert.equal(init.result._meta.magicarchiveDiscovery.humanAuthorityVerified,false);
   assert.deepEqual((await call('resources/list')).result.resources,[]);
   assert.ok((await call('resources/read',{uri:'ui://magicarchive/arcane-library.html'})).error);
   assert.ok(!(await call('tools/list')).result.tools.some(t=>t.name.startsWith('portal_')));
   assert.equal((await call('tools/call',{name:'portal_get_summary',arguments:{}})).result.isError,true);
  }
 }finally{if(prior===undefined)delete process.env.MAGICARCHIVE_DATA;else process.env.MAGICARCHIVE_DATA=prior}
 });

test('RC4: actual advertised MIME and Google entrypoints negotiate without client version lock',async()=>{
 const prior=process.env.MAGICARCHIVE_DATA;process.env.MAGICARCHIVE_DATA=tmpdir();
 try{
  for(const version of ['1.0.0','2.33.0','2.36.0','99.0.0',undefined]){
   const session={portalNegotiated:false};
   const call=(method,params={})=>dispatchBridgeJsonRpc({jsonrpc:'2.0',id:1,method,params},session);
   const init=await call('initialize',{protocolVersion:'2025-06-18',clientInfo:{name:'Antigravity',version},capabilities:{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']},'com.google.antigravity/ui':{entrypoints:['global','aux_pane']}}}});
   assert.equal(init.result._meta.magicarchiveDiscovery.portalInteractive,true);
   assert.equal(init.result._meta.magicarchiveDiscovery.humanAuthorityVerified,false);
   assert.equal(init.result._meta.magicarchiveDiscovery.hostVersionVerified,false);
   const tools=(await call('tools/list')).result.tools;
   const library=tools.find(t=>t.name==='open_arcane_library');assert.ok(library);
   assert.deepEqual(library._meta['com.google.antigravity/ui'].entrypoints.map(x=>x.type),['global','aux_pane']);
   const decision=tools.find(t=>t.name==='open_arcane_decision');assert.ok(decision._meta.ui.resourceUri);assert.equal(decision._meta['com.google.antigravity/ui'],undefined);assert.deepEqual(decision.inputSchema.required,['missionId','taskId']);
   assert.ok((await call('resources/list')).result.resources.length);
  }
  const session={portalNegotiated:false};
  await dispatchBridgeJsonRpc({jsonrpc:'2.0',id:1,method:'initialize',params:{capabilities:{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']}}}}},session);
  const list=await dispatchBridgeJsonRpc({jsonrpc:'2.0',id:2,method:'tools/list'},session);
  assert.equal(list.result.tools.find(t=>t.name==='open_arcane_library')._meta['com.google.antigravity/ui'],undefined);
  await dispatchBridgeJsonRpc({jsonrpc:'2.0',id:3,method:'initialize',params:{capabilities:{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']},'com.google.antigravity/ui':{entrypoints:['inline']}}}}},session);
  const inline=(await dispatchBridgeJsonRpc({jsonrpc:'2.0',id:4,method:'tools/list'},session)).result.tools;
  assert.deepEqual(inline.find(t=>t.name==='open_arcane_decision')._meta['com.google.antigravity/ui'].entrypoints.map(x=>x.type),['inline']);
  assert.equal(inline.find(t=>t.name==='open_arcane_library')._meta['com.google.antigravity/ui'],undefined);
 }finally{if(prior===undefined)delete process.env.MAGICARCHIVE_DATA;else process.env.MAGICARCHIVE_DATA=prior}
});
