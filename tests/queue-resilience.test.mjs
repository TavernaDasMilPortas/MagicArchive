import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { enqueue, drain, requeueFailed, queueStats } from '../packages/adapter-antigravity/queue.mjs';
import { openStore } from '../apps/local-service/store.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

test('queue backoff, dead-letter sidecar, requeue and store dedupe', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-queue-'));
  const dbPath = join(dir, 'events.sqlite');
  const queueDir = join(dir, 'queue');
  const store = openStore(dbPath);
  try {
    const evt = {
      eventId: 'evt-retry-1',
      eventType: 'run.started',
      projectId: 'project-1234567890abcdef',
      sessionId: 'sess-1',
      runId: 'run-1',
      agentDefinitionId: 'guild.archmage',
      source: 'agent',
      payload: { title: 'Test' }
    };
    enqueue(queueDir, evt);

    let now = 10000;
    const failAccept = () => { throw new Error('Simulated transient failure'); };

    const r1 = drain(queueDir, failAccept, { now, maxRetries: 2, baseBackoffMs: 100 });
    assert.equal(r1.retried, 1);
    assert.equal(queueStats(queueDir).retrying, 1);

    // Before backoff window expires, drain defers the item
    const deferred = drain(queueDir, failAccept, { now: now + 50, maxRetries: 2, baseBackoffMs: 100 });
    assert.equal(deferred.deferred, 1);
    assert.equal(deferred.retried, 0);

    // Advance past backoff 1 (100ms)
    now += 150;
    const r2 = drain(queueDir, failAccept, { now, maxRetries: 2, baseBackoffMs: 100 });
    assert.equal(r2.retried, 1);

    // Advance past backoff 2 (200ms) -> exceeds maxRetries=2 -> dead-letter
    now += 250;
    const r3 = drain(queueDir, failAccept, { now, maxRetries: 2, baseBackoffMs: 100 });
    assert.equal(r3.failed, 1);
    assert.equal(queueStats(queueDir).failed, 1);

    const files = readdirSync(queueDir);
    const metaFile = files.find(f => f.endsWith('.failed.meta.json'));
    assert(metaFile, 'Expected dead-letter reason metadata sidecar');
    const meta = JSON.parse(readFileSync(join(queueDir, metaFile), 'utf8'));
    assert.match(meta.reason, /Simulated transient failure/);

    // Requeue failed and ingest into SQLite store twice (idempotency)
    assert.equal(requeueFailed(queueDir).requeued, 1);
    const ok1 = drain(queueDir, e => store.append(e), { now });
    assert.equal(ok1.accepted, 1);

    enqueue(queueDir, evt);
    const ok2 = drain(queueDir, e => store.append(e), { now });
    assert.equal(ok2.accepted, 1);
    assert.equal(store.list('project-1234567890abcdef', 0).length, 1);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('queue handles corrupt JSON, disk limits and clock-skew timestamps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-qlim-'));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'corrupt.json'), '{not-valid-json');
    const res = drain(dir, () => {}, { maxRetries: 0 });
    assert.equal(res.failed, 1);
    assert.equal(queueStats(dir).failed, 1);

    // Clock-skew sanitization on invalid or far-future occurredAt
    const skewed = { eventId: 'skew-1', occurredAt: '2099-01-01T00:00:00.000Z', payload: {} };
    const { file } = enqueue(dir, skewed, { now: Date.parse('2026-12-04T00:00:00.000Z') });
    const saved = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    assert.equal(saved.occurredAt, '2026-12-04T00:00:00.000Z');
    assert.equal(saved.payload.clockSkewAdjusted, true);
    assert.equal(saved.payload.rawOccurredAt, '2099-01-01T00:00:00.000Z');

    // Disk file limit enforcement
    assert.throws(() => enqueue(dir, { a: 1 }, { maxFiles: 1 }), /Queue disk limit reached/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('local HTTP ingest to SSE delivery p95 latency <= 2000ms', { timeout: 20000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-lat-'));
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise(r => s.close(r));

  const projectId = 'project-1234567890abcdef';
  const token = 'b'.repeat(64);
  mkdirSync(join(data, 'projects'));
  writeFileSync(join(data, 'projects', projectId + '.json'), JSON.stringify({ data, root: data, projectId, token, port }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) };
  const proc = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', d => { out += d; });
  proc.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert(out.includes('http://'), out);
    const url = 'http://127.0.0.1:' + port;
    const streamRes = await fetch(url + '/api/stream?project=' + projectId + '&cursor=0', {
      headers: { Authorization: 'Bearer ' + token }
    });
    assert.equal(streamRes.status, 200);
    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    const latencies = [];
    const sentAt = new Map();

    // Consume events in background
    let buffer = '';
    const reading = (async () => {
      while (latencies.length < 20) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const dataLine = chunk.split('\n').find(l => l.startsWith('data: '));
          if (dataLine) {
            const parsed = JSON.parse(dataLine.slice(6));
            const t0 = sentAt.get(parsed.eventId);
            if (t0 !== undefined) latencies.push(performance.now() - t0);
          }
        }
      }
    })();

    for (let i = 0; i < 20; i++) {
      const eventId = 'lat-' + i;
      sentAt.set(eventId, performance.now());
      const resp = await fetch(url + '/api/events', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          eventType: 'run.started',
          projectId,
          sessionId: 's-lat',
          runId: 'r-lat-' + i,
          agentDefinitionId: 'guild.archmage',
          source: 'agent',
          payload: { title: 'Latency ' + i }
        })
      });
      assert.equal(resp.status, 200);
    }

    await reading;
    await reader.cancel();
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95) - 1] ?? latencies.at(-1);
    assert(p95 <= 2000, `Expected p95 <= 2000ms, got ${p95}ms`);
  } finally {
    proc.kill();
    await once(proc, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
  }
});
