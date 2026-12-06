import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openContractCandidates} from '../apps/local-service/services/contract-candidates.mjs';
test('E11: immutable contract v2 candidate and complete positive/negative fixture coverage',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-contract-'));let st=openStore(join(dir,'db'));
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent'};
 const inv={kind:'conditional_requirement',property:'target',bindingMode:'inspector_required',reason:'Target required when enabled',whenProperty:'enabled',whenEquals:'true'};
 const document={schemaVersion:2,contracts:[{id:'player',component:'Game.Player',assetPath:'Assets/Player.prefab',severity:'error',invariants:[inv]}]};
 const input={contractId:'player',expectedVersion:0,document,reason:'Initial candidate'};
 const fixture=(id,expected,enabled,assigned)=>({id,contractId:'player',property:'target',expected,properties:{enabled:{kind:'scalar',value:enabled},target:{kind:'reference',assigned}}});
 try{
  let svc=openContractCandidates(st.db);
  assert.throws(()=>svc.stage(agent,input),{code:'POLICY_DENIED'});
  const a=svc.stage(user,input);assert.equal(a.activationAuthorized,false);assert.equal(svc.stage(user,input).contractHash,a.contractHash);
  assert.throws(()=>svc.stage(user,{...input,reason:'changed'}),{code:'REVISION_CONFLICT'});
  const cases=[fixture('positive','pass',true,true),fixture('negative','fail',true,false),fixture('disabled','not_applicable',false,false)];
  const req={contractId:'player',version:1,expectedHash:a.contractHash,cases};
  const result=svc.evaluate(user,req);assert.equal(result.fixturePass,true);assert.equal(result.unityVerified,false);assert.equal(result.activationAuthorized,false);
  assert.equal(svc.evaluate(user,req).evaluationId,result.evaluationId);
  assert.equal(svc.evaluate(user,{...req,cases:cases.slice(0,2)}).fixturePass,false);
  assert.equal(svc.evaluate(user,{...req,cases:[cases[0],{...cases[1],properties:{}},cases[2]]}).fixturePass,false);
  assert.throws(()=>svc.evaluate(user,{...req,expectedHash:'0'.repeat(64)}),{code:'REVISION_CONFLICT'});
  const b=svc.stage(user,{...input,expectedVersion:1,reason:'Second revision'});assert.equal(b.parentHash,a.contractHash);
  st.close();st=openStore(join(dir,'db'));svc=openContractCandidates(st.db);
  assert.equal(svc.read(user,'player',1).contractHash,a.contractHash);assert.equal(svc.list(user).items.length,2);assert.equal(svc.list({...user,projectId:'q'}).items.length,0);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
