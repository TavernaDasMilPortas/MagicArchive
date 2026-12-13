import {projectNotes} from './project-notes.mjs';
import {runLibraryTransfer} from './library-transfer.mjs';
import {argumentsFor} from './library-transfer-request.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function runNativeTransfer(input){
 if(['project-auto','project-list','project-preview','project-write'].includes(input?.action))return projectNotes(input);
 const {argv,...options}=argumentsFor(input);
 const result=runLibraryTransfer(argv,options);
 if(input.action==='export')return {action:'export',target:result.target,bundleManifest:result.bundleManifest,inventory:{databases:result.libraryManifest.databases.length,files:result.libraryManifest.files.length,bytes:result.libraryManifest.bytes,limitations:result.libraryManifest.limitations},sourcePreserved:true};
 return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==2)throw Error('Only a JSON request on stdin is supported');
  const chunks=[];let bytes=0;
  for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>128*1024)throw Error('Request exceeds limit');chunks.push(chunk);}
  const result=runNativeTransfer(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  process.stdout.write(JSON.stringify(result)+'\n');
 }catch(e){process.stderr.write(JSON.stringify({error:e.code??'TRANSFER_REJECTED',message:e.message})+'\n');process.exitCode=1;}
}
