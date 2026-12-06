import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {buildUnifiedKnowledgeModel,applyModelRevision,projectProposalFromModel} from '../packages/project-kit/foundation/knowledge-model.mjs';
test('scope changes archive prior instructions and rebuild dossier references without extending permissions',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v4-scope-'));
 try{
 for(const name of ['combat','inventory']){mkdirSync(join(root,'src',name),{recursive:true});writeFileSync(join(root,'src',name,'First.ts'),'export class '+name+'First {}');writeFileSync(join(root,'src',name,'Second.ts'),'export class '+name+'Second {}');}
 const model=buildUnifiedKnowledgeModel(discoverProject(root),{agents:[]});
 const id='artifice-combat';
 const revised=applyModelRevision(model,{skillRefinements:[{id,procedure:['Old combat procedure with specific instructions']}]});
 const moved=applyModelRevision(revised,{specialistOverrides:[{id,action:'update',systems:['inventory'],paths:['src/inventory'],justification:'Fixture moves responsibility to inventory',evidence:['src/inventory/First.ts']}]});
 const skill=moved.skills.find(s=>s.id===id);
 assert.deepEqual(skill.allowedScope.systems,['inventory']);assert.deepEqual(skill.allowedScope.paths,['src/inventory']);
 assert(skill.knowledgeToConsult.some(d=>d.path.endsWith('/inventory.md')));
 assert(!skill.knowledgeToConsult.some(d=>d.path.endsWith('/combat.md')));
 assert(!skill.procedure.includes('Old combat procedure with specific instructions'));
 assert(moved.skillScopeHistory.some(h=>h.id===id&&h.priorSkill.procedure.includes('Old combat procedure with specific instructions')));
 assert(projectProposalFromModel(moved).omittedSystems.some(s=>s.id==='combat'));
 }finally{rmSync(root,{recursive:true,force:true});}
});
