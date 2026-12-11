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
 // Counts alone do not detect a duplicated, substituted or silently weakened ID.
 const canonicalTables=[
  ['decisions',read('SPECIFICATION.md'),/^\|\s*(D\d\d)\s*\|/gm,['choice','text']],
  ['v6Decisions',plan,/^\|\s*(D-V6-\d\d)\s+\(/gm,['text']],
  ['proofs',checklist,/^\|\s*(C\d\d)\s*\|/gm,['requirements','procedure']],
  ['close',read('V6_CLOSE_ROADMAP.md'),/^\|\s*(CLOSE-\d\d)\s*\|/gm,['origin','work','gate']]
 ];
 for(const [key,source,pattern,fields] of canonicalTables){
  exact(key,ids(source,pattern));
  const rows=new Map(source.split('\n').flatMap(line=>{const match=line.match(new RegExp(pattern.source));return match?[[match[1],line]]:[]}));
  for(const row of m[key])for(const field of fields)assert.ok(typeof row[field]==='string'&&row[field].length&&rows.get(row.id)?.includes(row[field]),row.id+' canonical '+field+' drift');
 }
 // All normative text is covered, not merely the inventory counts.
 const extraTables=[
  ['crossCutting',canonical,row=>'| '+row.id+' |',['reference','requirement','acceptance']],
  ['corrections',canonical,row=>'| '+row.group+' |',['requirements','acceptance']],
  ['blockers',checklist,row=>'| '+row.id+' |',['requirement','procedure','acceptance','originalStatus']],
  ['journeys',ux,row=>'| '+row.id+' ',['title','source','target','acceptance']],
  ['regressions',plan,row=>'\x60'+row.id+'\x60:',['acceptance']]
 ];
 for(const [key,source,prefix,fields] of extraTables){
  for(const row of m[key].filter(x=>x.id!=='J19')){
   const line=source.split('\n').find(l=>l.includes(prefix(row)));
   for(const field of fields)assert.ok(typeof row[field]==='string'&&row[field].length&&line?.includes(row[field]),row.id+' canonical '+field+' drift');
  }
 }
 assert.ok(ux.includes(m.journeys.find(x=>x.id==='J19').acceptance),'J19 acceptance drift');
 assert.match(ux,/Complemento obrigatório J19\b/);
 assert.equal(m.journeys.length,19);
 const decisionIds=new Set(m.decisions.map(x=>x.id)),proofIds=new Set(m.proofs.map(x=>x.id));
 for(const row of m.requirements){
  assert.ok(row.decisions.every(id=>decisionIds.has(id)),row.id+' unknown decision');
  assert.ok(row.proofIds.every(id=>proofIds.has(id)),row.id+' unknown proof');
 }
});
