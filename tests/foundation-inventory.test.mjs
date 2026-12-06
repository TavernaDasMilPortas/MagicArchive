import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,statSync,utimesSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
test('E01/E03/E04/E10: same-size timestamp-restored edit invalidates structural cache; partial reads explicit',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-inventory-'));try{
  const root=join(dir,'project');mkdirSync(join(root,'src','player'),{recursive:true});const p=join(root,'src','player','player.ts');
  writeFileSync(p,'export class Alpha {}');const cacheFile=join(dir,'cache.json');
  const first=discoverProject(root,{cacheFile});assert(first.evidenceIndex.symbols.some(s=>s.name==='Alpha'));
  const second=discoverProject(root,{cacheFile});assert(second.metrics.cacheHits>0);
  const st=statSync(p);writeFileSync(p,'export class Bravo {}');utimesSync(p,st.atime,st.mtime);
  const third=discoverProject(root,{cacheFile});assert(third.evidenceIndex.symbols.some(s=>s.name==='Bravo'));assert(!third.evidenceIndex.symbols.some(s=>s.name==='Alpha'));
  assert.notEqual(first.inventory.files.find(f=>f.path==='src/player/player.ts').sha256,third.inventory.files.find(f=>f.path==='src/player/player.ts').sha256);
  writeFileSync(p,'export class Bravo {}\n'+' '.repeat(1000));const partial=discoverProject(root,{cacheFile,maxBytesPerFile:64});
  assert.equal(partial.completeness.truncated,true);assert.equal(partial.inventory.files.find(f=>f.path==='src/player/player.ts').complete,false);assert.equal(partial.evidenceIndex.investigationState,'partial');
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('E02: history preserves commit/path evidence, not messages or ignored secret paths',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-history-'));try{
  mkdirSync(join(root,'src','player'),{recursive:true});writeFileSync(join(root,'src','player','a.ts'),'export class A {}');writeFileSync(join(root,'secret.txt'),'private');
  const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr)};
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');git('add','.');git('commit','-m','private-commit-message');
  const r=discoverProject(root);assert.equal(r.git.history.status,'observed',JSON.stringify(r.git.history));assert(r.git.history.commits[0].paths.includes('src/player/a.ts'));assert(!JSON.stringify(r.git.history).includes('secret.txt'));assert(!JSON.stringify(r.git.history).includes('private-commit-message'));
 }finally{rmSync(root,{recursive:true,force:true})}
});
