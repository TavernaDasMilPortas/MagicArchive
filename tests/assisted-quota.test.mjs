import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openAssistedQuota,recommendTask} from '../apps/local-service/services/assisted-quota.mjs';
test('AC10/AC12: assisted account group reports expire, require local authority and never select models',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-quota-'));let st=openStore(join(dir,'db'));let clock='2026-01-01T12:00:00Z';
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent'};
 const input={groupId:'premium-group',expectedRevision:0,source:'assisted_ui_observation',hostVersion:'observed-1',observedAt:'2026-01-01T11:00:00Z',expiresAt:'2026-01-01T13:00:00Z',remainingPercent:44,models:['a','b']};
 try{
  let svc=openAssistedQuota(st.db,{now:()=>clock});
  assert.throws(()=>svc.record(agent,input),{code:'POLICY_DENIED'});
  assert.throws(()=>svc.list(agent),{code:'POLICY_DENIED'});
  assert.throws(()=>svc.record(user,{...input,source:'api'}),{code:'INVALID_INPUT'});
  assert.throws(()=>svc.record(user,{...input,remainingPercent:101}),{code:'INVALID_INPUT'});
  const first=svc.record(user,input);assert.equal(first.status,'reported_current');assert.equal(first.verified,false);
  assert.equal(svc.record(user,input).snapshotHash,first.snapshotHash);
  assert.throws(()=>svc.record(user,{...input,remainingPercent:40}),{code:'REVISION_CONFLICT'});
  assert.equal(svc.list({...user,projectId:'q'}).items.length,0);
  st.close();st=openStore(join(dir,'db'));svc=openAssistedQuota(st.db,{now:()=>clock});
  clock='2026-01-01T14:00:00Z';assert.equal(svc.list(user).items[0].status,'expired');
  assert.equal(svc.purge(user).deleted,1);assert.equal(svc.list(user).items.length,0);
  const rec=recommendTask({category:'architecture',risk:'R2',complexity:'high',sampleSize:0});
  assert.equal(rec.category,'strategic');assert.equal(rec.model,null);assert.equal(rec.ranking,null);assert.equal(rec.selectionAuthorized,false);
  assert.equal(recommendTask({category:'documentation',risk:'R0',complexity:'low',sampleSize:100}).category,'economic');
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
