import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openFoundationGuidance} from '../packages/project-kit/foundation/guidance.mjs';
import {listLearningArchives,readLearningArchive} from '../packages/project-kit/foundation/learning-continuity.mjs';
import {startOrResumeFoundation,getFoundationStatus} from '../packages/project-kit/foundation/ritual.mjs';
test('Guidance persists inventory and scope plan, detects stale source and is bound to composition',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-guide-')),data=mkdtempSync(join(tmpdir(),'ma-guide-data-')),dbPath=join(data,'events.sqlite');
 let db=new DatabaseSync(dbPath);
 try{
  applyMigrations(db);mkdirSync(join(root,'src'));writeFileSync(join(root,'src','a.ts'),'export class A {}');writeFileSync(join(root,'src','b.ts'),'export class B {}');
  let g=openFoundationGuidance(db);const first=g.begin('p',root);assert.equal(first.state,'awaiting_scope_plan');assert.equal(first.inventory.metrics.contextBytesRead,0);
  assert.equal(g.begin('p',root).guidanceHash,first.guidanceHash);assert.equal(g.get('q').exists,false);
  const plan={guidanceId:first.guidanceId,expectedGuidanceHash:first.guidanceHash,inventoryHash:first.inventory.inventoryHash,rootScopes:[{path:'src',classification:'authored_candidate',reason:'Fixture sources',evidenceRefs:['src/a.ts'],systemName:'Core'}],focusPaths:['src'],summary:'Scope source module'};
  assert.throws(()=>g.submit('p',root,{...plan,inventoryHash:'bad'}),/Inventory changed/);
  const next=g.submit('p',root,plan);assert.equal(next.state,'planned');assert.throws(()=>g.submit('p',root,plan),/changed guidance/);
  db.close();db=new DatabaseSync(dbPath);g=openFoundationGuidance(db);assert.equal(g.get('p').guidanceHash,next.guidanceHash);
  const ref={guidanceId:next.guidanceId,guidanceHash:next.guidanceHash};
  writeFileSync(join(root,'src','a.ts'),'export class C {}');assert.throws(()=>g.resolvePlan('p',root,ref),/Scope evidence changed/);writeFileSync(join(root,'src','a.ts'),'export class A {}');
  writeFileSync(join(root,'src','c.ts'),'export class C {}');assert.throws(()=>g.resolvePlan('p',root,ref),/Inventory changed/);rmSync(join(root,'src','c.ts'));
  const options=g.resolvePlan('p',root,ref).opts;const {session}=startOrResumeFoundation(db,data,'p',root,options);
  assert.equal(session.guidance.guidanceHash,next.guidanceHash);assert.equal(g.get('p').state,'composed');assert.equal(g.resolvePlan('p',root,ref).resumed,true);
  assert.equal(session.proposal.proposedSpecialists.some(s=>s.title.includes('Core')),true);
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});

test('Migrated reviewed V4 proposal can enter new V5 guidance only through explicit refresh; old proposal is archived and no approval inherited',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-guide-migrated-')),data=mkdtempSync(join(tmpdir(),'ma-guide-migrated-data-')),db=new DatabaseSync(':memory:');
 try{
  applyMigrations(db);mkdirSync(join(root,'src'));writeFileSync(join(root,'src','a.ts'),'export class A {}');writeFileSync(join(root,'src','b.ts'),'export class B {}');
  const prior=startOrResumeFoundation(db,data,'p',root).session;
  const legacy={...prior,requiresV5Recomposition:true,proposal:{...prior.proposal,revisions:[{summary:'V4 reviewed'}]}};
  db.prepare('UPDATE foundation_sessions SET body=? WHERE project_id=?').run(JSON.stringify(legacy),'p');
  const g=openFoundationGuidance(db);
  assert.throws(()=>g.begin('p',root,{}),{code:'V5_RECOMPOSITION_REQUIRED'});
  const first=g.begin('p',root,{requireQualityRubric:true});
  assert.equal(first.migrationRecomposition,true);
  const plan=g.submit('p',root,{guidanceId:first.guidanceId,expectedGuidanceHash:first.guidanceHash,inventoryHash:first.inventory.inventoryHash,rootScopes:[{path:'src',classification:'authored_candidate',reason:'Fixture sources',evidenceRefs:['src/a.ts'],systemName:'Core'}],focusPaths:['src'],summary:'Scope source module'});
  const prepared=g.prepareGuild('p',root,{guidanceId:plan.guidanceId,expectedGuidanceHash:plan.guidanceHash});
  const ready=g.submitGuild('p',root,{guidanceId:prepared.guidanceId,expectedGuidanceHash:prepared.guidanceHash,discoveryDigest:prepared.guildPlanning.discoveryDigest,groups:prepared.guildPlanning.systems.map((s,i)=>({id:'artifice-test-'+i,name:'Owner '+s.name,systemIds:[s.id],justification:'Owner of '+s.rootPath,evidenceRefs:[s.observedPaths[0]]}))});
  const options=g.resolvePlan('p',root,{guidanceId:ready.guidanceId,guidanceHash:ready.guidanceHash}).opts;
  const fresh=startOrResumeFoundation(db,data,'p',root,options).session;
  assert.equal(fresh.proposal.qualityProfile,'v5_operational_entities_v1');
  assert.equal(fresh.proposal.proposalVersion,prior.proposal.proposalVersion+1);
  assert.equal(fresh.approval,null);assert.equal(fresh.requiresV5Recomposition,undefined);
  assert(fresh.previousProposalArchiveId);
  const archived=listLearningArchives(db,'p');assert(archived.some(a=>a.archiveId===fresh.previousProposalArchiveId));
  let content='',offset=0;do{const page=readLearningArchive(db,'p',fresh.previousProposalArchiveId,'@previous-proposal',offset);content+=page.content;offset=page.nextOffset;}while(offset!==null);
  assert.equal(JSON.parse(content).proposalHash,prior.proposal.proposalHash);assert.equal(JSON.parse(content).revisions[0].summary,'V4 reviewed');
  assert.equal(getFoundationStatus(db,'p').session.proposal.proposalHash,fresh.proposal.proposalHash);
  assert.equal(g.get('p').state,'composed');
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
