import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openHumanIntents} from '../apps/local-service/services/human-intents.mjs';
import {openAgentProjections} from '../apps/local-service/services/agent-projections.mjs';
import {openNativeExecution} from '../apps/local-service/services/native-execution.mjs';
import {workspaceInspection} from '../apps/local-service/services/workspace-inspection.mjs';
import {openCouncil} from '../apps/local-service/services/council.mjs';
import {corePolicyDigest,corePolicyVersion} from '../apps/local-service/services/policy.mjs';
import {buildAgentDefinition,selectContextualMages,detectCatalogCollisions} from '../packages/domain/mages.mjs';
import {invokeDocumentedAgy,listingContains} from '../packages/adapter-antigravity/cli-transport.mjs';
const projectId='project-2222333344445555',agent={projectId,kind:'project_agent',principalId:'agent:'+projectId},user={projectId,kind:'local_user',principalId:'local-user'};
const approve=(broker,i)=>{const v=broker.readForDecision(user,i.intentId);return broker.decide(user,{intentId:v.intentId,expectedRevision:v.revision,previewHash:v.previewHash,decisionNonce:v.decisionNonce,decision:'approve'})};
function fixture({onFindExecutable=()=>{},invokeFixture=null}={}){
 let clock=Date.now();
 const temp=mkdtempSync(join(tmpdir(),'ma-n3-')),root=join(temp,'project'),dataDir=join(temp,'data');
 mkdirSync(join(root,'Assets','Combat'),{recursive:true});mkdirSync(dataDir);
 writeFileSync(join(root,'Assets','Combat','A.cs'),'class A {}');
 const db=new DatabaseSync(':memory:');applyMigrations(db);
 const entry={id:'mage-combat',scope:'project',projectId,role:'specialist',entityKind:'agent_definition',executionMode:'specialist_definition',paths:['Assets/Combat'],state:'active'};
 entry.definition=buildAgentDefinition(entry,{projectId});
 const entries=[entry],catalogFor=()=>entries,rootFor=()=>root,mission={missionId:'m1',projectId,revision:1,planVersion:1,state:'executing',scope:{included:['Assets/Combat'],excluded:[]},plan:{hash:'a'.repeat(64),tasks:[{id:'t1',title:'Review',dependsOn:[]}]}};
 const missions={resume:()=>({mission,baselineChanged:false,liveBaseline:{hash:'b'.repeat(64)},acceptedTaskIds:[],blockingTaskIds:[]})};
 const d={projectId,missionId:'m1',delegationId:'d1',taskId:'t1',specialistId:entry.id,planVersion:1,state:'reserved',revision:1,leaseId:'lease-1',fencingEpoch:1,leaseExpiresAt:clock+900000,readScope:['Assets/Combat/A.cs'],writeScope:[],goal:'Read',acceptance:'Report',policyReceipt:{policyDigest:corePolicyDigest,policyVersion:corePolicyVersion,missionId:'m1',planVersion:1,targetHash:mission.plan.hash,taskAuthority:{}}};
 db.prepare('INSERT INTO delegations VALUES(?,?,?,?,?,?,?,?,?)').run(d.delegationId,projectId,d.missionId,d.planVersion,d.taskId,d.specialistId,d.state,JSON.stringify(d),Date.now());
 const agentProjections=openAgentProjections({rootFor,catalogFor,dataDir});
 const council=openCouncil(db,{validateMission:()=>mission,resolveEvidence:(_,__,refs)=>refs.filter(x=>x==='e1')});
 let revoked=false,invocations=0;
 const nativeExecution=openNativeExecution(db,{missions,policyApprovals:{guardTaskAuthority(){if(revoked)throw Object.assign(Error('Revoked'),{code:'POLICY_DENIED'})}},rootFor,catalogFor,inspection:workspaceInspection(rootFor,{protectedRoots:[dataDir]}),dataDir,findExecutable:()=>{onFindExecutable(ms=>{clock+=ms});return process.execPath},now:()=>clock,invoke:async input=>{invocations++;return invokeFixture?invokeFixture(input):{state:'completed',hostExecutionVerified:true,externalRunRef:'forged-run',response:'fixture',summaryDigest:'a'.repeat(64)}}});
 const broker=openHumanIntents(db,{missions,agentProjections,council,nativeExecution,now:()=>clock});
 return {db,root,dataDir,broker,agentProjections,council,nativeExecution,mission,entries,entry,delegation:d,revoked:()=>{revoked=true},count:()=>invocations,close(){db.close();rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:50})}};
}
test('N3: exact projection requires a local decision; candidate is not host discovery; rollback preserves edits',()=>{
 const f=fixture();try{
 const input={operationKind:'mage.projection.install',targetId:'mage-combat',targetRevision:1,reason:'Install candidate',idempotencyKey:'projection'};
 const i=f.broker.request(agent,input),path=join(f.root,'.agents','agents','mage-combat.md');
 assert.equal(existsSync(path),false);
 assert.throws(()=>f.agentProjections.apply(agent,i),{code:'POLICY_DENIED'});
 const a=approve(f.broker,i);assert.equal(existsSync(path),false);
 const effect=f.agentProjections.apply(user,a);
 assert.equal(effect.state,'materialized');assert.equal(effect.hostDiscoveryStatus,'materialized_only');
 assert.match(readFileSync(path,'utf8'),/name: "mage-combat"/);
 assert.equal(f.agentProjections.apply(user,a).materializationId,effect.materializationId);
 const roll=approve(f.broker,f.broker.request(agent,{operationKind:'mage.projection.rollback',targetId:effect.materializationId,targetRevision:1,reason:'Rollback candidate',idempotencyKey:'rollback'}));
 writeFileSync(path,'# human customization');
 assert.throws(()=>f.agentProjections.apply(user,a),{code:'CUSTOMIZATION_CONFLICT'});
 assert.throws(()=>f.agentProjections.apply(user,roll),{code:'CUSTOMIZATION_CONFLICT'});
 assert.equal(readFileSync(path,'utf8'),'# human customization');
 }finally{f.close()}
});
test('N3: native request and injected fixture do not count as verified host; stale/revoked authority refuses start',async()=>{
 const f=fixture();try{
 const input={operationKind:'native.run',targetId:'d1',targetRevision:1,reason:'Read-only approved files',idempotencyKey:'native'};
 const i=f.broker.request(agent,input);assert.equal(f.count(),0);
 assert.equal(i.preview.nativeRun.files[0].path,'Assets/Combat/A.cs');
 const a=approve(f.broker,i);assert.equal(f.count(),0);
 assert.throws(()=>f.nativeExecution.start(agent,a),{code:'POLICY_DENIED'});
 const result=f.nativeExecution.start(user,a);
 await new Promise(resolve=>setImmediate(resolve));
 const done=f.nativeExecution.read(agent,result.dispatchId);
 assert.equal(done.state,'mock_completed');assert.equal(done.hostExecutionVerified,false);assert.equal(f.count(),1);
 assert.equal(f.nativeExecution.start(user,a).dispatchId,result.dispatchId);assert.equal(f.count(),1);
 const second=approve(f.broker,f.broker.request(agent,{...input,idempotencyKey:'second'}));
 f.revoked();assert.throws(()=>f.nativeExecution.start(user,second),{code:'POLICY_DENIED'});
 assert.equal(f.count(),1);
 }finally{f.close()}
});
test('N3: human attestation requires distinct authenticated requester and verified Core evidence',()=>{
 const f=fixture();try{
 const q=f.council.openRequest(agent,{requestId:'c1',tier:'technical',missionId:'m1',taskId:'t1',requesterId:'mage-a',question:'Review evidence'});
 const i=f.broker.request(agent,{operationKind:'council.review.attest',targetId:q.requestId,targetRevision:q.revision,reason:'Distinct local review',decision:'Evidence is sufficient for advisory conclusion',evidenceRefs:['e1'],idempotencyKey:'attest'});
 approve(f.broker,i);
 const opinion=f.council.readRequest(agent,q.requestId).opinions[0];
 assert.equal(opinion.humanReviewAttested,true);assert.equal(opinion.independentEvaluation,false);
 assert.equal(opinion.distinctAuthenticatedPrincipal,true);
 }finally{f.close()}
});
test('N3: documented CLI driver verifies listing, pins explicit model, never equates fixture with live host',async()=>{
 const calls=[];
 const runner=async(_,args)=>{calls.push(args);return {code:0,forced:null,stdout:args[0]==='--version'?'agy 1.5.27':args[0]==='agents'?'ma-fixture':args[0]==='models'?'model-fixture':JSON.stringify({status:'SUCCESS',conversation_id:'fixture-run',response:'findings'}),stderr:''}};
 const input={executable:process.execPath,workspace:tmpdir(),agentName:'ma-fixture',prompt:'Review fixture',runner,modelId:'model-fixture',effort:'high'};
 const result=await invokeDocumentedAgy(input);
 assert.equal(result.state,'completed');assert.equal(result.hostExecutionVerified,false);
 assert(calls.at(-1).includes('--agent'));assert(calls.at(-1).includes('--effort'));
 await assert.rejects(()=>invokeDocumentedAgy({...input,agentName:'missing'}),{code:'CAPABILITY_UNAVAILABLE'});
});

