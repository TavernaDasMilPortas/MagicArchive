import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
import {evaluateReconnaissance} from '../packages/project-kit/foundation/reconnaissance.mjs';
import {compareDocumentSources} from '../packages/project-kit/foundation/document-review.mjs';

test('E09: later GDD opens stable review without rewriting baseline or asserting contradiction',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-later-gdd-'));
 try {
  mkdirSync(join(root,'src','player'),{recursive:true});
  writeFileSync(join(root,'src','player','player.ts'),'export class Player { health = 100; }');
  const discovery=discoverProject(root); const baseline={discovery}; const saved=JSON.stringify(baseline);
  mkdirSync(join(root,'docs')); const p=join(root,'docs','GDD.md');
  writeFileSync(p,'# Player\nPlayer has zero health.\n');
  const rec=evaluateReconnaissance(root,baseline);
  const item=rec.documentReview.items.find(d=>d.path==='docs/GDD.md');
  assert(item);assert.equal(item.state,'newly_observed');assert.equal(item.status,'review_required');
  assert.equal(item.current.confidence,'documented_only');assert.equal(item.contradiction,'not_assessed');
  assert.equal(item.writesAuthorized,false);assert.equal(item.current.sample.complete,true);
  assert.equal(item.current.sample.sha256.length,64);assert(item.current.evidenceIds.length>0);
  assert(rec.recommendations.some(r=>r.action==='review_documented_intention'&&r.reviewId===item.reviewId));
  assert.equal(JSON.stringify(baseline),saved);
  assert.equal(evaluateReconnaissance(root,baseline).documentReview.items.find(d=>d.path===item.path).reviewId,item.reviewId);
  assert.equal(compareDocumentSources(rec.currentDiscovery,discoverProject(root)).items.length,0);
  writeFileSync(p,'# Player\nPlayer has ten health.\n');
  assert.equal(compareDocumentSources(rec.currentDiscovery,discoverProject(root)).items[0].state,'changed_sample');
  rmSync(p);const removed=compareDocumentSources(rec.currentDiscovery,discoverProject(root));
  assert(removed.noLongerObserved.includes(item.path));assert.equal(removed.deletionInferred,false);
 } finally {rmSync(root,{recursive:true,force:true});}
});
test('E09: equal partial samples are not proof of unchanged document',()=>{
 const d={evidenceIndex:{docInsights:[{path:'docs/GDD.md',sourceSample:{sha256:'a'.repeat(64),bytes:64,complete:false}}]}};
 assert.equal(compareDocumentSources(d,d).items[0].state,'comparison_inconclusive');
 const legacy={evidenceIndex:{docInsights:[{path:'docs/GDD.md'}]}};
 assert.equal(compareDocumentSources(legacy,d).items[0].state,'provenance_unverified');
});
