import {relative} from 'node:path';
export const DISCOVERY_PROBE_PATH='packages/portal-unity/test-runner.mjs';
const normalize=p=>String(p??'').replaceAll('\\','/');
const pathFor=p=>p?normalize(relative(process.cwd(),p)):null;
// Node --test also treats test-*.mjs as test files. This production module
// has no declared tests; its auto-discovery success is a module-load probe,
// not behavioral evidence for a normative requirement.
export const isDiscoveryProbe=(file,name)=>file===DISCOVERY_PROBE_PATH&&normalize(name)===file;
export default async function* (source){
 yield JSON.stringify({type:'header',schemaVersion:1,sourceCommit:process.env.GITHUB_SHA??null,runId:process.env.GITHUB_RUN_ID??null,os:process.platform,node:process.versions.node})+'\n';
 for await(const {type,data} of source){
  if(type==='test:summary'&&!data.file){
   yield JSON.stringify({type:'summary',success:data.success===true,counts:data.counts})+'\n';
  }else if((type==='test:pass'||type==='test:fail')&&data.details?.type==='test'){
   const file=pathFor(data.file);
   const kind=file?.startsWith('tests/')&&!file.includes('/../')?'test':isDiscoveryProbe(file,data.name)?'file_probe':'unclassified';
   yield JSON.stringify({type:kind,file,name:data.name,line:data.line??null,status:data.skip?'skip':data.todo?'todo':type==='test:pass'?'pass':'fail'})+'\n';
  }
 }
}
