import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openCreatorCodex} from '../packages/creator-codex/index.mjs';
import {learningInventory} from '../packages/project-kit/foundation/learning-continuity.mjs';
import {planFoundationRegeneration,applyFoundationRegeneration} from '../packages/project-kit/foundation/regeneration.mjs';
test('E12/B12: DB learning changes invalidate regeneration previews; other project stays isolated',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-db-learning-')),root=join(dir,'project'),data=join(dir,'data');
 mkdirSync(join(root,'src','core'),{recursive:true});mkdirSync(data);
 writeFileSync(join(root,'src/core/A.ts'),'export class A {}');writeFileSync(join(root,'src/core/B.ts'),'export class B {}');
 let st=openStore(join(data,'db'));
 const user=p=>({projectId:p,kind:'local_user',principalId:'local-user'});
 const pref={preferenceId:'rule',expectedRevision:0,type:'rule',subject:'core',text:'Private design context',state:'active'};
 try{
  let codex=openCreatorCodex(st.db);
  codex.put(user('p'),pref);
  const before=learningInventory(st.db,'p',root);
  assert.equal(before.database.providers.find(p=>p.id==='creator_preference_revisions').rows,1);
  assert(!JSON.stringify(before).includes(pref.text));
  const preview=planFoundationRegeneration(st.db,data,'p',root);
  assert.equal(preview.learningInventory.digest,before.digest);
  codex.put(user('q'),{...pref,text:'Other project private'});
  assert.equal(learningInventory(st.db,'p',root).digest,before.digest);
  codex.put(user('p'),{...pref,expectedRevision:1,text:'New design decision'});
  const after=learningInventory(st.db,'p',root);assert.notEqual(after.digest,before.digest);
  assert.throws(()=>applyFoundationRegeneration(st.db,data,'p',root,{planId:preview.planId}),/Learning changed since preview/);
  st.close();st=openStore(join(data,'db'));codex=openCreatorCodex(st.db);
  assert.equal(learningInventory(st.db,'p',root).digest,after.digest);
  assert.equal(codex.history(user('p'),'rule').items.length,2);
  assert.equal(codex.history(user('q'),'rule').items.length,1);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
