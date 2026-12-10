import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeFoundationJob,verifyFoundationJobAuthority} from '../apps/local-service/services/foundation-job-authority.mjs';
const projectId='p',agent={projectId,kind:'project_agent',principalId:'agent:p'},user={projectId,kind:'local_user',principalId:'local-user'};
const proposalHash='a'.repeat(64),session={stage:'approval',approval:{proposalHash},proposal:{proposalHash}};
test('protected job authority is bound to the exact reviewed session and is not a payload flag',()=>{
 const job={jobKind:'revision',expectedProposalHash:proposalHash,payload:{baseProposalHash:proposalHash}};
 assert.throws(()=>authorizeFoundationJob(agent,job,session),{code:'POLICY_DENIED'});
 assert.throws(()=>verifyFoundationJobAuthority(projectId,job,session,null),{code:'POLICY_DENIED'});
 const receipt=authorizeFoundationJob(user,job,session);
 verifyFoundationJobAuthority(projectId,job,session,receipt);
 assert.throws(()=>verifyFoundationJobAuthority(projectId,job,{...session,approval:{proposalHash,changed:true}},receipt),{code:'REVISION_CONFLICT'});
 assert.throws(()=>verifyFoundationJobAuthority('other',job,session,receipt),{code:'REVISION_CONFLICT'});
 assert.equal(authorizeFoundationJob(agent,{...job,dryRun:true},session),null);
 assert.throws(()=>authorizeFoundationJob(agent,{jobKind:'recovery',payload:{historicalProjectIds:[]},dryRun:true},session),{code:'POLICY_DENIED'});
});
