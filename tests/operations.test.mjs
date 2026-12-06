import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../apps/local-service/store.mjs';
import {openOperations} from '../apps/local-service/services/operations.mjs';
import {workspaceInspection} from '../apps/local-service/services/workspace-inspection.mjs';
import {resolveSafeProjectPath,normalizeSafeRelPath} from '../packages/project-kit/safe-path.mjs';
const ctx=p=>({projectId:p,kind:'project_agent',principalId:'agent:'+p});
const cmd=paths=>({kind:'workspace.inspect',input:{paths}});
test('T-A06-P/N: durable outbox, scoped retry, CAS, receipt, replay and callback after commit',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-ops-'));const root=join(dir,'project');mkdirSync(root);writeFileSync(join(root,'A.txt'),'one');writeFileSync(join(root,'B.txt'),'two');
 const path=join(dir,'db');const a=openStore(path);const b=openStore(path);
 try{
  const handlers={'workspace.inspect':workspaceInspection(()=>root)};
  const observed=[];const o=openOperations(a.db,{handlers,onEvent:e=>{assert.equal(b.db.prepare('SELECT state FROM operations WHERE operation_id=?').get(e.operationId).state,e.payload.state);observed.push(e)}});
  const other=openOperations(b.db,{handlers});
  const job=o.submitOperation(ctx('p'),cmd(['A.txt','B.txt']),'key');
  assert.equal(other.submitOperation(ctx('p'),cmd(['B.txt','A.txt']),'key').operationId,job.operationId);
  assert.throws(()=>other.submitOperation(ctx('p'),cmd(['B.txt']),'key'),e=>e.code==='IDEMPOTENCY_CONFLICT');
  assert.throws(()=>other.getOperation(ctx('q'),job.operationId),e=>e.code==='NOT_FOUND');
  assert.throws(()=>other.cancelOperation(ctx('p'),job.operationId,99),e=>e.code==='REVISION_CONFLICT');
  assert.throws(()=>o.submitOperation(ctx('p'),{kind:'shell',input:{}},'bad'),e=>e.code==='POLICY_DENIED');
  const done=await o.workOnce();assert.equal(done.status,'completed');assert.equal(done.result.files.length,2);
  assert.equal(await other.workOnce(),null);assert.equal(o.hasUnsettled(),false);
  assert.equal(a.db.prepare('SELECT COUNT(*) AS n FROM evidence WHERE operation_id=?').get(job.operationId).n,1);
  assert.deepEqual(observed.map(e=>e.eventType),['operation.requested','operation.started','operation.completed']);
  assert.equal(a.list('p').filter(e=>e.schemaVersion===2).length,3);assert.equal(a.replay('p').runs.length,0);
  assert.equal(other.getOperation(ctx('p'),job.operationId).revision,2);
  assert.equal(a.db.prepare('SELECT cursor FROM projection_versions WHERE name=?').get('operations-v2').cursor,observed.at(-1).cursor);
 }finally{a.close();b.close();rmSync(dir,{recursive:true,force:true})}
});
test('T-F05: cancellation and crash fencing never publish stale output or rerun interrupted operation',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-ops-recovery-'));const a=openStore(join(dir,'db'));
 try{
  let release;const handlers={'workspace.inspect':{readOnly:true,validate:x=>x,run:()=>new Promise(r=>release=r)}};
  const o=openOperations(a.db,{handlers});let j=o.submitOperation(ctx('p'),cmd(['a']),'k');
  let pending=o.workOnce();j=o.getOperation(ctx('p'),j.operationId);assert.equal(j.status,'running');
  o.cancelOperation(ctx('p'),j.operationId,j.revision);release({complete:true});assert.equal(await pending,null);
  assert.equal(o.getOperation(ctx('p'),j.operationId).status,'cancelled');
  j=o.submitOperation(ctx('p'),cmd(['b']),'k2');pending=o.workOnce();
  assert.equal(o.recoverInterrupted(),1);release({complete:true});assert.equal(await pending,null);
  assert.equal(o.getOperation(ctx('p'),j.operationId).status,'recovery_required');
  assert.equal(await o.workOnce(),null);assert.equal(o.hasUnsettled(),true);
  const interrupted=o.getOperation(ctx('p'),j.operationId);assert.throws(()=>o.reconcileReadOnly(ctx('p'),j.operationId,interrupted.revision,'discard'),e=>e.code==='POLICY_DENIED');
  const resolved=o.reconcileReadOnly({kind:'local_user',principalId:'local-user',projectId:'p'},j.operationId,interrupted.revision,'Discard interrupted read only result');assert.equal(resolved.status,'cancelled');assert.equal(o.hasUnsettled(),false);
 }finally{a.close();rmSync(dir,{recursive:true,force:true})}
});
test('T-A08-N: relative paths reject devices, encoded traversal, sibling prefixes and junctions',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-path-'));try{
 for(const p of ['../x','C:/x','//server/share','docs/%2e%2e','docs/a:stream','docs/NUL.txt','docs/file.','docs/file ']){
  assert.throws(()=>normalizeSafeRelPath(p));
 }
 assert.throws(()=>resolveSafeProjectPath(dir,'docs-other/a',{allowedPrefixes:['docs']}),/outside allowed/);
 mkdirSync(join(dir,'docs'));assert.equal(resolveSafeProjectPath(dir,'docs/a',{allowedPrefixes:['docs']}).normalizedRel,'docs/a');
 try{symlinkSync(dir,join(dir,'docs','link'),'junction')}catch{return}
 assert.throws(()=>resolveSafeProjectPath(dir,'docs/link/a'),/link/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('T-A08: changed registered root cannot redirect a queued inspection',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-binding-'));const db=openStore(join(dir,'db'));
 try{
  const first=join(dir,'a'),second=join(dir,'b');mkdirSync(first);mkdirSync(second);
  writeFileSync(join(first,'same.txt'),'first');writeFileSync(join(second,'same.txt'),'second');
  let root=first;const o=openOperations(db.db,{handlers:{'workspace.inspect':workspaceInspection(()=>root)}});
  const j=o.submitOperation(ctx('p'),cmd(['same.txt']),'binding');root=second;
  const failed=await o.workOnce();assert.equal(failed.status,'failed');assert.equal(failed.result,undefined);
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM evidence WHERE operation_id=?').get(j.operationId).n,0);
 }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
