import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {progress,validatePlan,normalize,project} from '../packages/domain/index.mjs';import {openStore} from '../apps/local-service/store.mjs';import {search,check} from '../packages/project-kit/knowledge.mjs';import {enqueue,drain} from '../packages/adapter-antigravity/queue.mjs';
const plan={version:1,tasks:[{id:'a',weight:5,milestones:[{id:'a1',fraction:.6},{id:'a2',fraction:.4}]},{id:'b',weight:3,milestones:[{id:'b1',fraction:1}]},{id:'c',weight:2,milestones:[{id:'c1',fraction:1}]}]};const cp=(taskId,milestoneId,source='checker')=>({eventType:'checkpoint.reported',taskId,source,authority:source==='checker'?'core_receipt_v1':undefined,evidenceRefs:['test'],payload:{planVersion:1,milestoneId,status:'completed'}});
test('50% weighted, duplicate and agent claim do not inflate',()=>{assert.equal(progress(plan,[cp('a','a1'),cp('a','a1'),cp('c','c1'),cp('b','b1','agent')]).percent,50);assert.equal(progress(plan,[cp('a','a1','agent')]).percent,0)});
test('parent excluded and cycles rejected',()=>{const p={version:1,tasks:[{...plan.tasks[0],id:'parent'},{...plan.tasks[1],parentId:'parent'}]};assert.equal(progress(p,[cp('b','b1')]).percent,100);assert.throws(()=>validatePlan({version:1,tasks:[{...plan.tasks[0],parentId:'a'}]}))});
test('SQLite dedupe isolation replay restart',()=>{const dir=mkdtempSync(join(tmpdir(),'ma-'));try{const file=join(dir,'x.sqlite');let s=openStore(file);const e={eventId:'x',eventType:'run.started',projectId:'one',sessionId:'s',runId:'r',source:'agent'};assert.equal(s.append(e).duplicate,false);assert.equal(s.append(e).duplicate,true);assert.throws(()=>s.append({...e,projectId:'two'}));assert.equal(s.replay('two').runs.length,0);const before=s.replay('one');s.close();s=openStore(file);assert.deepEqual(s.replay('one'),before);s.close()}finally{rmSync(dir,{recursive:true,force:true})}});
test('queue persists and drains',()=>{const dir=mkdtempSync(join(tmpdir(),'ma-'));try{enqueue(dir,{a:1});const out=[];assert.equal(drain(dir,e=>out.push(e)).accepted,1);assert.deepEqual(out,[{a:1}])}finally{rmSync(dir,{recursive:true,force:true})}});
test('knowledge search and malformed JSON checker',()=>{const dir=mkdtempSync(join(tmpdir(),'ma-'));try{mkdirSync(join(dir,'.agents'));writeFileSync(join(dir,'.agents','inventory.md'),'# Inventory\nitems');assert.equal(search(dir,'inventory').length,1);writeFileSync(join(dir,'.agents','bad.json'),'{');assert.equal(check(dir,'knowledge-integrity').status,'failed')}finally{rmSync(dir,{recursive:true,force:true})}});

test('later agent report does not erase independent validation; reopening invalidates',()=>{const e=cp('a','a1');assert.equal(progress(plan,[e,cp('a','a1','agent')]).percent,30);assert.equal(progress(plan,[e,{...cp('a','a1','agent'),payload:{planVersion:1,milestoneId:'a1',status:'reopened'}}]).percent,0)});

test('T-F01: agent completion rejected; historical forged or unverified checker events never validate',()=>{
 const e={eventType:'checker.completed',projectId:'p',eventId:'bad',agentDefinitionId:'mage',sessionId:'s',runId:'r',source:'agent',payload:{status:'passed'}};
 assert.throws(()=>normalize(e),/Checker completion/);
 assert.equal(project([e]).entityEvidence[0].independentlyValidated.count,0);
 const legacy={...e,source:'checker',evidenceRefs:['unverified']};
 assert.equal(project([legacy]).entityEvidence[0].legacyUnverifiedCount,1);
 assert.equal(project([legacy]).entityEvidence[0].independentlyValidated.count,0);
 const dir=mkdtempSync(join(tmpdir(),'ma-receipt-'));try{
 const st=openStore(join(dir,'x.sqlite'));try{
 assert.throws(()=>st.append({...legacy,authority:'core_receipt_v1'}),/internal executor/);
 const result=st.appendTrustedReceipt({...legacy,eventId:'real',payload:{status:'passed',executionId:'exec-1'}});
 assert.equal(result.event.authority,'core_receipt_v1');
 assert.equal(st.replay('p').entityEvidence[0].independentlyValidated.count,1);
 }finally{st.close()}}finally{rmSync(dir,{recursive:true,force:true})}
});
test('T-F20: event ID retry compares canonical body rather than accepting arbitrary changes',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-dedupe-'));try{
 const st=openStore(join(dir,'x.sqlite'));try{
 const e={eventType:'run.started',projectId:'p',eventId:'same',source:'agent',payload:{b:2,a:1}};
 st.append(e);assert.equal(st.append({...e,payload:{a:1,b:2}}).duplicate,true);
 assert.throws(()=>st.append({...e,payload:{a:2,b:2}}),/different event body/);
 assert.equal(st.list('p').length,1);
 }finally{st.close()}}finally{rmSync(dir,{recursive:true,force:true})}
});
