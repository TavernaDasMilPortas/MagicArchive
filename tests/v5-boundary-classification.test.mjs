import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBoundaryContract,boundaryDescription} from '../packages/project-kit/foundation/boundary-contracts.mjs';
import {assertRevisionSchema} from '../packages/project-kit/foundation/revision-schema.mjs';
test('V5 classification makes risk explicit and rejects an invariant based only on a hypothesis',()=>{
 const c={id:'boundary-test',name:'Identity envelope',kind:'api_call',state:'observed_static',producer:{systemId:'client',path:'src/client.cs',symbol:'Call'},consumer:{systemId:'server',path:'server/auth.cs',symbol:'Resolve'},invariant:'Observed fallback; security not validated',evidenceRefs:['src/client.cs','server/auth.cs'],verification:{kind:'manual_runtime',notes:'Requires authorized isolated test'},claimRole:'security_risk',claimRationale:'Header input observed; authentication is unverified',claimVerification:'behavioral_test_required',riskHandling:'Investigate authenticated identity; do not preserve trust in raw header.'};
 assert.equal(validateBoundaryContract(c),c);assert(boundaryDescription(c).includes('security_risk'));assert(boundaryDescription(c).includes('do not preserve trust'));
 assert.throws(()=>validateBoundaryContract({...c,riskHandling:undefined}),/handling/);
 assert.throws(()=>validateBoundaryContract({...c,claimRole:'proposed_invariant',state:'hypothesis'}),/Hypothesis/);
 assert.doesNotThrow(()=>assertRevisionSchema({baseProposalHash:'x',summary:'classify',evidenceRefs:c.evidenceRefs,boundaryContractRefinements:[{action:'add',...c}]}));
});
