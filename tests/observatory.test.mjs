import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {eventFromHook} from '../plugins/antigravity/scripts/observe.mjs';
import {openStore} from '../apps/local-service/store.mjs';
import {openObservatory} from '../apps/local-service/services/observatory.mjs';
import {assertAgentIngress} from '../packages/domain/authority.mjs';
test('M08/M09: explicit opt-in, redact payload, dedupe invocation phases and distinguish unknowns',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-obs-'));const st=openStore(join(dir,'db'));
 try{
  const o=openObservatory(st.db,dir),conf={projectId:'p'};
  const raw={conversationId:'s',hookEventName:'PreInvocation',invocationNum:1,modelName:'model-a',lastUserInput:'secret-prompt',tokens:999};
  const e=eventFromHook(raw,conf);assert(!JSON.stringify(e).includes('secret-prompt'));assert.deepEqual(e.payload,{hook:'PreInvocation',invocationNum:1,modelName:'model-a'});assert(!Object.hasOwn(e,'tokens'));
  assert.equal(o.ingest(e).discarded,true);
  o.setConsent('p',true);assert(existsSync(join(dir,'telemetry-consent','p.json')));
  assert.equal(o.ingest(e).recorded,true);assert.equal(o.ingest(eventFromHook(raw,conf)).duplicate,true);
  assert.throws(()=>o.ingest({...e,payload:{...e.payload,modelName:'other'}}),/collision/);
  o.ingest(eventFromHook({...raw,hookEventName:'PostInvocation'},conf));
  o.ingest(eventFromHook({...raw,invocationNum:2,modelName:undefined},conf));
  o.ingest(eventFromHook({...raw,invocationNum:undefined},conf));
  const sum=o.summary('p');assert.equal(sum.identifiedInvocations,2);assert.equal(sum.unidentifiedObservations,1);assert.equal(sum.observations,4);assert.equal(sum.tokens.value,null);assert.equal(sum.quota.value,null);assert.equal(sum.models.find(m=>m.modelName===null).count,1);assert.equal(st.replay('p').runs.length,0);
  assert.equal(o.summary('q').observations,0);assert.throws(()=>assertAgentIngress({...e,source:'agent'}));
  o.setConsent('p',false);assert.equal(o.ingest(e).discarded,true);assert.equal(o.summary('p').observations,0);assert.equal(o.purge('p').deleted,4);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
