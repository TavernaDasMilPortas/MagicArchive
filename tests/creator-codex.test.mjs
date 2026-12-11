import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../apps/local-service/store.mjs';
import {buildContextPack} from '../packages/project-kit/context/select.mjs';
import {openCreatorCodex} from '../packages/creator-codex/index.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
test('G06/G07 local explicit codex CAS, context precedence, history, deletion and project isolation',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-codex-'));let store=openStore(join(dir,'db'));
 try{
 const user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={kind:'project_agent',principalId:'agent:p',projectId:'p'},other={...agent,projectId:'q',principalId:'agent:q'};
 const spec={preferenceId:'audio',expectedRevision:0,type:'context_decision',subject:'audio',text:'No FMOD in this project',state:'active'};
 let c=openCreatorCodex(store.db);assert.throws(()=>c.put(agent,spec),/Local user/);
 const a=c.put(user,spec);assert.equal(a.revision,1);assert.deepEqual(c.put(user,spec),a);
 assert.throws(()=>c.put(user,{...spec,text:'Other'}),/changed/);
 assert.throws(()=>c.list({...agent,projectId:'q'}),{code:'POLICY_DENIED'});assert.equal(c.list(other).items.length,0);assert.equal(c.list(agent).items[0].authority,'context_only_not_execution_policy');
 c.put(user,{...spec,preferenceId:'hyp',type:'hypothesis',text:'Try FMOD'});assert.equal(c.list(agent).possibleConflicts.length,0);
 c.put(user,{...spec,preferenceId:'rule',type:'rule',text:'Prefer FMOD'});assert.equal(c.list(agent).possibleConflicts.length,1);
 const pack=buildContextPack({report:{},impact:{affected:[],paths:[],impactHash:'x',indexRevision:'y',baseline:{},coverage:'partial'},creatorContext:c.list(agent).items});assert(pack.selected.some(x=>x.kind==='creator_context'&&x.mandatory&&x.data.preferenceId==='rule'));assert(pack.selected.some(x=>x.data.preferenceId==='hyp'&&!x.mandatory));
 c.put(user,{...spec,expectedRevision:1,state:'disabled'});assert(!c.list(agent).items.some(x=>x.preferenceId==='audio'));
 assert.throws(()=>c.list(agent,{includeDisabled:true}),/Local user/);
 assert.equal(c.history(user,'audio').items.length,2);assert.throws(()=>c.history(agent,'audio'),/Local user/);
 store.close();store=openStore(join(dir,'db'));c=openCreatorCodex(store.db);assert.equal(c.history(user,'audio').head.revision,2);
 assert.throws(()=>c.remove(user,{preferenceId:'audio',expectedRevision:2,confirm:false}),/confirmation/);
 c.remove(user,{preferenceId:'audio',expectedRevision:2,confirm:true});assert.equal(c.history(user,'audio').items.length,0);
 assert.throws(()=>c.put(user,{...spec,expectedRevision:3}),/cannot be reused/);
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
