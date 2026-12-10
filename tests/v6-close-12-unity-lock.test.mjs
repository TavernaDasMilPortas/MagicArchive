import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {acquireManagedUnityExecution} from '../packages/portal-unity/execution-lock.mjs';
test('CLOSE-12: shared managed Unity lock serializes projects without killing a human Editor',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-unity-lock-')),root1=join(dir,'a'),root2=join(dir,'b'),lockDir=join(dir,'lock');
 mkdirSync(root1);mkdirSync(root2);
 try{
  const first=acquireManagedUnityExecution({root:root1,lockDir});
  assert.equal(first.acquired,true);
  assert.equal(acquireManagedUnityExecution({root:root2,lockDir}).acquired,false);
  first.release();
  mkdirSync(join(root2,'Temp'));writeFileSync(join(root2,'Temp','UnityLockfile'),'human fixture');
  assert.equal(acquireManagedUnityExecution({root:root2,lockDir}).reason,'editor_lock_detected');
  const next=acquireManagedUnityExecution({root:root1,lockDir});assert.equal(next.acquired,true);next.release();
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50})}
});
