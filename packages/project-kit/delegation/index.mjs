import {available,capacity} from './capacity.mjs';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { id } from '../../domain/index.mjs';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../safe-path.mjs';

export const DELEGATION_STATES = new Set([
  'planned', 'queued', 'reserved', 'running_declared',
  'waiting', 'review', 'validated', 'failed', 'cancelled', 'expired'
]);

const ACTIVE_STATES = new Set(['reserved', 'running_declared', 'waiting']);
const hasLiveLease = (d, now) => ACTIVE_STATES.has(d.state) && Number.isFinite(d.leaseExpiresAt) && d.leaseExpiresAt > now;
function requireLease(d, leaseId, opts, now) {
  if (!hasLiveLease(d, now) || typeof leaseId !== 'string' || d.leaseId !== leaseId) throw Error('Lease is inactive or mismatched');
  if (!Number.isSafeInteger(opts.fencingEpoch) || opts.fencingEpoch !== d.fencingEpoch || !Number.isSafeInteger(opts.expectedRevision) || opts.expectedRevision !== d.revision) throw Error('Stale or missing lease fencing/revision');
}
function nextRevision(d) { d.revision = (d.revision ?? 0) + 1; }

const COMPOUND_ASSET_EXTS = ['.prefab', '.unity', '.asset', '.mat', '.controller', '.anim', '.cs', '.asmdef', '.shader'];

export const COOPERATIVE_BOUNDARY_NOTE =
  'Cooperative package-level lease only; does not sandbox OS processes or lock files outside MagicArchive.';

export function normalizeScopedPath(rawPath, projectRoot = null) {
  try {
    const norm=normalizeSafeRelPath(rawPath);
    // Validate the original casing against the filesystem. The lower-case
    // value below is only the conservative cross-platform conflict key.
    if(projectRoot)resolveSafeProjectPath(projectRoot,norm,{allowMissingLeaf:true});
    return norm.toLowerCase();
  } catch(err) {
    if(err?.code==='SYMLINK_ESCAPE') {
      const error=new Error('Symlink detected in delegation scope: Symbolic link / junction blocked',{cause:err});
      error.code=err.code;throw error;
    }
    const error=new Error('Unsafe delegation path outside project: '+String(rawPath),{cause:err});
    error.code=err?.code??'UNSAFE_PATH';throw error;
  }
}

export function expandCompoundAssetPaths(normalizedPath) {
  const out = new Set([normalizedPath]);
  const key=normalizedPath.toLowerCase();
  if (key.endsWith('.meta')) {
    out.add(normalizedPath.slice(0, -5));
  } else if (COMPOUND_ASSET_EXTS.some(ext => key.endsWith(ext))) {
    out.add(normalizedPath + '.meta');
  }
  return [...out];
}

function pathsOverlap(a, b) {
  return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
}

function scopesOverlap(scopeA, scopeB) {
  const expA = scopeA.flatMap(expandCompoundAssetPaths);
  const expB = scopeB.flatMap(expandCompoundAssetPaths);
  return expA.some(a => expB.some(b => pathsOverlap(a, b)));
}

