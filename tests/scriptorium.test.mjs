import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../apps/local-service/store.mjs';
import {openScriptorium} from '../packages/scriptorium/index.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
test('G09/G10/AC11 queue and bounded reservations: no unconfigured spend, release, scope, untrusted source',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-script-'));let store=openStore(join(dir,'db'));try{
 const user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={kind:'project_agent',principalId:'agent:p',projectId:'p'},other={...agent,projectId:'q',principalId:'agent:q'};
 const q=openScriptorium(store.db,{now:()=> '2026-01-01T00:00:00.000Z'}),req={researchId:'a',question:'Research Unity APIs',impact:4,units:2,validUntil:'2026-02-01'};
 assert.equal(q.enqueue(agent,req).state,'queued');assert.equal(q.enqueue(agent,req).revision,1);assert.throws(()=>q.enqueue(agent,{...req,units:3}),/reused/);
 const reserve={researchId:'a',expectedRevision:1,action:'reserve'};assert.throws(()=>q.transition(agent,reserve),/Local user/);assert.throws(()=>q.transition(user,reserve),/limit/);
 q.configure(user,{expectedRevision:0,maxReserved:2});assert.equal(q.transition(user,reserve).state,'reserved');assert.equal(q.transition(user,reserve).revision,2);
 q.enqueue(agent,{...req,researchId:'b'});assert.throws(()=>q.transition(user,{...reserve,researchId:'b'}),/limit/);
 assert.throws(()=>q.configure(user,{expectedRevision:1,maxReserved:0}),/exceed/);
 const src={url:'https://example.org/api',title:'API docs',version:'1',license:null,publishedAt:null,accessedAt:'2026-01-01',compatibility:'Unknown',finding:'Reported, not tested'};
 for(const url of ['file:///private','https://127.0.0.1/secret','https://[::1]/secret','https://localhost/secret','https://build.internal/secret','https://example.org:444/secret'])assert.throws(()=>q.transition(user,{researchId:'a',expectedRevision:2,action:'report',sources:[{...src,url}]}),/HTTPS/);
 assert.equal(q.transition(user,{researchId:'a',expectedRevision:2,action:'report',sources:[src]}).state,'reported');assert.equal(q.read(agent,'a').sources[0].trust,'unvalidated_hypothesis');assert.equal(q.list(agent).budget.reserved,0);
 assert.equal(q.transition(user,{...reserve,researchId:'b'}).state,'reserved');q.transition(user,{researchId:'b',expectedRevision:2,action:'cancel'});assert.equal(q.list(agent).budget.reserved,0);
 assert.throws(()=>q.list({...agent,projectId:'q'}),{code:'POLICY_DENIED'});assert.throws(()=>q.enqueue({...agent,projectId:'q'},req),{code:'POLICY_DENIED'});assert.equal(q.list(other).items.length,0);assert.throws(()=>q.read(other,'a'),/not found/);assert.equal(q.list(agent).budget.accountQuota,null);
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
