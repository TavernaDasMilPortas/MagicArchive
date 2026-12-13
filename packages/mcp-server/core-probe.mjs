import {parentPort,workerData} from 'node:worker_threads';
import {computeRuntimeFingerprint} from '../../scripts/setup-runtime.mjs';
import {readLiveServiceLock,inspectOrphanLock} from '../../scripts/service-lock.mjs';

// Windows process creation time and runtime hashing involve blocking I/O.
const {dataDir,root}=workerData;
const lock=readLiveServiceLock(dataDir);
parentPort.postMessage({
  lock, fingerprint:computeRuntimeFingerprint(root),
  orphan:lock?.status==='recovery_required'?inspectOrphanLock(dataDir):null
});
