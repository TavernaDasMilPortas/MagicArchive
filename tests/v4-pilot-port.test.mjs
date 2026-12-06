import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {selectPilotPort,probePilotPort} from '../scripts/pilot-port.mjs';
test('occupied loopback port chooses another only with consent; foreign listener survives',async()=>{
 const owner=createServer();
 await new Promise((r,j)=>{owner.once('error',j);owner.listen(0,'127.0.0.1',r);});
 try{
 const port=owner.address().port;
 await assert.rejects(selectPilotPort(port),/EADDRINUSE|EACCES|EPERM/);
 const selected=await selectPilotPort(port,{allowAlternative:true});
 assert.equal(selected.alternative,true);assert.notEqual(selected.port,port);assert(owner.listening);
 }finally{await new Promise(r=>owner.close(r));}
});
test('reserved port is distinguished from unknown failure; alternative selected only for bind conflict',async()=>{
 const calls=[];const probe=async p=>{calls.push(p);if(p)throw Object.assign(Error('reserved'),{code:'EACCES'});return 38111;};
 assert.deepEqual(await selectPilotPort(47841,{allowAlternative:true,probe}),{port:38111,alternative:true,preferred:47841,reason:'EACCES'});
 assert.deepEqual(calls,[47841,0]);
 await assert.rejects(selectPilotPort(47841,{allowAlternative:true,probe:async()=>{throw Object.assign(Error('other'),{code:'EINVAL'});}}),/EINVAL/);
 await assert.rejects(probePilotPort(-1),/Invalid/);
});
