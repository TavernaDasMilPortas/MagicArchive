import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openEvaluations} from '../apps/local-service/services/evaluations.mjs';
import {openEntityHistory} from '../apps/local-service/services/entity-history.mjs';
import {openPromotionGate} from '../apps/local-service/services/promotion-gate.mjs';
import {workspaceInspection} from '../apps/local-service/services/workspace-inspection.mjs';
import {hash} from '../packages/domain/index.mjs';
function stage(data,p,v,text){
 const candidateId='mage',role='specialist',targetKind='skill',relativePath='.agents/skills/mage/SKILL.md',sha256=hash(text),baseHashes={};
 const packageHash=hash(JSON.stringify({candidateId,version:v,role,targetKind,baseHashes:[],files:[{relativePath,sha256}]}));
 const d=join(data,'staging',p,candidateId,'v'+v);mkdirSync(join(d,'files','.agents','skills','mage'),{recursive:true});writeFileSync(join(d,'files',relativePath),text);writeFileSync(join(d,'manifest.json'),JSON.stringify({projectId:p,candidateId,version:v,role,targetKind,baseHashes,files:[{relativePath,sha256}],packageHash}));return packageHash;
}
test('B08: exact lineage, replay, heldout gain, conflict and human review cannot grant automatic activation',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-gate-')),root=join(dir,'project'),data=join(dir,'data');mkdirSync(join(root,'.agents/skills/mage'),{recursive:true});
 const path='.agents/skills/mage/SKILL.md';writeFileSync(join(root,path),'baseline');
 const st=openStore(join(data,'db'));
 try{
 const user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent',principalId:'agent:p'};
 let changed=false;
 const worktrees={observePromotionVariant:(_ctx,x)=>({resourceId:x.resourceId,manifestHash:x.expectedManifestHash,missionId:'mission',commit:'a'.repeat(40),planHash:'b'.repeat(64),rootFingerprint:x.resourceId,skillHash:x.sha256,gitVisibleDigest:changed?'changed':'stable',criteriaHash:'c'.repeat(64)})};
 const history=openEntityHistory(st.db,data,{rootFor:()=>root,inspection:workspaceInspection(()=>root)}),evals=openEvaluations(st.db,data),svc=openPromotionGate(st.db,{history,evaluations:evals,worktrees});
 const s=evals.prepare(user,{expectedVersion:0,suite:{suiteId:'s',entityId:'mage',description:'fixed checks',cases:[{id:'d',split:'development',critical:true,path,check:'not_contains',expected:'bad'},{id:'h',split:'heldout',critical:true,path,check:'contains',expected:'good'}]}});
 const one=stage(data,'p',1,'baseline'),two=stage(data,'p',2,'good'),three=stage(data,'p',3,'good bad');
 const archive=(v,h,prev)=>history.register(user,{entityId:'mage',version:v,expectedLatestVersion:v-1,expectedHash:h,parents:prev?[{entityId:'mage',version:prev.version,snapshotHash:prev.snapshotHash}]:[],reason:'Archive'});
 const b=archive(1,one),c=archive(2,two,b);
 const trial=(v,h)=>evals.trial(user,{suiteId:s.suiteId,suiteVersion:s.version,candidateId:'mage',candidateVersion:v,expectedHash:h});
 const bt=trial(1,one),ct=trial(2,two),ref=a=>({entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash});
 const req={gateId:'g',baseline:ref(b),candidate:ref(c),baselineTrialId:bt.trialId,candidateTrialId:ct.trialId};
 assert.throws(()=>svc.prepare(agent,req),{code:'POLICY_DENIED'});
 const g=svc.prepare(user,req);assert.equal(g.evidence.staticEligible,true);assert.equal(g.promotionAuthorized,false);
 const review={gateId:g.gateId,expectedRevision:g.revision,expectedGateHash:g.gateHash,decision:'review_static_evidence',reason:'Reviewed'};
 assert.throws(()=>svc.review(agent,review),{code:'POLICY_DENIED'});
 writeFileSync(join(root,path),'human edit');assert.throws(()=>svc.review(user,review),{code:'REVISION_CONFLICT'});
 writeFileSync(join(root,path),'baseline');const done=svc.review(user,review);assert.equal(done.state,'static_reviewed_behavior_blocked');assert.equal(done.activationAuthorized,false);
 const bind=x=>({gateId:x.gateId,expectedRevision:x.revision,expectedGateHash:x.gateHash});
 const spec={...bind(done),worktrees:{baseline:{resourceId:'before',expectedManifestHash:'a'.repeat(64)},candidate:{resourceId:'after',expectedManifestHash:'b'.repeat(64)}},environment:{hostVersion:'fixture',model:'fixture',protocol:'Same task and isolated baseline; manual observation'},cases:[{id:'one',scenario:'Reproduce failure',expected:'No failure',critical:true},{id:'two',scenario:'Existing behavior',expected:'Preserve behavior',critical:false}]};
 assert.throws(()=>svc.requireInstall(user,{candidateId:'mage',packageHash:two}),{code:'POLICY_DENIED'});
 assert.throws(()=>svc.preregister(agent,spec),{code:'POLICY_DENIED'});
 assert.throws(()=>svc.preregister(user,{...spec,worktrees:{baseline:spec.worktrees.baseline,candidate:spec.worktrees.baseline}}),{code:'INVALID_INPUT'});
 const pre=svc.preregister(user,spec);assert.equal(pre.state,'behavior_preregistered');
 const evidence={...bind(pre),protocolHash:pre.behavior.protocolHash,confirmIndependentObservation:true,results:[{id:'one',baseline:{passed:false,observation:'Observed fixture failure'},candidate:{passed:true,observation:'Observed fixture pass'}},{id:'two',baseline:{passed:true,observation:'Baseline pass'},candidate:{passed:true,observation:'Candidate pass'}}]};
 assert.throws(()=>svc.recordBehavior(user,{...evidence,results:[evidence.results[0]]}),{code:'INVALID_INPUT'});
 const observed=svc.recordBehavior(user,evidence);assert.equal(observed.state,'behavior_recorded');assert.equal(observed.behavior.record.hostInvocationVerified,false);
 const approve={...bind(observed),receiptHash:observed.behavior.receiptHash,decision:'accept_for_local_install',reason:'Independently reviewed fixture observations'};
 changed=true;assert.throws(()=>svc.reviewBehavior(user,approve),{code:'STALE_BASELINE'});changed=false;
 const approved=svc.reviewBehavior(user,approve);assert.equal(approved.eligibleForLocalInstall,true);assert.equal(approved.activationAuthorized,false);
 assert.equal(svc.requireInstall(user,{candidateId:'mage',packageHash:two,gateId:approved.gateId,gateHash:approved.gateHash}).version,2);
 changed=true;assert.throws(()=>svc.requireInstall(user,{candidateId:'mage',packageHash:two,gateId:approved.gateId,gateHash:approved.gateHash}),{code:'STALE_BASELINE'});changed=false;
 const bad=archive(3,three,c),badTrial=trial(3,three);writeFileSync(join(root,path),'good');
 const rejected=svc.prepare(user,{...req,gateId:'bad',baseline:ref(c),candidate:ref(bad),baselineTrialId:ct.trialId,candidateTrialId:badTrial.trialId});
 assert(rejected.evidence.blockers.includes('critical_case_failed'));assert.equal(rejected.evidence.staticEligible,false);
 assert.throws(()=>svc.review(user,{...review,gateId:'bad',expectedGateHash:rejected.gateHash}),{code:'POLICY_DENIED'});
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
