import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {startOrResumeFoundation,buildFoundationPreview,readFoundationPreviewArtifact} from '../packages/project-kit/foundation/ritual.mjs';
import {hash} from '../packages/domain/index.mjs';
test('full preview pages reproduce exact planned hash, refuse stale preview and arbitrary paths',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v5-preview-')),data=mkdtempSync(join(tmpdir(),'ma-v5-preview-data-')),db=new DatabaseSync(':memory:');
 try{
  applyMigrations(db);mkdirSync(join(root,'src'));writeFileSync(join(root,'src','a.ts'),'export class A {}');writeFileSync(join(root,'src','b.ts'),'export class B {}');
  const {session}=startOrResumeFoundation(db,data,'p',root),p=buildFoundationPreview(root,session);
  const file=p.files.find(f=>f.nextHash&&f.afterText?.length>100);assert(file);
  const opts={path:file.relativePath,expectedProposalHash:p.proposalHash,expectedPreviewHash:p.previewHash,limit:100};let offset=0,text='';
  for(let i=0;i<1000;i++){const page=readFoundationPreviewArtifact(root,session,{...opts,offset});text+=page.content;if(page.nextOffset===null)break;offset=page.nextOffset;}
  assert.equal(hash(text),file.nextHash);
  assert.throws(()=>readFoundationPreviewArtifact(root,session,{...opts,path:'src/a.ts'}),/NOT_FOUND/);
  assert.throws(()=>readFoundationPreviewArtifact(root,session,{...opts,expectedPreviewHash:'0'.repeat(64)}),/PREVIEW_CHANGED/);
  assert.throws(()=>readFoundationPreviewArtifact(root,session,{...opts,path:'../secret'}));
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
