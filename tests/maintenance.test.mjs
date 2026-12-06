import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {maintenanceState} from '../scripts/maintenance.mjs';
import {getServiceLockPath,inspectOrphanLock,archiveOrphanLock,acquireServiceLock,isProcessAlive} from '../scripts/service-lock.mjs';
test('T-F07: update lock is fail-closed until matching activation epoch',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-maint-'));try{
  const updates=join(dir,'updates');mkdirSync(updates);
  assert.equal(maintenanceState(dir).frozen,false);
  writeFileSync(join(updates,'update.lock'),'{"id":"job"}');
  assert.equal(maintenanceState(dir).frozen,true);
  const status=phase=>writeFileSync(join(updates,'status.json'),JSON.stringify(phase));
  status({id:'job',phase:'restarting'});assert.equal(maintenanceState(dir).frozen,true);
  status({id:'job',phase:'completed'});assert.equal(maintenanceState(dir).frozen,true);
  status({id:'other',phase:'completed',activationEpoch:'other'});assert.equal(maintenanceState(dir).frozen,true);
  status({id:'job',phase:'completed',activationEpoch:'job'});assert.equal(maintenanceState(dir).frozen,false);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('T-F27: recovery previews and archives only an orphan with matching hash, never live or malformed locks',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-lock-recovery-'));try{
  const live=acquireServiceLock(dir,{port:1234});assert.equal(inspectOrphanLock(dir).canArchive,false);
  assert.throws(()=>archiveOrphanLock(dir,{expectedHash:'x',confirm:true}),/not provably dead/);live.release();
  let pid=2147483646;while(isProcessAlive(pid)&&pid>2147483600)pid--;
  assert.equal(isProcessAlive(pid),false);
  const path=getServiceLockPath(dir);const body=JSON.stringify({pid,bootId:'old'});writeFileSync(path,body);
  const proof=inspectOrphanLock(dir);assert.equal(proof.canArchive,true);
  assert.throws(()=>archiveOrphanLock(dir,{expectedHash:'wrong',confirm:true}),/Lock changed/);
  assert.throws(()=>archiveOrphanLock(dir,{expectedHash:proof.hash}),/confirmation/);
  const res=archiveOrphanLock(dir,{expectedHash:proof.hash,confirm:true});
  assert.equal(readFileSync(res.archivePath,'utf8'),body);assert.equal(existsSync(path),false);
  writeFileSync(path,'{truncated');assert.equal(inspectOrphanLock(dir).canArchive,false);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
