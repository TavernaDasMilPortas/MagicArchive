import {createServer} from 'node:net';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// A probe is not a reservation. The launcher rechecks and the service's actual
// listen remains authoritative. Never terminate or interrogate a foreign service.
export async function probePilotPort(port){
 if(!Number.isInteger(port)||port<0||port>65535||port>0&&port<1024)throw Error('Invalid pilot port');
 return new Promise((resolveResult,reject)=>{
  const server=createServer();
  server.once('error',reject);
  server.listen({host:'127.0.0.1',port,exclusive:true},()=>{
   const selected=server.address().port;
   server.close(error=>error?reject(error):resolveResult(selected));
  });
 });
}
export async function selectPilotPort(preferred=47841,{allowAlternative=false,probe=probePilotPort}={}){
 if(!Number.isInteger(preferred)||preferred<1024||preferred>65535)throw Error('Invalid pilot port: expected 1024–65535');
 try{return {port:await probe(preferred),alternative:false};}
 catch(error){
  const code=error?.code??'UNKNOWN_BIND_ERROR';
  if(!allowAlternative||!['EADDRINUSE','EACCES','EPERM'].includes(code))throw Error('Pilot port '+preferred+' unavailable ('+code+'). No foreign process stopped. Choose another port or inspect Windows port reservations.');
  const port=await probe(0);
  if(!Number.isInteger(port)||port<1024||port>65535||port===preferred)throw Error('No distinct safe pilot port selected');
  return {port,alternative:true,preferred,reason:code};
 }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(await selectPilotPort(Number(process.argv[2]),{allowAlternative:process.argv[3]==='--allow-alternative'})));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
