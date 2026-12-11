import test from 'node:test';import assert from 'node:assert/strict';import {compareVersion,chooseRelease,updateEligibility} from '../scripts/auto-update.mjs';
const release=(version,pre=false,extra={})=>({tag_name:'v'+version,id:1,prerelease:pre,draft:false,body:'notes',assets:[{id:2,name:'magicarchive-'+version+'-win-portable.zip',state:'uploaded',size:100},{name:'SHA256SUMS.txt',state:'uploaded',size:100}],...extra});
test('version comparison and release channel do not offer downgrades, drafts or incomplete bundles',()=>{assert.equal(compareVersion('0.8.10','0.8.2'),1);assert.equal(compareVersion('0.8.2-rc.2','0.8.2-rc.10'),-1);assert.equal(compareVersion('0.8.2','0.8.2-rc.1'),1);const releases=[release('0.9.0-rc.1',true),release('0.8.3'),release('1.0.0',false,{draft:true}),release('2.0.0',false,{assets:[]})];assert.equal(chooseRelease(releases,'0.8.2').version,'0.8.3');assert.equal(chooseRelease(releases,'0.8.2','experimental').version,'0.9.0-rc.1');assert.equal(chooseRelease(releases,'1.0.0'),null);assert.match(updateEligibility(process.cwd(),'/tmp/data',{platform:'linux'}),/Windows/);});


test('N7.A.10: stale updater cannot replace another job status or release its lock',async()=>{
 const {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync}=await import('node:fs');const {join}=await import('node:path');const {tmpdir}=await import('node:os');
 const {runUpdateWorker,setUpdateStatus}=await import('../scripts/auto-update.mjs');
 const dir=mkdtempSync(join(tmpdir(),'ma-update-owner-'));try{
  const data=join(dir,'data'),updates=join(data,'updates');mkdirSync(updates,{recursive:true});
  const job={id:'old',from:'0.8.2',to:'0.8.3',phase:'downloading'},other={id:'new',phase:'downloading'};
  const lock=join(updates,'update.lock'),status=join(updates,'status.json'),cfg=join(dir,'job.json');
  writeFileSync(cfg,JSON.stringify({target:dir,data,port:47831,parentPid:process.pid,job,release:{}}));
  writeFileSync(lock,JSON.stringify({id:other.id}));setUpdateStatus(data,other,'downloading');
  let called=0;const reject=()=>runUpdateWorker(cfg,{download:async()=>{called++}});
  const before=readFileSync(status,'utf8'),lockBefore=readFileSync(lock,'utf8');
  await assert.rejects(reject(),/Update job ownership changed/);assert.equal(called,0);
  assert.equal(readFileSync(status,'utf8'),before);assert.equal(readFileSync(lock,'utf8'),lockBefore);
  // Ownership changes while an awaited download is outstanding.
  writeFileSync(lock,JSON.stringify({id:job.id}));setUpdateStatus(data,job,'downloading');
  let replacedStatus;
  await assert.rejects(runUpdateWorker(cfg,{download:async()=>{writeFileSync(lock,lockBefore);setUpdateStatus(data,other,'downloading');replacedStatus=readFileSync(status,'utf8')}}),/Update job ownership changed/);
  assert.equal(readFileSync(status,'utf8'),replacedStatus);assert.equal(readFileSync(lock,'utf8'),lockBefore);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
