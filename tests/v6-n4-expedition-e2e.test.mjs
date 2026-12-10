import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {captureMissionBaseline} from '../apps/local-service/services/mission-baseline.mjs';
import {openMissions} from '../apps/local-service/services/missions.mjs';
import {openManagedWorktrees} from '../apps/local-service/services/managed-worktrees.mjs';
import {openExpedition} from '../apps/local-service/services/expedition.mjs';
import {openExpeditionContributions} from '../apps/local-service/services/expedition-contributions.mjs';
import {openExpeditionControl} from '../apps/local-service/services/expedition-control.mjs';
import {openDagCoordination} from '../apps/local-service/services/dag-coordination.mjs';
import {openDelegations} from '../packages/project-kit/delegation/index.mjs';
import {openHumanIntents} from '../apps/local-service/services/human-intents.mjs';
import {expeditionGuardianContracts,observeExpeditionGuardian} from '../packages/project-kit/checkers/expedition-static.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const p='project-1234567890123456',agent={projectId:p,kind:'project_agent',principalId:'agent:'+p},user={projectId:p,kind:'local_user',principalId:'local-user'};
test('N4 real SQLite/Git Expedition: dependency lineage, replan carry, broker, integration, validation, publication and archive',{timeout:120000},()=>{
 const tmp=mkdtempSync(join(tmpdir(),'ma-n4-e2e-')),root=join(tmp,'repo'),data=join(tmp,'data'),db=new DatabaseSync(':memory:');
 try{
  mkdirSync(join(root,'systems'),{recursive:true});mkdirSync(data);applyMigrations(db);
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  git('init','-b','main');git('config','user.email','test@example.invalid');git('config','user.name','Fixture');git('config','core.autocrlf','false');
  for(const id of ['a','b','c','d'])writeFileSync(join(root,'systems',id+'.txt'),'old-'+id+'\n');
  git('add','.');git('commit','-m','fixture');const original=git('rev-parse','HEAD');
  const catalogFor=()=>[{id:'mage-systems',role:'specialist',paths:['systems'],state:'active',definition:{artifactKind:'agent_definition'}}];
  const dagCoordination=openDagCoordination(db),delegations=openDelegations(db),policyApprovals={guardTaskAuthority:()=>({authorized:true})};
  let wt;
  const missions=openMissions(db,{baselineFor:(pid,opts)=>captureMissionBaseline(root,opts),catalogFor,inspectFile:(pid,path)=>({path,sha256:sha(readFileSync(join(root,path)))}),unsettledCompensations:(...a)=>dagCoordination.unsettled(...a),expeditionArtifact:(...a)=>wt.expeditionArtifact(...a),expeditionFile:(...a)=>wt.expeditionFile(...a),expeditionReadFile:(...a)=>wt.expeditionReadFile(...a),expeditionFinal:(...a)=>wt.expeditionFinal(...a)});
  wt=openManagedWorktrees(db,data,{rootFor:()=>root,missions});
  const expedition=openExpedition(db,{missions,delegations,policyApprovals,rootFor:()=>root,catalogFor,dagCoordination,dependencyBaseFor:(...a)=>wt.expeditionDependencyBase(...a),dependencyRootFor:(...a)=>wt.expeditionDependencyRoot(...a)});
  const contributions=openExpeditionContributions(db,{expedition,worktrees:wt,rootFor:()=>root,missions,policyApprovals});
  const control=openExpeditionControl(db,{expedition,missions,delegations,worktrees:wt,dagCoordination});
  const broker=openHumanIntents(db,{missions,policyApprovals,expeditionContributions:contributions,expeditionControl:control});
  const approve=(operationKind,targetId,targetRevision,key,extra={})=>{
   const i=broker.request(agent,{operationKind,targetId,targetRevision,reason:'Fixture review',idempotencyKey:key,...extra});
   const v=broker.readForDecision(user,i.intentId);
   assert.throws(()=>broker.decide(agent,{intentId:i.intentId,expectedRevision:i.revision,previewHash:i.previewHash,decision:'approve',decisionNonce:v.decisionNonce}),{code:'POLICY_DENIED'});
   return broker.decide(user,{intentId:i.intentId,expectedRevision:i.revision,previewHash:i.previewHash,decision:'approve',decisionNonce:v.decisionNonce});
  };
  let m=missions.create(agent,{objective:'Implement four scoped systems',scope:{included:['systems'],excluded:[]}},'create'),mid=m.missionId;
  const read=()=>missions.read(agent,mid),transition=(state,key)=>missions.transition(agent,mid,{expectedRevision:read().revision,targetState:state,reason:'Fixture transition'},key);
  const task=(id,dependsOn=[])=>({id,title:'Task '+id,weight:1/4,dependsOn,criteria:[{id:'hash-'+id,type:'technical',description:'Exact output',check:{kind:'file_sha256',path:'systems/'+id+'.txt',sha256:sha('new-'+id+'\n')}}],work:{specialistId:'mage-systems',mode:'contribution',readScope:[...dependsOn.map(x=>'systems/'+x+'.txt'),'systems/'+id+'.txt'],writeScope:['systems/'+id+'.txt']}});
  const tasks=[task('a'),task('b',['a']),task('c',['b']),task('d')];
  m=missions.revise(agent,mid,{expectedRevision:m.revision,expectedVersion:0,plan:{tasks},reason:'Initial plan'},'plan');
  m=transition('executing','execute');
  const reserve=(id)=>expedition.reserve(agent,mid,{taskId:id,expectedSnapshotHash:expedition.inspect(agent,mid).snapshotHash,idempotencyKey:'reserve-'+id}).reservation;
  const contribute=(id,d)=>{
   const proposal=contributions.stage(agent,mid,{delegationId:d.delegationId,expectedLeaseRevision:d.revision,files:[{path:'systems/'+id+'.txt',expectedBaseHash:sha('old-'+id+'\n'),content:'new-'+id+'\n'}],reason:'Fixture contribution',idempotencyKey:'proposal-'+id});
   const intent=approve('expedition.contribution',proposal.proposalId,proposal.revision,'approve-'+id),result=contributions.apply(user,intent);
   assert.equal(result.state,'created',JSON.stringify(result));assert.ok(result.commit);assert.deepEqual(contributions.apply(user,intent),result);
   assert.equal(readFileSync(join(root,'systems',id+'.txt'),'utf8'),'old-'+id+'\n');
   const check=missions.checkCriterion(agent,mid,{expectedRevision:read().revision,planVersion:read().planVersion,taskId:id,criterionId:'hash-'+id},'check-'+id);
   assert.equal(check.accepted,true,JSON.stringify(check));
   const i=approve('expedition.accept',mid,read().revision,'accept-'+id,{taskId:id}),effect=control.apply(user,i);
   assert.equal(effect.state,'completed',JSON.stringify(effect));
   assert.ok(missions.resume(agent,mid).acceptedTaskIds.includes(id));return result;
  };
  assert.deepEqual(new Set(expedition.inspect(agent,mid).readyTaskIds),new Set(['a','d']));
  const a=contribute('a',reserve('a'));
  transition('review','review-v1');
  const revised=tasks.map(t=>t.id==='b'?{...t,title:'Revised implementation B'}:t);
  m=missions.revise(agent,mid,{expectedRevision:read().revision,expectedVersion:1,plan:{tasks:revised},reason:'Replan B only'},'plan-v2');
  assert.deepEqual(missions.resume(agent,mid).acceptedTaskIds,['a']);assert.equal(m.plan.carryForward[0].taskId,'a');
  transition('executing','execute-v2');
  const b=reserve('b');assert.equal(b.managedBinding.dependencyBase.commit,a.commit);contribute('b',b);
  contribute('c',reserve('c'));contribute('d',reserve('d'));
  assert.deepEqual(new Set(missions.resume(agent,mid).acceptedTaskIds),new Set(['a','b','c','d']));
  const integration=contributions.integrationPreview(agent,mid);assert.equal(integration.contributions.length,4);
  const i=approve('expedition.integration',mid,read().revision,'integrate'),merged=contributions.applyIntegration(user,i);
  assert.equal(merged.state,'created',JSON.stringify(merged));assert.ok(merged.commit);
  transition('review','review-v2');
  const validate=approve('expedition.validate',mid,read().revision,'validate'),validated=control.apply(user,validate);
  assert.equal(validated.state,'completed',JSON.stringify(validated));assert.equal(read().state,'validated');
  const publish=approve('expedition.publish',merged.resourceId,merged.revision,'publish'),pub=control.apply(user,publish);
  assert.equal(pub.state,'completed',JSON.stringify(pub));assert.equal(git('rev-parse',pub.result.reviewRef),merged.commit);assert.equal(git('rev-parse','HEAD'),original);
  assert.equal(control.apply(user,approve('expedition.archive',mid,read().revision,'archive')).state,'completed');assert.equal(read().state,'archived');assert.equal(git('branch','--show-current'),'main');
 }finally{db.close();rmSync(tmp,{recursive:true,force:true});}
});
test('N4 interrupted compensation stays fenced across restart; explicit recovery never repeats effect',()=>{
 const db=new DatabaseSync(':memory:');try{applyMigrations(db);let calls=0;let dag=openDagCoordination(db);
 const input={projectId:p,missionId:'fixture-mission',taskId:'a',planVersion:1,idempotencyKey:'effect',actionKind:'fixture',compensateFn:()=>{calls++;throw Error('uncertain')}};
 const r=dag.executeCompensation(input);assert.equal(r.status,'recovery_required');dag=openDagCoordination(db);assert.equal(dag.unsettled(p,input.missionId).length,1);
 assert.equal(dag.executeCompensation(input).idempotentReplay,true);assert.equal(calls,1);
 const preview=dag.previewRecovery(agent,r.compensationId);assert.throws(()=>dag.reconcileRecovery(agent,{compensationId:r.compensationId,recordHash:preview.recordHash,intentId:'intent-fixture',reason:'Reviewed'}),{code:'POLICY_DENIED'});
 assert.equal(dag.reconcileRecovery(user,{compensationId:r.compensationId,recordHash:preview.recordHash,intentId:'intent-fixture',reason:'Reviewed'}).state,'reconciled_uncertain');
 assert.equal(dag.unsettled(p,input.missionId).length,0);assert.equal(dag.executeCompensation(input).status,'reconciled_uncertain');assert.equal(calls,1);
 }finally{db.close();}
});
test('N4 scoped Guardian cache invalidates exact asset input changes',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-n4-guardian-'));try{
 mkdirSync(join(root,'Assets'));const asset=join(root,'Assets','a.txt');writeFileSync(asset,'asset');writeFileSync(asset+'.meta','guid: '+'a'.repeat(32)+'\n');
 const c=expeditionGuardianContracts.find(x=>x.checkerId==='unity-meta-pairing'),check={kind:'pending_checker',checkerId:c.checkerId,suiteHash:c.suiteHash},cache=new Map();
 const first=observeExpeditionGuardian(root,check,{cache});assert.equal(first.report.status,'passed');assert.deepEqual(observeExpeditionGuardian(root,check,{cache}),first);
 writeFileSync(join(root,'Assets','b.txt'),'asset');const changed=observeExpeditionGuardian(root,check,{cache});assert.equal(changed.report.status,'failed');assert.notEqual(changed.reportHash,first.reportHash);
 }finally{rmSync(root,{recursive:true,force:true});}
});
