import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {buildUnifiedKnowledgeModel} from '../packages/project-kit/foundation/knowledge-model.mjs';
test('V5 domain skill uses its own stack and source locations, and excludes unrelated documentation',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v5-entities-'));
 try{
  for(const [path,text] of Object.entries({
   'ProjectSettings/ProjectVersion.txt':'m_EditorVersion: 2022.3.41f1',
   'Assets/Scripts/Gameplay/Player.cs':'public class Player {}',
   'Assets/Scripts/Gameplay/Enemy.cs':'public class Enemy {}',
   'Backend/Account.cs':'namespace Backend { public class Account {} }',
   'Backend/Reward.cs':'namespace Backend { public class Reward {} }',
   'Backend/README.md':'# Backend account and reward',
   'docs/GDD.md':'# Design notes',
   'Tools/a.py':'def run(): pass'
  })){mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),text);}
  const d=discoverProject(root,{useCache:false,maxFiles:100,maxTotalReadBytes:2097152});
  const backend=d.systems.find(s=>s.rootPath==='Backend');
  assert(backend);
  d.docs=[{path:'docs/GDD.md',title:'Unrelated design',kind:'gdd',mentionedSystems:[]},{path:'Backend/README.md',title:'Backend',kind:'readme',mentionedSystems:[backend.id]}];
  const m=buildUnifiedKnowledgeModel(d,{agents:[]});
  const sp=m.specialists.find(s=>s.role==='builder'&&s.systems.includes(backend.id));
  const skill=m.skills.find(s=>s.id===sp.id);
  assert(sp.competencies.includes('csharp'));assert(!sp.competencies.includes('python'));assert(!sp.mandatoryCheckers.some(c=>c.startsWith('unity-')));
  assert(!skill.preconditions.some(p=>p.includes('.meta')));
  assert(skill.knowledgeToConsult.some(x=>x.path==='Backend/README.md'));
  assert(!skill.knowledgeToConsult.some(x=>x.path==='docs/GDD.md'));
  assert(skill.concreteScenarios.length>=2);
  assert(skill.concreteScenarios.some(x=>x.situation.includes('Account.cs')));
  assert(skill.concreteScenarios.some(x=>x.situation.includes('Reward.cs')));
  assert(!skill.rollbackPlan.includes('Reverter operação registrada no journal'));
 }finally{rmSync(root,{recursive:true,force:true});}
});
