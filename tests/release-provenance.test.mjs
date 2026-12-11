import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {verifiedSourceFilter} from '../scripts/release/candidate-source.mjs';
import {tmpdir} from 'node:os';
import {releaseProvenance,assertPublishable} from '../scripts/release/provenance.mjs';
test('T-A01-P/N: separate versions and Git provenance; a candidate or fabricated authorization cannot publish',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-release-provenance-'));
 try{
  for(const [path,version] of [['package.json','0.8.3'],['plugins/antigravity/plugin.json','0.8.2'],['integrations/unity/com.taverna.magicarchive.editor/package.json','0.8.1']]){
   const p=join(dir,path);mkdirSync(join(p,'..'),{recursive:true});writeFileSync(p,JSON.stringify({version}));
  }
  const commit='a'.repeat(40);
  const runner=(_name,args)=>({status:0,stdout:args.includes('rev-parse')?commit+'\n':''});
  const m=releaseProvenance(dir,{dryRun:true,runner});
  assert.equal(m.postPilotRelease,'V6');assert.equal(m.candidateTrack,'V6-RC1');assert.equal(m.sourceCommit,commit);assert.equal(m.trackedClean,true);
  assert.equal(m.versions.core,'0.8.3');assert.equal(m.versions.companion,'0.8.2');assert.equal(m.versions.upm,'0.8.1');
  assert.equal(m.publication.state,'blocked');assert.equal(m.buildMode,'dry_run');
  assert.throws(()=>assertPublishable(m,{tag:'v0.8.3',commit}),/Publication blocked/);
  assert.throws(()=>assertPublishable(m,{tag:'v0.8.2',commit}),/mismatch/);
  assert.throws(()=>assertPublishable({...m,buildMode:'release',publication:{state:'authorized'}},{tag:'v0.8.3',commit}),/Final publication gate/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('N7.A.11: verified candidate source inventory excludes untracked files and rejects dirty or wrong commits',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-candidate-source-'));
 try{
  const entries=['package.json','scripts/verified.mjs','scripts/local-secret.txt','scripts/private/local.txt','apps/dashboard/dist/index.html'];
  for(const path of entries){const p=join(dir,path);mkdirSync(join(p,'..'),{recursive:true});writeFileSync(p,'fixture');}
  const commit='a'.repeat(40),provenance={sourceCommit:commit,trackedClean:true,buildMode:'candidate',versions:{companion:'0.9.1',upm:'0.9.1'}};
  const runner=(_name,args)=>{assert.ok(args.includes('ls-files'));return {status:0,stdout:'package.json\0scripts/verified.mjs\0'}};
  const filter=verifiedSourceFilter(dir,provenance,commit,{runner});
  for(const path of ['package.json','scripts','scripts/verified.mjs','apps/dashboard/dist','apps/dashboard/dist/index.html'])assert.equal(filter(join(dir,path)),true,path);
  for(const path of ['scripts/local-secret.txt','scripts/private','scripts/private/local.txt',join('..','outside')])assert.equal(filter(join(dir,path)),false,path);
  for(const bad of [{...provenance,trackedClean:false},{...provenance,sourceCommit:'b'.repeat(40)},{...provenance,buildMode:'dry_run'}])assert.throws(()=>verifiedSourceFilter(dir,bad,commit,{runner}),/exact clean tested commit/);
  assert.throws(()=>verifiedSourceFilter(dir,{...provenance,versions:{}},commit,{runner}),/Missing Companion/);
  assert.throws(()=>verifiedSourceFilter(dir,provenance,commit,{runner:()=>({status:1})}),/inventory/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
