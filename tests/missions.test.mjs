import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openStore} from '../apps/local-service/store.mjs';
import {openMissions} from '../apps/local-service/services/missions.mjs';
import {captureMissionBaseline} from '../apps/local-service/services/mission-baseline.mjs';
import {openLearning} from '../apps/local-service/services/learning.mjs';
import {openDelegations} from '../packages/project-kit/delegation/index.mjs';
import {planStrategy,guardMissionLease} from '../packages/project-kit/delegation/strategy.mjs';
import {evaluateAcceptance} from '../apps/local-service/services/acceptance.mjs';
const ctx=p=>({projectId:p,kind:'project_agent',principalId:'agent:'+p});
const hash=s=>createHash('sha256').update(s).digest('hex');
const baseline={status:'observed',commit:'a'.repeat(40),dirtyDigest:'b'.repeat(64),coverage:'fixture'};
const scope={included:['Assets'],excluded:['Assets/Private']};
const criterion={id:'exact',description:'Pinned file bytes',type:'technical',check:{kind:'file_sha256',path:'Assets/Player.cs',sha256:hash('good')}};
const plan={tasks:[{id:'t',title:'Player',weight:1,dependsOn:[],criteria:[criterion]}]};
const create={objective:'Player system',scope};
const error=code=>e=>e.code===code;
test('T-M03/M04/M05/M06: mission identity, explicit aliases, immutable plans, CAS, dependency and scope rejection across restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-missions-'));let st=openStore(join(dir,'db'));
 try{
  const options={baselineFor:()=>baseline,inspectFile:()=>({path:'Assets/Player.cs',sha256:hash('good')})};
  let svc=openMissions(st.db,options);
  let m=svc.create(ctx('p'),create,'create');
  assert.equal(svc.create(ctx('p'),create,'create').missionId,m.missionId);
  assert.throws(()=>svc.create(ctx('p'),{...create,objective:'other'},'create'),error('IDEMPOTENCY_CONFLICT'));
  assert.throws(()=>svc.read(ctx('q'),m.missionId),error('NOT_FOUND'));
  assert.throws(()=>svc.create(ctx('q'),create,'child',m.missionId),error('NOT_FOUND'));
  const parent=m.missionId;
  const child=svc.create(ctx('p'),create,'child',parent);assert.equal(child.parentMissionId,parent);
  assert.notEqual(child.scopeId,m.scopeId);
  assert.throws(()=>svc.revise(ctx('p'),parent,{expectedRevision:0,expectedVersion:0,reason:'cycle',plan:{tasks:[{...plan.tasks[0],dependsOn:['t']}]}},'cycle'),error('INVALID_DAG'));
  assert.throws(()=>svc.revise(ctx('p'),parent,{expectedRevision:0,expectedVersion:0,reason:'weights',plan:{tasks:[{...plan.tasks[0],weight:.7}]}},'weights'),error('INVALID_DAG'));
  assert.throws(()=>svc.revise(ctx('p'),parent,{expectedRevision:0,expectedVersion:0,reason:'scope',plan:{tasks:[{...plan.tasks[0],criteria:[{...criterion,check:{...criterion.check,path:'Assets/Private/Player.cs'}}]}]}},'scope'),error('SCOPE_DENIED'));
  m=svc.revise(ctx('p'),parent,{expectedRevision:0,expectedVersion:0,reason:'first',plan},'plan');
  assert.equal(m.planVersion,1);assert.equal(m.state,'planned');
  assert.throws(()=>svc.revise(ctx('p'),parent,{expectedRevision:0,expectedVersion:0,reason:'stale',plan},'stale'),error('REVISION_CONFLICT'));
  assert.throws(()=>svc.revise(ctx('p'),parent,{expectedRevision:m.revision,expectedVersion:1,reason:'drop',plan:{tasks:[{...plan.tasks[0],criteria:[{id:'other',type:'human',description:'different'}]}]}},'drop'),error('POLICY_DENIED'));
  m=svc.bind(ctx('p'),parent,{expectedRevision:m.revision,sessionId:'chat-a',runId:'run-a'},'bind-a');
  assert.throws(()=>svc.bind(ctx('p'),child.missionId,{expectedRevision:0,sessionId:'chat-a'},'collision'),error('REVISION_CONFLICT'));
  assert.throws(()=>svc.bind(ctx('p'),child.missionId,{expectedRevision:0,sessionId:'chat-a',replacePrimary:true,expectedPrimaryVersion:99},'collision2'),error('REVISION_CONFLICT'));
  m=svc.bind(ctx('p'),parent,{expectedRevision:m.revision,sessionId:'chat-b',runId:'run-b'},'bind-b');
  st.close();st=openStore(join(dir,'db'));svc=openMissions(st.db,options);
  const resumed=svc.resume(ctx('p'),parent);assert.equal(resumed.mission.missionId,parent);assert.equal(resumed.bindings.length,2);assert.equal(resumed.runs.length,2);
  assert.equal(resumed.baselineChanged,false);assert.equal(svc.list(ctx('p')).items.length,2);assert.equal(svc.list(ctx('q')).items.length,0);
  assert.equal(st.db.prepare('SELECT COUNT(*) AS n FROM mission_plans').get().n,1);
  assert.equal(st.replay('p').runs.length,0);assert.equal(st.db.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
test('T-F01/F02/F23: exact file gate uses pinned baseline and criterion; mismatch never passes, history survives replan',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-gate-'));const st=openStore(join(dir,'db'));
 try{
  let live=baseline,observed=hash('bad');const svc=openMissions(st.db,{baselineFor:()=>live,inspectFile:()=>({path:'Assets/Player.cs',sha256:observed})});
  let m=svc.create(ctx('p'),create,'c'),mid=m.missionId;
  m=svc.revise(ctx('p'),mid,{expectedRevision:0,expectedVersion:0,reason:'plan',plan},'p');
  assert.throws(()=>svc.transition(ctx('p'),mid,{expectedRevision:m.revision,targetState:'validated',reason:'claim'},'fake'),error('POLICY_DENIED'));
  m=svc.transition(ctx('p'),mid,{expectedRevision:m.revision,targetState:'executing',reason:'start'},'exec');
  m=svc.transition(ctx('p'),mid,{expectedRevision:m.revision,targetState:'review',reason:'review'},'review');
  const req={expectedRevision:m.revision,planVersion:1,taskId:'t',criterionId:'exact'};
  const failure=svc.checkCriterion(ctx('p'),mid,req,'bad');assert.equal(failure.accepted,false);assert(failure.reasonCodes.includes('CHECK_FAILED'));
  const beforePass=openLearning(st.db).classify(ctx('p'),{missionId:mid,limit:1});assert.deepEqual(beforePass.proposals.map(p=>p.destination),['incident','contract']);assert.equal(new Set(beforePass.proposals.map(p=>p.sourceId)).size,1);
  observed=hash('good');const pass=svc.checkCriterion(ctx('p'),mid,req,'good');assert.equal(pass.accepted,true);assert.equal(pass.activation,'blocked_pending_independent_review');
  assert.equal(svc.read(ctx('p'),mid).state,'review');
  assert.equal(st.db.prepare("SELECT COUNT(*) AS n FROM evidence WHERE kind='criterion_check'").get().n,2);
  const learning=openLearning(st.db),page=learning.list(ctx('p'),{missionId:mid,limit:1});assert.equal(page.items.length,1);assert.equal(page.items[0].outcome,'criterion_not_accepted');assert.equal(page.items[0].promotion,'blocked');assert(page.nextCursor>0);assert.equal(learning.list(ctx('p'),{cursor:page.nextCursor}).items[0].outcome,'criterion_matched');assert.equal(learning.list(ctx('q')).items.length,0);assert.equal(learning.recurrence(ctx('p')).items.length,0);
  const routed=learning.classify(ctx('p'),{missionId:mid});assert.equal(routed.sources.length,2);assert(routed.proposals.every(p=>p.destination==='council'&&p.promotion==='blocked'));assert.equal(learning.classify(ctx('q')).sources.length,0);
   const separate=learning.classify(ctx('p'),{missionId:mid,limit:1});assert.deepEqual(separate.proposals.map(p=>p.destination),['council']);assert.equal(separate.sources.length,1);assert.equal(separate.conflictWindow.truncated,false);
   assert.equal(learning.classify(ctx('p'),{missionId:mid,cursor:page.nextCursor,limit:1}).proposals[0].destination,'council');
   const immutableSource=page.items[0].sourceHash;
   live={...baseline,dirtyDigest:'c'.repeat(64)};
  assert.deepEqual(svc.checkCriterion(ctx('p'),mid,req,'good'),pass); // historical retry, not fresh proof
  assert.throws(()=>svc.checkCriterion(ctx('p'),mid,req,'new'),error('STALE_BASELINE'));
  m=svc.revise(ctx('p'),mid,{expectedRevision:m.revision,expectedVersion:1,reason:'refresh baseline',plan},'p2');
  assert.equal(m.planVersion,2);assert.equal(svc.results(ctx('p'),mid).filter(x=>x.planVersion===1).length,2);
  assert(learning.list(ctx('p')).items.every(x=>x.versionState==='historical_plan'));
   assert.equal(learning.list(ctx('p')).items[0].sourceHash,immutableSource);
   st.db.prepare('UPDATE evidence SET artifact_hash=? WHERE evidence_id=?').run('0'.repeat(64),page.items[0].evidenceId);
   assert.equal(learning.list(ctx('p')).items[0].outcome,'unknown');assert.equal(learning.classify(ctx('p')).unverifiedCount,1);
  assert.throws(()=>svc.checkCriterion(ctx('p'),mid,{...req,expectedRevision:m.revision},'old'),error('INVALID_TRANSITION'));
  assert.equal(svc.read(ctx('p'),mid).state,'planned');
  const bad=evaluateAcceptance({criterion,planHash:m.plan.hash,planVersion:2,missionId:mid,taskId:'t',baseline:live,liveBaseline:live,receipt:{issuer:'agent',status:'passed'},scopeId:m.scopeId});assert.equal(bad.accepted,false);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
test('T-M05: actual Git baseline detects tracked and untracked edits; missing Git is unknown',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-git-baseline-'));try{
  assert.equal(captureMissionBaseline(dir).status,'unknown');
  const git=(...args)=>{const r=spawnSync('git',['-C',dir,...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr)};
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');writeFileSync(join(dir,'a.txt'),'base');git('add','a.txt');git('commit','-m','base');
  const before=captureMissionBaseline(dir);assert.equal(before.status,'observed',JSON.stringify(before));
  const sub=join(dir,'nested');mkdirSync(sub);assert.equal(captureMissionBaseline(sub).status,'unknown');
  writeFileSync(join(dir,'a.txt'),'changed');const dirty=captureMissionBaseline(dir);assert.notEqual(dirty.dirtyDigest,before.dirtyDigest);
  writeFileSync(join(dir,'new.txt'),'one');const untracked=captureMissionBaseline(dir);writeFileSync(join(dir,'new.txt'),'two');assert.notEqual(captureMissionBaseline(dir).dirtyDigest,untracked.dirtyDigest);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('T-M10/F10: creator-only decision, exact version, cross-chat ACK and dependency-local blocking',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-mission-questions-'));const st=openStore(join(dir,'db'));
 try{
  const svc=openMissions(st.db,{baselineFor:()=>baseline,inspectFile:()=>({path:'Assets/Player.cs',sha256:hash('good')})});
  const user={projectId:'p',kind:'local_user',principalId:'local-user'};
  const three={tasks:[{...plan.tasks[0],weight:.4},{id:'dependent',title:'Dependent',weight:.3,dependsOn:['t'],criteria:[{id:'d',description:'Review',type:'human'}]},{id:'independent',title:'Independent',weight:.3,dependsOn:[],criteria:[{id:'i',description:'Review',type:'human'}]}]};
  let m=svc.create(ctx('p'),create,'c');const mid=m.missionId;
  m=svc.revise(ctx('p'),mid,{expectedRevision:0,expectedVersion:0,reason:'plan',plan:three},'p');
  m=svc.bind(ctx('p'),mid,{expectedRevision:m.revision,sessionId:'chat-a'},'bind-a');
  const input={missionId:mid,planVersion:1,taskId:'t',context:'Which design?',blocking:true,options:[{id:'a',label:'A',impact:'Impact A'},{id:'b',label:'B',impact:'Impact B'}],recommendation:'a'};
  let q=svc.openQuestion(ctx('p'),input,'question');
  assert.equal(svc.openQuestion(ctx('p'),input,'question').questionId,q.questionId);
  assert.deepEqual(svc.resume(ctx('p'),mid).blockingTaskIds,['dependent','t']);
  assert.throws(()=>svc.answerQuestion(ctx('p'),q.questionId,{expectedRevision:0,planVersion:1,action:'choose',choiceId:'a'},'spoof'),error('POLICY_DENIED'));
  assert.throws(()=>svc.answerQuestion({...user,projectId:'q'},q.questionId,{expectedRevision:0,planVersion:1,action:'choose',choiceId:'a'},'cross'),error('NOT_FOUND'));
  q=svc.answerQuestion(user,q.questionId,{expectedRevision:0,planVersion:1,action:'defer',notes:'later'},'defer');assert.equal(q.state,'deferred');
  q=svc.answerQuestion(user,q.questionId,{expectedRevision:1,planVersion:1,action:'choose',choiceId:'b',notes:'my decision'},'answer');
  assert.equal(q.answer.technicalValidation,false);assert.equal(q.answer.notes,'my decision');
  m=svc.bind(ctx('p'),mid,{expectedRevision:m.revision,sessionId:'chat-b'},'bind-b');
  const ack={expectedRevision:q.revision,planVersion:1,answerId:q.answer.answerId,sessionId:'chat-b'};
  assert.throws(()=>svc.acknowledgeQuestion(ctx('p'),q.questionId,{...ack,sessionId:'unbound'},'unbound'),error('SCOPE_DENIED'));
  q=svc.acknowledgeQuestion(ctx('p'),q.questionId,ack,'ack');assert.equal(q.state,'acknowledged');
  assert.equal(svc.acknowledgeQuestion(ctx('p'),q.questionId,ack,'ack').revision,q.revision);
  assert.deepEqual(svc.resume(ctx('p'),mid).blockingTaskIds,[]);
  const stale=svc.openQuestion(ctx('p'),input,'old-question');
  m=svc.revise(ctx('p'),mid,{expectedRevision:m.revision,expectedVersion:1,reason:'new baseline',plan:three},'plan2');
  assert.throws(()=>svc.answerQuestion(user,stale.questionId,{expectedRevision:0,planVersion:1,action:'choose',choiceId:'a'},'old-answer'),error('REVISION_CONFLICT'));
  const all=svc.questions(ctx('p'),mid).items;assert(all.filter(q=>q.planVersion===1).every(q=>q.stale));assert(all.filter(q=>q.planVersion===2).every(q=>!q.stale&&q.state==='open'&&q.supersedesQuestionId));assert.deepEqual(svc.resume(ctx('p'),mid).blockingTaskIds,['dependent','t']);
  assert.equal(st.db.prepare('SELECT COUNT(*) AS n FROM mission_answers').get().n,2);
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('O03/O10/O11: replan retains failed attempt, refuses live leases, records strategy and resumes without ownership',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-replan-'));let st=openStore(join(dir,'db'));
 const options={baselineFor:()=>baseline,inspectFile:()=>({path:'Assets/Player.cs',sha256:hash('good')})};
 try{
  let svc=openMissions(st.db,options),del=openDelegations(st.db),m=svc.create(ctx('p'),create,'c'),mid=m.missionId;
  m=svc.revise(ctx('p'),mid,{expectedRevision:0,expectedVersion:0,reason:'initial',plan},'p');
  m=svc.transition(ctx('p'),mid,{expectedRevision:m.revision,targetState:'executing',reason:'start'},'start');
  const d=del.reserveTask(dir,{projectId:'p',missionId:mid,planVersion:1,taskId:'t',specialistId:'mage',goal:'First approach',acceptance:'exact',paths:[],readScope:[],writeScope:[]});
  const fence={expectedRevision:d.revision,fencingEpoch:d.fencingEpoch,leaseId:d.leaseId};
  m=svc.transition(ctx('p'),mid,{expectedRevision:m.revision,targetState:'review',reason:'inspect'},'review');
  assert.throws(()=>del.renewLease('p',d.delegationId,d.leaseId,fence),/plan\/state changed/);
  const changed={tasks:[{...plan.tasks[0],title:'Second approach: inspect before modification'}]};
  const req={expectedRevision:m.revision,expectedVersion:1,plan:changed,reason:'Retry after failed first approach',failedDelegationId:d.delegationId};
  assert.throws(()=>svc.revise(ctx('p'),mid,req,'replan'),error('RECOVERY_REQUIRED'));
  del.releaseTask('p',d.delegationId,d.leaseId,{...fence,state:'failed',reason:'approach failed'});
  m=svc.revise(ctx('p'),mid,req,'replan');assert.equal(m.plan.version,2);assert.equal(m.plan.replan.failedDelegationId,d.delegationId);assert.deepEqual(m.plan.tasks[0].criteria,plan.tasks[0].criteria);
  const resume=svc.resume(ctx('p'),mid),strategy=planStrategy(resume,svc.results(ctx('p'),mid),resume.leaseReconciliation);
  const record=svc.recordStrategy(ctx('p'),mid,{expectedRevision:m.revision,expectedStrategyHash:strategy.strategyHash,reason:'Use sequential review'},'strategy');
  assert.equal(record.executionAuthorized,false);assert.equal(svc.recordStrategy(ctx('p'),mid,{expectedRevision:m.revision,expectedStrategyHash:strategy.strategyHash,reason:'Use sequential review'},'strategy').eventId,record.eventId);
  assert.throws(()=>svc.recordStrategy(ctx('p'),mid,{expectedRevision:m.revision,expectedStrategyHash:'wrong',reason:'stale'},'wrong'),error('REVISION_CONFLICT'));
  st.close();st=openStore(join(dir,'db'));svc=openMissions(st.db,options);
  const after=svc.resume(ctx('p'),mid);assert.equal(after.leaseReconciliation[0].state,'failed');assert.equal(after.leaseReconciliation[0].ownershipGranted,false);assert(!JSON.stringify(after.leaseReconciliation).includes(d.leaseId));
  assert(svc.strategyHistory(ctx('p'),mid).items.some(x=>x.eventId===record.eventId));assert.throws(()=>svc.strategyHistory(ctx('q'),mid),error('NOT_FOUND'));
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('CLOSE-11/13: exact creator task acceptance releases only current DAG predecessors and survives restart',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-task-acceptance-'));let st=openStore(join(dir,'db'));
 let live=baseline,observed=hash('good');
 const opts={baselineFor:()=>live,inspectFile:()=>({path:'Assets/Player.cs',sha256:observed})};
 const agent=ctx('p'),user={projectId:'p',kind:'local_user',principalId:'local-user'};
 try{
  let svc=openMissions(st.db,opts),m=svc.create(agent,create,'create'),mid=m.missionId;
  m=svc.revise(agent,mid,{expectedRevision:m.revision,expectedVersion:0,reason:'DAG',plan:{tasks:[{...plan.tasks[0],weight:.5},{id:'dependent',title:'Dependent',weight:.5,dependsOn:['t'],criteria:[{id:'manual',type:'human',description:'Review'}]}]}},'plan');
  m=svc.transition(agent,mid,{expectedRevision:m.revision,targetState:'executing',reason:'Start'},'exec');
  m=svc.transition(agent,mid,{expectedRevision:m.revision,targetState:'review',reason:'Review'},'review');
  const input={expectedRevision:m.revision,expectedPlanVersion:1,expectedPlanHash:m.plan.hash,taskId:'t',reason:'Verify exact predecessor'};
  assert.throws(()=>svc.acceptTask(agent,mid,input,'agent'),error('POLICY_DENIED'));
  assert.throws(()=>svc.acceptTask(user,mid,input,'missing'),error('INTEGRITY_FAILED'));
  assert.throws(()=>svc.acceptTask(user,mid,{...input,taskId:'dependent'},'dependency'),error('POLICY_DENIED'));
  const manual={expectedRevision:m.revision,planVersion:1,taskId:'dependent',criterionId:'manual',outcome:'passed',notes:'Reviewed'};
  live={...baseline,dirtyDigest:'c'.repeat(64)};
  assert.throws(()=>svc.recordManualEvidence(user,mid,manual,'stale-manual'),error('STALE_BASELINE'));
  live=baseline;
  assert.throws(()=>svc.recordManualEvidence(user,mid,{...manual,taskId:'t',criterionId:'exact'},'fake-tech'),error('POLICY_DENIED'));
  assert.equal(svc.checkCriterion(agent,mid,{expectedRevision:m.revision,planVersion:1,taskId:'t',criterionId:'exact'},'check').accepted,true);
  const accepted=svc.acceptTask(user,mid,input,'accept');
  assert.equal(accepted.receipt.nativeIndependentReviewVerified,false);assert.equal(accepted.receipt.writeAuthorized,false);
  assert.deepEqual(svc.acceptTask(user,mid,input,'accept'),accepted);
  m=accepted.mission;
  st.close();st=openStore(join(dir,'db'));svc=openMissions(st.db,opts);
  let resume=svc.resume(agent,mid);assert.deepEqual(resume.acceptedTaskIds,['t']);
  let strategy=planStrategy(resume,svc.results(agent,mid));assert.equal(strategy.tasks.find(x=>x.taskId==='t').state,'creator_accepted');assert.equal(strategy.tasks.find(x=>x.taskId==='dependent').state,'available_for_preparation');
  observed=hash('changed');assert.deepEqual(svc.resume(agent,mid).acceptedTaskIds,[]);
  observed=hash('good');live={...baseline,dirtyDigest:'c'.repeat(64)};assert.deepEqual(svc.resume(agent,mid).acceptedTaskIds,[]);
  live=baseline;
  const question=svc.openQuestion(agent,{missionId:mid,planVersion:1,taskId:'t',context:'Reopen predecessor decision',options:[{id:'a',label:'A',impact:'A'},{id:'b',label:'B',impact:'B'}],recommendation:'a',blocking:true},'question');
  assert.ok(question.questionId);assert.deepEqual(svc.resume(agent,mid).acceptedTaskIds,[]);
 }finally{st.close();rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50})}
});

test('CLOSE-06/09: sequential cooperative governor is enforced, not just a recommendation',()=>{
 const m={missionId:'m',projectId:'p',state:'executing',revision:1,scope,plan:{version:1,hash:'a'.repeat(64),tasks:[{...plan.tasks[0],weight:.5},{id:'other',title:'Other',weight:.5,dependsOn:[],criteria:[{id:'manual',type:'human',description:'Review'}]}]}};
 const d={delegationId:'d',taskId:'t',planVersion:1,state:'reserved'};
 const resume={mission:m,baselineChanged:false,blockingTaskIds:[],acceptedTaskIds:[],leaseReconciliation:[d]};
 const contract={planVersion:1,taskId:'other',readScope:['Assets/Player.cs'],writeScope:[]};
 let strategy=planStrategy(resume,[],[d]);
 assert.equal(strategy.cooperativeCapacity.activeOrUnreconciled,1);
 assert.equal(strategy.tasks.find(t=>t.taskId==='other').state,'awaiting_cooperative_slot');
 assert.throws(()=>guardMissionLease(resume,contract,strategy),error('POLICY_DENIED'));
 const released={...d,state:'cancelled'},next={...resume,leaseReconciliation:[released]};
 strategy=planStrategy(next,[],[released]);
 assert.equal(strategy.tasks.find(t=>t.taskId==='other').state,'available_for_preparation');
 assert.equal(guardMissionLease(next,contract,strategy),true);
});

test('RC5 mission resume shares one immutable observation with its diagnostics only',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  applyMigrations(db);
  const agent=ctx('project-1234567890abcdef');
  let reads=0;
  const missions=openMissions(db,{baselineFor:()=>{reads++;return baseline}});
  const mission=missions.create(agent,create,'create-for-rc5');
  reads=0;
  missions.resume(agent,mission.missionId);
  assert.equal(reads,1);
  missions.resume(agent,mission.missionId);
  assert.equal(reads,2);
 }finally{db.close();}
});
