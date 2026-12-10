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

function project(ctx) {
  if (!ctx || !['local_user','project_agent'].includes(ctx.kind) ||
      ctx.principalId !== (ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)) {
    fail('POLICY_DENIED','Authenticated project actor required',403);
  }
  return identifier(ctx.projectId);
}

// Read-only projection: does not initialize tables or propose changes.
export function collectContinuousImprovementSignals(db, learning, ctx) {
  const p=project(ctx);
  const rec=learning.recurrence(ctx);
  const recurrenceSignals=(rec.items??[]).map(item=>({
    signalKind:'recurring_criterion_failure',
    path:item.path,
    targetDir:dirname(String(item.path||'')).replaceAll('\\','/'),
    distinctBaselineCount:item.distinctBaselineCount,
    evidenceRefs:item.evidenceIds,
    provenance:'persisted_criterion_receipts',
    suggestedAction:'academy_and_foundation_review'
  }));
  const hasCompensationsTable=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='mission_compensations'").get());
  let compensationSignals=[];
  let unverifiedCompensations=0;
  if(hasCompensationsTable){
    const rows=db.prepare('SELECT compensation_id, mission_id, task_id, action_kind, status, receipt_json FROM mission_compensations WHERE project_id=? ORDER BY created_at DESC LIMIT 100').all(p);
    const observed=rows.filter(row=>{
      try {
        const r=JSON.parse(row.receipt_json);
        return ['compensated','compensation_failed'].includes(row.status) &&
          r.compensationId===row.compensation_id && r.actionKind===row.action_kind &&
          r.status===row.status && digest(r.result??{})===r.digest &&
          // Legacy default fabricated {ok:true} without a callback. It
          // cannot be distinguished from that legacy path and is excluded.
          !(row.status==='compensated' && Object.keys(r.result??{}).length===1 && r.result.ok===true);
      } catch { return false; }
    });
    unverifiedCompensations=rows.length-observed.length;
    if(observed.length) compensationSignals=[{
      signalKind:'dag_failover_compensation',
      count:observed.length,
      evidenceRefs:observed.map(r=>r.compensation_id),
      provenance:'recorded_core_callback_receipt_not_independent_host_proof',
      suggestedAction:'review_delegation_or_specialist_split'
    }];
  }
  return {
    projectId:p,
    totalSignals:recurrenceSignals.length+compensationSignals.length,
    recurrenceSignals,compensationSignals,unverifiedCompensations,
    coverage:{recurrence:rec.coverage??null,compensations:'latest_100_records'},
    autoApplied:false,requiresHumanApproval:true,
    limitations:[
      'Signals are scoped to recorded criterion receipts and eligible compensation records; they are not independently proven causes or proof of host execution.',
      'Missing, legacy ambiguous and unverified compensation receipts are excluded. No automatic application or promotion.'
    ]
  };
}

export function openContinuousImprovement(db, { learning, rootFor, now = () => new Date().toISOString() } = {}) {
  if (!db) throw new Error('SQLite db required');
  if (!learning) throw new Error('learning service required');
  ensureContinuousImprovementTable(db);

  const collectSignals = ctx => collectContinuousImprovementSignals(db,learning,ctx);

  function proposeFoundationFromSignals(ctx, { targetPaths, evidenceRefs, title, reason } = {}) {
    const p = project(ctx);
    if (!Array.isArray(evidenceRefs) || evidenceRefs.length === 0) {
      fail('INVALID_INPUT', 'At least one observed operational evidenceRef is required');
    }
    if (!Array.isArray(targetPaths) || targetPaths.length === 0) {
      fail('INVALID_INPUT', 'targetPaths required to propose incremental Foundation evolution');
    }
    const observed=collectSignals(ctx);
    const available=new Set([...observed.recurrenceSignals,...observed.compensationSignals].flatMap(s=>s.evidenceRefs??[]));
    if(evidenceRefs.some(ref=>typeof ref!=='string'||!available.has(ref))) {
      fail('INSUFFICIENT_EVIDENCE','Every evidence reference must resolve to a current project-scoped operational signal',422);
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
