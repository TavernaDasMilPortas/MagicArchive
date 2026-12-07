import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {guildPlanningSummary,existingGuildCandidates,validateGuildPlan,assertGuildPlanFresh,staleReusedOwners} from '../packages/project-kit/foundation/guild-plan.mjs';
import {buildUnifiedKnowledgeModel,deriveOmittedSystems} from '../packages/project-kit/foundation/knowledge-model.mjs';
import {loadCatalog} from '../packages/project-kit/importer.mjs';
test('explicit reuse preserves existing scoped builder and refuses stale or overbroad reuse',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-reuse-v4-'));
 const write=(p,v)=>{mkdirSync(dirname(join(root,p)),{recursive:true});writeFileSync(join(root,p),v);};
 try{
 for(const n of ['combat','inventory'])for(const k of ['A','B'])write('src/'+n+'/'+k+'.ts','export class '+n+k+' {}');
 write('docs/magicarchive/guild-catalog.json',JSON.stringify({agents:[{id:'custom-combat',role:'builder',scope:'project',paths:['src/combat'],systems:['combat'],title:'Existing combat'}]}));
 write('.agents/skills/custom-combat/SKILL.md','---\nname: custom-combat\ndescription: Existing combat skill\n---\nKeep combat invariants');
 const report=discoverProject(root),summary=guildPlanningSummary(report),combat=summary.systems.find(x=>x.rootPath==='src/combat'),inventory=summary.systems.find(x=>x.rootPath==='src/inventory');
 assert(combat&&inventory);
 assert(existingGuildCandidates(root,summary).some(c=>c.id==='custom-combat'));
 const groups=[{id:'custom-combat',reuseExisting:true,name:'Existing combat',systemIds:[combat.id],justification:'Preserve declared owner',evidenceRefs:[combat.observedPaths[0]]},{id:'artifice-inventory',name:'Inventory',systemIds:[inventory.id],justification:'New owner',evidenceRefs:[inventory.observedPaths[0]]}];
 const plan=validateGuildPlan(root,summary,groups);
 assertGuildPlanFresh(root,report,plan);
 const model=buildUnifiedKnowledgeModel(report,loadCatalog(root),{guildPlan:plan});
 assert(!model.specialists.some(s=>s.id==='custom-combat'));assert.equal(deriveOmittedSystems(model).length,0);
 assert.throws(()=>validateGuildPlan(root,summary,[{...groups[0],systemIds:[combat.id,inventory.id],evidenceRefs:[combat.observedPaths[0],inventory.observedPaths[0]]}]),/declared scope/);
 write('.agents/skills/custom-combat/SKILL.md','Changed skill');
 assert.deepEqual(staleReusedOwners(root,model),['custom-combat']);
 assert.throws(()=>assertGuildPlanFresh(root,report,plan),/Guild evidence changed/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
