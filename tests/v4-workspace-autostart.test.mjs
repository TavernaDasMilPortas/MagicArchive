import test from 'node:test';
import assert from 'node:assert/strict';
import {companionProof,verifyLocalPilotCore} from '../scripts/pilot-workspace-autostart.mjs';
const c={projectId:'project-0000000000000001',sourceCommit:'a'.repeat(40),port:47841,token:'b'.repeat(64)};
const lock={status:'live_identity_unverified',port:c.port,bootId:'test-boot'};
test('local core proof verifies a fresh nonce and never sends bearer to an unknown listener',async()=>{
 let calls=0;
 const fetcher=async(url,opts)=>{calls++;assert.equal(opts.headers,undefined);assert.equal(opts.redirect,'error');const nonce=new URL(url).searchParams.get('nonce');return {ok:true,json:async()=>({proof:companionProof(c.token,{nonce,projectId:c.projectId,sourceCommit:c.sourceCommit,port:c.port,bootId:lock.bootId})})};};
 assert.equal(await verifyLocalPilotCore(c,lock,{fetcher}),true);
 assert.equal(await verifyLocalPilotCore(c,{...lock,port:1},{fetcher}),false);
 assert.equal(calls,1);
 assert.equal(await verifyLocalPilotCore(c,lock,{fetcher:async()=>({ok:true,json:async()=>({proof:'0'.repeat(64)})})}),false);
 assert.equal(await verifyLocalPilotCore(c,{...lock,status:'recovery_required'},{fetcher}),false);
 assert.equal(await verifyLocalPilotCore(c,lock,{fetcher:async()=>{throw Error('foreign listener')}}),false);
});
