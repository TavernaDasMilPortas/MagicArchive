import {expeditionDesk} from '../apps/local-service/services/expedition-desk.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openExpedition} from '../apps/local-service/services/expedition.mjs';
import {openExpeditionContributions} from '../apps/local-service/services/expedition-contributions.mjs';
import {openDelegations} from '../packages/project-kit/delegation/index.mjs';
import {openHumanIntents} from '../apps/local-service/services/human-intents.mjs';
import {normalizeMissionPlan} from '../packages/domain/missions.mjs';
import {createHash} from 'node:crypto';
const projectId='project-2222333344445555',agent={projectId,kind:'project_agent',principalId:'agent:'+projectId},user={projectId,kind:'local_user',principalId:'local-user'};
const sha=t=>createHash('sha256').update(t).digest('hex');
function fixture(){
 const root=mkdtempSync(join(tmpdir(),'ma-n4-')),db=new DatabaseSync(':memory:');applyMigrations(db);
 mkdirSync(join(root,'Assets','Combat'),{recursive:true});mkdirSync(join(root,'Assets','UI'),{recursive:true});
 writeFileSync(join(root,'Assets','Combat','A.cs'),'old');writeFileSync(join(root,'Assets','UI','B.cs'),'ui');
 const scope={included:['Assets'],excluded:[]};
 const task=(id,dependsOn,path,specialistId,mode='consultation')=>({id,title:'Task '+id,weight:1/3,dependsOn,criteria:[{id:'criterion-'+id,type:'human',description:'Review '+id}],work:{specialistId,mode,readScope:[path],writeScope:mode==='contribution'?[path]:[]}});
 const tasks=[task('a',[],'Assets/Combat/A.cs','mage-combat','contribution'),task('b',['a'],'Assets/Combat/A.cs','mage-combat'),task('c',[],'Assets/UI/B.cs','mage-ui')];
 const mission={missionId:'mission-n4',projectId,state:'executing',revision:1,planVersion:1,scope,plan:{version:1,hash:'a'.repeat(64),tasks}};
 const acceptedTaskIds=[],blockingTaskIds=[],authorityBlockedTaskIds=[];
 const missions={read:()=>mission,resume:()=>({mission,liveBaseline:{status:'observed',hash:'b'.repeat(64)},baselineChanged:false,acceptedTaskIds,blockingTaskIds,authorityBlockedTaskIds})};
 const delegations=openDelegations(db),catalogFor=()=>[{id:'mage-combat',role:'specialist',paths:['Assets/Combat'],state:'active',definition:{artifactKind:'agent_definition'}},{id:'mage-ui',role:'specialist',paths:['Assets/UI'],state:'active',definition:{artifactKind:'agent_definition'}}];
 const policyApprovals={guardTaskAuthority:()=>({authorized:true})};
 const expedition=openExpedition(db,{missions,delegations,policyApprovals,rootFor:()=>root,catalogFor});
 const contributions=openExpeditionContributions(db,{expedition,worktrees:{},rootFor:()=>root,missions,policyApprovals});
 const reserve=(id,key=id)=>expedition.reserve(agent,mission.missionId,{expectedSnapshotHash:expedition.inspect(agent,mission.missionId).snapshotHash,taskId:id,idempotencyKey:key});
 return {root,db,mission,missions,expedition,contributions,reserve,acceptedTaskIds,blockingTaskIds,close(){db.close();rmSync(root,{recursive:true,force:true});}};
}
test('N4 DAG: independent branches reserve separately, successor requires canonical acceptance, blockers remain local',()=>{
 const f=fixture();try{
  assert.deepEqual(f.expedition.inspect(agent,f.mission.missionId).readyTaskIds,['a','c']);
  f.blockingTaskIds.push('a');assert.deepEqual(f.expedition.inspect(agent,f.mission.missionId).readyTaskIds,['c']);
  f.blockingTaskIds.length=0;
  const a=f.reserve('a');assert.equal(a.writeAuthorized,false);assert.equal(a.reservation.managedBinding.sourceWriteAuthorized,false);
  assert.throws(()=>f.reserve('b'),{code:'POLICY_DENIED'});
  const c=f.reserve('c');assert.equal(c.reservation.taskId,'c');assert.equal(f.expedition.inspect(agent,f.mission.missionId).capacity.activeReservations,2);
 }finally{f.close();}
});
test('N4 contribution: immutable scope, exact preimage and local authorization; staging never writes source',()=>{
 const f=fixture();try{
  const {reservation:d}=f.reserve('a');
  const input={delegationId:d.delegationId,expectedLeaseRevision:d.revision,files:[{path:'Assets/Combat/A.cs',expectedBaseHash:sha('old'),content:'new'}],reason:'Review contribution',idempotencyKey:'patch'};
  assert.throws(()=>f.contributions.stage(agent,f.mission.missionId,{...input,idempotencyKey:'outside',files:[{path:'Assets/UI/B.cs',expectedBaseHash:sha('ui'),content:'foreign'}]}),{code:'SCOPE_DENIED'});
  const proposal=f.contributions.stage(agent,f.mission.missionId,input);
  assert.equal(proposal.writeAuthorized,false);
  assert.equal(f.contributions.stage(agent,f.mission.missionId,input).proposalId,proposal.proposalId);
  assert.equal(readFileSync(join(f.root,'Assets','Combat','A.cs'),'utf8'),'old');
  const preview=f.contributions.preview(agent,proposal.proposalId);
  assert.equal(preview.sourceWriteAuthorized,false);assert.equal(preview.files[0].before,'old');
  assert.throws(()=>f.contributions.apply(agent,{preview,projectId,state:'approved'}),{code:'POLICY_DENIED'});
  writeFileSync(join(f.root,'Assets','Combat','A.cs'),'changed');
  assert.throws(()=>f.contributions.preview(agent,proposal.proposalId),{code:'STALE_BASELINE'});
 }finally{f.close();}
});
test('N4 explicit work contract rejects foreign writes and duplicate casing',()=>{
 const f=fixture();try{
  const t=f.mission.plan.tasks[0],scope=f.mission.scope;
  assert.throws(()=>normalizeMissionPlan({tasks:[{...t,weight:1,work:{...t.work,writeScope:['Outside/A.cs']}}]},scope),{code:'SCOPE_DENIED'});
  assert.throws(()=>normalizeMissionPlan({tasks:[{...t,weight:1,work:{...t.work,writeScope:['Assets/Combat/A.cs','assets/combat/a.cs']}}]},scope));
 }finally{f.close();}
});
test('N4 Archmage is a primary-only selectable agent inheriting the selected model and MCP',()=>{
 const md=readFileSync(new URL('../plugins/antigravity/agents/magicarchive-archmage.md',import.meta.url),'utf8');
 assert.match(md,/^mainAgent: true$/m);assert.match(md,/^subagent: false$/m);assert.match(md,/^model: inherit$/m);assert.match(md,/^inheritMcp: true$/m);
});

