import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { openFoundationJobs } from '../apps/local-service/services/foundation-jobs.mjs';
import {
  startOrResumeFoundation,
  getFoundationStatus
} from '../packages/project-kit/foundation/ritual.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import { buildCompactQualityProjection, getFoundationSummary } from '../packages/project-kit/foundation/compact-views.mjs';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';
import { ensureCoreStartedAndVerified, requestCooperativeCoreStop } from '../scripts/setup-runtime.mjs';
import { acquireServiceLock } from '../scripts/service-lock.mjs';

async function freePort() {
  const sock = createServer();
  sock.listen(0, '127.0.0.1');
  await once(sock, 'listening');
  const port = sock.address().port;
  await new Promise(r => sock.close(r));
  return port;
}

function createSampleUnityWorkspace(root) {
  const w = (rel, txt) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), txt, 'utf8');
  };
  w('ProjectSettings/ProjectVersion.txt', 'm_EditorVersion: 2022.3.42f1\n');
  w('Assets/Scripts/Player/PlayerMove.cs', 'using UnityEngine;\npublic class PlayerMove : MonoBehaviour { public int speed = 5; }\n');
  w('Assets/Scripts/Player/PlayerHealth.cs', 'using UnityEngine;\npublic class PlayerHealth : MonoBehaviour { public int hp = 100; }\n');
  w('Assets/Scripts/Combat/EnemyAttack.cs', 'using UnityEngine;\npublic class EnemyAttack : MonoBehaviour { public void Hit(PlayerHealth p) { p.hp -= 10; } }\n');
  w('Assets/Scripts/Combat/EnemyBrain.cs', 'using UnityEngine;\npublic class EnemyBrain : MonoBehaviour { public EnemyAttack atk; }\n');
}

function injectGhostOwner(db, projectId, root) {
  const row = db.prepare('SELECT body FROM foundation_sessions WHERE project_id=?').get(projectId);
  const session = JSON.parse(row.body);
  session.proposal.proposalVersion = 3;
  session.guidance = { guidanceId: 'guide-async-v3', guidanceHash: 'deadbeef1234' };
  session.proposal.knowledgeModel.ownershipScopes.push({
    schemaVersion: 1,
    systemId: 'assets',
    primaryOwner: 'artifice-scripts-raiz-ui',
    collaborators: [],
    dependsOn: [],
    include: ['Assets'],
    exclude: [],
    writableAuthority: 'primary_exclusive',
    scopeKind: 'runtime'
  });
  session.qualityReport = evaluateFoundationQuality(root, session);
  db.prepare('UPDATE foundation_sessions SET body=? WHERE project_id=?').run(JSON.stringify(session), projectId);
  return session;
}

