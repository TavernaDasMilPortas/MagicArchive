import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePermission} from '../apps/local-service/services/archive-permission.mjs';
import {validateOperationalSettings} from '../apps/local-service/services/operational-settings.mjs';
test('temporary authority is limited to verified closure and expires or can be revoked',()=>{
 const ctx={kind:'project_agent',principalId:'agent:p',projectId:'p'},m={state:'validated',revision:7,planVersion:1,plan:{hash:'x'},humanHomologation:{approved:true,actor:'local-user',missionRevision:7,planVersion:1,planHash:'x'}};
 const settings=validateOperationalSettings({autonomy:'custom',archiveUntil:5000,efficiency:'balanced',theme:'arcane',nativeParallelWorkers:2,defaultModel:{modelId:null,effort:null},specialistModels:[],taskModels:[]});
 const r={actor:'local-user',projectId:'p',settings,origin:'local_user_revision',at:new Date(0).toISOString(),recordHash:'abc',revision:2};
 assert.equal(archivePermission(ctx,r,m,2000).issuedBy,'local-user');
 assert.throws(()=>validateOperationalSettings({...settings,autonomy:'balanced'}));
 for(const [actor,record,mission,time] of [[ctx,r,m,5000],[ctx,r,{...m,revision:8}],[ctx,r,{...m,plan:{hash:'other'}}],[ctx,{...r,projectId:'q'},m],[ctx,r,{state:'validated'}],[ctx,r,{...m,state:'review'}],[ctx,{...r,settings:{...settings,archiveUntil:null}},m],[{...ctx,principalId:'agent:q'},r,m]])assert.equal(archivePermission(actor,record,mission,time??2000),null);
});
