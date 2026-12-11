import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openGlobalGuild} from '../apps/local-service/services/global-guild.mjs';
import {openEntityHistory} from '../apps/local-service/services/entity-history.mjs';
import {prepareCandidate} from '../packages/project-kit/academy/staging.mjs';
test('G01/G02/G03/G05: explicit global identity and private provenance; local alias pins compatible versions without writes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-guild-')),data=join(dir,'data'),roots={projectAlpha:join(dir,'a'),projectBeta:join(dir,'b')};
 for(const [p,root] of Object.entries(roots)){mkdirSync(join(root,'ProjectSettings'),{recursive:true});writeFileSync(join(root,'ProjectSettings/ProjectVersion.txt'),'m_EditorVersion: '+(p==='projectAlpha'?'6000.3.0f1':'6000.2.0f1')+'\n')}
 let st=openStore(join(data,'db'));
 const user=p=>({projectId:p,kind:'local_user',principalId:'local-user'}),a=user('projectAlpha'),b=user('projectBeta'),agent={...b,kind:'project_agent',principalId:'agent:projectBeta'};
 function services(){const history=openEntityHistory(st.db,data,{rootFor:p=>roots[p]});return {history,guild:openGlobalGuild(st.db,{entityHistory:history,rootFor:p=>roots[p]})}}
 try{
  let {history,guild}=services();
  const entityId='private-builder';
  function archive(ctx){
   const {manifest}=prepareCandidate(data,ctx.projectId,roots[ctx.projectId],{candidateId:entityId,role:'builder',targetKind:'skill',title:'Local inventory',description:'Private local source',competencies:['inventory'],paths:['Assets'],acceptance:['Inspect']},[]);
   return history.register(ctx,{entityId,version:1,expectedLatestVersion:0,expectedHash:manifest.packageHash,parents:[],reason:'Archive'});
  }
  const localA=archive(a),localB=archive(b),source={entityId,version:1,snapshotHash:localA.snapshotHash};
  const req={globalId:'inventory-principles',expectedVersion:0,source,scope:{kind:'unity',version:'6000.3.0f1'},title:'Inventory design',summary:'Keep ownership explicit and review item transitions.',competencies:['inventory'],license:'CC0-1.0',reviewedGeneralization:true};
  assert.throws(()=>guild.stage(agent,req),{code:'POLICY_DENIED'});
  for(const summary of ['projectAlpha hidden','private-builder hidden','Assets/secret','token: secret','ｔｏｋｅｎ： secret','Assets／secret','to\u200bken: secret'])assert.throws(()=>guild.stage(a,{...req,summary}),{code:'PRIVACY_REVIEW_REQUIRED'});
  assert.throws(()=>guild.stage(a,{...req,globalId:'private-builder'}),{code:'PRIVACY_REVIEW_REQUIRED'});
  assert.throws(()=>guild.stage(a,{...req,license:'unknown'}),{code:'PRIVACY_REVIEW_REQUIRED'});
  const global=guild.stage(a,req);assert.equal(global.contextEligible,false);assert.equal(guild.stage(a,req).globalHash,global.globalHash);
  assert(!JSON.stringify(guild.list(b)).includes('projectAlpha'));assert(!JSON.stringify(guild.list(b)).includes(localA.snapshotHash));assert.throws(()=>guild.readOrigin(b,global.globalId,1),{code:'NOT_FOUND'});
  assert.throws(()=>guild.list(agent),{code:'POLICY_DENIED'});
  const adapt={aliasId:'inventory-local',expectedRevision:0,globalId:global.globalId,globalVersion:1,expectedGlobalHash:global.globalHash,localEntityId:entityId,localVersion:1,expectedLocalHash:localB.snapshotHash,reason:'Review local override'};
  assert.throws(()=>guild.adapt(b,adapt),{code:'INCOMPATIBLE'});
  writeFileSync(join(roots.projectBeta,'ProjectSettings/ProjectVersion.txt'),'m_EditorVersion: 6000.3.0f1\n');
  const mapped=guild.adapt(b,adapt);assert.equal(mapped.localOverridePreserved,true);assert.equal(mapped.competenceInherited,false);assert.equal(guild.adapt(b,adapt).adaptationHash,mapped.adaptationHash);
  assert.throws(()=>guild.adapt(b,{...adapt,reason:'changed'}),{code:'REVISION_CONFLICT'});
  assert.equal(guild.list(a).adaptations.length,0);
  const next=guild.stage(a,{...req,expectedVersion:1,summary:'Review item transitions and invariants.'});assert.equal(next.version,2);assert.equal(guild.list(b).adaptations[0].globalVersion,1);assert.equal(guild.list(b).adaptations[0].updateAvailable,true);
  assert.equal(history.read(b,entityId,1).snapshotHash,localB.snapshotHash);
  st.close();st=openStore(join(data,'db'));({guild}=services());assert.equal(guild.list(b).adaptations[0].adaptationHash,mapped.adaptationHash);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
