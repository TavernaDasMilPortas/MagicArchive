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
