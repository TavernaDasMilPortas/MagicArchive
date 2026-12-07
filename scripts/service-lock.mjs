import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync,renameSync,lstatSync } from 'node:fs';
import { join } from 'node:path';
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
// Other platforms conservatively treat identity as unverified, never permission to remove a lock.
export function processFingerprint(pid) {
  if (process.platform !== 'linux' || !Number.isSafeInteger(pid) || pid <= 0) return null;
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
 return {present:true,status:lock.status,reason:lock.reason??null,pid:lock.pid??null,hash,canArchive:!!hash&&lock.status==='recovery_required'&&lock.reason==='owner_not_running'&&Number.isSafeInteger(lock.pid)};
}
// Explicit offline recovery of a provably dead owner only; preserve original
// bytes, never terminate any process. This is cooperative, not hostile OS CAS.
export function archiveOrphanLock(dataDir,{demo=false,expectedHash,confirm=false}={}){
 if(confirm!==true)throw Error('Explicit recovery confirmation required');
 const path=getServiceLockPath(dataDir,{demo}),guard=path+'.recovery';
 writeFileSync(guard,randomUUID(),{flag:'wx',mode:0o600});
 try{
  const proof=inspectOrphanLock(dataDir,{demo});
  if(!proof.canArchive||proof.hash!==expectedHash||isProcessAlive(proof.pid))throw Error('Lock changed or owner not provably dead');
  const destination=path+'.orphan-'+randomUUID();
  renameSync(path,destination);
  return {archived:true,archivePath:destination,hash:proof.hash};
 }finally{rmSync(guard,{force:true})}
}
