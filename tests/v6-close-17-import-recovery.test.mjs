import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {acquireServiceLock} from '../scripts/service-lock.mjs';
import {argumentsFor} from '../scripts/library-transfer-request.mjs';
import {assertFreshLibraryDestination} from '../scripts/library-import-recovery.mjs';
import {writeLibraryImportJournal,inspectLibraryImportRecovery,recoverLibraryImport,IMPORT_RECOVERY_MARKER} from '../scripts/library-import-recovery.mjs';
test('CLOSE-17: interrupted import journal preserves destination and rolls back with explicit confirmed preview',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-import-journal-')),data=join(root,'target'),snapshot=join(root,'.ma-import-rollback-fixture');
 mkdirSync(data);mkdirSync(snapshot);
 try{
  writeFileSync(join(data,'events.sqlite'),'original fixture');writeFileSync(join(snapshot,'events.sqlite'),'original fixture');
  writeLibraryImportJournal(data,snapshot);
  writeFileSync(join(data,'events.sqlite'),'partial incoming bytes');
  writeFileSync(join(data,'token'),'new fixture token');
  const preview=inspectLibraryImportRecovery(data);
  assert.deepEqual(preview.changed,['events.sqlite','token']);
  assert.throws(()=>recoverLibraryImport(data,{expectedPreviewHash:preview.previewHash}),/confirmation/);
  writeFileSync(join(data,'token'),'later change');
  assert.throws(()=>recoverLibraryImport(data,{expectedPreviewHash:preview.previewHash,confirm:true}),/preview changed/);
  const next=inspectLibraryImportRecovery(data);
  const recovered=recoverLibraryImport(data,{expectedPreviewHash:next.previewHash,confirm:true});
  assert.equal(readFileSync(join(data,'events.sqlite'),'utf8'),'original fixture');
  assert.equal(existsSync(join(data,'token')),false);
  assert.equal(readFileSync(join(recovered.interruptedSnapshot,'token'),'utf8'),'later change');
  assert.equal(existsSync(join(data,IMPORT_RECOVERY_MARKER)),false);
  assert.equal(readFileSync(join(snapshot,'events.sqlite'),'utf8'),'original fixture');
 }finally{rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:50})}
});


test('N6.12: live locks deny recovery; provably dead real/demo locks are archived only by an exact local confirmation',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-recovery-locks-')),data=join(root,'data'),snapshot=join(root,'.ma-import-rollback-fixture');
 mkdirSync(data);mkdirSync(snapshot);
 try{
  writeLibraryImportJournal(data,snapshot);writeFileSync(join(data,'token'),'interrupted local fixture');
  const live=acquireServiceLock(data,{port:null});
  try{const denied=inspectLibraryImportRecovery(data);assert.equal(denied.canRecover,false);assert.throws(()=>recoverLibraryImport(data,{confirm:true,expectedPreviewHash:denied.previewHash}),/active|unverified/i);}
  finally{live.release();}
  const child=spawnSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8'});
  assert.equal(child.status,0);const pid=Number(child.stdout);assert.ok(pid>0);
  for(const name of ['service.lock','demo-service.lock'])writeFileSync(join(data,name),JSON.stringify({pid,port:null,bootId:'fixture'}));
  const preview=inspectLibraryImportRecovery(data);assert.equal(preview.canRecover,true);
  const result=recoverLibraryImport(data,{confirm:true,expectedPreviewHash:preview.previewHash});
  assert.equal(result.archivedLocks.length,2);assert.equal(existsSync(result.receiptPath),true);
  assert.equal(readFileSync(join(result.interruptedSnapshot,'token'),'utf8'),'interrupted local fixture');
  assert.doesNotThrow(()=>assertFreshLibraryDestination(data));
  writeFileSync(join(data,'unexpected.txt'),'occupied');assert.throws(()=>assertFreshLibraryDestination(data),/empty/);
 }finally{rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:50});}
});

test('N6.11–12: native request protocol accepts only allowlisted paths and exact confirmed mutations',()=>{
 const data=join(tmpdir(),'data'),bundle=join(tmpdir(),'bundle'),reviewDir=join(tmpdir(),'review');
 assert.throws(()=>argumentsFor({action:'execute',data}),/obrigat/);
 assert.throws(()=>argumentsFor({action:'import',data,bundle,confirm:true}),/Prévia/);
 assert.throws(()=>argumentsFor({action:'recover',data,previewHash:'a'.repeat(64)}),/Confirmação/);
 const base={action:'reconcile-stage',data,bundle,reviewDir,confirm:true,previewHash:'a'.repeat(64),selection:['projects/project-1122334455667788/README.md']};
 assert.equal(argumentsFor(base).selection.length,1);
 assert.throws(()=>argumentsFor({...base,selection:[base.selection[0],base.selection[0]]}),/Seleção/);
 assert.throws(()=>argumentsFor({...base,reviewDir:'relative'}),/Seleção/);
});
