import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,cpSync,rmSync,existsSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {buildRelease,createZipArchive} from '../scripts/release/build-release.mjs';
import {runUpdateWorker,setUpdateStatus,updateStatus,installedVersion} from '../scripts/auto-update.mjs';
import {readLiveServiceLock,isProcessAlive} from '../scripts/service-lock.mjs';
import {openStore} from '../apps/local-service/store.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
async function until(fn,ms=20000){const deadline=Date.now()+ms;while(Date.now()<deadline){if(await fn())return;await sleep(100);}throw Error('Fixture timeout');}
async function freePort(){const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;await new Promise(r=>s.close(r));return p;}
function bundle(source,dir,version,bad=false){
 const stage=join(dir,'stage');cpSync(source,stage,{recursive:true});
 const pkg=JSON.parse(readFileSync(join(stage,'package.json'),'utf8'));pkg.version=version;writeFileSync(join(stage,'package.json'),JSON.stringify(pkg)+'\n');
 if(bad){const p=join(stage,'apps/local-service/server.mjs');const text=readFileSync(p,'utf8');const anchor="mkdirSync(data, { recursive: true });";assert.ok(text.includes(anchor));writeFileSync(p,text.replace(anchor,anchor+"\nif(existsSync(join(data,'fixture-bad-boot')))throw Error('Intentional migration startup failure');"));}
 const manifest=join(stage,'SHA256SUMS.txt');
 const lines=readFileSync(manifest,'utf8').trimEnd().split(/\r?\n/).map(line=>{const m=line.match(/^([a-f0-9]{64})\s+(.+)$/i);assert.ok(m);return sha(join(stage,m[2]))+'  '+m[2];});
 writeFileSync(manifest,lines.join('\n')+'\n');
 const zipName='magicarchive-'+version+'-win-portable.zip',zip=join(dir,zipName);createZipArchive(stage,zip);
 const sums=join(dir,'SHA256SUMS.txt');writeFileSync(sums,sha(zip)+'  '+zipName+'\n');
 return {zip,sums,release:{tag:'v'+version,version,zipName,size:statSync(zip).size,digest:sha(zip)}};
}
async function status(port,data){try{const token=readFileSync(join(data,'token'),'utf8').trim();const res=await fetch('http://127.0.0.1:'+port+'/api/status',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(1000)});return res.ok?await res.json():null;}catch{return null;}}
test('portable update restarts a real service and preserves project knowledge; failed next boot rolls back', {timeout:240000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-upgrade-'));
 const data=join(dir,'data'),project=join(dir,'project');mkdirSync(data);mkdirSync(join(project,'.agents/skills/mage'),{recursive:true});
 const learned=join(project,'.agents/skills/mage/SKILL.md');writeFileSync(learned,'User learned: do not reorder initialization\n');
 const store=openStore(join(data,'events.sqlite'));store.db.exec('CREATE TABLE IF NOT EXISTS foundation_learning_archives(project_id TEXT,archive_id TEXT,body TEXT,PRIMARY KEY(project_id,archive_id))');store.db.prepare('INSERT INTO foundation_learning_archives VALUES(?,?,?)').run('p','prior','{"note":"prior learning"}');store.close();
 const port=await freePort();
 const initial=buildRelease({outDir:join(dir,'initial'),dryRun:true,zip:false});const target=initial.stageDir;
 const oldVersion=installedVersion(target);
 let child;
 try{
  child=spawn(process.execPath,[join(target,'apps/local-service/server.mjs')],{cwd:target,stdio:'ignore',env:{...process.env,MAGICARCHIVE_DATA:data,MAGICARCHIVE_PORT:String(port),MAGICARCHIVE_UPDATE_BOOT:''}});
  await until(async()=> (await status(port,data))?.version===oldVersion);
  async function update(version,bad=false){
   const fixture=bundle(target,join(dir,'bundle-'+version),version,bad);
   const lock=readLiveServiceLock(data);assert.ok(lock);
   const job={id:randomUUID(),from:installedVersion(target),to:version,tag:'v'+version,phase:'downloading',startedAt:new Date().toISOString()};
   const jobDir=join(data,'updates',job.id);mkdirSync(jobDir,{recursive:true});
   writeFileSync(join(data,'updates','update.lock'),JSON.stringify({id:job.id}),{flag:'wx'});
   const cfg=join(jobDir,'job.json');writeFileSync(cfg,JSON.stringify({target,data,port,parentPid:lock.pid,job,release:fixture.release}));
   setUpdateStatus(data,job,'downloading');
   await runUpdateWorker(cfg,{download:async(_,dest)=>{copyFileSync(fixture.zip,join(dest,fixture.release.zipName));copyFileSync(fixture.sums,join(dest,'SHA256SUMS.txt'));},_beforeActivate:async()=>{
    const health=await status(port,data);assert.equal(health.maintenance.frozen,true);assert.equal(health.maintenance.health.integrity,true);
    const token=readFileSync(join(data,'token'),'utf8').trim();
    const frozen=await fetch('http://127.0.0.1:'+port+'/api/snapshot?project=p',{headers:{Authorization:'Bearer '+token}});assert.equal(frozen.status,503);
    const write=await fetch('http://127.0.0.1:'+port+'/api/events',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({eventType:'run.started',eventId:'forbidden',projectId:'p',source:'agent'})});assert.equal(write.status,503);
   }});
   return updateStatus(data);
  }
  const newer='0.8.3';
  const result=await update(newer);assert.equal(result.phase,'completed',JSON.stringify(result));assert.equal(result.activationEpoch,result.id);assert.equal((await status(port,data)).version,newer);assert.equal(installedVersion(target),newer);
  assert.equal(readFileSync(learned,'utf8'),'User learned: do not reorder initialization\n');
  let db=new DatabaseSync(join(data,'events.sqlite'),{readOnly:true});assert.equal(JSON.parse(db.prepare('SELECT body FROM foundation_learning_archives WHERE archive_id=?').get('prior').body).note,'prior learning');db.close();
  writeFileSync(join(data,'fixture-bad-boot'),'1');
  const rollback=await update('0.8.4',true);assert.equal(rollback.phase,'rolled_back',JSON.stringify(rollback));assert.equal(installedVersion(target),newer);assert.equal((await status(port,data)).version,newer);
  db=new DatabaseSync(join(data,'events.sqlite'),{readOnly:true});assert.equal(JSON.parse(db.prepare('SELECT body FROM foundation_learning_archives WHERE archive_id=?').get('prior').body).note,'prior learning');db.close();
  assert.equal(readFileSync(learned,'utf8'),'User learned: do not reorder initialization\n');
  assert.equal(existsSync(join(data,'updates','update.lock')),false);
 }finally{
  const lock=readLiveServiceLock(data);if(lock?.pid&&lock.pid!==process.pid){try{process.kill(lock.pid);await until(()=>!isProcessAlive(lock.pid),10000);}catch{}}
  if(child?.pid&&isProcessAlive(child.pid)){child.kill();await until(()=>!isProcessAlive(child.pid),10000).catch(()=>{});}
  rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});
