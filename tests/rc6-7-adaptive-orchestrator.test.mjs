import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeConcurrencyEvidence,
  detectEffectiveCapacity,
  planExecutionWaves,
  runAdaptiveOrchestration,
  scopesOverlap
} from '../packages/adapter-antigravity/adaptive-executor.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.7: 4-worker parallel wave proves real temporal overlap and independent execution IDs', async () => {
  const tasks = [
    { id: 't1', specialistId: 'artifice-1', writeScope: ['src/mod1'] },
    { id: 't2', specialistId: 'artifice-2', writeScope: ['src/mod2'] },
    { id: 't3', specialistId: 'artifice-3', writeScope: ['src/mod3'] },
    { id: 't4', specialistId: 'artifice-4', writeScope: ['src/mod4'] }
  ];

  const out = await runAdaptiveOrchestration({
    tasks,
    mode: 'parallel',
    effectiveWorkers: 4,
    executor: async task => {
      await new Promise(r => setTimeout(r, 60));
      return { handled: task.id };
    }
  });

  assert.equal(out.ok, true);
  assert.equal(out.degraded, false);
  assert.equal(out.waves.length, 1);
  assert.equal(out.waves[0].parallelWidth, 4);
  assert.equal(out.executions.length, 4);
  assert.equal(new Set(out.executions.map(e => e.executionId)).size, 4);
  assert.equal(out.concurrency.peakConcurrent, 4);
  assert.ok(out.concurrency.overlappingPairs.length >= 6);
  assert.equal(out.concurrency.verifiedParallel, true);
});

test('RC6.7: hybrid DAG enforces dependencies, overlapping writeScope serialization, and cycle rejection', () => {
  assert.equal(scopesOverlap(['src/ui'], ['src/ui/button.ts']), true);
  assert.equal(scopesOverlap(['src/ui'], ['src/audio']), false);
  assert.equal(scopesOverlap([], ['src/ui']), false);

  const tasks = [
    { id: 'A', writeScope: [] },
    { id: 'B', dependsOn: ['A'], writeScope: ['src/ui'] },
    { id: 'C', dependsOn: ['A'], writeScope: ['src/audio'] },
    { id: 'D', dependsOn: ['A'], writeScope: ['src/ui/Button.ts'] },
    { id: 'E', dependsOn: ['C', 'D'], writeScope: ['src/integration'] }
  ];

  const plan = planExecutionWaves({ tasks, mode: 'hybrid', effectiveWorkers: 4 });
  assert.equal(plan.waves.length, 4);
  assert.deepEqual(plan.waves[0].taskIds, ['A']);
  assert.deepEqual(plan.waves[1].taskIds, ['B', 'C']);
  assert.deepEqual(plan.waves[2].taskIds, ['D']);
  assert.deepEqual(plan.waves[3].taskIds, ['E']);
  assert.equal(plan.serializedConflicts.length, 1);
  assert.deepEqual(plan.serializedConflicts[0], {
    firstTaskId: 'B',
    serializedTaskId: 'D',
    reason: 'overlapping_write_scope'
  });

  assert.throws(
    () => planExecutionWaves({ tasks: [{ id: 'X', dependsOn: ['Y'] }, { id: 'Y', dependsOn: ['X'] }] }),
    err => err.code === 'CYCLE_DETECTED'
  );
});

test('RC6.7: honest degradation when host capability is unverified or unavailable (never fakes parallelism)', async () => {
  const capUnverified = detectEffectiveCapacity({
    settings: { performance: 'custom', nativeParallelWorkers: 4 },
    hostProbe: null,
    desiredTestTarget: 4
  });
  assert.equal(capUnverified.configuredTarget, 4);
  assert.equal(capUnverified.desiredTestTarget, 4);
  assert.equal(capUnverified.effectiveWorkers, 1);
  assert.equal(capUnverified.degraded, true);
  assert.equal(capUnverified.degradedReason, 'host_execution_capability_not_verified');

  const capAvailable = detectEffectiveCapacity({
    settings: { performance: 'custom', nativeParallelWorkers: 4 },
    hostProbe: { available: true, hostMaximum: 4 }
  });
  assert.equal(capAvailable.effectiveWorkers, 4);
  assert.equal(capAvailable.degraded, false);

  const degradedRun = await runAdaptiveOrchestration({
    tasks: [
      { id: 's1', writeScope: ['a'] },
      { id: 's2', writeScope: ['b'] }
    ],
    mode: 'hybrid',
    effectiveWorkers: capUnverified.effectiveWorkers,
    executor: async t => {
      await new Promise(r => setTimeout(r, 15));
      return { id: t.id };
    }
  });
  assert.equal(degradedRun.degraded, true);
  assert.equal(degradedRun.concurrency.peakConcurrent, 1);
  assert.equal(degradedRun.concurrency.verifiedParallel, false);
});

