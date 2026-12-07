import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('V5 audit covers every normative ID exactly once and references real test files',()=>{
 const rows=s=>s.split('\n').filter(l=>/^\| (A|M|E|P|B|AC|G|O|UI)\d\d \|/.test(l));
 const trace=rows(read('docs/grand-consecration/TRACEABILITY.md')),audit=rows(read('docs/grand-consecration/V5_REQUIREMENT_AUDIT.md'));
 const ids=r=>r.map(l=>l.split('|')[1].trim());
 assert.equal(trace.length,108);assert.equal(audit.length,108);assert.equal(new Set(ids(audit)).size,108);assert.deepEqual(ids(audit),ids(trace));
 for(let i=0;i<audit.length;i++){
  const a=audit[i].split('|'),t=trace[i].split('|');assert.equal(a[2].trim(),t[2].trim());assert.equal(a[3].trim(),t[4].trim());assert.equal(a[5].trim(),t[6].trim());assert(a[6].trim().length>20);
  const refs=[...a[4].matchAll(/\x60(tests\/[^\x60]+)\x60/g)].map(m=>m[1]);assert(refs.length>0);for(const p of refs)assert(existsSync(new URL('../'+p,import.meta.url)),p);
 }
});
