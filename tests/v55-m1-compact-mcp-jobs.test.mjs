import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { applyMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { openFoundationJobs } from '../apps/local-service/services/foundation-jobs.mjs';
import {
  getFoundationStatus,
  getFoundationSummary,
  getFoundationSection,
  getFoundationEntityDetail,
  startOrResumeFoundation,
  buildFoundationPreview,
  readFoundationPreviewArtifact
} from '../packages/project-kit/foundation/ritual.mjs';
import {
  getFoundationCache,
  putFoundationCache,
  invalidateFoundationCache,
  recordFoundationTelemetry,
  readFoundationTelemetrySummary
} from '../packages/project-kit/foundation/cache-telemetry.mjs';
import { createLargeScaleFoundationFixture } from './helpers/v55-fixtures.mjs';

test('M1: >12 MiB fixture produces <=32 KiB compact summary and version-bound origin pagination', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-m1-root-'));
  const data = mkdtempSync(join(tmpdir(), 'ma-m1-data-'));
  const db = new DatabaseSync(join(data, 'events.sqlite'));
  try {
    assert.equal(LATEST_SCHEMA_VERSION >= 36, true);
    applyMigrations(db);
    const pid = 'project-0123456789abcdef';
    const fx = createLargeScaleFoundationFixture(db, pid, root);
    assert(fx.serializedBytes > 12 * 1024 * 1024);

    const summary = getFoundationStatus(db, pid, { view: 'compact' });
    const summaryBytes = Buffer.byteLength(JSON.stringify(summary), 'utf8');
    assert(summaryBytes <= 32 * 1024, `Compact summary exceeded 32 KiB: ${summaryBytes}`);
    assert.equal(summary.view, 'compact_summary');
    assert.equal(summary.counts.specialists, fx.specialistCount);
    assert.equal(summary.counts.artifacts, fx.artifactCount);

    const page1 = getFoundationSection(db, pid, { section: 'artifacts', limit: 10, maxBytes: 8192 });
    assert.equal(page1.totalCount, fx.artifactCount);
    assert(page1.returnedCount >= 1 && page1.returnedCount <= 10);
    assert.equal(page1.hasMore, true);
    assert(page1.serializedBytes <= 10000);
    assert(typeof page1.nextCursor === 'string');

    const page2 = getFoundationSection(db, pid, {
      section: 'artifacts',
      cursor: page1.nextCursor,
      limit: 10,
      versionHash: page1.versionHash
    });
    assert.equal(page2.offset, page1.returnedCount);
    assert.equal(page2.items[0].index,page1.returnedCount);
    assert.equal(new Set([...page1.items,...page2.items].map(x=>x.path)).size,page1.items.length+page2.items.length);
    const empty=getFoundationSection(db,pid,{section:'artifacts',cursor:fx.artifactCount,limit:5});
    assert.equal(empty.returnedCount,0);assert.equal(empty.nextCursor,null);
    const mixed=getFoundationSection(db,pid,{section:'contracts',limit:3});
    assert.equal(mixed.items[0].contractKind,'boundary_contract');

    assert.throws(
      () => getFoundationSection(db, pid, { section: 'artifacts', cursor: 'badhash:0' }),
      err => err?.code === 'VERSION_CURSOR_MISMATCH'
    );

    const detail = getFoundationEntityDetail(db, pid, { entityId: 'artifice-domain-01', entityKind: 'specialist' });
    assert.equal(detail.entity.id, 'artifice-domain-01');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

test('M1: immutable preview cache avoids regeneration and compute cache enforces version dimensions', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-m1-prev-root-'));
  const data = mkdtempSync(join(tmpdir(), 'ma-m1-prev-data-'));
  const db = new DatabaseSync(join(data, 'events.sqlite'));
  try {
    applyMigrations(db);
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'Combat.ts'), 'export class Combat { hit() {} }\n');
    const pid = 'project-abcdef0123456789';
    const { session } = startOrResumeFoundation(db, data, pid, root);

    const first = buildFoundationPreview(root, session, {}, null, { db });
    assert.equal(first.cached, false);
    assert.equal(first.regenerated, true);

    const second = buildFoundationPreview(root, session, {}, null, { db });
    assert.equal(second.cached, true);
    assert.equal(second.regenerated, false);
    assert.equal(second.previewHash, first.previewHash);

    const target = second.files.find(f => f.relativePath.endsWith('architecture-map.json'));
    const chunk = readFoundationPreviewArtifact(root, session, {
      path: target.relativePath,
      expectedProposalHash: second.proposalHash,
      expectedPreviewHash: second.previewHash,
      db
    });
    assert.equal(chunk.fromImmutableCache, true);

    const dims = { contentHash: 'h1', parserVersion: '1', baselineHash: 'b1', policyHash: 'p1' };
    putFoundationCache(db, pid, 'semantic', 'k1', { nodes: [1, 2, 3] }, dims);
    assert.deepEqual(getFoundationCache(db, pid, 'semantic', 'k1', dims), { nodes: [1, 2, 3] });
    assert.equal(getFoundationCache(db, pid, 'semantic', 'k1', { ...dims, baselineHash: 'b2' }), null);
    assert.equal(invalidateFoundationCache(db, pid, { cacheKind: 'semantic' }), 1);

    recordFoundationTelemetry(db, pid, { phase: 'test', operation: 'cache_check', durationMs: 12.5, cacheHit: true });
    const tel = readFoundationTelemetrySummary(db, pid);
    assert.equal(tel.tokenTelemetry.status, 'unavailable');
    assert(tel.totals.cacheHits >= 1);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

test('M1: generalized durable jobs support fast-fail, idempotency, dry-run binding, commit lock and crash recovery', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-m1-job-root-'));
  const data = mkdtempSync(join(tmpdir(), 'ma-m1-job-data-'));
  const dbFile = join(data, 'events.sqlite');
  const db = new DatabaseSync(dbFile);
  try {
    applyMigrations(db);
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'Core.ts'), 'export class Core {}\n');
    const pid = 'project-1111222233334444';
    const { session } = startOrResumeFoundation(db, data, pid, root);
    const jobs = openFoundationJobs(db, { dbFile, rootFor: p => (p === pid ? root : null) });

    // Fast-fail timing & checks
    const t0 = performance.now();
    assert.throws(
      () => jobs.submitJob(pid, { jobKind: 'revision', requestKey: 'bad-hash', payload: { baseProposalHash: '0'.repeat(64), summary: 'x', evidenceRefs: ['src/Core.ts'] } }),
      err => err?.code === 'PROPOSAL_HASH_MISMATCH'
    );
    assert.throws(
      () => jobs.submitJob('project-missing-root', { jobKind: 'preview', requestKey: 'no-root', payload: {} }),
      err => err?.code === 'PROJECT_UNREGISTERED'
    );
    const enqueueStart = performance.now();
    const previewJob = jobs.submitJob(pid, { jobKind: 'preview', requestKey: 'prev-1', payload: {} });
    const enqueueMs = performance.now() - enqueueStart;
    assert(enqueueMs < 2000, `Enqueue took ${enqueueMs}ms`);
    assert.equal(previewJob.state, 'queued');
    assert.equal(jobs.submitJob(pid, { jobKind: 'preview', requestKey: 'prev-1', payload: {} }).jobId, previewJob.jobId);
    assert.throws(() => jobs.submitJob(pid, { jobKind: 'preview', requestKey: 'prev-1', payload: { forceRecompute: true } }), err => err?.code === 'FOUNDATION_JOB_KEY_CONFLICT');

    await jobs.workOnce();
    const done = jobs.getJob(pid, previewJob.jobId, true);
    assert.equal(done.state, 'succeeded');
    assert(done.receipt.previewHash);

    // Dry-run receipt validation on apply
    const revPayload = { baseProposalHash: session.proposal.proposalHash, summary: 'M1 revision', evidenceRefs: ['src/Core.ts'], designDecisions: [{ summary: 'Use compact views' }], dryRun: true };
    const dryJob = jobs.submitJob(pid, { jobKind: 'revision', requestKey: 'rev-dry-1', payload: revPayload, dryRun: true });
    await jobs.workOnce();
    const dryDone = jobs.getJob(pid, dryJob.jobId, true);
    assert.equal(dryDone.state, 'succeeded');
    assert.equal(typeof dryDone.receipt.receiptId, 'string');

    assert.throws(
      () => jobs.submitJob(pid, { jobKind: 'revision', requestKey: 'rev-apply-bad', payload: { ...revPayload, summary: 'Mutated summary', dryRun: false }, dryRunReceiptId: dryDone.receipt.receiptId }),
      err => err?.code === 'DRY_RUN_PRECONDITION_CHANGED'
    );
    const applyJob = jobs.submitJob(pid, { jobKind: 'revision', requestKey: 'rev-apply-ok', payload: { ...revPayload, dryRun: false }, dryRunReceiptId: dryDone.receipt.receiptId });
    await jobs.workOnce();
    const applyDone = jobs.getJob(pid, applyJob.jobId, true);
    assert.equal(applyDone.state, 'succeeded');

    // Non-cancellable commit phase vs queued cancellation & crash recovery
    const queuedToCancel = jobs.submitJob(pid, { jobKind: 'preview', requestKey: 'cancel-me', payload: {} });
    assert.equal(jobs.cancelJob(pid, queuedToCancel.jobId).state, 'cancelled');

    const crashJob = jobs.submitJob(pid, { jobKind: 'preview', requestKey: 'crash-me', payload: {} });
    db.prepare("UPDATE foundation_jobs SET state='running', phase='committing' WHERE project_id=? AND job_id=?").run(pid, crashJob.jobId);
    assert.throws(() => jobs.cancelJob(pid, crashJob.jobId), err => err?.code === 'NON_CANCELLABLE_COMMIT_PHASE');
    assert.equal(jobs.recoverInterrupted(), 1);
    assert.equal(jobs.getJob(pid, crashJob.jobId).state, 'interrupted');
    assert(performance.now() - t0 < 15000);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

import { createServer } from 'node:net';
import { once } from 'node:events';

test('M1: non-blocking stdio pilot-app-bridge responds to initialize and ping rapidly without spawnSync blocking', async () => {
  const child = spawn(process.execPath, ['packages/mcp-server/pilot-app-bridge.mjs'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });
  try {
    const lines = [];
    child.stdout.setEncoding('utf8');
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) lines.push(JSON.parse(line));
      }
    });
    const t0 = performance.now();
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }) + '\n');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }) + '\n');

    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Bridge response timeout')), 4000);
      const iv = setInterval(() => {
        if (lines.length >= 3) {
          clearInterval(iv);
          clearTimeout(deadline);
          resolve();
        }
      }, 15);
    });
    const elapsed = performance.now() - t0;
    assert(elapsed < 3000, `Bridge handshake/ping took ${elapsed}ms`);
    assert.equal(lines.find(m => m.id === 2)?.result ? true : false, true);
    assert(Array.isArray(lines.find(m => m.id === 3)?.result?.tools));
  } finally {
    child.kill();
  }
});

