import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openLearningCuration} from '../apps/local-service/services/learning-curation.mjs';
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

test('E12/B12: schema 27-31 stores participate in project-local regeneration inventory',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-new-learning-'));const st=openStore(join(dir,'db'));
 try{
  const user={projectId:'p',kind:'local_user',principalId:'local-user'};
  openCreatorCodex(st.db).put(user,{preferenceId:'seed',expectedRevision:0,type:'rule',subject:'seed',text:'seed',state:'active'});
  const before=learningInventory(st.db,'p',dir),ids=['forge_reserved_suites','forge_sandbox_trials','controlled_experiment_revisions','forge_mission_uses','academy_promotion_gate_revisions','guild_summary_adoptions','guild_summary_approvals'];
  for(const id of ids)assert.equal(before.database.providers.find(x=>x.id===id)?.state,'preserve_in_place',id);
  st.db.prepare('INSERT INTO forge_reserved_suites VALUES(?,?,?,?,?)').run('p','s',1,JSON.stringify({private:'CANARY_EXPECTED'}),'fixture-hash');
  const after=learningInventory(st.db,'p',dir);
  assert.notEqual(before.digest,after.digest);
  assert.equal(after.database.providers.find(x=>x.id==='forge_reserved_suites').rows,1);
  assert(!JSON.stringify(after).includes('CANARY_EXPECTED'));
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('V5 curation and guidance history participate in project-local continuity',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-v5-curation-inventory-'));const st=openStore(join(dir,'db'));
 try{
  const before=learningInventory(st.db,'p',dir);
  const insert=st.db.prepare('INSERT INTO learning_curation_revisions VALUES(?,?,?,?,?)');
  insert.run('q','other',1,'hash','PRIVATE_OTHER');
  assert.equal(learningInventory(st.db,'p',dir).digest,before.digest);
  insert.run('p','own',1,'hash','PRIVATE_OWN');
  const after=learningInventory(st.db,'p',dir);
  assert.notEqual(after.digest,before.digest);
  assert.equal(after.database.providers.find(x=>x.id==='learning_curation_revisions').rows,1);
  assert(!JSON.stringify(after).includes('PRIVATE_OWN'));
  st.db.prepare('INSERT INTO foundation_guidance_history VALUES(?,?,?,?)').run('p','g','h','PRIVATE_GUIDANCE');
  assert.notEqual(learningInventory(st.db,'p',dir).digest,after.digest);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});


test('N7.A.06 / B12: structured experiences and durable Academy/Arsenal learning bind regeneration previews',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-a06-learning-')),root=join(dir,'project'),data=join(dir,'data');mkdirSync(join(root,'src'),{recursive:true});mkdirSync(data);writeFileSync(join(root,'src','A.ts'),'export class A {}');
 let st=openStore(join(data,'db'));
 const user=p=>({projectId:p,kind:'local_user',principalId:'local-user'});
 try{
  let c=openLearningCuration(st.db,{});
  const ids=['learning_experience_proposals','academy_graduations','arsenal_promotions','arsenal_reuse_reviews','temporary_mage_experiences','foundation_academy_links'];
  const before=learningInventory(st.db,'p',root);
  for(const id of ids)assert.equal(before.database.providers.find(x=>x.id===id)?.state,'preserve_in_place',id);
  const exp={targetKind:'skill',epistemicStatus:'hypothesis',title:'Review candidate',summary:'PRIVATE_OWN_EXPERIENCE',evidenceRefs:[]};
  c.capture(user('q'),{...exp,summary:'PRIVATE_OTHER_EXPERIENCE'});
  assert.equal(learningInventory(st.db,'p',root).digest,before.digest);
  const preview=planFoundationRegeneration(st.db,data,'p',root);
  const captured=c.capture(user('p'),exp);
  const after=learningInventory(st.db,'p',root);
  assert.notEqual(after.digest,before.digest);
  assert.equal(after.database.providers.find(x=>x.id==='learning_experience_proposals').rows,1);
  assert(!JSON.stringify(after).includes('PRIVATE_OWN_EXPERIENCE'));
  assert(!JSON.stringify(after).includes('PRIVATE_OTHER_EXPERIENCE'));
  assert.throws(()=>applyFoundationRegeneration(st.db,data,'p',root,{planId:preview.planId}),/Learning changed since preview/);
  const insert=st.db.prepare('INSERT INTO arsenal_reuse_reviews VALUES(?,?,?,?,?)');
  insert.run('q','tool',1,'PRIVATE_OTHER_REVIEW','hash');
  assert.equal(learningInventory(st.db,'p',root).digest,after.digest);
  insert.run('p','tool',1,'PRIVATE_OWN_REVIEW','hash');
  const latest=learningInventory(st.db,'p',root);
  assert.notEqual(latest.digest,after.digest);
  assert(!JSON.stringify(latest).includes('PRIVATE_OWN_REVIEW'));
  st.close();st=openStore(join(data,'db'));c=openLearningCuration(st.db,{});
  assert.equal(learningInventory(st.db,'p',root).digest,latest.digest);
  assert.equal(c.read(user('p'),captured.proposalId).recordHash,captured.recordHash);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
