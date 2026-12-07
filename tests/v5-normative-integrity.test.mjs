
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const docs=name=>readFileSync(new URL('../docs/grand-consecration/'+name,import.meta.url),'utf8');
const rows=(s,re)=>[...s.matchAll(re)].map(x=>x[1]);
const seq=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+String(i+1).padStart(2,'0'));
test('V5 preserves the 17 decisions, 108 normative IDs and 30 original proofs',()=>{
 const d=rows(docs('SPECIFICATION.md'),/^\|\s*(D\d{2})\s*\|/gm),t=rows(docs('TRACEABILITY.md'),/^\|\s*((?:A|M|E|P|B|AC|G|O|UI)\d{2})\s*\|/gm),c=rows(docs('CONSECRATION_CHECKLIST.md'),/^\|\s*(C\d{2})\s*\|/gm);
 assert.deepEqual(d,seq('D',17));assert.deepEqual(t,Object.entries({A:10,M:11,E:12,P:12,B:12,AC:13,G:12,O:12,UI:14}).flatMap(([k,n])=>seq(k,n)));assert.equal(t.length,108);assert.deepEqual(c,seq('C',30));
 assert.deepEqual(rows(docs('CONSECRATION_CHECKLIST.md'),/^\|\s*(BL\d{2})\s*\|/gm),seq('BL',6));
});
