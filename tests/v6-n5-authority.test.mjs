import test from 'node:test';
import assert from 'node:assert/strict';
import {readRule,mutationRule,authorizeMutation} from '../apps/local-service/services/http-authority.mjs';
test('N5.1: learning and history authority agrees with service boundaries',()=>{
 const agent={admin:false,project:'p'},creator={admin:true};
 for(const p of ['/api/v1/learning/curation/review','/api/v1/learning/curation/link','/api/v1/learning/curation/link-tool','/api/v1/learning/continuous-signals/propose','/api/v1/entity-history','/api/v1/entity-history/baseline-preview','/api/v1/entity-history/capture-baseline','/api/v1/entity-history/restore-preview']){
  assert.equal(mutationRule('POST',p).role,'local_user');assert.throws(()=>authorizeMutation(agent,'POST',p),/authority/i);assert.doesNotThrow(()=>authorizeMutation(creator,'POST',p));
 }
 for(const p of ['/api/v1/learning/curation/trace','/api/v1/entity-history/source']){
  assert.equal(readRule(p).role,'local_user');assert.throws(()=>authorizeMutation(agent,'GET',p),/authority/i);
 }
 for(const p of ['/api/v1/learning','/api/v1/learning/classify','/api/v1/learning/curation','/api/v1/entity-history','/api/v1/entity-history/genealogy']){
  assert.equal(readRule(p).role,'project_scoped');assert.doesNotThrow(()=>authorizeMutation(agent,'GET',p));
 }
 assert.equal(mutationRule('POST','/api/v1/learning/curation').role,'project_scoped');
});
