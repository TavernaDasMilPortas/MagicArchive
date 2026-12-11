import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {loadIndex,buildTraceability,parseReceipt} from '../scripts/traceability-v6.mjs';
test('N7.A.14: all canonical IDs preserve source/test/host links without claiming acceptance',()=>{
 const index=loadIndex(),report=buildTraceability(index);
 assert.deepEqual(report.counts,{requirements:108,decisions:17,v6Decisions:14,proofs:30,close:24,crossCutting:24,corrections:27,blockers:6,journeys:19,regressions:12});
 assert.equal(report.requirementsWithObservedTest,0);
 assert.ok(report.groups.requirements.every(r=>r.sources.length&&r.tests.length&&r.hostAcceptance==='pending_phase_B'));
 assert.deepEqual(report.groups.blockers.filter(x=>x.acceptance==='provider_quota_only_excluded').map(x=>x.id),['BL03']);
 assert.deepEqual(report.groups.proofs.filter(x=>x.acceptance==='provider_quota_only_excluded').map(x=>x.id),['C23']);
 assert.ok(report.groups.corrections.find(x=>x.id==='F16').requirementIds.includes('P08'));
 assert.ok(report.groups.corrections.find(x=>x.id==='F21').externalNormativeReferences.includes('F00'));
 const bad={...index,links:{...index.links,requirementLinks:{...index.links.requirementLinks,J19:['NOPE']}}};
 assert.throws(()=>buildTraceability(bad),/Unlinked normative row J19/);
});
test('N7.A.14: receipt binding rejects wrong SHA, missing tests and failed summary',()=>{
 const header={type:'header',schemaVersion:1,sourceCommit:'a'.repeat(40),runId:'1',os:'linux'};
 const event={type:'test',file:'tests/release-provenance.test.mjs',name:'Synthetic example',line:1,status:'pass'};
 const summary={type:'summary',success:true,counts:{failed:0,cancelled:0,todo:0,passed:1,skipped:0}};
 const encode=rows=>rows.map(x=>JSON.stringify(x)).join('\n');
 assert.equal(parseReceipt(encode([header,event,summary]),{commit:header.sourceCommit,runId:'1'}).events.length,1);
 assert.throws(()=>parseReceipt(encode([header,event,summary]),{commit:'b'.repeat(40)}),/identity mismatch/);
 assert.throws(()=>parseReceipt(encode([header,summary])),/counts/);
 assert.throws(()=>parseReceipt(encode([header,event,{...summary,success:false}])),/not successful/);
 assert.throws(()=>buildTraceability(loadIndex(),parseReceipt(encode([header,event,summary]))),/No executed associated regression/);
});

test('N7.A.15 regression: real Node auto-discovered module and test events reconcile exactly without inflating behavioral coverage',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-test-receipt-'));
 const commit='a'.repeat(40),runId='123';
 const reporter=fileURLToPath(new URL('../scripts/test-support/traceability-reporter.mjs',import.meta.url));
 const receiptPath=join(root,'receipt.ndjson');
 try{
  // Use the actual reporter bytes at a relative ESM specifier, just like CI.
  // A native absolute path such as D:\\... is not a valid ESM URL on Windows,
  // and the temporary fixture may live on a different drive from the checkout.
  const fixtureReporter=join(root,'receipt-reporter.mjs');
  copyFileSync(reporter,fixtureReporter);
  assert.deepEqual(readFileSync(fixtureReporter),readFileSync(reporter));
  mkdirSync(join(root,'tests'));
  mkdirSync(join(root,'packages','portal-unity'),{recursive:true});
  writeFileSync(join(root,'packages','portal-unity','test-runner.mjs'),'export const probe = true;\n');
  writeFileSync(join(root,'tests','fixture.test.mjs'),[
   "import test,{describe,it} from 'node:test';",
   "test('ordinary',()=>{});",
   "test('skipped',{skip:'fixture'},()=>{});",
   "test('parent',async t=>{await t.test('child',()=>{});});",
   "describe('suite',()=>{it('inside suite',()=>{});});"
  ].join('\n'));
  // Node skips a recursive --test run with exit 0 if this marker is inherited.
  const env={...process.env,GITHUB_SHA:commit,GITHUB_RUN_ID:runId};
  delete env.NODE_TEST_CONTEXT;
  const child=spawnSync(process.execPath,['--test','--test-concurrency=2','--test-reporter=spec','--test-reporter-destination=stdout','--test-reporter=./receipt-reporter.mjs','--test-reporter-destination=receipt.ndjson'],{cwd:root,env,encoding:'utf8',timeout:30000,windowsHide:true});
  assert.equal(child.status,0,child.error?.message??child.stderr);
  assert.doesNotMatch(child.stderr,/skipping running files/);
  assert.match(child.stdout,/ordinary/);
  const raw=readFileSync(receiptPath,'utf8');
  const receipt=parseReceipt(raw,{commit,runId});
  assert.equal(receipt.summary.counts.passed,5);
  assert.equal(receipt.summary.counts.skipped,1);
  assert.equal(receipt.events.filter(x=>x.type==='test'&&x.status==='pass').length,4);
  const probe=receipt.events.find(x=>x.type==='file_probe');
  assert.equal(probe?.file,'packages/portal-unity/test-runner.mjs');
  const encode=rows=>rows.map(x=>JSON.stringify(x)).join('\n');
  const others=receipt.events.filter(x=>x!==probe);
  assert.throws(()=>parseReceipt(encode([receipt.header,...others,receipt.summary])),/counts/);
  assert.throws(()=>parseReceipt(encode([receipt.header,...others,{...probe,file:'packages/other/test-runner.mjs'},receipt.summary])),/unclassified/);
  assert.throws(()=>parseReceipt(encode([receipt.header,...others,{...probe,status:'skip'},receipt.summary])),/unclassified/);
  const fakeIndex={matrix:{requirements:[{id:'TEST',requirement:'probe cannot prove behavior',acceptance:'must fail',technicalOwner:['A'],proofIds:['C01'],historicalSourceReferences:[probe.file],historicalTestReferences:[probe.file]}]},links:{supplementalTestReferences:{},requirementLinks:{}},prior:{requirements:[]},blobs:new Map([[probe.file,'a'.repeat(40)]])};
  assert.throws(()=>buildTraceability(fakeIndex,receipt),/No executed associated regression/);
 }finally{rmSync(root,{recursive:true,force:true,maxRetries:6,retryDelay:100});}
});
