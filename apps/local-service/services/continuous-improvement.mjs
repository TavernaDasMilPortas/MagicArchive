import { dirname } from 'node:path';
import { digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier } from '../../../packages/domain/missions.mjs';
import { proposeIncrementalEvolution } from '../../../packages/project-kit/foundation/incremental-evolution.mjs';
import { ensureProjectScope } from './scopes.mjs';

export function ensureContinuousImprovementTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_academy_links (
      project_id TEXT NOT NULL,
      link_id TEXT NOT NULL,
      evolution_id TEXT NOT NULL,
      signal_kind TEXT NOT NULL,
      evidence_refs_json TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, link_id)
    );
  `);
}

export function openContinuousImprovement(db, { learning, rootFor, now = () => new Date().toISOString() } = {}) {
  if (!db) throw new Error('SQLite db required');
  if (!learning) throw new Error('learning service required');
  ensureContinuousImprovementTable(db);

  function project(ctx) {
    if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind)) {
      fail('POLICY_DENIED', 'Project actor required', 403);
    }
    return identifier(ctx.projectId);
  }

  function collectSignals(ctx) {
    const p = project(ctx);
    const rec = learning.recurrence(ctx);
    const recurrenceSignals = (rec.items ?? []).map(item => ({
      signalKind: 'recurring_criterion_failure',
      path: item.path,
      targetDir: dirname(String(item.path || '')).replaceAll('\\', '/'),
      distinctBaselineCount: item.distinctBaselineCount,
      evidenceRefs: item.evidenceIds,
      suggestedAction: 'academy_and_foundation_review'
    }));

    const hasCompensationsTable = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='mission_compensations'").get()
    );
    let compensationSignals = [];
    if (hasCompensationsTable) {
      const compRows = db
        .prepare('SELECT compensation_id, mission_id, task_id, action_kind, status FROM mission_compensations WHERE project_id=? ORDER BY created_at DESC LIMIT 100')
        .all(p);
      if (compRows.length > 0) {
        compensationSignals = [{
          signalKind: 'dag_failover_compensation',
          count: compRows.length,
          evidenceRefs: compRows.map(r => r.compensation_id),
          suggestedAction: 'review_delegation_or_specialist_split'
        }];
      }
    }

    return {
      projectId: p,
      totalSignals: recurrenceSignals.length + compensationSignals.length,
      recurrenceSignals,
      compensationSignals,
      autoApplied: false,
      requiresHumanApproval: true,
      limitations: [
        'Signals derive exclusively from observed criterion receipts and compensation records; never inferred from idle time or heartbeats.'
      ]
    };
  }

  function proposeFoundationFromSignals(ctx, { targetPaths, evidenceRefs, title, reason } = {}) {
    const p = project(ctx);
    if (!Array.isArray(evidenceRefs) || evidenceRefs.length === 0) {
      fail('INVALID_INPUT', 'At least one observed operational evidenceRef is required');
    }
    if (!Array.isArray(targetPaths) || targetPaths.length === 0) {
      fail('INVALID_INPUT', 'targetPaths required to propose incremental Foundation evolution');
    }
    const absRoot = typeof rootFor === 'function' ? rootFor(p) : null;
    if (!absRoot) fail('INVALID_INPUT', 'Project workspace root unavailable');

    const proposal = proposeIncrementalEvolution(db, p, absRoot, {
      targetPaths,
      reason: reason || title || 'Operational feedback evolution',
      trigger: 'continuous_learning_signal',
      actor: ctx.kind === 'local_user' ? 'local-user' : 'agent'
    });

    const linkId = `lnk-${digest({ p, evolutionId: proposal.evolutionId, evidenceRefs }).slice(0, 12)}`;
    const at = now();
    db.exec('BEGIN IMMEDIATE');
    try {
      ensureProjectScope(db, p);
      db.prepare(`
        INSERT INTO foundation_academy_links(project_id, link_id, evolution_id, signal_kind, evidence_refs_json, status, created_at)
        VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(project_id, link_id) DO NOTHING
      `).run(p, linkId, proposal.evolutionId, 'operational_feedback', JSON.stringify(evidenceRefs), 'proposed', at);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      linkId,
      evolutionId: proposal.evolutionId,
      proposalHash: proposal.proposalHash,
      recommendedStrategy: proposal.recommendedStrategy,
      state: proposal.state,
      autoApplied: false,
      requiresHumanApproval: true,
      evidenceRefs
    };
  }

  return {
    collectSignals,
    proposeFoundationFromSignals
  };
}