export function suggestSpecialist(catalog, input = {}) {
  const agents = Array.isArray(catalog?.agents) ? catalog.agents : Array.isArray(catalog) ? catalog : [];
  const reqPaths = (Array.isArray(input.paths) ? input.paths : []).map(p => String(p).toLowerCase().replaceAll('\\', '/'));
  const reqComp = new Set((Array.isArray(input.competencies) ? input.competencies : []).map(c => String(c).toLowerCase()));
  const system = String(input.system ?? '').toLowerCase();
  const risk = String(input.risk ?? 'medium').toLowerCase();
  const history = input.history ?? {};

  const candidates = agents
    .filter(a => (a.state ?? 'active') === 'active' && a.routingEligible!==false && !['retired','superseded','historical','quarantined','disabled','revoked'].includes(a.lifecycleState) && a.entityKind !== 'skill_only' && a.definition?.artifactKind!=='skill_only' && a.executionMode!=='skill_reference_only' && (!input.projectId||!(a.projectId??a.definition?.projectId)||(a.projectId??a.definition?.projectId)===input.projectId))
    .map(a => {
      let score = 0;
      const reasons = [];
      const aPaths = (a.paths ?? []).map(p => String(p).toLowerCase().replaceAll('\\', '/'));
      const matchedPaths = reqPaths.filter(rp => aPaths.some(ap => pathsOverlap(rp, ap)));
      if (matchedPaths.length) {
        score += matchedPaths.length * 6;
        reasons.push('paths match (' + matchedPaths.join(', ') + ')');
      }
      if (system && (a.id.toLowerCase().includes(system) || a.title.toLowerCase().includes(system) || (a.description ?? '').toLowerCase().includes(system))) {
        score += 5;
        reasons.push('system match (' + system + ')');
      }
      const aComp = new Set([...(a.competencies ?? []), ...(a.triggers ?? [])].map(x => String(x).toLowerCase()));
      const matchedComp = [...reqComp].filter(c => aComp.has(c));
      if (matchedComp.length) {
        score += matchedComp.length * 3;
        reasons.push('competencies (' + matchedComp.join(', ') + ')');
      }
      if (risk === 'high' && ['checker', 'discipline'].includes(a.role)) {
        score += 2;
        reasons.push('high-risk review/guardian affinity');
      }
      const hist = history[a.id];
      if (hist && typeof hist.validated === 'number') {
        score += Math.min(3, hist.validated);
        reasons.push('validated history (' + hist.validated + ')');
      }
      const minimalContextRefs = [
        ...(a.dossier ? [a.dossier] : []),
        ...matchedPaths.slice(0, 3)
      ];
      return {
        id: a.id,
        title: a.title,
        role: a.role,
        scope: a.scope,
        score,
        reasons,
        minimalContextRefs
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const smallTask = input.estimatedSize === 'small' || (risk === 'low' && reqPaths.length <= 1);
  return {
    recommended: candidates[0] ?? null,
    alternatives: candidates.slice(1, 4),
    recommendDirect: smallTask,
    directReason: smallTask ? 'Small/low-risk task: Archmage can execute directly or request a brief opinion without spawning parallel workers.' : null,
    cooperativeNotice: COOPERATIVE_BOUNDARY_NOTE
  };
}

export function openDelegations(dbOrPath,{budget=()=>capacity({nativeParallelWorkers:2})}={}) {
  let db;
  let ownsDb = false;
  if (typeof dbOrPath === 'string') {
    mkdirSync(dirname(dbOrPath), { recursive: true });
    db = new DatabaseSync(dbOrPath);
    ownsDb = true;
  } else {
    db = dbOrPath;
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS delegations (
      delegation_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      plan_version INTEGER NOT NULL,
      task_id TEXT NOT NULL,
      specialist_id TEXT NOT NULL,
      state TEXT NOT NULL,
      body TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_delegations_project ON delegations(project_id, state);
  `);

  const selProject = db.prepare('SELECT body FROM delegations WHERE project_id = ? ORDER BY updated_at ASC');
  const selOne = db.prepare('SELECT body FROM delegations WHERE project_id = ? AND delegation_id = ?');
  const selAny = db.prepare('SELECT project_id FROM delegations WHERE delegation_id = ?');
  const upsert = db.prepare(`
    INSERT INTO delegations(delegation_id, project_id, mission_id, plan_version, task_id, specialist_id, state, body, updated_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(delegation_id) DO UPDATE SET
      state = excluded.state,
      body = excluded.body,
      updated_at = excluded.updated_at
  `);

  function expireStaleLeases(projectId, now = Date.now()) {
    id(projectId, 'projectId');
    const rows = selProject.all(projectId).map(r => JSON.parse(r.body));
    let expired = 0;
    for (const d of rows) {
      if (ACTIVE_STATES.has(d.state) && typeof d.leaseExpiresAt === 'number' && d.leaseExpiresAt <= now) {
        d.state = 'expired';
        nextRevision(d);
        d.updatedAt = now;
        d.expiredAt = new Date(now).toISOString();
        upsert.run(d.delegationId, d.projectId, d.missionId, d.planVersion, d.taskId, d.specialistId, d.state, JSON.stringify(d), now);
        expired++;
      }
    }
    return { expired };
  }

  function listDelegations(projectId, filters = {}) {
    id(projectId, 'projectId');
    // Serialise expiry writes with reservation/renewal in other connections.
    db.exec('BEGIN IMMEDIATE');
    try { expireStaleLeases(projectId, filters.now ?? Date.now()); db.exec('COMMIT'); }
    catch (err) { db.exec('ROLLBACK'); throw err; }
    return selProject.all(projectId)
      .map(r => JSON.parse(r.body))
      .filter(d => (!filters.state || d.state === filters.state) && (!filters.missionId || d.missionId === filters.missionId));
  }

  function reserveTask(projectRoot, contract, opts = {}) {
    const now = opts.now ?? Date.now();
    const ttlMs = Math.min(3600_000, Math.max(5_000, Number(opts.ttlMs ?? 300_000)));
    const projectId = id(contract.projectId, 'projectId');
    const delegationId = id(contract.delegationId ?? ('del-' + randomUUID().slice(0, 12)), 'delegationId');
    const missionId = id(contract.missionId ?? 'default-mission', 'missionId');
    const taskId = id(contract.taskId, 'taskId');
    const specialistId = id(contract.specialistId, 'specialistId');
    const planVersion = Number.isInteger(contract.planVersion) && contract.planVersion >= 1 ? contract.planVersion : 1;
    const depth = contract.depth ?? 1;
    if (depth !== 1) throw new Error('Only one delegation layer (depth=1) is permitted');
    const correctionCount = contract.correctionCount ?? 0;
    if (!Number.isInteger(correctionCount) || correctionCount < 0 || correctionCount > 2) {
      throw new Error('Replan required after two corrections');
    }
    if (!contract.goal || typeof contract.goal !== 'string' || !contract.acceptance) {
      throw new Error('Delegation contract requires goal and acceptance');
    }

    for(const field of ['paths','readScope','writeScope']){
      if(contract[field]!==undefined&&(!Array.isArray(contract[field])||contract[field].length>100||contract[field].some(p=>typeof p!=='string')))throw Error('Invalid bounded delegation '+field);
    }
    const paths = (Array.isArray(contract.paths) ? contract.paths : []).map(p => normalizeScopedPath(p, projectRoot));
    const readScope = Array.isArray(contract.readScope) ? contract.readScope.map(p => normalizeScopedPath(p, projectRoot)) : [...paths];
    const writeScope = (Array.isArray(contract.writeScope) ? contract.writeScope : []).map(p => normalizeScopedPath(p, projectRoot));
    // Validate the actual paired asset/meta path as well as its conflict key.
    for(const raw of [...(contract.paths??[]),...(contract.readScope??[]),...(contract.writeScope??[])]) {
      const norm=normalizeSafeRelPath(raw);
      if(norm.toLowerCase().endsWith('.meta'))normalizeScopedPath(norm.slice(0,-5),projectRoot);
      else if(COMPOUND_ASSET_EXTS.some(ext=>norm.toLowerCase().endsWith(ext)))normalizeScopedPath(norm+'.meta',projectRoot);
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      expireStaleLeases(projectId, now);
      if (selAny.get(delegationId)) throw Error('Delegation ID already exists; reserve a new ID for a retry');
      const current = selProject.all(projectId).map(r => JSON.parse(r.body));
      const active = current.filter(d => hasLiveLease(d, now));

      const policy=budget(projectId);
      if (active.length>=policy.workers) {
        throw new Error('Maximum of '+policy.workers+' active delegated workers or project write capacity reached');
      }

      if (writeScope.length > 0) {
        for (const other of active) {
          if (other.writeScope?.length && scopesOverlap(writeScope, other.writeScope)) {
            throw new Error(`Write lease conflict with ${other.delegationId} (${other.specialistId})`);
          }
          if (other.readScope?.length && scopesOverlap(writeScope, other.readScope)) {
            throw new Error(`Write lease conflicts with active reader ${other.delegationId}`);
          }
          if (readScope.length && other.writeScope?.length && scopesOverlap(readScope, other.writeScope)) {
            throw new Error(`Read lease blocked by active writer ${other.delegationId}`);
          }
        }
      } else if (readScope.length > 0) {
        for (const other of active) {
          if (other.writeScope?.length && scopesOverlap(readScope, other.writeScope)) {
            throw new Error(`Read lease blocked by active writer ${other.delegationId}`);
          }
        }
      }

      if(!available(policy,active,writeScope.length>0))throw Error('Concurrent write capacity reached');
      const leaseId = 'lease-' + randomUUID();
      const record = {
        delegationId,
        projectId,
        missionId,
        planVersion,
        taskId,
        specialistId,
        parentRunId: contract.parentRunId ?? null,
        goal: contract.goal,
        paths,
        readScope,
        writeScope,
        canonicalReadScope:(contract.readScope??contract.paths??[]).map(normalizeSafeRelPath),
        canonicalWriteScope:(contract.writeScope??[]).map(normalizeSafeRelPath),
        ...(opts.managedBinding?{managedBinding:opts.managedBinding}:{}),
        risk: contract.risk ?? 'medium',
        prerequisites: Array.isArray(contract.prerequisites) ? contract.prerequisites : [],
        contextRefs: Array.isArray(contract.contextRefs) ? contract.contextRefs : [],
        deliverables: Array.isArray(contract.deliverables) ? contract.deliverables : [],
        acceptance: contract.acceptance,
        correctionCount,
        depth,
        state: 'reserved',
        leaseId,
        fencingEpoch: 1, // Immutable ID; each retry gets a different delegation and lease.
        revision: 1,
        reservedAt: now,
        leaseExpiresAt: now + ttlMs,
        updatedAt: now,
        ...(opts.policyReceipt?{policyReceipt:opts.policyReceipt}:{}),
        cooperativeNotice: COOPERATIVE_BOUNDARY_NOTE
      };

      if(typeof opts.beforePersist==='function')record.temporaryMage=opts.beforePersist(record);
      upsert.run(delegationId, projectId, missionId, planVersion, taskId, specialistId, record.state, JSON.stringify(record), now);
      db.exec('COMMIT');
      return record;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function requireCurrentDurablePlan(d){
    if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='missions'").get())return;
    const m=db.prepare('SELECT project_id,current_plan_version,state FROM missions WHERE mission_id=?').get(d.missionId);
    if(m&&(m.project_id!==d.projectId||m.current_plan_version!==d.planVersion||m.state!=='executing'))throw Error('Durable mission plan/state changed; release or reconcile stale lease');
  }
  function renewLease(projectId, delegationId, leaseId, opts = {}) {
    const now = opts.now ?? Date.now();
    const ttlMs = Math.min(3600_000, Math.max(5_000, Number(opts.ttlMs ?? 300_000)));
    db.exec('BEGIN IMMEDIATE');
    try {
      expireStaleLeases(projectId, now);
      const row = selOne.get(id(projectId, 'projectId'), id(delegationId, 'delegationId'));
      if (!row) throw new Error('Unknown delegation');
      const d = JSON.parse(row.body);
      requireLease(d, leaseId, opts, now);
      requireCurrentDurablePlan(d);
      if(typeof opts.guardLive==='function')opts.guardLive(d);
      nextRevision(d);
      d.leaseExpiresAt = now + ttlMs;
      d.updatedAt = now;
      upsert.run(d.delegationId, d.projectId, d.missionId, d.planVersion, d.taskId, d.specialistId, d.state, JSON.stringify(d), now);
      db.exec('COMMIT');
      return d;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function releaseTask(projectId, delegationId, leaseId, opts = {}) {
    const now = opts.now ?? Date.now();
    const targetState = opts.state ?? 'cancelled';
    if (!['review', 'failed', 'cancelled'].includes(targetState)) {
      throw new Error('Invalid release target state');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const row = selOne.get(id(projectId, 'projectId'), id(delegationId, 'delegationId'));
      if (!row) throw new Error('Unknown delegation');
      const d = JSON.parse(row.body);
      requireLease(d, leaseId, opts, now);
      nextRevision(d);
      d.state = targetState;
      d.releaseReason = opts.reason ?? 'Released';
      d.leaseExpiresAt = null;
      d.updatedAt = now;
      upsert.run(d.delegationId, d.projectId, d.missionId, d.planVersion, d.taskId, d.specialistId, d.state, JSON.stringify(d), now);
      db.exec('COMMIT');
      return d;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  function recordTaskResult(projectId, delegationId, result = {}, opts = {}) {
    const now = opts.now ?? Date.now();
    const nextState = result.state;
    if (!['running_declared', 'waiting', 'review', 'failed', 'cancelled'].includes(nextState)) {
      throw new Error('Invalid task result state; validated requires the independent acceptance gate');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      expireStaleLeases(projectId, now);
      const row = selOne.get(id(projectId, 'projectId'), id(delegationId, 'delegationId'));
      if (!row) throw new Error('Unknown delegation');
      const d = JSON.parse(row.body);
      requireLease(d, result.leaseId, result, now);
      requireCurrentDurablePlan(d);
      if(['running_declared','waiting'].includes(nextState)&&typeof opts.guardLive==='function')opts.guardLive(d);
      const corrections = result.correctionCount ?? d.correctionCount ?? 0;
      if (!Number.isInteger(corrections) || corrections < 0 || corrections > 2) {
        throw new Error('Replan required after two corrections');
      }
      if (result.evidenceRefs !== undefined && (!Array.isArray(result.evidenceRefs) || result.evidenceRefs.length > 30 || result.evidenceRefs.some(x => typeof x !== 'string' || x.length > 500))) throw Error('Invalid evidence references');
      if (corrections < (d.correctionCount ?? 0)) throw Error('Correction counter cannot decrease');
      if(result.conversationId!==undefined||result.invokedAt!==undefined){
        const ref=result.conversationId,at=result.invokedAt;
        if(typeof ref!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(ref)||
           !Number.isSafeInteger(at)||!Number.isSafeInteger(d.reservedAt)||at<d.reservedAt||at>now)
          throw Error('Invocation must fall inside this reservation');
        if(d.invocation&&(d.invocation.conversationId!==ref||d.invocation.invokedAt!==at))
          throw Error('Invocation binding is immutable');
        if(selProject.all(projectId).some(other=>other.delegation_id!==delegationId&&JSON.parse(other.body).invocation?.conversationId===ref))
          throw Error('Conversation already bound to a different reservation');
        d.invocation={conversationId:ref,invokedAt:at,source:'declared',hostExecutionVerified:false};
      }
      nextRevision(d);
      d.state = nextState;
      d.correctionCount = corrections;
      d.evidenceRefs = result.evidenceRefs ?? d.evidenceRefs ?? [];
      // Reviewer names/evidence IDs are claims, not acceptance receipts.
      d.reviewerClaim = result.reviewer ?? d.reviewerClaim ?? null;
      d.summary = result.summary ?? d.summary ?? null;
      if (!ACTIVE_STATES.has(nextState)) d.leaseExpiresAt = null;
      d.updatedAt = now;
      upsert.run(d.delegationId, d.projectId, d.missionId, d.planVersion, d.taskId, d.specialistId, d.state, JSON.stringify(d), now);
      db.exec('COMMIT');
      return d;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Internal, local-reviewed disposition of a settled managed attempt.
  // No historical result or workspace content is erased.
  function rejectReviewedTask(projectId,delegationId,{expectedRevision,reason,now=Date.now()}={}){
    db.exec('BEGIN IMMEDIATE');
    try{
      const row=selOne.get(id(projectId,'projectId'),id(delegationId,'delegationId'));
      if(!row)throw Error('Unknown delegation');
      const d=JSON.parse(row.body),m=db.prepare('SELECT project_id,current_plan_version,state FROM missions WHERE mission_id=?').get(d.missionId);
      if(d.managedBinding?.kind!=='expedition_task_contract'||d.state!=='review'||d.revision!==expectedRevision||!m||m.project_id!==projectId||m.current_plan_version!==d.planVersion||!['executing','review','suspended','blocked'].includes(m.state))throw Error('Current reviewed managed attempt required');
      if(typeof reason!=='string'||!reason.trim()||reason.length>500)throw Error('Review rejection reason required');
      d.state='failed';d.leaseExpiresAt=null;nextRevision(d);d.updatedAt=now;
      d.rejection={kind:'local_creator_disposition',reason,at:new Date(now).toISOString(),authority:'local-user',workspaceReverted:false,technicalFailureClaimed:false};
      upsert.run(d.delegationId,d.projectId,d.missionId,d.planVersion,d.taskId,d.specialistId,d.state,JSON.stringify(d),now);
      db.exec('COMMIT');return d;
    }catch(e){db.exec('ROLLBACK');throw e;}
  }

  function buildClosureReport(projectId, missionId, roles = {}) {
    const items = listDelegations(projectId, { missionId });
    const hasHighRisk = items.some(d => d.risk === 'high');
    const independentReviewed = items
      .filter(d => d.risk === 'high')
      .every(() => false); // No independent delegation gate in this slice.
    return {
      projectId,
      missionId,
      delegationCount: items.length,
      validatedCount: 0, // Legacy validated states were self-reported; retain as history only.
      legacyUnverifiedCount: items.filter(d => d.state === 'validated').length,
      failedOrExpiredCount: items.filter(d => ['failed', 'expired'].includes(d.state)).length,
      hasHighRisk,
      highRiskIndependentReviewMet: !hasHighRisk || independentReviewed,
      rolesRecorded: {
        chronicler: roles.chronicler ?? 'not_recorded',
        cartographer: roles.cartographer ?? 'not_recorded',
        reporter: roles.reporter ?? 'not_recorded',
        archmage: roles.archmage ?? 'not_recorded',
        gatheredInSingleAgent: roles.gatheredInSingleAgent === true
      },
      generatedAt: new Date().toISOString()
    };
  }

  return {
    budget,
    reserveTask,
    renewLease,
    releaseTask,
    recordTaskResult,
    rejectReviewedTask,
    expireStaleLeases,
    listDelegations,
    buildClosureReport,
    close: () => { if (ownsDb) db.close(); }
  };
}
