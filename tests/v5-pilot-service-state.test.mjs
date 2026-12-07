import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {preparePilot} from '../scripts/pilot.mjs';
import {readPilotJson} from '../scripts/pilot-resume.mjs';
import {pilotServiceState} from '../scripts/pilot-service-state.mjs';
import {companionProof} from '../scripts/pilot-workspace-autostart.mjs';
test('pilot reopen reuses only verified Core, refuses unknown live owner and archives proven dead lock',async()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-v5-state-')),root=join(base,'project'),dataParent=join(base,'data'),installRoot=join(base,'dist'),verify=()=>({sourceCommit:'a'.repeat(40)});
 try{
  for(const d of [root,dataParent,installRoot])mkdirSync(d);
  const p=preparePilot({projectRoot:root,dataParent,installRoot,confirmDisposable:true,verify}),receipt=join(p.data,'pilot-receipt.json'),lock=join(p.data,'service.lock'),c=readPilotJson(p.config);
  const opts={installRoot,dataParent,verify,fetcher:async()=>({ok:false})};
  assert.equal((await pilotServiceState(receipt,opts)).mode,'start_required');
  writeFileSync(lock,JSON.stringify({pid:process.pid,port:p.port,bootId:'fixture'}));
  await assert.rejects(pilotServiceState(receipt,{...opts,recover:true}),/UNVERIFIED/);
  const fetcher=async url=>({ok:true,json:async()=>({proof:companionProof(c.token,{nonce:new URL(url).searchParams.get('nonce'),projectId:p.projectId,sourceCommit:c.sourceCommit,port:p.port,bootId:'fixture'})})});
  assert.equal((await pilotServiceState(receipt,{...opts,fetcher})).mode,'verified_reuse');
  const child=spawnSync(process.execPath,['-p','process.pid'],{encoding:'utf8'});assert.equal(child.status,0);
  writeFileSync(lock,JSON.stringify({pid:Number(child.stdout.trim()),port:p.port,bootId:'dead'}));
  const recovered=await pilotServiceState(receipt,{...opts,recover:true});assert.equal(recovered.mode,'start_required');assert(existsSync(recovered.recovered.archivePath));assert(!existsSync(lock));
 }finally{rmSync(base,{recursive:true,force:true});}
});
