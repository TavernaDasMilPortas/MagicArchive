import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFingerprints,retainSemanticReviews} from '../packages/project-kit/foundation/semantic-review.mjs';
import {deriveOmittedSystems} from '../packages/project-kit/foundation/knowledge-model.mjs';
const system=id=>({id,rootPath:'src/'+id,fileCount:2,classification:'authored_candidate'});
const spec=id=>({id:'artifice-'+id,role:'builder',systems:[id],paths:['src/'+id]});
function fixture(){
 const systems=['a','b','c'].map(system),specialists=['a','b','c'].map(spec),dossiers=systems.map(s=>({systemId:s.id,paths:[s.rootPath],observedFacts:['baseline']})),skills=specialists.map(s=>({id:s.id,allowedScope:{paths:s.paths,systems:s.systems},requiredVerifications:['knowledge-integrity']}));
 const knowledgeModel={systems,specialists,dossiers,skills,dependencies:[{from:'a',to:'b',kind:'static_code_dependency'}],contracts:[],boundaryContracts:[],decrees:[],verifiers:[]};
 const p={knowledgeModel,semanticReviewPolicy:'guided_entities_v1',proposedSpecialists:specialists,systemDossiers:dossiers,proposedSkills:skills};
 p.semanticReviewRecords=[...reviewFingerprints(p)].map(([entityId,targetFingerprint])=>({entityId,targetFingerprint,evidenceHashes:{'src/a/file.ts':'fixed'}}));
 return p;
}
test('selective review invalidation retains unrelated record byte-for-byte and invalidates dependents',()=>{
 const old=fixture(),next=structuredClone(old);next.systemDossiers[1].observedFacts=['changed'];next.knowledgeModel.dossiers=next.systemDossiers;
 const impact=retainSemanticReviews(old,next);
 assert(impact.invalidated.includes('dossier:b'));
 assert(impact.invalidated.includes('skill:artifice-a'));
 assert(impact.invalidated.includes('artifice-b'));
 assert.deepEqual(impact.retained.find(r=>r.entityId==='skill:artifice-c'),old.semanticReviewRecords.find(r=>r.entityId==='skill:artifice-c'));
});
test('unknown model fields fail closed and removed reviews do not count',()=>{
 const old=fixture(),next=structuredClone(old);next.knowledgeModel.newSecuritySemantics=true;
 assert.equal(retainSemanticReviews(old,next).retained.length,0);
 next.proposedSkills=next.proposedSkills.filter(s=>s.id!=='artifice-c');
 assert(retainSemanticReviews(old,next).removed.includes('skill:artifice-c'));
});
test('resolved omission is derived from actual builder assignment and explicit scope, not a guardian',()=>{
 const model={systems:['a','b'].map(system),specialists:[spec('a'),{...spec('b'),role:'checker'}],omittedSystems:[{id:'a',reason:'old cap'},{id:'b',reason:'old cap'}]};
 assert.deepEqual(deriveOmittedSystems(model).map(s=>s.id),['b']);
 model.specialists[1].role='builder';model.specialists[1].paths=['src/b-other'];
 assert.deepEqual(deriveOmittedSystems(model).map(s=>s.id),['b']);
 model.specialists[1].paths=['src/b'];assert.deepEqual(deriveOmittedSystems(model),[]);
});
