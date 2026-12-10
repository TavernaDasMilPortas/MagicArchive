import { posix } from 'node:path';
import { statSync } from 'node:fs';
import { normalizeSafeRelPath, resolveSafeProjectPath } from '../../../packages/project-kit/safe-path.mjs';
import { assertShape, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, shortText } from '../../../packages/domain/missions.mjs';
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
  const recurrenceSignals=(rec.items??[]).map(item=>{
    const path=String(item.path??'').replaceAll('\\','/');
    let targetDir=null;
    try{
      const candidate=normalizeSafeRelPath(posix.dirname(path));
      if(!['.','assets','src','source','packages','scripts','lib','apps','docs'].includes(candidate.toLowerCase()))targetDir=candidate;
    }catch{}
    const signal={
      signalKind:'recurring_criterion_failure',
      groupId:item.groupId,
      path,
      targetDir,
      distinctBaselineCount:item.distinctBaselineCount,
      evidenceRefs:[...new Set(item.evidenceIds??[])].sort(),
      provenance:'persisted_criterion_receipts',
      suggestedAction:'academy_and_foundation_review'
    };
    return {...signal,signalHash:digest({projectId:p,...signal}),proposalEligible:Boolean(targetDir&&signal.evidenceRefs.length>=2)};
  });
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

    return persistProposal(p,absRoot,{targetPaths,evidenceRefs,reason:reason||title||'Operational feedback evolution'});
  }

  // Only this method is exposed to a human-facing route. A historical
  // compensation receipt alone cannot identify a subsystem to rewrite.
  // Derive both the target and receipts from the CURRENT recurrence group.
  function proposeRecurrenceEvolution(ctx,input) {
    const p=project(ctx);
    if(ctx.kind!=='local_user')fail('POLICY_DENIED','Creator authorization required to prepare a recurrence-based evolution',403);
    assertShape(input,['signalHash','reason'],['signalHash','reason']);
    if(typeof input.signalHash!=='string'||! /^[a-f0-9]{64}$/.test(input.signalHash))fail('INVALID_INPUT','Exact signalHash required');
    const reason=shortText(input.reason,1000);
    const signal=collectSignals(ctx).recurrenceSignals.find(s=>s.signalHash===input.signalHash);
    if(!signal)fail('REVISION_CONFLICT','Recurrence signal changed; refresh before preparing evolution',409);
    if(!signal.proposalEligible)fail('INVALID_INPUT','No specific authored target is supported by this signal');
    const absRoot=typeof rootFor==='function'?rootFor(p):null;
    if(!absRoot)fail('INVALID_INPUT','Project workspace root unavailable');
    let dir;
    try { dir=resolveSafeProjectPath(absRoot,signal.targetDir,{allowMissingLeaf:false}).fullPath; }
    catch { fail('SCOPE_DENIED','Signal target is not a safe current project path',403); }
    if(!statSync(dir).isDirectory())fail('INVALID_INPUT','Signal target must be a directory');
    return persistProposal(p,absRoot,{targetPaths:[signal.targetDir],evidenceRefs:signal.evidenceRefs,reason,signalHash:signal.signalHash});
  }

  function persistProposal(p,absRoot,{targetPaths,evidenceRefs,reason,signalHash=null}){
    // One transaction covers the canonical proposal and its evidence link.
    // Same current recurrence hash is idempotent; rejection is retained.
    const deterministicId=signalHash?'lnk-'+digest({p,signalHash}).slice(0,32):null;
    db.exec('BEGIN IMMEDIATE');
    try {
      ensureProjectScope(db,p);
      if(deterministicId){
        const existing=db.prepare('SELECT evolution_id,evidence_refs_json FROM foundation_academy_links WHERE project_id=? AND link_id=?').get(p,deterministicId);
        if(existing){
          const row=db.prepare('SELECT * FROM foundation_incremental_proposals WHERE project_id=? AND evolution_id=?').get(p,existing.evolution_id);
          if(!row)fail('INTEGRITY_FAILED','Linked evolution proposal is missing',422);
          const current=JSON.parse(row.body),{proposalHash,...body}=current;
          if(proposalHash!==row.proposal_hash||current.state!==row.state||current.projectId!==p||current.evolutionId!==existing.evolution_id||JSON.stringify(JSON.parse(existing.evidence_refs_json))!==JSON.stringify(evidenceRefs))fail('INTEGRITY_FAILED','Linked evolution proposal is inconsistent',422);
          // Older applied records had a legacy nested hash. Do not reuse
          // them as a new approval; return only the persisted terminal state.
          if(current.state==='proposed'&&digest(body)!==row.proposal_hash)fail('INTEGRITY_FAILED','Linked proposal hash changed',422);
          db.exec('COMMIT');
          return {linkId:deterministicId,evolutionId:current.evolutionId,proposalHash,recommendedStrategy:current.recommendedStrategy,state:current.state,autoApplied:false,requiresHumanApproval:true,evidenceRefs,replayed:true};
        }
      }
      const proposal=proposeIncrementalEvolution(db,p,absRoot,{targetPaths,reason});
      const linkId=deterministicId??'lnk-'+digest({p,evolutionId:proposal.evolutionId,evidenceRefs}).slice(0,32);
      db.prepare(`INSERT INTO foundation_academy_links(project_id,link_id,evolution_id,signal_kind,evidence_refs_json,status,created_at)
        VALUES(?,?,?,?,?,?,?)`).run(p,linkId,proposal.evolutionId,signalHash?'recurring_criterion_failure':'operational_feedback',JSON.stringify(evidenceRefs),'proposed',now());
      db.exec('COMMIT');
      return {linkId,evolutionId:proposal.evolutionId,proposalHash:proposal.proposalHash,recommendedStrategy:proposal.recommendedStrategy,state:proposal.state,autoApplied:false,requiresHumanApproval:true,evidenceRefs,replayed:false};
    } catch(err){
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return {
    collectSignals,
    proposeFoundationFromSignals,
    proposeRecurrenceEvolution
  };
}
