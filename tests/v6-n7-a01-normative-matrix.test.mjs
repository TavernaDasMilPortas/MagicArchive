import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../docs/grand-consecration/'+p,import.meta.url),'utf8');
const m=JSON.parse(read('V6_N7_A01_NORMATIVE_MATRIX.json'));
test('N7.A.01: complete normative matrix preserves canonical IDs and exact rows, references exist without implying acceptance',()=>{
 const canonical=read('TRACEABILITY.md'),checklist=read('CONSECRATION_CHECKLIST.md'),ux=read('V6_ANTIGRAVITY_FIRST_UX.md'),plan=read('V6_PLAN.md');
 const ids=(s,re)=>[...s.matchAll(re)].map(x=>x[1]).sort();
 const exact=(k,want)=>{assert.equal(m[k].length,want.length,k);assert.deepEqual(m[k].map(x=>x.id).sort(),want.sort(),k)};
 exact('requirements',ids(canonical,/^\|\s*((?:A|M|E|P|B|AC|G|O|UI)\d\d)\s*\|/gm));
 exact('crossCutting',ids(canonical,/^\|\s*(X\d\d)\s*\|/gm));
 exact('corrections',ids(canonical,/^\|\s*((?:F\d\d\/)*F\d\d)\s*\|/gm).flatMap(x=>x.split('/')));
 exact('blockers',ids(checklist,/^\|\s*(BL\d\d)\s*\|/gm));
 exact('journeys',[...ids(ux,/^\|\s*(J\d\d)\s/gm),'J19']);
 exact('regressions',ids(plan,/^\d+\. \x60(R-V6-\d\d)\x60:/gm));
 for(const row of m.requirements){
  const line=canonical.split('\n').find(l=>l.startsWith('| '+row.id+' |'));
  assert.ok(line.includes(row.requirement)&&line.includes(row.acceptance),row.id+' canonical requirement drift');
  assert.ok(row.technicalOwner.length&&row.proofIds.length,row.id+' lacks owner/proof');
  for(const ref of [...row.historicalSourceReferences,...row.historicalTestReferences,...row.auditSourceReferences??[],...row.auditTestReferences??[]])assert.ok(existsSync(new URL('../'+ref,import.meta.url)),row.id+' '+ref);
  assert.ok(row.historicalSourceReferences.length||row.auditSourceReferences?.length,row.id+' missing source');
  assert.ok(row.historicalTestReferences.length||row.auditTestReferences?.length,row.id+' missing test');
 }
 assert.deepEqual(m.blockers.filter(b=>b.status.startsWith('excluded')).map(b=>b.id),['BL03']);
 assert.equal(m.journeys.length,19);assert.equal(m.decisions.length,17);assert.equal(m.v6Decisions.length,14);assert.equal(m.proofs.length,30);assert.equal(m.close.length,24);
});
