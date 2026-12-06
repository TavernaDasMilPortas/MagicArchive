import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
test('read coverage reconciles distinct files, samples, bytes and unread universe',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v4-coverage-'));
 try{mkdirSync(join(root,'src','core'),{recursive:true});writeFileSync(join(root,'src/core/large.ts'),'export class Large {}\n'+' '.repeat(6000));writeFileSync(join(root,'src/core/small.ts'),'export class Small {}');writeFileSync(join(root,'src/core/empty.ts'),'');
 const d=discoverProject(root,{maxBytesPerFile:128,maxTotalReadBytes:512,maxFiles:3,useCache:false}),c=d.completeness.coverage;
 assert.equal(c.uniqueFilesRead,c.completeFiles+c.partialFiles);assert.equal(c.uniqueFilesRead+c.unreadEligibleFiles,d.completeness.eligibleFiles);
 assert.equal(c.readBytes,d.metrics.contextBytesRead);assert(c.partialFiles>=1);assert(c.completeFiles>=1);assert(c.bySystem.some(s=>s.eligibleFiles===3));
 }finally{rmSync(root,{recursive:true,force:true});}
});
