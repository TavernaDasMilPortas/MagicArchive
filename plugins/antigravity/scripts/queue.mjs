import { mkdirSync, writeFileSync, renameSync, readdirSync, readFileSync, unlinkSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const DEFAULT_MAX_FILES = 2000;
const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;
const DEFAULT_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

function isQueueEventFile(name) {
  return name.endsWith('.json') && !name.endsWith('.meta.json');
}

function measureQueue(dir) {
  let files = 0;
  let totalBytes = 0;
  for (const name of readdirSync(dir)) {
    if (!isQueueEventFile(name)) continue;
    files++;
    try {
      totalBytes += statSync(join(dir, name)).size;
    } catch {
      // Ignore concurrent deletion during drain
    }
  }
  return { files, totalBytes };
}

function sanitizeEvent(event, clockSkewMaxMs, nowMs) {
  if (!event || typeof event !== 'object' || Array.isArray(event) || event.occurredAt === undefined) {
    return event;
  }
  const parsed = typeof event.occurredAt === 'string' ? Date.parse(event.occurredAt) : NaN;
  if (Number.isFinite(parsed) && Math.abs(parsed - nowMs) <= clockSkewMaxMs) {
    return event;
  }
  const payload = event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)
    ? { ...event.payload }
    : {};
  payload.clockSkewAdjusted = true;
  if (typeof event.occurredAt === 'string' && event.occurredAt.length <= 64) {
    payload.rawOccurredAt = event.occurredAt;
  }
  return {
    ...event,
    occurredAt: new Date(nowMs).toISOString(),
    payload
  };
}

export function enqueue(dir, event, opts = {}) {
  mkdirSync(dir, { recursive: true });
  const maxFiles = opts.maxFiles ?? DEFAULT_MAX_FILES;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const clockSkewMaxMs = opts.clockSkewMaxMs ?? DEFAULT_CLOCK_SKEW_MS;
  const nowMs = opts.now ?? Date.now();
  const { files, totalBytes } = measureQueue(dir);
  const normalized = sanitizeEvent(event, clockSkewMaxMs, nowMs);
  const serialized = JSON.stringify(normalized);
  if (serialized === undefined) throw new Error('Event is not JSON-serializable');
  if (files >= maxFiles || totalBytes + Buffer.byteLength(serialized, 'utf8') > maxBytes) {
    throw new Error('Queue disk limit reached');
  }
  const name = randomUUID();
  const temp = join(dir, name + '.tmp');
  writeFileSync(temp, serialized, { flag: 'wx' });
  renameSync(temp, join(dir, name + '.json'));
  return { file: name + '.json' };
}

export function drain(dir, accept, opts = {}) {
  mkdirSync(dir, { recursive: true });
  const maxRetries = opts.maxRetries ?? 3;
  const baseBackoffMs = opts.baseBackoffMs ?? 250;
  const batchSize = opts.batchSize ?? 200;
  const now = opts.now ?? Date.now();

  let accepted = 0;
  let failed = 0;
  let retried = 0;
  let deferred = 0;

  const candidates = readdirSync(dir)
    .filter(isQueueEventFile)
    .sort()
    .slice(0, batchSize);

  for (const name of candidates) {
    const file = join(dir, name);
    const base = name.replace(/(?:\.retry\d+)?\.json$/, '');
    const retryMetaPath = join(dir, base + '.retry.meta.json');

    if (existsSync(retryMetaPath)) {
      try {
        const meta = JSON.parse(readFileSync(retryMetaPath, 'utf8'));
        if (typeof meta.nextAttemptAt === 'number' && now < meta.nextAttemptAt) {
          deferred++;
          continue;
        }
      } catch {
        // Proceed with delivery attempt if meta sidecar was corrupted
      }
    }

    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      accept(parsed);
      unlinkSync(file);
      if (existsSync(retryMetaPath)) unlinkSync(retryMetaPath);
      accepted++;
    } catch (err) {
      const match = name.match(/\.retry(\d+)\.json$/);
      const attempt = match ? Number(match[1]) : 0;
      const reason = String(err?.message ?? err ?? 'Unknown queue error').slice(0, 300);

      if (attempt < maxRetries) {
        const nextAttempt = attempt + 1;
        const delayMs = baseBackoffMs * (2 ** attempt);
        const meta = {
          attempts: nextAttempt,
          lastError: reason,
          nextAttemptAt: now + delayMs,
          updatedAt: new Date(now).toISOString()
        };
        const tempMeta = retryMetaPath + '.tmp';
        writeFileSync(tempMeta, JSON.stringify(meta), { flag: 'w' });
        renameSync(tempMeta, retryMetaPath);
        renameSync(file, join(dir, base + '.retry' + nextAttempt + '.json'));
        retried++;
      } else {
        failed++;
        if (existsSync(retryMetaPath)) unlinkSync(retryMetaPath);
        const failedPath = file + '.failed';
        renameSync(file, failedPath);
        const failedMetaPath = join(dir, base + '.failed.meta.json');
        writeFileSync(failedMetaPath, JSON.stringify({
          reason,
          attempts: attempt + 1,
          failedAt: new Date(now).toISOString()
        }, null, 2));
      }
    }
  }
  return { accepted, failed, retried, deferred };
}

export function requeueFailed(dir) {
  if (!existsSync(dir)) return { requeued: 0 };
  let requeued = 0;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.failed')) continue;
    const base = name.replace(/(?:\.retry\d+)?\.json\.failed$/, '');
    const failedMetaPath = join(dir, base + '.failed.meta.json');
    const targetName = randomUUID() + '.json';
    renameSync(join(dir, name), join(dir, targetName));
    if (existsSync(failedMetaPath)) unlinkSync(failedMetaPath);
    requeued++;
  }
  return { requeued };
}

export function queueStats(dir) {
  if (!existsSync(dir)) return { pending: 0, retrying: 0, failed: 0, totalBytes: 0 };
  let pending = 0;
  let retrying = 0;
  let failed = 0;
  let totalBytes = 0;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name.endsWith('.failed')) {
      failed++;
    } else if (isQueueEventFile(name)) {
      if (/\.retry\d+\.json$/.test(name)) retrying++;
      else pending++;
      try {
        totalBytes += statSync(full).size;
      } catch {
        // ignore
      }
    }
  }
  return { pending, retrying, failed, totalBytes };
}
