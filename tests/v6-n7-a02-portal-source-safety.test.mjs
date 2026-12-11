import test from 'node:test';
import assert from 'node:assert/strict';
import {assertSafePortalCode} from '../scripts/check-portal-source.mjs';
test('N7.A.02: canonical evaluation action does not count as a code sink; actual sinks remain denied',()=>{
 assert.equal(assertSafePortalCode("request('academy.eval.trial',selected)"),true);
 assert.equal(assertSafePortalCode('request("academy.eval.trial",selected)'),true);
 for(const text of ["eval(source)","window['eval'](source)","node.innerHTML = source","new Function(source)","request('academy.eval.trial');eval(source)","request('academy.eval.unknown')"]){
  assert.throws(()=>assertSafePortalCode(text),/Unsafe application HTML or code sink/);
 }
});
