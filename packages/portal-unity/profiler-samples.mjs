import {createHash} from 'node:crypto';
import {openSync,fstatSync,readSync,closeSync,constants} from 'node:fs';
import {digest} from '../domain/commands.mjs';
const N=120,MAX=128*1024;
const contextKeys=['unityVersion','platform','scenePath','quality','graphics','gpu','cpu','renderPipeline','width','height','vSync','targetFrameRate','cpuCount','memoryMB','timeScale'];
const strKeys=contextKeys.slice(0,8);
const hex=/^[0-9a-f]{40}$/;
function invalid(reason){return {status:'not_comparable',reason,acceptance:false}}
function validate(report){
 if(!report||report.schemaVersion!==1||report.origin!=='local_unity_editor_play_mode'||!/^[a-f0-9]{32}$/.test(report.runId??'')||report.sampleCount!==N||!Number.isSafeInteger(report.frameDelta)||report.frameDelta<N)return false;
 const start=Date.parse(report.startedUtc),end=Date.parse(report.endedUtc);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>120000)return false;
 const c=report.context;
 if(!c||Object.keys(c).length!==contextKeys.length||!contextKeys.every(k=>Object.hasOwn(c,k)))return false;
 if(!strKeys.every(k=>typeof c[k]==='string'&&c[k].length>0&&c[k].length<=512))return false;
 if(!contextKeys.slice(8,-1).every(k=>Number.isSafeInteger(c[k])))return false;
 if(c.width<=0||c.height<=0||c.cpuCount<=0||c.memoryMB<=0||c.vSync<0||!Number.isFinite(c.timeScale)||c.timeScale<=0)return false;
 return ['mainThreadNanoseconds','gcAllocatedBytes'].every(k=>Array.isArray(report[k])&&report[k].length===N&&report[k].every(v=>Number.isSafeInteger(v)&&v>=(k==='mainThreadNanoseconds'?1:0)));
}
function describe(values){
 const s=values.slice().sort((a,b)=>a-b);
 return {median:(s[59]+s[60])/2,p95:s[Math.ceil(N*.95)-1],min:s[0],max:s[N-1]};
}
export function compareProfilerSamples(baseline,candidate,{scenario,baselineRevision,candidateRevision}={}){
 if(typeof scenario!=='string'||!scenario.trim()||scenario.length>128||!hex.test(baselineRevision??'')||!hex.test(candidateRevision??''))return invalid('explicit_scenario_and_git_revisions_required');
 if(!validate(baseline)||!validate(candidate))return invalid('invalid_or_incomplete_sample');
 if(baseline.runId===candidate.runId)return invalid('same_observation');
 if(digest(baseline.context)!==digest(candidate.context))return invalid('different_observation_conditions');
 const b={mainThreadNanoseconds:describe(baseline.mainThreadNanoseconds),gcAllocatedBytes:describe(baseline.gcAllocatedBytes)};
 const c={mainThreadNanoseconds:describe(candidate.mainThreadNanoseconds),gcAllocatedBytes:describe(candidate.gcAllocatedBytes)};
 return {status:'descriptive_comparison',scenario,baselineRevision,candidateRevision,
  revisionSource:'human_declared_not_verified',sampleSource:'local_export_not_authenticated',contextHash:digest(baseline.context),
  baseline:{runId:baseline.runId,...b},candidate:{runId:candidate.runId,...c},
  delta:{mainThreadMedianNs:c.mainThreadNanoseconds.median-b.mainThreadNanoseconds.median,gcMedianBytes:c.gcAllocatedBytes.median-b.gcAllocatedBytes.median},
  acceptance:false,limitations:['Editor-inclusive measurements, not Player benchmark.','Scenario, revisions and source authenticity are not independently verified.','Counters have independent sample windows; no per-frame correlation or causal attribution.','No automatic pass, ranking or promotion.']};
}
function readSample(path){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
 try{
  const before=fstatSync(fd);
  if(!before.isFile()||before.nlink!==1||before.size>MAX)throw Error('invalid_sample_file');
  const bytes=Buffer.alloc(before.size+1);
  // Use bounded reads even if the file grows concurrently.
  let offset=0;while(offset<bytes.length){const n=readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)break;offset+=n;}
  const raw=bytes.subarray(0,offset);
  const after=fstatSync(fd);
  if(raw.length>MAX||raw.length!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw Error('sample_changed');
  return {report:JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')),sha256:createHash('sha256').update(raw).digest('hex')};
 }finally{closeSync(fd)}
}
export function compareProfilerFiles(baselinePath,candidatePath,options){
 try{
  const b=readSample(baselinePath),c=readSample(candidatePath);
  if(b.sha256===c.sha256)return invalid('same_observation_file');
  return {...compareProfilerSamples(b.report,c.report,options),baselineHash:b.sha256,candidateHash:c.sha256};
 }catch{return invalid('sample_unavailable_or_changed')}
}