test('N7.A.03: discovery requires positive exact evidence and checks authority immediately before invocation',async()=>{
 assert.equal(listingContains('ma-fixture not found','agents','ma-fixture'),false);
 assert.equal(listingContains('Available agents:\\nma-other','agents','ma-fixture'),false);
 assert.equal(listingContains(JSON.stringify({agents:[{id:'ma-fixture',available:false}]}),'agents','ma-fixture'),false);
 assert.equal(listingContains(JSON.stringify({agents:[{id:'ma-fixture'}]}),'agents','ma-fixture'),true);
 assert.equal(listingContains(JSON.stringify({status:'ERROR',agents:['ma-fixture']}),'agents','ma-fixture'),false);
 let calls=[],started=0;
 const runner=async(_,args)=>{calls.push(args[0]);return {code:0,forced:null,stdout:args[0]==='--version'?'agy 1.5.27':args[0]==='agents'?'ma-fixture':JSON.stringify({status:'SUCCESS',conversation_id:'fixture-run',response:'findings'}),stderr:''}};
 const input={executable:process.execPath,workspace:tmpdir(),agentName:'ma-fixture',prompt:'fixture',runner,onInvocation:()=>{started++;throw Object.assign(Error('Revoked'),{code:'POLICY_DENIED'})}};
 await assert.rejects(()=>invokeDocumentedAgy(input),{code:'POLICY_DENIED'});
 assert.equal(started,1);assert(!calls.includes('-p'));
 await assert.rejects(()=>invokeDocumentedAgy({...input,agentName:'missing'}),{code:'CAPABILITY_UNAVAILABLE'});
 assert.equal(started,1);
});