async function waitForJob(base, token, projectId, jobId, { timeoutMs = 40000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  const seenPhases = [];
  while (Date.now() < deadline) {
    const r = await fetch(`${base}/api/foundation/jobs?project=${encodeURIComponent(projectId)}&jobId=${encodeURIComponent(jobId)}&includeResult=true`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    if (j.phase && seenPhases.at(-1) !== j.phase) seenPhases.push(j.phase);
    if (['succeeded', 'failed', 'cancelled', 'interrupted'].includes(j.state)) {
      return { job: j, seenPhases };
    }
    await new Promise(res => setTimeout(res, 120));
  }
  throw new Error(`Timed out waiting for job ${jobId}`);
}

test('Async Recovery Hotfix: >20s worker stays non-blocking, supports dryRun-bound apply, idempotency, stale CAS, cancellation, guards and compact quality', { timeout: 150000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-async-rec-data-'));
  const root = mkdtempSync(join(tmpdir(), 'ma-async-rec-root-'));
  const port = await freePort();
  const pid = 'project-1122334455667788';
  const token = 'c'.repeat(64);
  mkdirSync(join(data, 'projects'), { recursive: true });
  const cfgPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(cfgPath, JSON.stringify({ data, root, projectId: pid, token, port }));
  createSampleUnityWorkspace(root);

  const db = new DatabaseSync(join(data, 'events.sqlite'));
  applyMigrations(db);
  startOrResumeFoundation(db, data, pid, root, { forceRefresh: true });
  const seeded = injectGhostOwner(db, pid, root);
  const v3Hash = seeded.proposal.proposalHash;
  db.close();

  // Boot real Core with deliberate 21s recovery delay in worker to prove >20s resilience & Core responsiveness
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], {
    env: {
      ...process.env,
      MAGICARCHIVE_DATA: data,
      MAGICARCHIVE_PORT: String(port),
      MAGICARCHIVE_CONFIG: cfgPath,
      MAGICARCHIVE_TEST_RECOVERY_DELAY_MS: '21000'
    },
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
    assert.ok(out.includes('http://'), 'Core did not start');
    const base = `http://127.0.0.1:${port}`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const caller = createCoreToolCaller({ port, projectId: pid, token, root, data, pilot: false }, { skipCwdDiagnosticCheck: true });

    // Protected recovery flags cannot be smuggled through either HTTP route.
    for(const [path,payload] of [
      ['/api/foundation/recover-session',{expectedProposalHash:v3Hash,dryRun:false,invalidateApproval:true}],
      ['/api/foundation/jobs',{jobKind:'recovery',requestKey:'unauthorized-protected',expectedProposalHash:v3Hash,payload:{allowMaterialized:true},dryRun:false}],
      ['/api/foundation/jobs',{jobKind:'recovery',requestKey:'unauthorized-history',expectedProposalHash:v3Hash,payload:{historicalProjectIds:['project-other']},dryRun:true}]
    ]){
      const denied=await fetch(base+path+'?project='+pid,{method:'POST',headers,body:JSON.stringify(payload)});
      assert.equal(denied.status,403,await denied.clone().text());
    }
    const riskApi=base+'/api/foundation/risks?project='+pid;
    const riskPost=payload=>fetch(riskApi,{method:'POST',headers,body:JSON.stringify(payload)});
    const fake=await riskPost({riskId:'risk-gate-forged',title:'Fake checker result',state:'mitigated',evidenceRefs:['declared']});assert.equal(fake.status,403);
    const created=await riskPost({riskId:'risk-fixture-reported',title:'Open report',summary:'Unverified report',severity:'high'});assert.equal(created.status,201,await created.clone().text());
    assert.equal((await created.json()).source,'agent_reported');
    const hidden=await riskPost({riskId:'risk-fixture-reported',title:'Downgrade',severity:'low',state:'accepted_with_rationale',rationale:'Claim accepted'});assert.equal(hidden.status,403);
    // 1. Enqueue dryRun recovery via MCP caller -> must return in < 2s with jobId
    const tQueueStart = performance.now();
    const drySubmit = await caller.call('recover_foundation_session', {
      expectedProposalHash: v3Hash,
      dryRun: true,
      summary: 'Dry-run async recovery >20s test'
    });
    const queueElapsedMs = performance.now() - tQueueStart;
    assert.ok(queueElapsedMs < 2000, `Enqueue took too long: ${queueElapsedMs}ms`);
    assert.equal(drySubmit.queued, true);
    assert.equal(drySubmit.async, true);
    assert.ok(drySubmit.jobId);

    // 2. While >20s recovery is running, Core must remain responsive (< 500ms) and compact summary shows activeJob
    const healthT0 = performance.now();
    const healthRes = await fetch(`${base}/api/health/fast`, { headers: { Authorization: `Bearer ${token}` } });
    const healthJson = await healthRes.json();
    assert.equal(healthRes.status, 200);
    assert.equal(healthJson.identityVerified, true);
    assert.ok(performance.now() - healthT0 < 1000, 'Core /api/health/fast must stay fast during recovery');

    const statusDuring = await caller.call('get_foundation_status', {});
    assert.ok(statusDuring.foundation.activeJob, 'Compact summary must expose activeJob while recovery runs');
    assert.equal(statusDuring.foundation.activeJob.jobKind, 'recovery');
    assert.equal('percent' in statusDuring.foundation.activeJob, false, 'Must never fabricate percentage progress');

    // 3. Repeat identical request while/after without duplicating jobs/revisions
    const duplicateDry = await caller.call('recover_foundation_session', {
      expectedProposalHash: v3Hash,
      dryRun: true,
      summary: 'Dry-run async recovery >20s test'
    });
    assert.equal(duplicateDry.jobId, drySubmit.jobId, 'Idempotent requestKey must return same jobId');

    // 4. Concurrency guard: different requestKey while job active must fail fast with FOUNDATION_JOB_ACTIVE
    await assert.rejects(
      () => caller.call('recover_foundation_session', {
        expectedProposalHash: v3Hash,
        dryRun: true,
        requestKey: 'concurrent-other-key',
        summary: 'Concurrent conflicting attempt'
      }),
      /Another Foundation job is already queued or running/
    );

    // 5. Wait for >20s recovery completion (simulating client disconnect/reconnect polling get_foundation_job)
    const { job: dryDone, seenPhases } = await waitForJob(base, token, pid, drySubmit.jobId, { timeoutMs: 45000 });
    assert.equal(dryDone.state, 'succeeded', `Dry-run failed: ${JSON.stringify(dryDone.error)}`);
    assert.ok(dryDone.receipt.totalDurationMs >= 0);
    assert.ok(seenPhases.includes('reconciling_knowledge_model'));
    const timings = dryDone.receipt.phaseTimingsMs;
    for (const reqPhase of [
      'loading_session',
      'reconciling_knowledge_model',
      'projecting_entities',
      'preserving_reviews',
      'deterministic_validation',
      'intellectual_evaluation',
      'routing_simulation',
      'building_preview'
    ]) {
      assert.equal(typeof timings[reqPhase], 'number', `Missing timing for phase ${reqPhase}`);
    }

    // Dry-run must NOT mutate SQLite session
    const statusAfterDry = await caller.call('get_foundation_status', {});
    assert.equal(statusAfterDry.proposal.proposalVersion, 3);
    assert.equal(statusAfterDry.proposal.proposalHash, v3Hash);

    // 6. Compact quality projection <= 32 KiB
    const compactQ = await caller.call('get_foundation_quality', {});
    assert.equal(compactQ.view, 'compact_quality');
    assert.ok(Buffer.byteLength(JSON.stringify(compactQ), 'utf8') <= 32 * 1024);
    assert.ok(Array.isArray(compactQ.findingsSummary));
    assert.ok(compactQ.findingsPage);

    // 7. Reject invalid dryRunReceiptId before queueing apply
    await assert.rejects(
      () => caller.call('recover_foundation_session', {
        expectedProposalHash: v3Hash,
        dryRun: false,
        dryRunReceiptId: 'rcpt-nonexistent-999'
      }),
      /Dry-run receipt not found/
    );

    // 8. Reject stale expectedProposalHash
    await assert.rejects(
      () => caller.call('recover_foundation_session', {
        expectedProposalHash: 'f'.repeat(64),
        dryRun: false
      }),
      /Proposal hash mismatch/
    );

    // 9. Cooperative authenticated stop during active job MUST refuse with 409 CORE_BUSY;
    // Note: dryRun just finished, so test cooperative stop on idle Core after apply!
    // Apply recovery bound to dryRunReceiptId (fast, no delay needed? srv has 21s env, wait or verify 409 while apply runs!)
    const applySubmit = await caller.call('recover_foundation_session', {
      expectedProposalHash: v3Hash,
      dryRun: false,
      dryRunReceiptId: dryDone.receipt.receiptId,
      summary: 'Dry-run async recovery >20s test'
    });
    assert.equal(applySubmit.queued, true);

    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

    // Non-admin project token MUST be rejected with 403
    const unauthStop = await requestCooperativeCoreStop({ dataDir: data, port, expectedBootId: healthJson.bootId, token });
    assert.equal(unauthStop.stopped, false);
    assert.equal(unauthStop.status, 403);

    // While apply is running, cooperative stop with admin token MUST decline with busy:true (409)
    const busyStop = await requestCooperativeCoreStop({ dataDir: data, port, expectedBootId: healthJson.bootId, token: adminToken });
    assert.equal(busyStop.stopped, false);
    assert.equal(busyStop.busy, true);

    const { job: applyDone } = await waitForJob(base, token, pid, applySubmit.jobId, { timeoutMs: 45000 });
    assert.equal(applyDone.state, 'succeeded', `Apply failed: ${JSON.stringify(applyDone.error)}`);
    assert.equal(applyDone.receipt.fromProposalVersion, 3);
    assert.equal(applyDone.receipt.toProposalVersion, 4);
    assert.equal(applyDone.receipt.afterBlockingCount, 0);
    assert.equal(typeof applyDone.receipt.phaseTimingsMs.persisting_result, 'number');

    const statusAfterApply = await caller.call('get_foundation_status', {});
    assert.equal(statusAfterApply.proposal.proposalVersion, 4);
    assert.equal(statusAfterApply.foundation.blockingCount, 0);
    assert.equal(statusAfterApply.foundation.approvedProposalHash, null, 'Human approval stays required');
    assert.equal(statusAfterApply.guidance.guidanceId, 'guide-async-v3');

    // 10. Repeat apply with same requestKey -> idempotent, zero duplicate revisions
    const replayApply = await caller.call('recover_foundation_session', {
      expectedProposalHash: v3Hash,
      dryRun: false,
      dryRunReceiptId: dryDone.receipt.receiptId,
      summary: 'Dry-run async recovery >20s test',
      requestKey: applySubmit.requestKey
    });
    assert.equal(replayApply.jobId, applySubmit.jobId);
    const statusAfterReplay = await caller.call('get_foundation_status', {});
    assert.equal(statusAfterReplay.proposal.proposalVersion, 4);

    // 11. Cooperative stop now succeeds when Core is idle!
    const closePromise = srv.exitCode === null ? once(srv, 'close') : Promise.resolve();
    const idleStop = await requestCooperativeCoreStop({ dataDir: data, port, expectedBootId: healthJson.bootId, token: adminToken });
    assert.equal(idleStop.stopped, true);
    await closePromise;
    assert.equal(srv.exitCode, 0);
  } finally {
    if (srv.exitCode === null) {
      const p = once(srv, 'close').catch(() => {});
      srv.kill();
      await p;
    }
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('Async Recovery guards: cancellation, committing protection, Core interruption, materialized/approved blocks, and installer cooperative restart', async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-async-guard-data-'));
  const root = mkdtempSync(join(tmpdir(), 'ma-async-guard-root-'));
  const pid = 'project-aabbccddeeff0011';
  createSampleUnityWorkspace(root);

  const db = new DatabaseSync(join(data, 'events.sqlite'));
  try {
    applyMigrations(db);
    startOrResumeFoundation(db, data, pid, root, { forceRefresh: true });
    const st = getFoundationStatus(db, pid);
    const pHash = st.session.proposal.proposalHash;
    const jobs = openFoundationJobs(db, { dbFile: join(data, 'events.sqlite'), rootFor: () => root });

    // Cancel queued recovery job
    const queued = jobs.submitJob(pid, {
      jobKind: 'recovery',
      requestKey: 'cancel-test-1',
      payload: { summary: 'Test cancel' },
      dryRun: true,
      expectedProposalHash: pHash
    });
    const cancelled = jobs.cancelJob(pid, queued.jobId);
    assert.equal(cancelled.state, 'cancelled');

    // Protect committing phase from cancellation & simulate Core interruption recovery
    const running = jobs.submitJob(pid, {
      jobKind: 'recovery',
      requestKey: 'interrupt-test-1',
      payload: { summary: 'Test interrupt' },
      dryRun: true,
      expectedProposalHash: pHash
    });
    db.prepare("UPDATE foundation_jobs SET state='running', phase='committing' WHERE project_id=? AND job_id=?").run(pid, running.jobId);
    assert.throws(() => jobs.cancelJob(pid, running.jobId), { code: 'NON_CANCELLABLE_COMMIT_PHASE' });
    const interruptedCount = jobs.recoverInterrupted();
    assert.equal(interruptedCount, 1);
    assert.equal(jobs.getJob(pid, running.jobId).state, 'interrupted');

    // Approved session blocks recovery unless invalidateApproval:true
    const sess = JSON.parse(db.prepare('SELECT body FROM foundation_sessions WHERE project_id=?').get(pid).body);
    sess.stage = 'approval';
    sess.approval = { proposalHash: pHash, at: new Date().toISOString() };
    db.prepare('UPDATE foundation_sessions SET stage=?, body=? WHERE project_id=?').run('approval', JSON.stringify(sess), pid);
    assert.throws(
      () => jobs.submitJob(pid, { jobKind: 'recovery', requestKey: 'blk-app', payload: {}, dryRun: true, expectedProposalHash: pHash }),
      { code: 'RECOVERY_BLOCKED_APPROVED' }
    );

    // Materialized session blocks recovery
    sess.stage = 'materialized';
    sess.materialization = { proposalHash: pHash, at: new Date().toISOString() };
    db.prepare('UPDATE foundation_sessions SET stage=?, body=? WHERE project_id=?').run('materialized', JSON.stringify(sess), pid);
    assert.throws(
      () => jobs.submitJob(pid, { jobKind: 'recovery', requestKey: 'blk-mat', payload: {}, dryRun: true, expectedProposalHash: pHash }),
      { code: 'RECOVERY_BLOCKED_MATERIALIZED' }
    );
  } finally {
    db.close();
    rmSync(data, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }

  // Installer cooperative restart rejects CORE_BUSY_DURING_UPDATE (409) without killing active Core
  const busyData = mkdtempSync(join(tmpdir(), 'ma-busy-inst-'));
  let srv;
  try {
    writeFileSync(join(busyData, 'token'), 'test-token', 'utf8');
    srv = http.createServer((req, res) => {
      if (req.url === '/api/health/fast') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, identityVerified: true, version: '0.8.9', bootId: 'old-boot-1', runtimeFingerprint: 'old-fp' }));
      } else if (req.url === '/api/service/stop') {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: 'CORE_BUSY', error: 'Core has active mission' }));
      }
    });
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    const lock = acquireServiceLock(busyData, { port, mode: 'real' });
    try {
      await assert.rejects(
        () => ensureCoreStartedAndVerified({ runtimeDir: process.cwd(), dataDir: busyData, port, allowCooperativeRestart: true }),
        /CORE_BUSY_DURING_UPDATE/
      );
    } finally {
      lock.release();
    }
  } finally {
    if (srv) await new Promise(resolve => srv.close(resolve));
    rmSync(busyData, { recursive: true, force: true });
  }
});

