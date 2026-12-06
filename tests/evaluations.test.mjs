import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openEvaluations} from '../apps/local-service/services/evaluations.mjs';
import {digest} from '../packages/domain/commands.mjs';
import {hash} from '../packages/domain/index.mjs';
function stage(data,p,version,text,baseHashes={}){
 const candidateId='mage',role='specialist',targetKind='skill',relativePath='.agents/skills/mage/SKILL.md',sha256=hash(text);
 const packageHash=hash(JSON.stringify({candidateId,version,role,targetKind,baseHashes:Object.keys(baseHashes).sort().map(k=>[k,baseHashes[k]]),files:[{relativePath,sha256}]}));
 const dir=join(data,'staging',p,candidateId,'v'+version);mkdirSync(join(dir,'files','.agents','skills','mage'),{recursive:true});
 writeFileSync(join(dir,'files',relativePath),text);writeFileSync(join(dir,'manifest.json'),JSON.stringify({projectId:p,candidateId,version,role,targetKind,baseHashes,files:[{relativePath,sha256}],packageHash}));return packageHash;
}
test('AC01/AC02/AC04/AC06: immutable suites, real staged bytes, negative/heldout, comparability and no promotion',()=>{
 const data=mkdtempSync(join(tmpdir(),'ma-eval-')),store=openStore(join(data,'db'));try{
  const e=openEvaluations(store.db,data),user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={kind:'project_agent',principalId:'agent:p',projectId:'p'};
  const path='.agents/skills/mage/SKILL.md',suite={suiteId:'s',entityId:'mage',description:'Static checks',cases:[{id:'base',split:'development',critical:true,path,check:'not_contains',expected:'forbidden'},{id:'held',split:'heldout',critical:false,path,check:'contains',expected:'verified'}]};
  assert.throws(()=>e.prepare(agent,{expectedVersion:0,suite}),/local user/);
  const s=e.prepare(user,{expectedVersion:0,suite});assert.equal(s.version,1);assert.equal(e.prepare(user,{expectedVersion:0,suite}).suiteHash,s.suiteHash);
  assert.throws(()=>e.prepare(user,{expectedVersion:0,suite:{...suite,description:'changed'}}),/version changed/);
  const b=stage(data,'p',1,'baseline'),c=stage(data,'p',2,'verified'),bad=stage(data,'p',3,'verified forbidden'),different=stage(data,'p',4,'verified',{'x':'different'});
  const run=(version,expectedHash)=>e.trial(user,{suiteId:'s',suiteVersion:1,candidateId:'mage',candidateVersion:version,expectedHash});
  const a=run(1,b),n=run(2,c),reg=run(3,bad),other=run(4,different);
  assert.equal(run(2,c).trialId,n.trialId);assert.equal(a.cases[1].passed,false);assert.equal(n.cases[1].passed,true);
  const comp=e.compare(user,{baselineTrialId:a.trialId,candidateTrialId:n.trialId});assert.equal(comp.eligibleForHumanReview,true);assert.equal(comp.promotion,'blocked_pending_independent_review');
  assert.equal(e.compare(user,{baselineTrialId:a.trialId,candidateTrialId:reg.trialId}).eligibleForHumanReview,false);
  assert.throws(()=>e.compare(user,{baselineTrialId:a.trialId,candidateTrialId:other.trialId}),/environment differs/);
  assert.throws(()=>e.read({...user,projectId:'q'},n.trialId),/not found/);assert.throws(()=>e.list(agent),/local user/);
  assert.throws(()=>run(2,b),/hash mismatch/);
  writeFileSync(join(data,'staging','p','mage','v2','files',path),'changed');assert.throws(()=>run(2,c),/tampered/);
 }finally{store.close();rmSync(data,{recursive:true,force:true})}
});
