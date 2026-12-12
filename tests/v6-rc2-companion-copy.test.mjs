import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {verifyCompanionPackage} from '../scripts/verify-companion-package.mjs';
test('V6-RC2: relocated installed Companion, actual stdio, bound hooks and explicit stale repair', {timeout:90000},()=>{
 const result=verifyCompanionPackage(fileURLToPath(new URL('..',import.meta.url)));
 assert.equal(result.ok,true);
 assert.equal(result.hostDiscovery,'not_tested');
});
