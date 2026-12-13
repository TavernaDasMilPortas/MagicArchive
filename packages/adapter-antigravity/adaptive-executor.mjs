import { randomUUID } from 'node:crypto';
import { digest, fail } from '../domain/commands.mjs';
import { capacity } from '../project-kit/delegation/capacity.mjs';

function normalizeScopePath(p) {
  return String(p ?? '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\.\/+/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

/**
 * Detects whether two writeScopes overlap (exact path equality or parent/child directory overlap).
 * Empty writeScopes (read-only tasks) never conflict.
 */
export function scopesOverlap(pathsA = [], pathsB = []) {
  const normA = (Array.isArray(pathsA) ? pathsA : []).map(normalizeScopePath).filter(Boolean);
  const normB = (Array.isArray(pathsB) ? pathsB : []).map(normalizeScopePath).filter(Boolean);
  if (!normA.length || !normB.length) return false;
  for (const a of normA) {
    for (const b of normB) {
      if (a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes effective worker capacity conservatively without assuming parallelism from config alone.
 */
export function detectEffectiveCapacity({
  settings = {},
  history = [],
  hostProbe = null,
  desiredTestTarget = 4
} = {}) {
  const policy = capacity(settings, history);
  const configuredTarget = settings.nativeParallelWorkers ?? policy.configured ?? desiredTestTarget;
  const hostVerified = Boolean(hostProbe && hostProbe.available === true);

  let effectiveWorkers = 1;
  let degraded = true;
  let degradedReason = 'host_execution_capability_not_verified';

  if (hostVerified) {
    const ceiling = Number.isInteger(hostProbe.hostMaximum) && hostProbe.hostMaximum >= 1
      ? Math.min(policy.workers, hostProbe.hostMaximum)
      : policy.workers;
    effectiveWorkers = Math.max(1, ceiling);
    degraded = effectiveWorkers < policy.workers;
    degradedReason = degraded ? 'host_maximum_lower_than_policy' : null;
  } else if (hostProbe && hostProbe.available === false) {
    effectiveWorkers = 1;
    degraded = true;
    degradedReason = hostProbe.reason || 'host_parallel_unavailable';
  }

  return {
    configuredTarget,
    desiredTestTarget,
    policyWorkers: policy.workers,
    effectiveWorkers,
    observedPeak: policy.observedPeak,
    degraded,
    degradedReason,
    profile: policy.profile,
    limits: {
      ...policy.limits,
      effectivePeak: effectiveWorkers
    }
  };
}

/**
 * Plans ordered execution waves enforcing DAG dependencies, worker limits,
 * and disjoint writeScope isolation. Detects cycles fail-closed.
 */
export function planExecutionWaves({
  tasks = [],
  mode = 'hybrid',
  effectiveWorkers = 1
} = {}) {
  if (!Array.isArray(tasks)) fail('INVALID_INPUT', 'tasks must be an array');
  if (!['sequential', 'parallel', 'hybrid'].includes(mode)) {
    fail('INVALID_INPUT', `Unsupported orchestration mode: ${String(mode)}`);
  }

  const byId = new Map();
  for (const t of tasks) {
    if (!t || typeof t.id !== 'string' || !t.id.trim()) {
      fail('INVALID_INPUT', 'Every task requires a non-empty string id');
    }
    if (byId.has(t.id)) {
      fail('INVALID_INPUT', `Duplicate task id in DAG: ${t.id}`);
    }
    byId.set(t.id, {
      ...t,
      id: t.id.trim(),
      dependsOn: Array.isArray(t.dependsOn) ? [...new Set(t.dependsOn.map(String))] : [],
      writeScope: Array.isArray(t.writeScope) ? t.writeScope : []
    });
  }

  for (const t of byId.values()) {
    for (const dep of t.dependsOn) {
      if (!byId.has(dep)) {
        fail('INVALID_INPUT', `Task '${t.id}' references unknown dependency '${dep}'`);
      }
      if (dep === t.id) {
        fail('CYCLE_DETECTED', `Task '${t.id}' cannot depend on itself`);
      }
    }
  }

  // Kahn / DFS cycle detection before scheduling
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (visited.has(id)) return;
    if (visiting.has(id)) fail('CYCLE_DETECTED', `Cyclic dependency detected involving '${id}'`);
    visiting.add(id);
    for (const dep of byId.get(id).dependsOn) visit(dep);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id);

  const workerCap = mode === 'sequential' ? 1 : Math.max(1, Number(effectiveWorkers) || 1);
  const completed = new Set();
  const remaining = new Set(byId.keys());
  const waves = [];
  const serializedConflicts = [];

  while (remaining.size > 0) {
    const ready = [];
    for (const id of remaining) {
      const task = byId.get(id);
      if (task.dependsOn.every(dep => completed.has(dep))) {
        ready.push(task);
      }
    }
    if (ready.length === 0) {
      fail('CYCLE_DETECTED', 'Unable to schedule remaining DAG tasks due to unresolved cycle');
    }

    const waveTasks = [];
    for (const candidate of ready) {
      if (waveTasks.length >= workerCap) break;
      const conflicting = waveTasks.find(chosen => scopesOverlap(chosen.writeScope, candidate.writeScope));
      if (conflicting) {
        serializedConflicts.push({
          firstTaskId: conflicting.id,
          serializedTaskId: candidate.id,
          reason: 'overlapping_write_scope'
        });
        continue;
      }
      waveTasks.push(candidate);
    }

    waves.push({
      waveIndex: waves.length + 1,
      parallelWidth: waveTasks.length,
      taskIds: waveTasks.map(t => t.id)
    });
    for (const t of waveTasks) {
      remaining.delete(t.id);
      completed.add(t.id);
    }
  }

  return {
    mode,
    effectiveWorkers: workerCap,
    degraded: workerCap <= 1 && mode !== 'sequential',
    waves,
    serializedConflicts,
    totalTasks: byId.size
  };
}

/**
 * Verifies real temporal overlap across independent executions via sweep-line analysis.
 * Sequential execution will never produce overlappingPairs or verifiedParallel = true.
 */
export function computeConcurrencyEvidence(executions = []) {
  const timed = (Array.isArray(executions) ? executions : []).filter(
    e =>
      e &&
      Number.isFinite(e.startedAtMs) &&
      Number.isFinite(e.finishedAtMs) &&
      e.finishedAtMs > e.startedAtMs &&
      ['completed', 'failed'].includes(e.status)
  );

  const events = [];
  for (const e of timed) {
    events.push([e.startedAtMs, 1], [e.finishedAtMs, -1]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  let current = 0;
  let peakConcurrent = 0;
  for (const [, delta] of events) {
    current += delta;
    if (current > peakConcurrent) peakConcurrent = current;
  }

  const overlappingPairs = [];
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i];
      const b = timed[j];
      const overlapMs = Math.min(a.finishedAtMs, b.finishedAtMs) - Math.max(a.startedAtMs, b.startedAtMs);
      if (overlapMs > 0) {
        overlappingPairs.push([a.executionId, b.executionId, overlapMs]);
      }
    }
  }

  return {
    peakConcurrent,
    overlappingPairs,
    verifiedParallel: peakConcurrent >= 2 && overlappingPairs.length > 0
  };
}

/**
 * Executes a DAG of specialist tasks wave-by-wave using only real asynchronous executions,
 * enforcing budget, rework limits, cancellation, checkpoint resumption, and honest concurrency evidence.
 */
export async function runAdaptiveOrchestration({
  tasks = [],
  mode = 'hybrid',
  effectiveWorkers = 1,
  budget = {},
  executor,
  resumeFrom = null,
  signal = null,
  now = () => Date.now()
} = {}) {
  if (typeof executor !== 'function') {
    fail('INVALID_INPUT', 'executor function is required');
  }
  const plan = planExecutionWaves({ tasks, mode, effectiveWorkers });
  const taskMap = new Map(tasks.map(t => [t.id.trim(), t]));

  const maxTasks = Number.isInteger(budget.maxTasks) ? budget.maxTasks : Infinity;
  const maxDurationMs = Number.isFinite(budget.maxDurationMs) ? budget.maxDurationMs : Infinity;
  const maxRetries = Number.isInteger(budget.maxRetries) ? Math.max(0, budget.maxRetries) : 1;

  const startWall = now();
  const completedResults = { ...(resumeFrom?.completedResults ?? {}) };
  const resumedTaskIds = [];
  const executions = [];
  const results = {};

  for (const tid of Object.keys(completedResults)) {
    if (taskMap.has(tid) && completedResults[tid]?.status === 'completed') {
      results[tid] = completedResults[tid];
      resumedTaskIds.push(tid);
    }
  }

  let executedFreshCount = 0;
  let reworkCount = 0;
  let budgetExceeded = false;
  let failedCount = 0;
  let cancelledCount = 0;

  for (const wave of plan.waves) {
    const pendingInWave = wave.taskIds.filter(tid => !results[tid]);
    if (pendingInWave.length === 0) continue;

    if (signal?.aborted) {
      for (const tid of pendingInWave) {
        const rec = {
          executionId: `exec-${randomUUID().slice(0, 12)}`,
          taskId: tid,
          specialistId: taskMap.get(tid)?.specialistId ?? null,
          status: 'cancelled',
          attempts: 0,
          output: null,
          outputHash: null,
          error: 'Aborted before wave launch'
        };
        executions.push(rec);
        results[tid] = rec;
        cancelledCount++;
      }
      continue;
    }

    const wavePromises = pendingInWave.map(async (tid, slotIdx) => {
      const task = taskMap.get(tid);

      // Fail-closed if any predecessor did not complete cleanly
      const failedDep = (task.dependsOn ?? []).find(dep => results[dep]?.status !== 'completed');
      if (failedDep) {
        const rec = {
          executionId: `exec-${randomUUID().slice(0, 12)}`,
          taskId: tid,
          specialistId: task.specialistId ?? null,
          status: 'cancelled',
          attempts: 0,
          output: null,
          outputHash: null,
          error: `Dependency '${failedDep}' did not complete`
        };
        executions.push(rec);
        results[tid] = rec;
        cancelledCount++;
        return;
      }

      if (executedFreshCount >= maxTasks || now() - startWall > maxDurationMs) {
        budgetExceeded = true;
        const rec = {
          executionId: `exec-${randomUUID().slice(0, 12)}`,
          taskId: tid,
          specialistId: task.specialistId ?? null,
          status: 'cancelled',
          attempts: 0,
          output: null,
          outputHash: null,
          error: 'Orchestration budget exceeded'
        };
        executions.push(rec);
        results[tid] = rec;
        cancelledCount++;
        return;
      }
      executedFreshCount++;

      let attempts = 0;
      let lastErr = null;
      let firstStartMs = null;
      let lastEndMs = null;
      let finalStatus = 'failed';
      let finalOutput = null;

      while (attempts <= maxRetries) {
        if (signal?.aborted) {
          finalStatus = 'cancelled';
          lastErr = 'Cancelled during execution';
          break;
        }
        attempts++;
        if (attempts > 1) reworkCount++;
        const attemptStart = now();
        if (firstStartMs === null) firstStartMs = attemptStart;
        try {
          finalOutput = await executor(task, {
            workerSlot: slotIdx + 1,
            attempt: attempts,
            signal,
            dependencyResults: Object.fromEntries((task.dependsOn ?? []).map(d => [d, results[d]]))
          });
          lastEndMs = Math.max(attemptStart + 1, now());
          finalStatus = 'completed';
          lastErr = null;
          break;
        } catch (err) {
          lastEndMs = Math.max(attemptStart + 1, now());
          lastErr = err instanceof Error ? err.message : String(err);
          finalStatus = signal?.aborted ? 'cancelled' : 'failed';
          if (signal?.aborted) break;
        }
      }

      const rec = {
        executionId: `exec-${randomUUID().slice(0, 12)}`,
        taskId: tid,
        specialistId: task.specialistId ?? null,
        workerSlot: slotIdx + 1,
        startedAtMs: firstStartMs,
        finishedAtMs: lastEndMs,
        startedAt: firstStartMs !== null ? new Date(firstStartMs).toISOString() : null,
        finishedAt: lastEndMs !== null ? new Date(lastEndMs).toISOString() : null,
        durationMs: firstStartMs !== null && lastEndMs !== null ? lastEndMs - firstStartMs : 0,
        status: finalStatus,
        attempts,
        output: finalStatus === 'completed' ? finalOutput : null,
        outputHash: finalStatus === 'completed' ? digest(finalOutput ?? null) : null,
        error: lastErr
      };

      executions.push(rec);
      results[tid] = rec;
      if (finalStatus === 'completed') {
        completedResults[tid] = rec;
      } else if (finalStatus === 'cancelled') {
        cancelledCount++;
      } else {
        failedCount++;
      }
    });

    await Promise.all(wavePromises);
  }

  const totalDurationMs = Math.max(0, now() - startWall);
  const completedFresh = executions.filter(e => e.status === 'completed');
  const avgDurationMs = completedFresh.length
    ? Math.round(completedFresh.reduce((s, e) => s + e.durationMs, 0) / completedFresh.length)
    : 0;
  const concurrency = computeConcurrencyEvidence(executions);

  return {
    ok: failedCount === 0 && cancelledCount === 0 && !budgetExceeded,
    mode: plan.mode,
    effectiveWorkers: plan.effectiveWorkers,
    degraded: plan.degraded,
    waves: plan.waves,
    serializedConflicts: plan.serializedConflicts,
    resumedTaskIds,
    executions,
    results,
    concurrency,
    metrics: {
      totalDurationMs,
      avgDurationMs,
      completedCount: Object.values(results).filter(r => r.status === 'completed').length,
      failedCount,
      cancelledCount,
      reworkCount,
      peakConcurrent: concurrency.peakConcurrent,
      verifiedParallel: concurrency.verifiedParallel,
      budgetExceeded
    },
    checkpoint: { completedResults }
  };
}
