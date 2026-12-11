import test from 'node:test';
import assert from 'node:assert/strict';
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
