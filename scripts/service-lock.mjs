import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync,renameSync,lstatSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID,createHash } from 'node:crypto';

export function getServiceLockPath(dataDir, { demo = false } = {}) {
  return join(dataDir, demo ? 'demo-service.lock' : 'service.lock');
}
export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (err) { return err?.code !== 'ESRCH'; } // Unknown/denied process status is not proof of death.
}

// Linux exposes boot and process start identity without running another program.
// Windows process creation time is read with a bounded, fixed system command.
// Unsupported or denied inspection stays unverified; no automatic PID-reuse deletion.
export function processFingerprint(pid) {
  if(!Number.isSafeInteger(pid)||pid<=0)return null;
  if(process.platform==='win32'){
    try{
      const system=process.env.SystemRoot??process.env.SYSTEMROOT;if(!system)return null;
      const r=spawnSync(join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-Command',`$p=Get-Process -Id ${pid} -ErrorAction Stop; [Console]::Write($p.StartTime.ToUniversalTime().Ticks.ToString([Globalization.CultureInfo]::InvariantCulture))`],{encoding:'utf8',timeout:8000,maxBuffer:8192,windowsHide:true,shell:false});
      return r.status===0&&/^\d{15,20}$/.test(r.stdout.trim())?'win-start:'+r.stdout.trim():null;
    }catch{return null;}
  }
  if(process.platform!=='linux')return null;
  try {
    const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    const stat = readFileSync('/proc/' + pid + '/stat', 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
    const start = fields[19]; // field 22, after PID and comm
    return boot && /^\d+$/.test(start ?? '') ? boot + ':' + start : null;
  } catch { return null; }
}

export function readLiveServiceLock(dataDir, { demo = false } = {}) {
  const lockPath = getServiceLockPath(dataDir, { demo });
  let raw;
  try { raw = readFileSync(lockPath, 'utf8'); }
  catch (err) {
    if (err?.code === 'ENOENT') return null;
    return { lockPath, status: 'recovery_required', reason: 'unreadable_lock' };
  }
  try {
    const info = JSON.parse(raw);
    if (!info || !Number.isSafeInteger(info.pid) || info.pid <= 0) throw Error('Invalid PID');
    const alive = isProcessAlive(info.pid);
    const fingerprint = alive ? processFingerprint(info.pid) : null;
    if (!alive || (info.processFingerprint && fingerprint && info.processFingerprint !== fingerprint)) {
      return { ...info, lockPath, status: 'recovery_required', reason: alive ? 'pid_identity_changed' : 'owner_not_running' };
    }
    return { ...info, lockPath, status: fingerprint && info.processFingerprint === fingerprint ? 'live' : 'live_identity_unverified' };
  } catch {
    return { lockPath, status: 'recovery_required', reason: 'invalid_lock' };
  }
}

export function assertServiceStopped(dataDir, operation = 'operation') {
  if (!dataDir) return;
  for (const demo of [false, true]) {
    const lock = readLiveServiceLock(dataDir, { demo });
    if (!lock) continue;
    if (lock.status === 'recovery_required') {
      throw Error('MagicArchive service lock requires recovery (' + lock.reason + '); inspect before ' + operation);
    }
    throw Error('MagicArchive service is running or identity is unverified (PID ' + lock.pid + ', port ' + lock.port + '); stop it before ' + operation);
  }
}

export function acquireServiceLock(dataDir, { demo = false, port } = {}) {
  mkdirSync(dataDir, { recursive: true });
  const lockPath = getServiceLockPath(dataDir, { demo });
  if(existsSync(lockPath+'.recovery'))throw Error('Service lock recovery in progress');
  const owner = { pid: process.pid, port, demo, bootId: randomUUID(),
    processFingerprint: processFingerprint(process.pid), startedAt: new Date().toISOString() };
  try {
    writeFileSync(lockPath, JSON.stringify(owner, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  } catch (err) {
    if (err?.code === 'EEXIST') throw Error('MagicArchive service lock already exists; stop the owner or inspect recovery');
    throw err;
  }
  const release = () => {
    try {
      const cur = JSON.parse(readFileSync(lockPath, 'utf8'));
      if (cur?.pid === owner.pid && cur?.bootId === owner.bootId) rmSync(lockPath);
    } catch {
      // Never remove a malformed, unreadable, or different owner's lock.
    }
  };
  return { lockPath, owner, release };
}

export function inspectOrphanLock(dataDir,{demo=false}={}){
 const path=getServiceLockPath(dataDir,{demo});
 const lock=readLiveServiceLock(dataDir,{demo});
 if(!lock)return {present:false,canArchive:false};
 let hash=null;try{if(lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink())hash=createHash('sha256').update(readFileSync(path)).digest('hex')}catch{}
 const staleReason=lock.reason==='owner_not_running'||lock.reason==='pid_identity_changed';
 return {present:true,status:lock.status,reason:lock.reason??null,pid:lock.pid??null,hash,canArchive:!!hash&&lock.status==='recovery_required'&&staleReason&&Number.isSafeInteger(lock.pid)};
}
// Explicit offline recovery of a provably dead or PID-reused owner only; preserve original
// bytes, never terminate any process. This is cooperative, not hostile OS CAS.
export function archiveOrphanLock(dataDir,{demo=false,expectedHash,confirm=false}={}){
 if(confirm!==true)throw Error('Explicit recovery confirmation required');
 const path=getServiceLockPath(dataDir,{demo}),guard=path+'.recovery';
 writeFileSync(guard,randomUUID(),{flag:'wx',mode:0o600});
 try{
  const proof=inspectOrphanLock(dataDir,{demo});
  const aliveSameOwner=proof.reason!=='pid_identity_changed'&&isProcessAlive(proof.pid);
  if(!proof.canArchive||proof.hash!==expectedHash||aliveSameOwner)throw Error('Lock changed or owner not provably dead');
  const destination=path+'.orphan-'+randomUUID();
  renameSync(path,destination);
  return {archived:true,archivePath:destination,hash:proof.hash,reason:proof.reason};
 }finally{rmSync(guard,{force:true})}
}
