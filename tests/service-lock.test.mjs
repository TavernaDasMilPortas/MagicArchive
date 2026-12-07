import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {acquireServiceLock,readLiveServiceLock,assertServiceStopped,getServiceLockPath} from '../scripts/service-lock.mjs';

test('T-F27: exclusive acquisition and fencing prevent stale release',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-service-lock-'));
 try{
  const first=acquireServiceLock(dir,{port:12345});
  assert.throws(()=>acquireServiceLock(dir,{port:12346}),/already exists/);
  assert.equal(readLiveServiceLock(dir).bootId,first.owner.bootId);
  if(first.owner.processFingerprint)assert.equal(readLiveServiceLock(dir).status,'live');
  assert.throws(()=>assertServiceStopped(dir),/service is running/);
  first.release();
  const second=acquireServiceLock(dir,{port:12346});
  first.release();assert.equal(readLiveServiceLock(dir).bootId,second.owner.bootId);
  second.release();assert.equal(readLiveServiceLock(dir),null);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('T-F27: damaged and ambiguous locks block writes; no auto-removal',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-service-recover-'));try{
 const path=getServiceLockPath(dir);writeFileSync(path,'{broken');
 assert.equal(readLiveServiceLock(dir).status,'recovery_required');
 assert.throws(()=>assertServiceStopped(dir),/requires recovery/);
 assert.throws(()=>acquireServiceLock(dir),/already exists/);
 assert.equal(readFileSync(path,'utf8'),'{broken');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
