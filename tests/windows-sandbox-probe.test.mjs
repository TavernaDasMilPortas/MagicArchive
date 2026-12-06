import test from 'node:test';
import assert from 'node:assert/strict';
import {windowsSandboxProbeConfig,prepareWindowsSandboxProbe} from '../packages/tool-forge/windows-sandbox-probe.mjs';
test('BL01 probe configuration is explicit, read-only, no network or writable output',()=>{
 const x=windowsSandboxProbeConfig('C:\\Temporary & safe\\probe');
 assert(x.includes('Temporary &amp; safe'));
 for(const k of ['vGPU','Networking','AudioInput','VideoInput','PrinterRedirection','ClipboardRedirection'])assert(x.includes('<'+k+'>Disable</'+k+'>'));
 assert(x.includes('<ProtectedClient>Enable</ProtectedClient>'));assert(x.includes('<ReadOnly>true</ReadOnly>'));assert.equal(x.match(/<MappedFolder>/g).length,1);
 assert.throws(()=>windowsSandboxProbeConfig('\\\\server\\share'));
 assert.throws(()=>windowsSandboxProbeConfig('C:\\%TEMP%\\probe'));
 assert.throws(()=>prepareWindowsSandboxProbe({platform:'linux',confirm:true}));
});