test('RC6.7: retries/rework metrics, budget cap, AbortController cancellation, and checkpoint resume', async () => {
  let flakeyAttempts = 0;
  const controller = new AbortController();

  // First run fails s1 once then retries cleanly, cancels wave 2 after abort
  const run1 = await runAdaptiveOrchestration({
    tasks: [
      { id: 's1', specialistId: 'sp-1', writeScope: ['a'] },
      { id: 's2', specialistId: 'sp-2', dependsOn: ['s1'], writeScope: ['b'] }
    ],
    mode: 'sequential',
    effectiveWorkers: 1,
    budget: { maxRetries: 1 },
    signal: controller.signal,
    executor: async t => {
      await new Promise(r => setTimeout(r, 10));
      if (t.id === 's1') {
        flakeyAttempts++;
        if (flakeyAttempts === 1) throw new Error('transient_failure');
        controller.abort();
        return { ok: true };
      }
      return { ok: true };
    }
  });

  assert.equal(run1.results.s1.status, 'completed');
  assert.equal(run1.results.s1.attempts, 2);
  assert.equal(run1.metrics.reworkCount, 1);
  assert.equal(run1.results.s2.status, 'cancelled');
  assert.equal(run1.metrics.cancelledCount, 1);

  // Resume from checkpoint -> skips s1 and runs only s2
  const executedOnResume = [];
  const run2 = await runAdaptiveOrchestration({
    tasks: [
      { id: 's1', specialistId: 'sp-1', writeScope: ['a'] },
      { id: 's2', specialistId: 'sp-2', dependsOn: ['s1'], writeScope: ['b'] }
    ],
    mode: 'sequential',
    effectiveWorkers: 1,
    resumeFrom: run1.checkpoint,
    executor: async t => {
      executedOnResume.push(t.id);
      await new Promise(r => setTimeout(r, 10));
      return { resumed: t.id };
    }
  });
  assert.equal(run2.ok, true);
  assert.deepEqual(run2.resumedTaskIds, ['s1']);
  assert.deepEqual(executedOnResume, ['s2']);

  // Budget maxTasks cap
  const budgetRun = await runAdaptiveOrchestration({
    tasks: [
      { id: 'b1', writeScope: ['x'] },
      { id: 'b2', dependsOn: ['b1'], writeScope: ['y'] }
    ],
    mode: 'sequential',
    budget: { maxTasks: 1 },
    executor: async t => {
      await new Promise(r => setTimeout(r, 5));
      return t.id;
    }
  });
  assert.equal(budgetRun.ok, false);
  assert.equal(budgetRun.metrics.budgetExceeded, true);
  assert.equal(budgetRun.results.b1.status, 'completed');
  assert.equal(budgetRun.results.b2.status, 'cancelled');
});

test('RC6.7: live Core HTTP routes /api/v1/orchestration/capacity and /plan-waves', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-7-http-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });

  const port = await freePort();
  const projectId = 'project-' + createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  const token = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${projectId}.json`), JSON.stringify({ projectId, root, data, port, token }));

  const core = spawn(process.execPath, [join(repoRoot, 'apps', 'local-service', 'server.mjs')], {
    cwd: repoRoot,
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (core.exitCode === null) {
      core.kill();
      await once(core, 'exit').catch(() => {});
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health/fast`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  assert.equal(ready, true);

  const capRes = await fetch(`${baseUrl}/api/v1/orchestration/capacity?project=${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(capRes.status, 200);
  const capBody = await capRes.json();
  assert.equal(capBody.effectiveWorkers, 1);
  assert.equal(capBody.degraded, true);

  const wavesRes = await fetch(`${baseUrl}/api/v1/orchestration/plan-waves?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'hybrid',
      effectiveWorkers: 4,
      tasks: [
        { id: 't1', writeScope: ['a'] },
        { id: 't2', writeScope: ['b'] },
        { id: 't3', dependsOn: ['t1', 't2'], writeScope: ['c'] }
      ]
    })
  });
  assert.equal(wavesRes.status, 200);
  const wavesBody = await wavesRes.json();
  assert.equal(wavesBody.waves.length, 2);
  assert.deepEqual(wavesBody.waves[0].taskIds, ['t1', 't2']);
  assert.deepEqual(wavesBody.waves[1].taskIds, ['t3']);
});