test('M1: live HTTP Core serves /api/health/fast <1s and compact MCP <=32 KiB on >12 MiB project', { timeout: 30000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-m1-http-data-'));
  const root = mkdtempSync(join(tmpdir(), 'ma-m1-http-root-'));
  const sock = createServer();
  sock.listen(0, '127.0.0.1');
  await once(sock, 'listening');
  const port = sock.address().port;
  await new Promise(r => sock.close(r));

  const pid = 'project-abcdef0123456789';
  const token = 'b'.repeat(64);
  mkdirSync(join(data, 'projects'), { recursive: true });
  const cfgPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(cfgPath, JSON.stringify({ data, root, projectId: pid, token, port }));

  // Seed >12 MiB foundation fixture before booting Core
  const db = new DatabaseSync(join(data, 'events.sqlite'));
  applyMigrations(db);
  createLargeScaleFoundationFixture(db, pid, root);
  db.close();

  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], {
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: cfgPath },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  let out = '';
  srv.stdout.on('data', x => { out += x; });
  srv.stderr.on('data', x => { out += x; });
  try {
    for (let i = 0; i < 200 && !out.includes('http://'); i++) {
      if (srv.exitCode !== null) throw Error('Core exited early: ' + out);
      await new Promise(r => setTimeout(r, 50));
    }
    assert(out.includes('http://'), 'Core did not start');
    const base = `http://127.0.0.1:${port}`;

    // Unauthenticated health fast distinguishes identity_unverified
    const unauth = await (await fetch(`${base}/api/health/fast`)).json();
    assert.equal(unauth.identityVerified, false);
    assert.equal(unauth.state, 'identity_unverified');

    // Authenticated health fast latencies
    const timings = [];
    for (let i = 0; i < 10; i++) {
      const s = performance.now();
      const r = await fetch(`${base}/api/health/fast`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(r.status, 200);
      const j = await r.json();
      assert.equal(j.identityVerified, true);
      timings.push(performance.now() - s);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.min(timings.length - 1, Math.floor(timings.length * 0.95))];
    assert(p95 < 1000, `Health P95 too high: ${p95}ms`);

    // MCP stdio compact get_foundation_status <= 32 KiB
    const mcp = spawn(process.execPath, ['packages/mcp-server/index.mjs'], {
      env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: cfgPath },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
    let proto = '';
    mcp.stdout.on('data', x => { proto += x; });
    mcp.stdin.end([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_foundation_status', arguments: {} } },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_foundation_section', arguments: { section: 'specialists', limit: 5 } } }
    ].map(x => JSON.stringify(x)).join('\n') + '\n');
    const [code] = await once(mcp, 'close');
    assert.equal(code, 0);
    const replies = proto.trim().split('\n').map(JSON.parse);
    assert.equal(replies.length, 3);
    const statusText = replies[1].result.content[0].text;
    assert(Buffer.byteLength(statusText, 'utf8') <= 32 * 1024, `MCP status exceeded 32 KiB: ${Buffer.byteLength(statusText, 'utf8')}`);
    const sectionObj = JSON.parse(replies[2].result.content[0].text);
    assert.equal(sectionObj.returnedCount, 5);
    assert.equal(sectionObj.hasMore, true);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});
