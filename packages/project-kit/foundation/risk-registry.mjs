import { hash, id as assertId } from '../../domain/index.mjs';
import {fail} from '../../domain/commands.mjs';

export const RISK_STATES = new Set(['open', 'mitigated', 'accepted_with_rationale', 'superseded']);
export const RISK_SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);

function sanitizeText(raw) {
  return String(raw ?? '')
    .replace(/(?:Bearer\s+|token=|api[_-]?key=|secret=)[A-Za-z0-9._~+/-]{6,}/gi, '[REDACTED_SECRET]')
    .slice(0, 1200);
}

export function openRiskRegistry(db) {
  const upsertStmt = db.prepare(`
    INSERT INTO foundation_risks(project_id, risk_id, severity, category, state, owner_id, system_id, title, summary, rationale, evidence_refs, source, created_at, updated_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id, risk_id) DO UPDATE SET
      severity = excluded.severity,
      category = excluded.category,
      state = excluded.state,
      owner_id = excluded.owner_id,
      system_id = excluded.system_id,
      title = excluded.title,
      summary = excluded.summary,
      rationale = excluded.rationale,
      evidence_refs = excluded.evidence_refs,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);
  const listStmt = db.prepare('SELECT * FROM foundation_risks WHERE project_id = ? ORDER BY updated_at DESC, risk_id ASC');
  const getStmt = db.prepare('SELECT * FROM foundation_risks WHERE project_id = ? AND risk_id = ?');

  const formatRow = row => ({
    riskId: row.risk_id,
    projectId: row.project_id,
    severity: row.severity,
    category: row.category,
    state: row.state,
    ownerId: row.owner_id ?? null,
    systemId: row.system_id ?? null,
    title: row.title,
    summary: row.summary,
    rationale: row.rationale ?? null,
    evidenceRefs: JSON.parse(row.evidence_refs || '[]'),
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });

  function upsertRisk(projectId, input = {}) {
    assertId(projectId, 'projectId');
    const title = sanitizeText(input.title || input.summary || 'Unnamed risk');
    const summary = sanitizeText(input.summary || input.title || '');
    if (!title.trim() || !summary.trim()) throw Error('Risk requires non-empty title and summary');
    const severity = RISK_SEVERITIES.has(input.severity) ? input.severity : 'medium';
    const state = RISK_STATES.has(input.state) ? input.state : 'open';
    if (state === 'accepted_with_rationale' && !String(input.rationale ?? '').trim()) {
      throw Error('accepted_with_rationale state requires explicit rationale');
    }
    const riskId = input.riskId ? String(input.riskId) : `risk-${hash(`${projectId}:${input.category ?? 'general'}:${title}`).slice(0, 14)}`;
    const now = new Date().toISOString();
    const existing = getStmt.get(projectId, riskId);
    const createdAt = existing?.created_at ?? now;
    const refs = Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(String).slice(0, 32) : [];

    upsertStmt.run(
      projectId,
      riskId,
      severity,
      String(input.category || 'architecture'),
      state,
      input.ownerId ? String(input.ownerId) : null,
      input.systemId ? String(input.systemId) : null,
      title,
      summary,
      input.rationale ? sanitizeText(input.rationale) : null,
      JSON.stringify(refs),
      String(input.source || 'foundation'),
      createdAt,
      now
    );
    return formatRow(getStmt.get(projectId, riskId));
  }

  function transitionRisk(projectId, riskId, { state, rationale = null, evidenceRefs = null, ownerId = null } = {}) {
    assertId(projectId, 'projectId');
    if (!RISK_STATES.has(state)) throw Error(`Invalid risk state: ${state}`);
    const row = getStmt.get(projectId, riskId);
    if (!row) throw Error(`Unknown risk: ${riskId}`);
    if (state === 'accepted_with_rationale' && !String(rationale ?? '').trim()) {
      throw Error('accepted_with_rationale requires explicit rationale');
    }
    const nextRefs = Array.isArray(evidenceRefs) ? evidenceRefs.map(String).slice(0, 32) : JSON.parse(row.evidence_refs || '[]');
    const nextRationale = rationale != null ? sanitizeText(rationale) : row.rationale;
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE foundation_risks
      SET state = ?, rationale = ?, evidence_refs = ?, owner_id = COALESCE(?, owner_id), updated_at = ?
      WHERE project_id = ? AND risk_id = ?
    `).run(state, nextRationale, JSON.stringify(nextRefs), ownerId, now, projectId, riskId);
    return formatRow(getStmt.get(projectId, riskId));
  }

  function listRisks(projectId, { state = null, severity = null, limit = 50, offset = 0 } = {}) {
    assertId(projectId, 'projectId');
    let rows = listStmt.all(projectId).map(formatRow);
    if (state) rows = rows.filter(r => r.state === state);
    if (severity) rows = rows.filter(r => r.severity === severity);
    const total = rows.length;
    const page = rows.slice(offset, offset + Math.min(100, Math.max(1, limit)));
    return { total, offset, limit, items: page };
  }

  // Public reports are not deterministic gate observations. Neither a
  // creator decision nor an agent's claim can overwrite a live checker risk.
  function recordReportedRisk(ctx,input={},transition=false){
    const p=assertId(ctx?.projectId,'projectId'),local=ctx?.kind==='local_user'&&ctx.principalId==='local-user';
    if(!local&&!(ctx?.kind==='project_agent'&&ctx.principalId==='agent:'+p))fail('POLICY_DENIED','Authenticated project principal required',403);
    const riskId=input.riskId?String(input.riskId):`risk-${hash(`${p}:${input.category??'general'}:${sanitizeText(input.title||input.summary||'Unnamed risk')}`).slice(0,14)}`;
    const previous=getStmt.get(p,riskId);
    if(riskId.startsWith('risk-gate-')||previous?.source==='deterministic_gate')fail('POLICY_DENIED','Deterministic risks can only be changed by the Core checker',403);
    if(input.source!==undefined)fail('POLICY_DENIED','Risk provenance is assigned by Core',403);
    const state=input.state??'open';
    if(!local&&(state!=='open'||transition||previous))fail('POLICY_DENIED','Agent may register a new open risk; creator decisions cannot be overwritten',403);
    if(local&&previous&&input.expectedUpdatedAt!==previous.updated_at)fail('REVISION_CONFLICT','Review the current risk before changing its state',409);
    if(state==='mitigated'&&(!Array.isArray(input.evidenceRefs)||!input.evidenceRefs.length))fail('INSUFFICIENT_EVIDENCE','Mitigation requires evidence references; this remains a declared decision',422);
    if(transition)return transitionRisk(p,riskId,input);
    return upsertRisk(p,{...input,riskId,state,source:local?'local_user_reported':'agent_reported'});
  }

  function seedFromProposal(projectId, proposal) {
    const created = [];
    for (const r of proposal?.knowledgeModel?.risks ?? proposal?.risks ?? []) {
      const msg = typeof r === 'string' ? r : (r.description || r.summary || r.title || '');
      if (!msg.trim()) continue;
      const riskId=r.id?String(r.id):`risk-${hash(`${projectId}:${r.category??'foundation_gap'}:${sanitizeText(msg.slice(0,120))}`).slice(0,14)}`;
      if(riskId.startsWith('risk-gate-')||getStmt.get(projectId,riskId))continue;
      created.push(upsertRisk(projectId, {
        riskId,
        severity: r.severity ?? 'medium',
        category: r.category ?? 'foundation_gap',
        state: 'open',
        systemId: r.systemId ?? null,
        title: msg.slice(0, 120),
        summary: msg,
        evidenceRefs: r.evidenceRefs ?? [],
        source: 'discovery_seed'
      }));
    }
    for (const c of proposal?.knowledgeModel?.boundaryContracts ?? proposal?.proposedBoundaryContracts ?? []) {
      if (['security_risk', 'technical_debt', 'hypothesis'].includes(c.claimRole)) {
        const riskId=`risk-boundary-${c.id}`;
        if(getStmt.get(projectId,riskId))continue;
        created.push(upsertRisk(projectId, {
          riskId,
          severity: c.claimRole === 'security_risk' ? 'high' : 'medium',
          category: c.claimRole,
          state: 'open',
          systemId: c.producer?.systemId ?? null,
          title: c.name,
          summary: c.riskHandling || c.claimRationale || c.invariant,
          evidenceRefs: c.evidenceRefs ?? [],
          source: 'boundary_contract'
        }));
      }
    }
    return created;
  }

  function sanitizedReport(projectId) {
    const all = listStmt.all(projectId).map(formatRow);
    const byState = { open: 0, mitigated: 0, accepted_with_rationale: 0, superseded: 0 };
    const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const r of all) {
      byState[r.state] = (byState[r.state] ?? 0) + 1;
      bySeverity[r.severity] = (bySeverity[r.severity] ?? 0) + 1;
    }
    return {
      schemaVersion: 1,
      projectId,
      total: all.length,
      byState,
      bySeverity,
      openCriticalOrHigh: all.filter(r => r.state === 'open' && ['critical', 'high'].includes(r.severity)),
      items: all.map(r => ({ ...r, summary: sanitizeText(r.summary), rationale: r.rationale ? sanitizeText(r.rationale) : null }))
    };
  }

  const CRITICAL_GATE_CODES = new Set([
    'OWNERSHIP_WRITE_CONFLICT',
    'GHOST_OWNER_REFERENCE',
    'OWNERSHIP_ROOT_CATCHALL',
    'OWNERSHIP_PATH_TRAVERSAL',
    'OWNERSHIP_SYMLINK_REJECTED',
    'V5_SECURITY_REVIEW_INCOMPLETE',
    'SECURITY_RISK_AS_INVARIANT'
  ]);

  function syncDeterministicFindings(projectId, qualityReport, { proposalVersion = null, proposalHash = null } = {}) {
    assertId(projectId, 'projectId');
    const blockingFindings = (qualityReport?.deterministicValidation?.findings ?? [])
      .filter(f => f.classification === 'blocking' || f.code === 'V552_COMPETENCY_DELIVERY_STARVED');

    // Deduplicate findings by (code, entityId) so 140 conflicts on the same owner don't flood 140 duplicate rows
    const grouped = new Map();
    for (const f of blockingFindings) {
      const code = String(f.code ?? 'BLOCKING_FINDING');
      const entityId = String(f.entityId ?? 'foundation');
      const key = `${code}:${entityId}`;
      const bucket = grouped.get(key) ?? {
        code,
        entityId,
        entityKind: String(f.entityKind ?? 'foundation'),
        messages: [],
        count: 0
      };
      bucket.count += 1;
      if (bucket.messages.length < 5 && f.message && !bucket.messages.includes(f.message)) {
        bucket.messages.push(String(f.message));
      }
      grouped.set(key, bucket);
    }

    const activeRiskIds = new Set();
    const opened = [];
    const reopened = [];
    const resolved = [];
    const tag = [
      proposalVersion != null ? `v${proposalVersion}` : null,
      proposalHash ? String(proposalHash).slice(0, 12) : null
    ].filter(Boolean).join('@');

    for (const [, bucket] of grouped.entries()) {
      const riskId = `risk-gate-${hash(`${projectId}:${bucket.code}:${bucket.entityId}`).slice(0, 12)}`;
      activeRiskIds.add(riskId);
      const existing = getStmt.get(projectId, riskId);
      const severity = CRITICAL_GATE_CODES.has(bucket.code) ? 'critical' : 'high';
      const title = `[${bucket.code}] ${bucket.entityId}${bucket.count > 1 ? ` (${bucket.count}x)` : ''}`;
      const summary = bucket.messages.join(' | ');
      const evidenceRefs = [
        `gate:${bucket.code}`,
        `entity:${bucket.entityId}`,
        ...(tag ? [`proposal:${tag}`] : [])
      ];

      let rationale = existing?.rationale ?? null;
      if (existing && existing.state === 'mitigated') {
        const prevCountMatch = String(existing.rationale ?? '').match(/recurrences=(\d+)/);
        const recurrences = (prevCountMatch ? Number(prevCountMatch[1]) : 0) + 1;
        rationale = `Recorrente após mitigação anterior (recurrences=${recurrences}${tag ? `, proposal=${tag}` : ''}).`;
        const row = upsertRisk(projectId, {
          riskId,
          severity,
          category: bucket.code.toLowerCase(),
          state: 'open',
          ownerId: bucket.entityKind === 'specialist' ? bucket.entityId : null,
          systemId: bucket.entityKind === 'system' ? bucket.entityId : null,
          title,
          summary,
          rationale,
          evidenceRefs,
          source: 'deterministic_gate'
        });
        reopened.push(row);
      } else {
        const row = upsertRisk(projectId, {
          riskId,
          severity,
          category: bucket.code.toLowerCase(),
          state: severity!=='critical'&&existing?.state === 'accepted_with_rationale' ? 'accepted_with_rationale' : 'open',
          ownerId: bucket.entityKind === 'specialist' ? bucket.entityId : null,
          systemId: bucket.entityKind === 'system' ? bucket.entityId : null,
          title,
          summary,
          rationale: existing?.state === 'accepted_with_rationale' ? existing.rationale : rationale,
          evidenceRefs,
          source: 'deterministic_gate'
        });
        opened.push(row);
      }
    }

    // Automatically mark previously open deterministic_gate risks as mitigated when blocking finding disappears
    const existingAll = listStmt.all(projectId);
    for (const row of existingAll) {
      if (row.source === 'deterministic_gate' && row.state === 'open' && !activeRiskIds.has(row.risk_id)) {
        const updated = transitionRisk(projectId, row.risk_id, {
          state: 'mitigated',
          rationale: `Achado bloqueante resolvido na validação determinística${tag ? ` (${tag})` : ''}.`
        });
        resolved.push(updated);
      }
    }

    return {
      syncedCount: activeRiskIds.size,
      openedCount: opened.length,
      reopenedCount: reopened.length,
      resolvedCount: resolved.length,
      opened,
      reopened,
      resolved
    };
  }

  return { upsertRisk, transitionRisk, recordReportedRisk, listRisks, seedFromProposal, syncDeterministicFindings, sanitizedReport };
}
