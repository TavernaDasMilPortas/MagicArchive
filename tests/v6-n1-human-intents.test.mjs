import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations,LATEST_SCHEMA_VERSION,listAppliedMigrations} from '../apps/local-service/migrations.mjs';
import {openPolicyApprovals} from '../apps/local-service/services/policy.mjs';
import {openHumanIntents} from '../apps/local-service/services/human-intents.mjs';
const projectId='project-2222333344445555';
const agent={projectId,kind:'project_agent',principalId:'agent:'+projectId};
const user={projectId,kind:'local_user',principalId:'local-user'};
const input={operationKind:'task.authorize',missionId:'mission-1',taskId:'t1',reason:'Review current scope',idempotencyKey:'request-1'};
function fixture(){
 const db=new DatabaseSync(':memory:');
 applyMigrations(db);
 const policyApprovals=openPolicyApprovals(db);
 const resume={mission:{missionId:input.missionId,state:'executing',revision:1,planVersion:1,plan:{hash:'a'.repeat(64),tasks:[{id:'t1'}]}},baselineChanged:false,liveBaseline:{hash:'b'.repeat(64)}};
 let clock=1000;
 const intents=openHumanIntents(db,{missions:{resume:()=>resume},policyApprovals,now:()=>clock});
 return {db,policyApprovals,resume,intents,advance:ms=>{clock+=ms}};
}
const decision=(i,d='approve')=>({intentId:i.intentId,expectedRevision:i.revision,previewHash:i.previewHash,decisionNonce:i.decisionNonce,decision:d});
test('N1: intent is not authorization; only local creator commits a task-bound grant and immutable receipt',()=>{
 const f=fixture();
 try{
 const requested=f.intents.request(agent,input);
 assert.equal(requested.decisionNonce,undefined);
 assert.throws(()=>f.intents.readForDecision(agent,requested.intentId),{code:'POLICY_DENIED'});
 const i=f.intents.readForDecision(user,requested.intentId);
 assert.throws(()=>f.intents.decide(user,{...decision(i),decisionNonce:'0'.repeat(64)}),{code:'POLICY_DENIED'});
 assert.equal(i.state,'pending');assert.equal(i.receipt,null);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM policy_approvals').get().n,0);
 assert.equal(f.intents.request(agent,input).intentId,i.intentId);
 assert.throws(()=>f.intents.request(agent,{...input,reason:'changed'}),{code:'REVISION_CONFLICT'});
 assert.throws(()=>f.intents.decide(agent,decision(i)),{code:'POLICY_DENIED'});
 assert.throws(()=>f.intents.decide({...agent,kind:'local_user'},decision(i)),{code:'POLICY_DENIED'});
 const p='project-aaaaaaaaaaaaaaaa';
 assert.throws(()=>f.intents.read({projectId:p,kind:'project_agent',principalId:'agent:'+p},i.intentId),{code:'NOT_FOUND'});
 assert.throws(()=>f.intents.decide(user,{...decision(i),previewHash:'e'.repeat(64)}),{code:'REVISION_CONFLICT'});
 const a=f.intents.decide(user,decision(i));
 assert.equal(a.state,'approved');assert.equal(a.humanAuthorityVerified,false);
 assert.equal(a.receipt.policyReceipt.targetHash,i.preview.targetHash);
 assert.equal(f.policyApprovals.read(user,a.receipt.approvalId).targetHash,i.preview.targetHash);
 assert.deepEqual(f.intents.decide(user,decision(i)).receipt,a.receipt);
 assert.throws(()=>f.intents.decide(user,decision(i,'decline')),{code:'REVISION_CONFLICT'});
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM policy_approvals').get().n,1);
 assert.equal(f.intents.current(agent,input.missionId,input.taskId).currentGrant,true);
 f.policyApprovals.revoke(user,{approvalId:a.receipt.approvalId,expectedRevision:1,reason:'Creator revoked'});
 assert.equal(f.intents.current(agent,input.missionId,input.taskId).currentGrant,false);
 assert.equal(f.intents.current(agent,input.missionId,input.taskId).receipt.approvalId,a.receipt.approvalId);
 f.resume.mission.plan.hash='c'.repeat(64);
 assert.equal(f.intents.current(agent,input.missionId,input.taskId),null);
 }finally{f.db.close()}
});
test('N1: stale mission, expired intent, decline and atomic rollback cannot grant authority',()=>{
 const f=fixture();
 try{
 const i=f.intents.readForDecision(user,f.intents.request(agent,input).intentId);
 f.resume.mission.revision++;
 assert.throws(()=>f.intents.decide(user,decision(i)),{code:'REVISION_CONFLICT'});
 assert.equal(f.intents.decide(user,decision(i,'decline')).state,'declined');
 const e=f.intents.readForDecision(user,f.intents.request(agent,{...input,idempotencyKey:'expire'}).intentId);
 f.advance(600001);
 assert.equal(f.intents.read(agent,e.intentId).state,'expired');
 assert.throws(()=>f.intents.decide(user,decision(e)),{code:'REVISION_CONFLICT'});
 const a=f.intents.readForDecision(user,f.intents.request(agent,{...input,idempotencyKey:'atomic'}).intentId);
 f.db.exec("CREATE TRIGGER abort_intent BEFORE UPDATE ON human_intents BEGIN SELECT RAISE(ABORT,'forced transaction failure'); END");
 assert.throws(()=>f.intents.decide(user,decision(a)),/forced transaction failure/);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM policy_approvals').get().n,0);
 assert.equal(f.intents.read(agent,a.intentId).state,'pending');
 f.db.exec('DROP TRIGGER abort_intent');
 assert.equal(f.intents.decide(user,decision(a)).state,'approved');
 }finally{f.db.close()}
});
test('N1: v41 upgrades through v42 to current schema, preserves prior rows; corruption fails closed',()=>{
 const f=fixture();
 try{
 const approved=f.intents.decide(user,decision(f.intents.readForDecision(user,f.intents.request(agent,{...input,idempotencyKey:'prior-grant'}).intentId)));
 const prior=f.policyApprovals.read(user,approved.receipt.approvalId);
 f.db.exec('DROP TABLE human_intents; DELETE FROM schema_migrations WHERE version>=42; PRAGMA user_version=41');
 assert.equal(applyMigrations(f.db),LATEST_SCHEMA_VERSION);
 assert.ok(listAppliedMigrations(f.db).some(m=>m.version===42));
 assert.deepEqual(f.policyApprovals.read(user,approved.receipt.approvalId),prior);
 // The migrated grant must still prevent another request until revoked.
 assert.throws(()=>f.intents.request(agent,input),/Task already has an active explicit grant/);
 f.policyApprovals.revoke(user,{approvalId:approved.receipt.approvalId,expectedRevision:prior.revision,reason:'Retest after preserved grant'});
 const i=f.intents.request(agent,input);
 assert.equal(f.intents.read(agent,i.intentId).state,'pending');
 f.db.exec("UPDATE human_intents SET body_hash='bad'");
 assert.throws(()=>f.intents.read(agent,i.intentId),{code:'INTEGRITY_FAILED'});
 f.db.exec('DROP TABLE human_intents');
 assert.throws(()=>applyMigrations(f.db),/human_intents/);
 }finally{f.db.close()}
});
