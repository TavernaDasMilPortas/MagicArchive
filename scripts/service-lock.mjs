import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function getServiceLockPath(dataDir, { demo = false } = {}) {
  return join(dataDir, demo ? 'demo-service.lock' : 'service.lock');
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function readLiveServiceLock(dataDir, { demo = false } = {}) {
  const lockPath = getServiceLockPath(dataDir, { demo });
  if (!existsSync(lockPath)) return null;
  try {
    const info = JSON.parse(readFileSync(lockPath, 'utf8'));
    if (isProcessAlive(info?.pid)) {
      return { lockPath, ...info };
    }
    return null;
  } catch {
    return null;
  }
}

export function assertServiceStopped(dataDir, operation = 'operation') {
  if (!dataDir) return;
  for (const demo of [false, true]) {
    const live = readLiveServiceLock(dataDir, { demo });
    if (live) {
      throw new Error(`MagicArchive service is running (PID ${live.pid}, port ${live.port}); stop it before ${operation}`);
    }
  }
}

export function acquireServiceLock(dataDir, { demo = false, port } = {}) {
  mkdirSync(dataDir, { recursive: true });
  const lockPath = getServiceLockPath(dataDir, { demo });
  writeFileSync(lockPath, JSON.stringify({ pid: process.pid, port, demo, startedAt: new Date().toISOString() }, null, 2) + '\n');
  const release = () => {
    try {
      if (existsSync(lockPath)) {
        const cur = JSON.parse(readFileSync(lockPath, 'utf8'));
        if (cur?.pid === process.pid) rmSync(lockPath, { force: true });
      }
    } catch {
      // ignore cleanup errors on shutdown
    }
  };
  return { lockPath, release };
}
