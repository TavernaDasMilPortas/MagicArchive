import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {validateGuildPlan} from '../packages/project-kit/foundation/guild-plan.mjs';
test('V5 excludes managed plugin implementation but retains skills and supports named nested scopes',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v5-scope-'));
 try{
  for(const [path,body] of Object.entries({'Assets/GameX/Scripts/Combat/A.cs':'public class A {}','Assets/GameX/Scripts/Combat/B.cs':'public class B {}','Assets/GameX/Scripts/UI/C.cs':'public class C {}','Assets/GameX/Scripts/UI/D.cs':'public class D {}','.agents/plugins/magicarchive/scripts/observe.mjs':'export function observe(){}','.agents/plugins/magicarchive/skills/magicarchive-bootstrap/SKILL.md':'---\nname: magicarchive-bootstrap\n---\n# Bootstrap'})){mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),body);}
  const rootScopes=['Combat','UI'].map(name=>({path:'Assets/GameX/Scripts/'+name,classification:'authored_candidate',systemName:name,reason:'Distinct observed source responsibilities',evidenceRefs:['Assets/GameX/Scripts/'+name+'/'+(name==='Combat'?'A':'C')+'.cs']}));
  const report=discoverProject(root,{rootScopes,maxFiles:100,maxTotalReadBytes:2097152,useCache:false});
  assert(report.systems.some(s=>s.rootPath.endsWith('/Combat')));assert(report.systems.some(s=>s.rootPath.endsWith('/UI')));
  assert(!report.systems.some(s=>s.files.some(p=>p.includes('magicarchive/scripts/'))));
  assert(report.completeness.exclusions.byReason.magicarchive_managed_infrastructure>0);
  assert.throws(()=>validateGuildPlan(root,{systems:[],discoveryDigest:'fixture'},[{id:'unity-client'}]),/new IDs must match.*artifice-/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
