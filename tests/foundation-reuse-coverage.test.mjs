import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {buildUnifiedKnowledgeModel} from '../packages/project-kit/foundation/knowledge-model.mjs';
test('E05: reuse is explicit, preserves existing identity, and does not suppress adjacent systems by similarity',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-reuse-coverage-'));
 try{
  for(const folder of ['audio','audiofx']){mkdirSync(join(root,'src',folder),{recursive:true});writeFileSync(join(root,'src',folder,'One.ts'),'export class One {}');writeFileSync(join(root,'src',folder,'Two.ts'),'export class Two {}');}
  mkdirSync(join(root,'.agents/skills/artifice-audio'),{recursive:true});writeFileSync(join(root,'.agents/skills/artifice-audio/SKILL.md'),'---\nname: artifice-audio\ndescription: Existing custom skill\n---\n# Custom');
  const discovery=discoverProject(root);const model=buildUnifiedKnowledgeModel(discovery,{agents:[{id:'other-audio',role:'builder',scope:'project',title:'Artífice audiofx',competencies:['audiofx'],paths:['src/audio'],triggers:['audio'],origin:'fixture'}]});
  assert(model.reusedDefinitions.some(d=>d.id==='artifice-audio'&&d.entityKind==='skill_only'));
  assert(model.omittedSystems.some(d=>d.id==='audio'&&d.definitionId==='artifice-audio'&&d.requiresReview));
  assert(model.specialists.some(d=>d.id==='artifice-audiofx'));
  assert(!model.specialists.some(d=>d.id==='artifice-audio'));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('E05: generated non-Unity specialist uses observed symbol paths and reports missing test coverage',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-specific-skill-'));
 try{
  mkdirSync(join(root,'src','billing'),{recursive:true});writeFileSync(join(root,'src/billing/Invoice.ts'),'export class Invoice { total=0; }');writeFileSync(join(root,'src/billing/Ledger.ts'),'export class Ledger {}');
  const model=buildUnifiedKnowledgeModel(discoverProject(root),{agents:[]});
  const sp=model.specialists.find(x=>x.id==='artifice-billing');
  assert(sp);assert(!sp.boundaries.some(x=>x.includes('.meta')));
  const sk=model.skillContracts?.find(x=>x.id===sp.id)??model.skills?.find(x=>x.id===sp.id);
  assert(sk,'generated skill contract');assert(sk.procedure.some(x=>x.includes('src/billing/Invoice.ts')&&x.includes('Invoice')));assert(sk.procedure.some(x=>x.includes('regressão reproduzível')));
 }finally{rmSync(root,{recursive:true,force:true})}
});
