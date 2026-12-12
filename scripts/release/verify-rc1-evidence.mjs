import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {loadIndex,parseReceipt,buildTraceability} from '../traceability-v6.mjs';
import {evaluatePerformance} from '../benchmark-v6-gate.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const platforms=[{runner:'ubuntu-24.04',os:'linux'},{runner:'windows-latest',os:'win32'}];
export function validatePerformanceReport(report,{commit,runId,os}){
 assert.equal(report?.schemaVersion,1,'Performance schema');
 assert.equal(report.sourceCommit,commit,'Performance SHA mismatch');
 assert.equal(String(report.runId),String(runId),'Performance run mismatch');
 assert.equal(report.scope,'synthetic_disposable_fixture_not_host','Benchmark scope');
 assert.equal(report.measured?.environment?.os,os,'Benchmark platform mismatch');
 const gates=evaluatePerformance(report.measured);
 assert.deepEqual(report.gates,gates,'Performance gates differ from measured data');
 assert.equal(gates.passed,true,'Performance gates failed');
 return gates;
}
export function verifyRc1Evidence(directory,{commit,runId,index=loadIndex()}={}){
 if(!/^[a-f0-9]{40}$/.test(commit??'')||!/^\d+$/.test(String(runId??'')))throw Error('Exact CI commit and run ID required');
 const results=[];
 for(const {runner,os} of platforms){
  const traceDir=join(directory,'V6-traceability-'+runner),perfDir=join(directory,'V6-performance-'+runner);
  const raw=readFileSync(join(traceDir,'ma-test-receipt.ndjson')),trace=readFileSync(join(traceDir,'v6-traceability.json')),performance=readFileSync(join(perfDir,'v6-benchmark.json'));
  const receipt=parseReceipt(raw.toString('utf8'),{commit,runId});
  assert.equal(receipt.header.os,os,'Test platform mismatch');
  const rebuilt=buildTraceability(index,receipt);
  assert.deepEqual(JSON.parse(trace.toString('utf8')),rebuilt,'Traceability report differs from exact Git index and test receipt');
  assert.equal(rebuilt.requirementsWithObservedTest,108,'Missing associated test evidence');
  const report=JSON.parse(performance.toString('utf8'));
  validatePerformanceReport(report,{commit,runId,os});
  results.push({runner,os,counts:receipt.summary.counts,requirementsWithObservedTest:rebuilt.requirementsWithObservedTest,receiptSha256:sha(raw),traceabilitySha256:sha(trace),performanceSha256:sha(performance),performance:report.gates.checks});
 }
 return {schemaVersion:1,candidateTrack:'V6-RC2',sourceCommit:commit,runId:String(runId),state:'same_sha_test_evidence_verified',platforms:results,hostAcceptance:false,publicationAuthorized:false,limitations:['Associated test evidence is not proof of full semantic acceptance for every requirement.','Package verification and host/independent human acceptance are distinct gates.']};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const [dir,out]=process.argv.slice(2);
 if(!dir||!out)throw Error('Usage: verify-rc1-evidence.mjs <artifact directory> <output JSON>');
 const receipt=verifyRc1Evidence(dir,{commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID});
 writeFileSync(out,JSON.stringify(receipt,null,2)+'\n');
 console.log('RC1: test receipts, exact Git index, and measured performance verified on both platforms; no host acceptance.');
}