test('RC5 compact guide uses persisted reservations and excludes full dossiers',()=>{
 const f=fixture();
 try{
  const guide=()=>expeditionDesk(agent,f.mission.missionId,{...f,missions:{...f.missions,results:()=>[]},brief:true});
  const first=guide();
  assert.deepEqual(Object.keys(first).sort(),['guide','missionId','projectId']);
  assert.equal(first.guide.action.taskId,'a');
  f.reserve('a');
  const next=guide();
  assert.equal(next.guide.action.taskId,'c');
  assert.notEqual(next.guide.digest,first.guide.digest);
  f.reserve('c');
  assert.equal(guide().guide.action.phase,'contribute');
 }finally{f.close();}
});

test('RC5 preflight rejects incomplete ownership and scopes before any reservation',()=>{
 const f=fixture();
 try{
  assert.equal(f.expedition.preflight(agent,f.mission),true);
  delete f.mission.plan.tasks[0].work;
  f.mission.plan.tasks[1].work.readScope=[];
  assert.throws(()=>f.expedition.preflight(agent,f.mission),e=>e.code==='INVALID_WORK_CONTRACT'&&e.details.invalid.length===2);
  assert.equal(f.db.prepare('SELECT count(*) n FROM delegations').get().n,0);
 }finally{f.close();}
});

test('RC5 suggests only mutually compatible tasks from the ready frontier',()=>{
 const f=fixture();
 try{
   const inspect=()=>f.expedition.inspect(agent,f.mission.missionId);
   assert.deepEqual(inspect().suggestedTaskIds,['a','c']);
   f.mission.plan.tasks[1].dependsOn=[];
   assert.equal(inspect().readyTaskIds.length,3);
   assert.ok(!inspect().suggestedTaskIds.includes('b'));
   f.reserve('a');
   assert.equal(inspect().tasks.find(t=>t.taskId==='b').state,'scope_conflict');
 }finally{f.close();}
});
