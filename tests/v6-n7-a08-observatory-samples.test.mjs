import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../apps/local-service/store.mjs';
import {openNativeObservatory} from '../apps/local-service/services/native-observatory.mjs';

test('N7.A.08 UI05: opted-in but unobserved optional telemetry remains unavailable',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-a08-observatory-')),st=openStore(join(dir,'db'));
 try{
  const ctx={projectId:'p',kind:'project_agent',principalId:'agent:p'};
  const report=openNativeObservatory(st.db,{store:st,metrics:{getOptIn:()=>true},observatory:{enabled:()=>true,summary:()=>({observations:0,models:[],identifiedInvocations:0})},nativeExecution:{observatoryRecords:()=>({items:[],truncated:false})}});
  const r=report.read(ctx);
  assert.equal(r.missions.total.value,0,'observed empty canonical table can be zero');
  assert.equal(r.telemetry.samples,0);
  for(const key of ['contextBytes','internalBytes','repeatedRetrievals']){
   assert.equal(r.telemetry[key].value,null,key);
   assert.equal(r.telemetry[key].status,'unavailable',key);
  }
  assert.equal(r.invocations.status,'unavailable');
  assert.equal(r.invocations.observations,null);
  assert.equal(r.executionAuthorized,false);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
