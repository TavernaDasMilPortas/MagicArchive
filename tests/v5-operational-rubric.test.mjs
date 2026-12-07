import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalEntityRubric} from '../packages/project-kit/foundation/operational-rubric.mjs';
test('V5 rubric rejects self-maintenance scope and duplicate scenarios without claiming runtime proof',()=>{
 const sp={id:'artifice-domain',role:'builder',paths:['.agents/plugins/magicarchive'],responsibilities:['Domain'],boundaries:['Explicit boundary'],systems:[]};
 const c={situation:'A',validAction:'read A',invalidAction:'assume A'};
 const sk={id:sp.id,whenToUse:['A'],whenNotToUse:['B'],concreteScenarios:[c,{...c,situation:'a'}],procedure:['inspect','verify'],acceptanceCriteria:['evidence'],requiredVerifications:['knowledge-integrity']};
 const bad=operationalEntityRubric({proposedSpecialists:[sp],proposedSkills:[sk]});
 assert.equal(bad.blockingCount,2);assert(bad.findings.some(f=>f.code==='V5_MANAGED_INFRASTRUCTURE_SCOPE'));assert(bad.findings.some(f=>f.code==='V5_DISTINCT_OPERATIONAL_SCENARIOS'));
 const good=operationalEntityRubric({proposedSpecialists:[{...sp,paths:['src/domain']}],proposedSkills:[{...sk,concreteScenarios:[c,{situation:'B',validAction:'test B',invalidAction:'skip B'}]}]});
 assert.equal(good.blockingCount,0);assert.equal(good.intellectualQuality,'requires_human_review');assert.equal(good.runtimeProof,'not_inferred');
});

test('V5 security-risk coverage requires reviewed records bound to both exact endpoint files',()=>{
 const c={id:'auth',claimRole:'security_risk',producer:{path:'client/Auth.cs'},consumer:{path:'server/Auth.cs'}};
 const p={knowledgeModel:{boundaryContracts:[c]},semanticReviewRecords:[]};
 assert.equal(operationalEntityRubric(p).blockingCount,1);
 const r={entityId:'boundary:auth',status:'limited',evidenceHashes:{'client/Auth.cs':'a'.repeat(64),'server/Auth.cs':'b'.repeat(64)}};
 assert.equal(operationalEntityRubric({...p,semanticReviewRecords:[r]}).blockingCount,1);
 assert.equal(operationalEntityRubric({...p,semanticReviewRecords:[{...r,status:'reviewed',evidenceHashes:{'client/Auth.cs':'a'.repeat(64)}}]}).blockingCount,1);
 assert.equal(operationalEntityRubric({...p,semanticReviewRecords:[{...r,status:'reviewed'}]}).blockingCount,0);
});
