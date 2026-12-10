import { fail } from '../../domain/commands.mjs';

/**
 * Validates that plan tasks form an acyclic DAG with existing dependencies,
 * and computes deterministic topological execution waves.
 */
export function validateDagTopology(tasks = []) {
  if (!Array.isArray(tasks) || tasks.length === 0) {
    fail('INVALID_INPUT', 'DAG must contain at least one task');
  }
  const byId = new Map();
  for (const t of tasks) {
    if (!t || typeof t.id !== 'string' || !t.id.trim()) {
      fail('INVALID_INPUT', 'Each DAG task requires a non-empty string id');
    }
    if (byId.has(t.id)) {
      fail('INVALID_INPUT', `Duplicate DAG task id: ${t.id}`);
    }
    byId.set(t.id, {
      ...t,
      dependsOn: Array.isArray(t.dependsOn) ? [...new Set(t.dependsOn)] : []
    });
  }

  for (const t of byId.values()) {
    for (const dep of t.dependsOn) {
      if (!byId.has(dep)) {
        fail('INVALID_INPUT', `Missing DAG dependency '${dep}' referenced by '${t.id}'`);
      }
      if (dep === t.id) {
        fail('INVALID_INPUT', `Self-dependency cycle on task '${t.id}'`);
      }
    }
  }

  const inDegree = new Map();
  const dependents = new Map();
  for (const t of byId.values()) {
    inDegree.set(t.id, t.dependsOn.length);
    dependents.set(t.id, []);
  }
  for (const t of byId.values()) {
    for (const dep of t.dependsOn) {
      dependents.get(dep).push(t.id);
    }
  }

  const waves = [];
  let ready = [...byId.keys()].filter(k => inDegree.get(k) === 0).sort();
  let visited = 0;
  while (ready.length > 0) {
    waves.push(ready);
    visited += ready.length;
    const nextReady = [];
    for (const node of ready) {
      for (const child of dependents.get(node)) {
        const deg = inDegree.get(child) - 1;
        inDegree.set(child, deg);
        if (deg === 0) nextReady.push(child);
      }
    }
    ready = nextReady.sort();
  }

  if (visited !== byId.size) {
    fail('INVALID_INPUT', 'Cycle detected in mission DAG');
  }

  return {
    valid: true,
    taskCount: byId.size,
    waves,
    tasks: [...byId.values()]
  };
}

/**
 * Computes deterministic dynamic DAG replanning / failover + compensation actions
 * when a task fails or hits recovery_required.
 */
export function replanDagOnFailure({
  currentPlan,
  failedTaskId,
  failureReason = 'task_failed',
  correctionCount = 0,
  maxCorrectionRounds = 2,
  completedTaskIds = [],
  backupSpecialistId = null,
  replacementTasks = null,
  compensationActions = []
} = {}) {
  if (!currentPlan || !Array.isArray(currentPlan.tasks)) {
    fail('INVALID_INPUT', 'currentPlan with tasks required for DAG replanning');
  }
  const baseTopo = validateDagTopology(currentPlan.tasks);
  const failedTask = baseTopo.tasks.find(t => t.id === failedTaskId);
  if (!failedTask) {
    fail('NOT_FOUND', `Failed task '${failedTaskId}' not found in current plan`, 404);
  }

  const preservedValidatedTasks = new Set(Array.isArray(completedTaskIds) ? completedTaskIds : []);
  preservedValidatedTasks.delete(failedTaskId);

  const actions = compensationActions.length > 0
    ? [...compensationActions]
    : [
        { kind: 'release_lease', targetTaskId: failedTaskId, idempotent: true },
        { kind: 'fence_partial_artifacts', targetTaskId: failedTaskId, idempotent: true }
      ];

  // AGENTS.md rule: max two correction rounds before mandatory replanning / council escalation
  if (correctionCount >= maxCorrectionRounds && !replacementTasks) {
    return {
      action: 'escalate_council',
      reason: 'max_correction_rounds_reached',
      failedTaskId,
      correctionCount,
      maxCorrectionRounds,
      preservedValidatedTasks: [...preservedValidatedTasks],
      compensationActions: actions,
      nextPlan: null
    };
  }

  let nextTasks;
  let action;
  if (Array.isArray(replacementTasks) && replacementTasks.length > 0) {
    action = 'replan_dag';
    nextTasks = baseTopo.tasks.filter(t => t.id !== failedTaskId).concat(replacementTasks);
  } else if (backupSpecialistId) {
    if (backupSpecialistId === failedTask.specialistId) {
      fail('INVALID_INPUT', 'Failover backupSpecialistId must differ from failed specialist');
    }
    action = 'failover_specialist';
    nextTasks = baseTopo.tasks.map(t =>
      t.id === failedTaskId
        ? {
            ...t,
            title: `${t.title} [failover:${backupSpecialistId}]`,
            specialistId: backupSpecialistId,
            failoverFrom: failedTask.specialistId || null
          }
        : t
    );
  } else {
    action = 'replan_dag';
    nextTasks = baseTopo.tasks.map(t =>
      t.id === failedTaskId
        ? { ...t, title: `${t.title} [revised: ${failureReason}]` }
        : t
    );
  }

  const nextTopo = validateDagTopology(nextTasks);
  return {
    action,
    reason: failureReason,
    failedTaskId,
    priorVersion: currentPlan.version ?? 1,
    nextVersion: (currentPlan.version ?? 1) + 1,
    preservedValidatedTasks: [...preservedValidatedTasks],
    blockedDownstreamTasks: nextTopo.tasks
      .filter(t => t.dependsOn.includes(failedTaskId))
      .map(t => t.id),
    compensationActions: actions,
    nextPlan: {
      version: (currentPlan.version ?? 1) + 1,
      tasks: nextTopo.tasks,
      waves: nextTopo.waves
    }
  };
}
