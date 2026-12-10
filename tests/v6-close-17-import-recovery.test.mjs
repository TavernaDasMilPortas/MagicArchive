import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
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
