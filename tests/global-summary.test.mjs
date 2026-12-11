import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openGlobalGuild} from '../apps/local-service/services/global-guild.mjs';
import {openEntityHistory} from '../apps/local-service/services/entity-history.mjs';
import {openEvaluations} from '../apps/local-service/services/evaluations.mjs';
import {prepareCandidate} from '../packages/project-kit/academy/staging.mjs';
test('G04: exact approved summary only, cross-project adoption and revocation without raw origin access',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-global-summary-')),data=join(dir,'data'),roots={projectAlpha:join(dir,'a'),projectBeta:join(dir,'b')};for(const root of Object.values(roots))mkdirSync(root);
 const st=openStore(join(data,'db'));
 try{
 const user=p=>({projectId:p,kind:'local_user',principalId:'local-user'}),a=user('projectAlpha'),b=user('projectBeta'),agent={...b,kind:'project_agent',principalId:'agent:projectBeta'};
 const history=openEntityHistory(st.db,data,{rootFor:p=>roots[p]}),evals=openEvaluations(st.db,data),guild=openGlobalGuild(st.db,{entityHistory:history,evaluations:evals,rootFor:p=>roots[p]});
 const id='private-mage',secret='PRIVATE_CANARY_NEVER_EXPORT';
 const {manifest}=prepareCandidate(data,a.projectId,roots[a.projectId],{candidateId:id,role:'builder',targetKind:'skill',title:'Private inventory',description:secret,competencies:['inventory'],paths:['Assets'],acceptance:['Inspect']},[]);
 const e=history.register(a,{entityId:id,version:1,expectedLatestVersion:0,expectedHash:manifest.packageHash,parents:[],reason:'Archive'});
 const path=e.files[0].path,suite=evals.prepare(a,{expectedVersion:0,suite:{suiteId:'s',entityId:id,description:'Checks',cases:[{id:'d',split:'development',critical:true,path,check:'not_contains',expected:'forbidden-xyz'},{id:'h',split:'heldout',critical:true,path,check:'exists'}]}});
 const trial=evals.trial(a,{suiteId:suite.suiteId,suiteVersion:1,candidateId:id,candidateVersion:1,expectedHash:manifest.packageHash});
 const g=guild.stage(a,{globalId:'inventory-principles',expectedVersion:0,source:{entityId:id,version:1,snapshotHash:e.snapshotHash},scope:{kind:'universal'},title:'Inventory design',summary:'Keep ownership explicit and review transitions.',competencies:['inventory'],license:'CC0-1.0',reviewedGeneralization:true});
 const req={globalId:g.globalId,version:1,expectedGlobalHash:g.globalHash,expectedRevision:0,trialId:trial.trialId,confirmPrivacyLicenseAndGeneralization:true};
 assert.throws(()=>guild.approveSummary(agent,req),{code:'POLICY_DENIED'});assert.throws(()=>guild.approveSummary(b,req),{code:'NOT_FOUND'});
 assert.throws(()=>guild.readSummary(agent,g.globalId,1),{code:'POLICY_DENIED'});
 const approved=guild.approveSummary(a,req);assert.equal(approved.state,'approved_summary');assert.equal(approved.competenceValidated,false);
 const adopt={globalId:g.globalId,version:1,expectedGlobalHash:g.globalHash,expectedApprovalHash:approved.approvalHash,expectedRevision:0,confirmLocalUse:true};
 assert.throws(()=>guild.adoptSummary(agent,adopt),{code:'POLICY_DENIED'});assert.throws(()=>guild.readSummary(agent,g.globalId,1),{code:'POLICY_DENIED'});
 guild.adoptSummary(b,adopt);
 for(const invalid of [{...agent,principalId:'agent:projectAlpha'},{...agent,principalId:undefined},{...b,principalId:'agent:projectBeta'}])assert.throws(()=>guild.readSummary(invalid,g.globalId,1),{code:'POLICY_DENIED'});
 const summary=guild.readSummary(agent,g.globalId,1),encoded=JSON.stringify(summary);
 for(const privateValue of [secret,'projectAlpha',id,e.snapshotHash,trial.trialId,manifest.packageHash])assert(!encoded.includes(privateValue));
 assert.equal(summary.summary,g.summary);assert.equal(summary.executionAuthorized,false);assert.equal(summary.competenceValidated,false);
 guild.revokeSummary(a,{globalId:g.globalId,version:1,expectedRevision:1,expectedApprovalHash:approved.approvalHash});
 assert.throws(()=>guild.readSummary(agent,g.globalId,1),{code:'POLICY_DENIED'});
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
