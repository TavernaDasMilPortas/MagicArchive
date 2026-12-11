import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openMetrics} from '../packages/project-kit/metrics/index.mjs';
import {openStore} from '../apps/local-service/store.mjs';
import {openNativeObservatory} from '../apps/local-service/services/native-observatory.mjs';

test('N7.A.08 UI05: opted-in but unobserved optional telemetry remains unavailable',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-a08-observatory-')),st=openStore(join(dir,'db'));
 try{
  const ctx={projectId:'p',kind:'project_agent',principalId:'agent:p'};
  const metrics=openMetrics(st.db);metrics.setOptIn('p',true);
  const report=openNativeObservatory(st.db,{store:st,metrics,observatory:{enabled:()=>true,summary:()=>({observations:0,models:[],identifiedInvocations:0})},nativeExecution:{observatoryRecords:()=>({items:[],truncated:false})}});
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
  metrics.recordContextBytes('q','knowledge_read',200,'r1','foreign');
  assert.equal(report.read(ctx).telemetry.contextBytes.value,null);
  metrics.recordContextBytes('p','knowledge_read',0,'r1','k');
  const observed=report.read(ctx);
  assert.equal(observed.telemetry.contextBytes.status,'observed');
  assert.equal(observed.telemetry.contextBytes.value,0);
  assert.equal(observed.telemetry.contextBytes.samples,1);
  assert.equal(observed.telemetry.repeatedRetrievals.value,0);
  assert.equal(observed.telemetry.internalBytes.value,null);
  metrics.recordContextBytes('p','knowledge_read',12,'r1','k');
  metrics.recordContextBytes('p','foundation_discover',20,'r1');
  const sampled=report.read(ctx);
  assert.equal(sampled.telemetry.contextBytes.value,12);
  assert.equal(sampled.telemetry.internalBytes.value,20);
  assert.equal(sampled.telemetry.repeatedRetrievals.value,1);
  metrics.setOptIn('p',false);
  assert.equal(report.read(ctx).telemetry.contextBytes.status,'unavailable');
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
