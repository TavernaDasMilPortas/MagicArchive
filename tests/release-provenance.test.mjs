import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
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
  assert.equal(m.sourceCommit,commit);assert.equal(m.trackedClean,true);
  assert.equal(m.versions.core,'0.8.3');assert.equal(m.versions.companion,'0.8.2');assert.equal(m.versions.upm,'0.8.1');
  assert.equal(m.publication.state,'blocked');assert.equal(m.buildMode,'dry_run');
  assert.throws(()=>assertPublishable(m,{tag:'v0.8.3',commit}),/Publication blocked/);
  assert.throws(()=>assertPublishable(m,{tag:'v0.8.2',commit}),/mismatch/);
  assert.throws(()=>assertPublishable({...m,buildMode:'release',publication:{state:'authorized'}},{tag:'v0.8.3',commit}),/Final publication gate/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
