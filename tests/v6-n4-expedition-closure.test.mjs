import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {digest} from '../packages/domain/commands.mjs';
import {normalizeMissionPlan} from '../packages/domain/missions.mjs';
import {evaluateAcceptance} from '../apps/local-service/services/acceptance.mjs';
import {auditUnityMetaPairing} from '../packages/portal-unity/coordination.mjs';
import {readNUnitSummary} from '../packages/portal-unity/test-runner.mjs';

const criterion={id:'play-tests',description:'Observed PlayMode test suite',type:'technical',check:{kind:'unity_test',mode:'PlayMode',minimumTests:2}};
const task={id:'a',title:'Contribution',weight:1,dependsOn:[],criteria:[criterion],work:{specialistId:'mage',mode:'contribution',readScope:['Assets'],writeScope:['Assets/A.cs']}};
const scope={included:['Assets'],excluded:[]};
test('N4 Unity criteria require contribution artifact and a nonempty minimum suite',()=>{
 assert.deepEqual(normalizeMissionPlan({tasks:[task]},scope).tasks[0].criteria[0],criterion);
 assert.throws(()=>normalizeMissionPlan({tasks:[{...task,work:{...task.work,mode:'consultation',writeScope:[]}}]},scope),{code:'INVALID_INPUT'});
 assert.throws(()=>normalizeMissionPlan({tasks:[{...task,criteria:[{...criterion,check:{...criterion.check,minimumTests:0}}]}]},scope),{code:'INVALID_INPUT'});
});
test('N4 acceptance gate rejects stale, incomplete, foreign and non-Core Unity receipts',()=>{
 const baseline={status:'observed',commit:'a'.repeat(40)},planHash='b'.repeat(64),reportHash='c'.repeat(64);
 const args={criterion,planHash,planVersion:1,missionId:'mission',taskId:'a',baseline,liveBaseline:baseline,scopeId:'scope'};
 const receipt={scopeId:'scope',missionId:'mission',taskId:'a',planVersion:1,planHash,criterionId:criterion.id,criterionHash:digest(criterion),baselineDigest:digest(baseline),issuer:'core-unity-nunit-v1',trustClass:'observed_authorized_unity_cli',coverage:{complete:true},artifact:{commit:baseline.commit,resourceId:'resource'},status:'passed',observedSha256:reportHash,unity:{commit:baseline.commit,resourceId:'resource',planHash,mode:'PlayMode',reportHash,authority:'local_user_authorized_cli_observation',summary:{total:2,passed:2,failed:0,skipped:0,inconclusive:0,verdict:'Passed'}}};
 assert.equal(evaluateAcceptance({...args,receipt}).accepted,true);
 for(const mutated of [{...receipt,issuer:'agent'},{...receipt,artifact:{...receipt.artifact,commit:'d'.repeat(40)}},{...receipt,unity:{...receipt.unity,summary:{...receipt.unity.summary,passed:1,skipped:1}}},{...receipt,unity:{...receipt.unity,summary:{...receipt.unity.summary,total:0,passed:0}}}])assert.equal(evaluateAcceptance({...args,receipt:mutated}).accepted,false);
 assert.equal(evaluateAcceptance({...args,receipt,liveBaseline:{...baseline,commit:'d'.repeat(40)}}).accepted,false);
});
test('N4 Unity strict metadata audit rejects missing files, duplicate GUIDs and truncated scans',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-n4-meta-'));try{
 mkdirSync(join(root,'Assets'));writeFileSync(join(root,'Assets','a.png'),'image');
 assert.equal(auditUnityMetaPairing(root,{requireAllAssets:true}).healthy,false);
 writeFileSync(join(root,'Assets','a.png.meta'),'guid: '+'a'.repeat(32)+'\n');
 assert.equal(auditUnityMetaPairing(root,{requireAllAssets:true}).healthy,true);
 writeFileSync(join(root,'Assets','b.png'),'image');writeFileSync(join(root,'Assets','b.png.meta'),'guid: '+'a'.repeat(32)+'\n');
 assert.equal(auditUnityMetaPairing(root,{requireAllAssets:true}).duplicateGuids.length,1);
 assert.equal(auditUnityMetaPairing(root,{maxFiles:1,requireAllAssets:true}).complete,false);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('N4 NUnit parser rejects fabricated aggregate and XML entity input',()=>{
 assert.throws(()=>readNUnitSummary(Buffer.from('<!DOCTYPE test-run [<!ENTITY x SYSTEM "file:///etc/passwd">]><test-run>&x;</test-run>')));
 assert.throws(()=>readNUnitSummary(Buffer.from('<test-run result="Passed" total="2" passed="2" failed="0" skipped="0" inconclusive="0"></test-run>')));
});
