import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {openStore} from '../apps/local-service/store.mjs';
import {openCoreImprovements} from '../apps/local-service/services/core-improvements.mjs';
import {openScriptorium} from '../packages/scriptorium/index.mjs';
test('G12: Core improvement binds real feature branch and research, human review never grants mutation',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-core-review-')),root=join(dir,'core');mkdirSync(root);
 const git=(...args)=>{const x=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(x.status,0,x.stderr);return x.stdout.trim()};
 const st=openStore(join(dir,'db'));try{
  git('init');git('config','user.email','fixture@example.invalid');git('config','user.name','Fixture');mkdirSync(join(root,'packages/domain'),{recursive:true});writeFileSync(join(root,'packages/domain/policy.mjs'),'export const x=1;');git('add','.');git('commit','-m','base');const base=git('rev-parse','HEAD');
  const branch='magicarchive-improvement/policy-review';git('checkout','-b',branch);writeFileSync(join(root,'packages/domain/policy.mjs'),'export const x=2;');git('add','.');git('commit','-m','proposal');const tip=git('rev-parse','HEAD');
  const user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={...user,kind:'project_agent',principalId:'agent:p'};
  const now=()=> '2026-01-01T12:00:00Z',scriptorium=openScriptorium(st.db,{now});scriptorium.configure(user,{expectedRevision:0,maxReserved:2});scriptorium.enqueue(user,{researchId:'research',question:'Investigate authorization changes',impact:5,units:1,validUntil:'2026-01-02T12:00:00Z'});
  scriptorium.transition(user,{researchId:'research',expectedRevision:1,action:'reserve'});scriptorium.transition(user,{researchId:'research',expectedRevision:2,action:'report',sources:[{url:'https://example.invalid/reference',title:'Fixture',version:null,license:null,publishedAt:null,accessedAt:now(),compatibility:'Unknown',finding:'Hypothesis'}]});
  const core=openCoreImprovements(st.db,{installRoot:root,scriptorium,now}),input={proposalId:'change',researchId:'research',branch,baseCommit:base,tipCommit:tip,objective:'Review policy',riskReview:'Security review required'};
  assert.throws(()=>core.propose(agent,input),{code:'POLICY_DENIED'});assert.throws(()=>core.propose(user,{...input,branch:'main'}),{code:'INVALID_INPUT'});
  const nested=openCoreImprovements(st.db,{installRoot:join(root,'packages'),scriptorium,now});
  assert.throws(()=>nested.propose(user,{...input,proposalId:'nested'}),{code:'SCOPE_DENIED'});
  const proposal=core.propose(user,input);assert.equal(proposal.evidence.tipCommit,tip);assert.deepEqual(proposal.evidence.securityPaths,['packages/domain/policy.mjs']);assert.equal(proposal.evidence.testsVerified,false);assert.equal(core.propose(user,input).proposalHash,proposal.proposalHash);
  const review={proposalId:'change',expectedRevision:1,expectedHash:proposal.proposalHash,decision:'recommend_independent_review',reason:'Human reviewed the diff'};
  assert.throws(()=>core.review(user,{...review,decision:'merge'}),{code:'POLICY_DENIED'});assert.throws(()=>core.review(agent,review),{code:'POLICY_DENIED'});
  const ok=core.review(user,review);assert.equal(ok.state,'human_reviewed_pending_independent_security');assert.equal(ok.policyMutationAuthorized,false);assert.equal(ok.mergeAuthorized,false);assert.deepEqual(core.review(user,review),ok);
  const next=core.propose(user,{...input,proposalId:'stale'});writeFileSync(join(root,'packages/domain/policy.mjs'),'export const x=3;');git('add','.');git('commit','-m','changed');
  assert.throws(()=>core.review(user,{...review,proposalId:'stale',expectedHash:next.proposalHash}),{code:'REVISION_CONFLICT'});
  assert.throws(()=>core.read({...user,projectId:'q'},'change'),{code:'NOT_FOUND'});
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
