import {relative} from 'node:path';
const pathFor=p=>p?relative(process.cwd(),p).replaceAll('\\','/'):null;
export default async function* (source){
 yield JSON.stringify({type:'header',schemaVersion:1,sourceCommit:process.env.GITHUB_SHA??null,runId:process.env.GITHUB_RUN_ID??null,os:process.platform,node:process.versions.node})+'\n';
 for await(const {type,data} of source){
  if(type==='test:summary'&&!data.file){
   yield JSON.stringify({type:'summary',success:data.success===true,counts:data.counts})+'\n';
  }else if((type==='test:pass'||type==='test:fail')&&data.file&&data.details?.type==='test'){
   const file=pathFor(data.file);
   if(!file.startsWith('tests/')||file.includes('/../'))continue;
   yield JSON.stringify({type:'test',file,name:data.name,line:data.line??null,status:data.skip?'skip':data.todo?'todo':type==='test:pass'?'pass':'fail'})+'\n';
  }
 }
}