test('N7.A.03: retired or foreign catalog entries cannot route; ownership collisions remain project-local',()=>{
 const entry=(id,p,state='active')=>({id,projectId:p,scope:'project',state,paths:['Assets/Combat'],competencies:['combat']});
 const active=entry('mage-active',projectId),foreign=entry('mage-foreign','project-1111222233334444'),retired=entry('mage-retired',projectId,'retired');
 const unbound={...entry('mage-unbound',projectId),definition:buildAgentDefinition({id:'mage-unbound',scope:'project',paths:['Assets/Combat']})};
 const selected=selectContextualMages({projectId,catalogEntries:[active,foreign,retired,unbound],targetPaths:['Assets/Combat/A.cs']});
 assert.deepEqual(selected.all.map(x=>x.id),['mage-active']);
 assert(!detectCatalogCollisions([active,foreign]).some(x=>x.type==='ownership_collision'));
 assert(detectCatalogCollisions([active,entry('MAGE-ACTIVE',projectId)]).some(x=>x.type==='definition_id_collision'));
});

test('N7.A.04: a different project cannot bypass the Core-wide executor fence',()=>{
 const f=fixture();try{
 const i=approve(f.broker,f.broker.request(agent,{operationKind:'native.run',targetId:'d1',targetRevision:1,reason:'Fixture worker',idempotencyKey:'global-fence'}));
 const other='project-1111222233334444',at=new Date().toISOString();
 f.db.prepare('INSERT INTO adapter_dispatches VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(other,'native-other','mission-other','run-other','task-other','inst-other','mage-other','custom_agent','native_cli_observed','recovery_required',0,'hash',JSON.stringify({}),null,null,at,at);
 assert.throws(()=>f.nativeExecution.start(user,i),{code:'CAPACITY_EXCEEDED'});assert.equal(f.count(),0);
 }finally{f.close()}
});

test('N7.A.03: projection and native effect preparation reject disabled, ambiguous and mismatched canonical identities',()=>{
 const f=fixture();try{
  assert.equal(f.agentProjections.prepare(agent,f.entry.id).binding.definitionId,f.entry.id);
  assert.equal(f.nativeExecution.prepare(agent,'d1').binding.specialistId,f.entry.id);
  f.entry.lifecycleState='disabled';
  assert.throws(()=>f.agentProjections.prepare(agent,f.entry.id),{code:'POLICY_DENIED'});
  assert.throws(()=>f.nativeExecution.prepare(agent,'d1'),{code:'CAPABILITY_UNAVAILABLE'});
  delete f.entry.lifecycleState;
  const duplicate={...f.entry,id:f.entry.id.toUpperCase(),definition:{...f.entry.definition,id:f.entry.id.toUpperCase()}};
  f.entries.push(duplicate);
  assert.throws(()=>f.agentProjections.prepare(agent,f.entry.id),{code:'POLICY_DENIED'});
  assert.throws(()=>f.nativeExecution.prepare(agent,'d1'),{code:'CAPABILITY_UNAVAILABLE'});
  f.entries.pop();
  f.entry.definition={...f.entry.definition,id:'mage-other'};
  assert.throws(()=>f.agentProjections.prepare(agent,f.entry.id),{code:'POLICY_DENIED'});
  assert.throws(()=>f.nativeExecution.prepare(agent,'d1'),{code:'CAPABILITY_UNAVAILABLE'});
  assert.equal(f.count(),0);
 }finally{f.close()}
});

test('N7.A.04: a managed read-only reservation cannot fall back to legacy execution without its authority fence',()=>{
 const f=fixture();try{
  const d={...f.delegation,managedBinding:{kind:'expedition_task_contract',mode:'read_only'}};
  f.db.prepare('UPDATE delegations SET body=? WHERE project_id=? AND delegation_id=?').run(JSON.stringify(d),projectId,d.delegationId);
  assert.throws(()=>f.nativeExecution.prepare(agent,d.delegationId),{code:'POLICY_DENIED'});
  assert.equal(f.count(),0);
 }finally{f.close()}
});

test('N7.A.03: authority expiring between dispatch and invocation prevents inference even with a live lease',async()=>{
 const f=fixture({onFindExecutable:advance=>advance(600001)});try{
  const a=approve(f.broker,f.broker.request(agent,{operationKind:'native.run',targetId:'d1',targetRevision:1,reason:'Expiry fence',idempotencyKey:'expiry-fence'}));
  const result=f.nativeExecution.start(user,a);
  await new Promise(resolve=>setImmediate(resolve));
  const done=f.nativeExecution.read(agent,result.dispatchId);
  assert.equal(done.state,'not_executed');assert.equal(done.receipt.reason,'REVISION_CONFLICT');assert.equal(done.hostExecutionVerified,false);assert.equal(f.count(),0);
 }finally{f.close()}
});
test('N7.A.04: a late completion after cancellation remains uncertain and cannot be accepted as a completed run',async()=>{
 let finish;const f=fixture({invokeFixture:()=>new Promise(resolve=>{finish=resolve})});try{
  const a=approve(f.broker,f.broker.request(agent,{operationKind:'native.run',targetId:'d1',targetRevision:1,reason:'Cancel race',idempotencyKey:'cancel-race'}));
  const result=f.nativeExecution.start(user,a);assert.equal(result.state,'running');
  const c=approve(f.broker,f.broker.request(agent,{operationKind:'native.cancel',targetId:result.dispatchId,targetRevision:1,reason:'Stop',idempotencyKey:'stop-race'}));
  assert.equal(f.nativeExecution.cancel(user,c).state,'cancel_intent');
  finish({state:'completed',hostExecutionVerified:true,externalRunRef:'fixture-late',response:'late',summaryDigest:'a'.repeat(64)});
  await new Promise(resolve=>setImmediate(resolve));
  const done=f.nativeExecution.read(agent,result.dispatchId);assert.equal(done.state,'recovery_required');assert.equal(done.hostExecutionVerified,false);assert.equal(done.receipt.invocationAttempted,true);
 }finally{f.close()}
});
