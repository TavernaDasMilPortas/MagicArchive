import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compareProfilerSamples,compareProfilerFiles} from '../packages/portal-unity/profiler-samples.mjs';
const opts={scenario:'fixed-path',baselineRevision:'a'.repeat(40),candidateRevision:'b'.repeat(40)};
const context={unityVersion:'2021.3.4f1',platform:'WindowsEditor',scenePath:'Assets/Sample.unity',quality:'High',graphics:'Direct3D11',gpu:'fixture',cpu:'fixture',renderPipeline:'builtin',width:1280,height:720,vSync:1,targetFrameRate:60,cpuCount:8,memoryMB:16000,timeScale:1};
function sample(id,n){return {schemaVersion:1,origin:'local_unity_editor_play_mode',runId:id.repeat(32),startedUtc:'2026-01-01T00:00:00Z',endedUtc:'2026-01-01T00:00:03Z',sampleCount:120,frameDelta:120,context:{...context},mainThreadNanoseconds:Array(120).fill(n),gcAllocatedBytes:Array(120).fill(0)}}
test('P06 profiler comparison is descriptive, exact-condition and never acceptance',()=>{
 const a=sample('a',100),b=sample('b',90);
 const result=compareProfilerSamples(a,b,opts);
 assert.equal(result.status,'descriptive_comparison');assert.equal(result.delta.mainThreadMedianNs,-10);assert.equal(result.acceptance,false);
 assert.equal(compareProfilerSamples(a,a,opts).reason,'same_observation');
 assert.equal(compareProfilerSamples(a,{...b,context:{...context,width:1920}},opts).reason,'different_observation_conditions');
 assert.equal(compareProfilerSamples(a,{...b,mainThreadNanoseconds:[]},opts).reason,'invalid_or_incomplete_sample');
 assert.equal(compareProfilerSamples(a,{...b,mainThreadNanoseconds:Array(120).fill(0)},opts).reason,'invalid_or_incomplete_sample');
 assert.equal(compareProfilerSamples(a,b).status,'not_comparable');
});
test('P06 file evidence hashes actual bytes and malformed/unavailable samples fail closed',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-profile-'));
 try{
 const a=join(root,'a.json'),b=join(root,'b.json');
 writeFileSync(a,JSON.stringify(sample('a',100)));writeFileSync(b,JSON.stringify(sample('b',90)));
 const result=compareProfilerFiles(a,b,opts);
 assert.equal(result.status,'descriptive_comparison');assert.match(result.baselineHash,/^[a-f0-9]{64}$/);assert.notEqual(result.baselineHash,result.candidateHash);
 assert.equal(compareProfilerFiles(a,a,opts).reason,'same_observation_file');
 writeFileSync(b,'{');assert.equal(compareProfilerFiles(a,b,opts).status,'not_comparable');
 }finally{rmSync(root,{recursive:true,force:true})}
});
