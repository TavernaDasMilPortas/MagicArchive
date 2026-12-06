import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openFoundationGuidance} from '../packages/project-kit/foundation/guidance.mjs';
import {startOrResumeFoundation} from '../packages/project-kit/foundation/ritual.mjs';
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