test('CLOSE-02/05: general revision worker respects top-level dryRun without a nested flag',async()=>{
 const data=mkdtempSync(join(tmpdir(),'ma-revision-envelope-data-')),root=mkdtempSync(join(tmpdir(),'ma-revision-envelope-root-'));
 const pid='project-abc123abc123abcd',dbFile=join(data,'events.sqlite');
 createSampleUnityWorkspace(root);const db=new DatabaseSync(dbFile);
 try{
  applyMigrations(db);startOrResumeFoundation(db,data,pid,root,{forceRefresh:true});
  const before=getFoundationStatus(db,pid).session,expectedProposalHash=before.proposal.proposalHash;
  const jobs=openFoundationJobs(db,{dbFile,rootFor:()=>root});
  const j=jobs.submitJob(pid,{jobKind:'revision',requestKey:'envelope-only-dry-run',dryRun:true,expectedProposalHash,payload:{baseProposalHash:expectedProposalHash,baseProposalVersion:before.proposal.proposalVersion,summary:'Preview-only semantic revision',evidenceRefs:['Assets/Scripts/Player/PlayerMove.cs']}});
  assert.equal(j.dryRun,true);
  await jobs.workOnce();
  const result=jobs.getJob(pid,j.jobId,true);
  assert.equal(result.state,'succeeded',JSON.stringify(result.error));assert.equal(result.receipt.dryRun,true);
  const after=getFoundationStatus(db,pid).session;
  assert.equal(after.proposal.proposalHash,expectedProposalHash);assert.equal(after.proposal.proposalVersion,before.proposal.proposalVersion);
 }finally{db.close();rmSync(data,{recursive:true,force:true,maxRetries:10,retryDelay:50});rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:50})}
});
