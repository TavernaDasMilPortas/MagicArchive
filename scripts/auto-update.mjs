import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,statSync,realpathSync} from 'node:fs';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isProcessAlive,readLiveServiceLock,assertServiceStopped} from './service-lock.mjs';
import {verifyExtractedManifest,extractZipSafe,verifyPackageHash,applyUpdate,runLiveServiceHealthCheck} from './update.mjs';
import {createLibrarySnapshot} from './library-snapshot.mjs';
import {restoreBackup} from './restore.mjs';
import {fileURLToPath} from 'node:url';
const run=promisify(execFile);
export const REPO='TavernaDasMilPortas/MagicArchive';
const ACTIVE=new Set(['downloading','verifying','ready','stopping','backing_up','installing','restarting']);
export function isUpdateActive(job){return !!job&&ACTIVE.has(job.phase);}
export function parseVersion(v){const m=String(v).match(/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/);if(!m)return null;return {core:m.slice(1,4).map(Number),pre:m[4]?.split('.')??[]};}
export function compareVersion(a,b){const x=parseVersion(a),y=parseVersion(b);if(!x||!y)throw Error('Invalid release version');for(let i=0;i<3;i++)if(x.core[i]!==y.core[i])return Math.sign(x.core[i]-y.core[i]);if(!x.pre.length||!y.pre.length)return x.pre.length===y.pre.length?0:x.pre.length?-1:1;for(let i=0;i<Math.max(x.pre.length,y.pre.length);i++){const p=x.pre[i],q=y.pre[i];if(p===undefined||q===undefined)return p===undefined?-1:1;if(p===q)continue;const pn=/^\d+$/.test(p),qn=/^\d+$/.test(q);return pn&&qn?Math.sign(Number(p)-Number(q)):pn!==qn?(pn?-1:1):p<q?-1:1;}return 0;}
export function chooseRelease(releases,current,channel='stable'){
 if(!['stable','experimental'].includes(channel))throw Error('Invalid update channel');
 const candidates=[];
 for(const r of releases){
  const v=parseVersion(r.tag_name);if(!v||r.draft||(!r.prerelease&&v.pre.length)||((r.prerelease||v.pre.length)&&channel==='stable')||compareVersion(r.tag_name,current)<=0)continue;
  const version=r.tag_name.replace(/^v/,'');
  const zip=r.assets?.find(a=>a.name==='magicarchive-'+version+'-win-portable.zip'&&a.state==='uploaded');
  const sums=r.assets?.find(a=>a.name==='SHA256SUMS.txt'&&a.state==='uploaded');
  if(!zip||!sums||zip.size<=0||zip.size>250*1024*1024||sums.size>65536)continue;
  candidates.push({tag:r.tag_name,version,channel:r.prerelease?'experimental':'stable',notes:String(r.body??'').slice(0,6000),zipName:zip.name,size:zip.size,digest:typeof zip.digest==='string'&&/^sha256:[0-9a-f]{64}$/i.test(zip.digest)?zip.digest.slice(7):null});
 }
 return candidates.sort((a,b)=>compareVersion(b.version,a.version))[0]??null;
}
export function installedVersion(target){return JSON.parse(readFileSync(join(target,'package.json'),'utf8')).version;}
function gh(args,opts={}){return run('gh',args,{timeout:25000,maxBuffer:8*1024*1024,windowsHide:true,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1'},...opts});}
export function updateEligibility(target,data,{demo=false,platform=process.platform}={}){
 if(demo)return 'Modo demonstração';
 if(platform!=='win32')return 'Atualização gráfica disponível para pacote Windows portátil';
 if(existsSync(join(target,'.git'))||!existsSync(join(target,'SHA256SUMS.txt')))return 'Checkout de desenvolvimento: use Git ou instale o ZIP portátil';
 const rel=relative(realpathSync(target),realpathSync(data));if(rel===''||(!rel.startsWith('..')&&!isAbsolute(rel)))return 'Diretório de dados deve estar fora da instalação';
 return null;
}
export async function checkUpdates(target,data,channel='stable',opts={}){
 const version=installedVersion(target),reason=updateEligibility(target,data,opts);
 if(reason)return {version,available:null,reason};
 try{const {stdout}=await gh(['api','--hostname','github.com','repos/'+REPO+'/releases?per_page=100']);return {version,available:chooseRelease(JSON.parse(stdout),version,channel),reason:null};}
 catch{return {version,available:null,reason:'GitHub indisponível. Instale GitHub CLI e execute gh auth login com acesso ao repositório privado.'};}
}
const updateDir=data=>join(data,'updates');
const statusPath=data=>join(updateDir(data),'status.json');
const lockPath=data=>join(updateDir(data),'update.lock');
function ownsUpdate(data,id){try{return typeof id==='string'&&JSON.parse(readFileSync(lockPath(data),'utf8')).id===id&&updateStatus(data)?.id===id}catch{return false}}
function requireUpdateOwner(data,id){if(!ownsUpdate(data,id))throw Error('Update job ownership changed; recovery review required');}
function writeAtomic(path,value){const tmp=path+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(value),{mode:0o600});for(let i=0;i<5;i++){try{renameSync(tmp,path);return;}catch(err){if(i===4||!['EPERM','EBUSY','EACCES'].includes(err?.code)){try{rmSync(tmp,{force:true});}catch{}throw err;}const end=Date.now()+20;while(Date.now()<end){}}}}
export function updateStatus(data){try{return JSON.parse(readFileSync(statusPath(data),'utf8'));}catch{return null;}}
export function setUpdateStatus(data,job,phase,extra={}){const next={...job,...extra,phase,updatedAt:new Date().toISOString()};writeAtomic(statusPath(data),next);return next;}
export async function beginUpdate({target,data,port,channel,expectedTag,activeMissions=()=>false}){
 const reason=updateEligibility(target,data);if(reason)throw Error(reason);
 verifyExtractedManifest(target); // Never overwrite modified or untracked portable files.
 if(activeMissions())throw Error('Encerre as missões ativas antes de atualizar.');
 if(readLiveServiceLock(data,{demo:true}))throw Error('Encerre o serviço de demonstração antes de atualizar.');
 mkdirSync(updateDir(data),{recursive:true});
 if(existsSync(lockPath(data)))throw Error('Atualização em andamento ou recuperação pendente; consulte o estado.');
 const {available}=await checkUpdates(target,data,channel);
 if(!available||available.tag!==expectedTag)throw Error('Versão mudou ou não está disponível; verifique novamente.');
 if(activeMissions())throw Error('Uma missão iniciou durante a verificação.');
 const job={id:randomUUID(),from:installedVersion(target),to:available.version,tag:available.tag,phase:'downloading',startedAt:new Date().toISOString()};
 writeFileSync(lockPath(data),JSON.stringify({id:job.id}),{flag:'wx',mode:0o600});
 const dir=join(updateDir(data),job.id);
 try{
  mkdirSync(dir);const config=join(dir,'job.json');
  writeFileSync(config,JSON.stringify({target:resolve(target),data:resolve(data),port,parentPid:process.pid,job,release:available}),{mode:0o600});
  setUpdateStatus(data,job,'downloading');
  const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'--worker',config],{cwd:dir,detached:true,stdio:'ignore',windowsHide:true});
  child.on('error',()=>{if(!ownsUpdate(data,job.id))return;setUpdateStatus(data,job,'failed',{message:'Não foi possível iniciar o atualizador.'});if(ownsUpdate(data,job.id))rmSync(lockPath(data),{force:true});});
  child.unref();
  return job;
 }catch(e){rmSync(lockPath(data),{force:true});throw e;}
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,ms){const end=Date.now()+ms;while(Date.now()<end){const value=await fn();if(value)return value;await sleep(300);}throw Error('Tempo limite do atualizador');}
async function startService(target,data,port,version,jobId,{requireMaintenance=false}={}){
 const child=spawn(process.execPath,[join(target,'apps/local-service/server.mjs')],{cwd:target,detached:true,stdio:'ignore',windowsHide:true,env:{...process.env,MAGICARCHIVE_DATA:data,MAGICARCHIVE_PORT:String(port),MAGICARCHIVE_UPDATE_BOOT:jobId}});
 let spawnFailed=false;child.on('error',()=>{spawnFailed=true;});child.unref();
 try{
  await waitFor(async()=>{if(spawnFailed||child.exitCode!==null)throw Error('Serviço não iniciou');try{
    const token=readFileSync(join(data,'token'),'utf8').trim();
    const response=await fetch('http://127.0.0.1:'+port+'/api/status',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(1500)});
    if(!response.ok)return false;const j=await response.json();
    const lock=readLiveServiceLock(data);
    if(j.version!==version||lock?.pid!==child.pid||!Array.isArray(j.projects))return false;
    if(requireMaintenance){const m=j.maintenance;if(m?.protocol!==1||m.frozen!==true||m.jobId!==jobId||m.health?.integrity!==true||m.health?.foreignKeys!==0)throw Error('Maintenance boot proof unavailable');}
    const page=await fetch('http://127.0.0.1:'+port+'/',{signal:AbortSignal.timeout(1500)});return page.ok;
   }catch{return false;}},25000);
  return child;
 }catch(e){if(child.pid&&isProcessAlive(child.pid)){child.kill();await waitFor(()=>!isProcessAlive(child.pid),10000);}throw e;}
}
export async function runUpdateWorker(configPath,{download=null,_beforeActivate=null}={}){
 const {target,data,port,parentPid,job,release}=JSON.parse(readFileSync(configPath,'utf8'));
 const dir=resolve(configPath,'..');let stopped=false,backup=null,unsafe=false;
 requireUpdateOwner(data,job.id);
 let state={...job,workerPid:process.pid};const mark=(phase,extra={})=>{requireUpdateOwner(data,job.id);state=setUpdateStatus(data,state,phase,extra);};
 try{
  mark('downloading');
  if(download)await download(release,dir);else await gh(['release','download',release.tag,'--repo',REPO,'--pattern',release.zipName,'--pattern','SHA256SUMS.txt','--dir',dir],{timeout:180000});
  mark('verifying');
  const zip=join(dir,release.zipName);
  if(statSync(zip).size!==release.size)throw Error('Tamanho do pacote divergente');
  const checksum=readFileSync(join(dir,'SHA256SUMS.txt'),'utf8').split(/\r?\n/).map(x=>x.match(/^([a-f0-9]{64})\s+(.+)$/i)).find(x=>x&&x[2]===release.zipName)?.[1];
  if(!checksum||release.digest&&release.digest.toLowerCase()!==checksum.toLowerCase())throw Error('Checksum da release inválido');
  verifyPackageHash(zip,checksum);
  const staging=join(dir,'verify');extractZipSafe(zip,staging);verifyExtractedManifest(staging);
  if(installedVersion(staging)!==job.to)throw Error('Versão do pacote diverge da release');
  rmSync(staging,{recursive:true,force:true});
  mark('ready');
  await waitFor(()=>{requireUpdateOwner(data,job.id);const cur=updateStatus(data);if(cur.phase==='cancelled')throw Error('Atualização cancelada');return cur.phase==='stopping';},60000);
  await waitFor(()=>{requireUpdateOwner(data,job.id);return !isProcessAlive(parentPid)},60000);stopped=true;
  assertServiceStopped(data,'automatic update');
  verifyExtractedManifest(target);
  mark('backing_up');const snapshot=createLibrarySnapshot({dataDir:data,targetDir:join(dir,'library-snapshot')});backup=snapshot.sqliteDir;
  mark('installing');
  const result=await applyUpdate({zipPath:zip,expectedSha256:checksum,targetDir:target,dataDir:data,pruneManaged:true,healthCheck:async()=>{
    await runLiveServiceHealthCheck(target);
    mark('restarting');
    try{await startService(target,data,port,job.to,job.id,{requireMaintenance:true});}
    catch(e){try{assertServiceStopped(data,'rollback');restoreBackup({backupDir:backup,dataDir:data,confirm:true});}catch(restoreError){unsafe=true;throw restoreError;}throw e;}
  }});
  if(!result.updated){if(unsafe)throw Error('Restauração de dados requer intervenção');await startService(target,data,port,job.from,job.id);mark('rolled_back',{message:'Nova versão falhou na verificação; versão anterior restaurada.'});}
  else {if(_beforeActivate)await _beforeActivate();mark('completed',{activationEpoch:job.id,activatedAt:new Date().toISOString(),message:'Nova edição instalada. Revise a Fundação separadamente.',hostReviewRequired:true});}
 }catch(e){
  if(!ownsUpdate(data,job.id)){unsafe=true;throw e;}
  const phase=updateStatus(data)?.phase;
  if(stopped&&!unsafe&&!['installing','restarting'].includes(phase)){
   try{await startService(target,data,port,job.from,job.id);}catch{unsafe=true;}
  }else if(stopped&&['installing','restarting'].includes(phase))unsafe=true;
  mark(unsafe?'recovery_required':phase==='cancelled'?'cancelled':'failed',{message:String(e.message??e).slice(0,240),backupAvailable:!!backup});
 }finally{if(!unsafe&&ownsUpdate(data,job.id)&&['completed','rolled_back','failed','cancelled'].includes(updateStatus(data)?.phase))rmSync(lockPath(data),{force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))&&process.argv[2]==='--worker'&&process.argv[3])await runUpdateWorker(process.argv[3]);
