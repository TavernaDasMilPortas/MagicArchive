import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {createBackup} from '../scripts/backup.mjs';
import {restoreBackup} from '../scripts/restore.mjs';
import {inspectRestoreRecovery,recoverRestore} from '../scripts/restore-recovery.mjs';
test('T-F06/F07: failed restore preserves divergent bytes, explicit recovery restores only matching targets',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-restore-recovery-'));try{
  const data=join(dir,'data');mkdirSync(data);const path=join(data,'events.sqlite');
  let db=openStore(path);db.append({eventId:'old',eventType:'run.started',projectId:'p',source:'agent'});db.close();
  const backup=createBackup({dataDir:data,targetDir:join(dir,'backup')});
  db=openStore(path);db.append({eventId:'new',eventType:'run.finished',projectId:'p',source:'agent'});db.close();
  const human='unexpected external change';
  assert.throws(()=>restoreBackup({backupDir:backup.target,dataDir:data,confirm:true,_afterSwapFile:()=>{writeFileSync(path,human);throw Error('simulated failure')}}),/manual recovery required/);
  assert.equal(readFileSync(path,'utf8'),human);
  const marker=join(data,'restore-recovery.json');assert.equal(existsSync(marker),true);
  const conflict=inspectRestoreRecovery(data);assert.equal(conflict.canRecover,false);
  assert.throws(()=>recoverRestore(data,{expectedHash:conflict.markerHash,confirm:true}),/requires review/);
  assert.equal(readFileSync(path,'utf8'),human);
  // Simulate explicit human reconciliation: archive divergent bytes elsewhere,
  // then restore the known incoming state to permit safe hash-bound rollback.
  copyFileSync(path,join(dir,'human-edit.txt'));copyFileSync(join(backup.target,'events.sqlite'),path);
  const ready=inspectRestoreRecovery(data);assert.equal(ready.canRecover,true);
  assert.throws(()=>recoverRestore(data,{expectedHash:'a'.repeat(64),confirm:true}),/requires review/);
  assert.equal(recoverRestore(data,{expectedHash:ready.markerHash,confirm:true}).recovered,true);
  assert.equal(existsSync(marker),false);assert.equal(readFileSync(join(dir,'human-edit.txt'),'utf8'),human);
  db=openStore(path);assert.equal(db.list('p').length,2);db.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});
