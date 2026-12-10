import { workerData } from 'node:worker_threads';
import {verifyFoundationJobAuthority} from './foundation-job-authority.mjs';
import { DatabaseSync } from 'node:sqlite';
import { realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { hash } from '../../../packages/domain/index.mjs';
import {
  buildFoundationPreview,
  getFoundationStatus,
  materializeFoundation,
  recoverFoundationSession,
  reviseFoundationProposal,
  startOrResumeFoundation,
  submitPreviousFoundationReview
} from '../../../packages/project-kit/foundation/ritual.mjs';
import { openFoundationGuidance } from '../../../packages/project-kit/foundation/guidance.mjs';
import { planFoundationRegeneration } from '../../../packages/project-kit/foundation/regeneration.mjs';
import { recordFoundationTelemetry } from '../../../packages/project-kit/foundation/cache-telemetry.mjs';

const { dbFile, root, projectId, jobId } = workerData;
const db = new DatabaseSync(dbFile);
db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
const now = () => new Date().toISOString();

const select = db.prepare('SELECT job_kind, body, state, input_hash FROM foundation_jobs WHERE project_id=? AND job_id=?');
const updatePhase = db.prepare("UPDATE foundation_jobs SET phase=?, progress_json=?, updated_at=? WHERE project_id=? AND job_id=? AND state='running'");
const finish = db.prepare("UPDATE foundation_jobs SET state='succeeded', phase='completed', result=?, error=NULL, updated_at=? WHERE project_id=? AND job_id=? AND state='running'");

function setPhase(phase, extra = {}) {
  const row = select.get(projectId, jobId);
  if (!row || row.state !== 'running') {
    const err = new Error('Job is no longer running');
    err.code = 'JOB_ABORTED';
    throw err;
  }
  updatePhase.run(phase, JSON.stringify({ phase, ...extra, at: now() }), now(), projectId, jobId);
}

const t0 = performance.now();
try {
  const row = select.get(projectId, jobId);
  if (!row || row.state !== 'running') throw new Error('Job is not running');
  const body = JSON.parse(row.body);
  const absRoot = realpathSync(root);
  const dataDir = dirname(dbFile);
  const payload = body.payload ?? {};
  const canonicalInput={jobKind:body.jobKind,payload,dryRun:body.dryRun,expectedProposalHash:body.expectedProposalHash,expectedGuidanceHash:body.expectedGuidanceHash};
  if(body.jobKind!==row.job_kind||hash(JSON.stringify(canonicalInput))!==row.input_hash)throw Error('Foundation job input integrity failed');

  setPhase('revalidating_preconditions');
  const current = getFoundationStatus(db, projectId);
  if(current.session?.projectRoot&&realpathSync(current.session.projectRoot)!==absRoot)throw Error('Foundation root mismatch');
  if (body.expectedProposalHash && current.session?.proposal?.proposalHash !== body.expectedProposalHash) {
    const err = new Error('Proposal changed before worker execution');
    err.code = 'PROPOSAL_HASH_MISMATCH';
    throw err;
  }

  verifyFoundationJobAuthority(projectId,canonicalInput,current.session,body.coreAuthority);
  let result = null;
  let receipt = null;
  let commitPersist = null;

  switch (row.job_kind) {
    case 'materialization': {
      if(body.dryRun||current.session?.stage!=='approval'||current.session.approval?.previewHash!==payload.expectedPreviewHash||current.session.approval?.proposalHash!==body.expectedProposalHash)throw Error('Exact approved Foundation required');
      setPhase('materializing_foundation');
      const s=materializeFoundation(db,dataDir,projectId,absRoot,{reconciliationDecisions:current.session.approval.reconciliationDecisions??{},approvedDocConflicts:{},_afterWriteFile:(path,index)=>setPhase('materializing_foundation',{path,index})});
      receipt={receiptId:'rcpt-mat-'+hash(jobId+':'+body.expectedProposalHash).slice(0,16),jobKind:'materialization',proposalHash:body.expectedProposalHash,previewHash:payload.expectedPreviewHash,stage:s.stage,materializedCount:s.materialization?.materializedDefinitions?.length??0};result={stage:s.stage,proposalHash:body.expectedProposalHash};break;
    }
    case 'preview': {
      if (!current.session) throw new Error('Foundation session not found');
      setPhase('building_preview');
      const preview = buildFoundationPreview(absRoot, current.session, payload.selection ?? {}, null, { db, forceRecompute: payload.forceRecompute === true });
      receipt = {
        receiptId: `rcpt-prev-${hash(`${jobId}:${preview.previewHash}`).slice(0, 16)}`,
        jobKind: 'preview',
        proposalHash: preview.proposalHash,
        previewHash: preview.previewHash,
        cached: preview.cached === true,
        fileCount: preview.files.length,
        hasConflicts: preview.hasConflicts
      };
      result = { previewHash: preview.previewHash, proposalHash: preview.proposalHash, fileCount: preview.files.length, hasConflicts: preview.hasConflicts, cached: preview.cached === true };
      break;
    }
    case 'investigation': {
      setPhase('advancing_investigation');
      const guidance = openFoundationGuidance(db);
      const updated = guidance.advanceInvestigation(projectId, absRoot, {
        guidanceId: payload.guidanceId,
        expectedGuidanceHash: payload.expectedGuidanceHash
      });
      receipt = {
        receiptId: `rcpt-inv-${hash(`${jobId}:${updated.guidanceHash}`).slice(0, 16)}`,
        jobKind: 'investigation',
        guidanceId: updated.guidanceId,
        guidanceHash: updated.guidanceHash,
        rounds: updated.investigation?.rounds?.length ?? 0
      };
      result = { guidance: updated };
      break;
    }
    case 'composition': {
      setPhase('composing_foundation');
      const guidance = openFoundationGuidance(db);
      const cacheFile = join(dataDir, 'foundation-cache', `${projectId}.json`);
      const plan = guidance.resolvePlan(projectId, absRoot, {
        guidanceId: payload.guidanceId,
        guidanceHash: payload.guidanceHash
      });
      const composed = plan.resumed
        ? { resumed: true, session: plan.session }
        : startOrResumeFoundation(db, dataDir, projectId, absRoot, { ...plan.opts, cacheFile,recover:false });
      const proposalHash = composed.session?.proposal?.proposalHash ?? null;
      receipt = {
        receiptId: `rcpt-comp-${hash(`${jobId}:${proposalHash}`).slice(0, 16)}`,
        jobKind: 'composition',
        resumed: composed.resumed === true,
        proposalHash,
        stage: composed.session?.stage ?? null
      };
      result = { resumed: composed.resumed === true, stage: composed.session?.stage ?? null, proposalHash };
      break;
    }
    case 'revision': {
      setPhase('revising_proposal');
      // The persisted envelope, not only the nested payload, defines dry-run.
      const revision={...payload,dryRun:body.dryRun===true||payload.dryRun===true};
      const revised = reviseFoundationProposal(db, projectId, absRoot, revision, {
        onProgress: p => setPhase(p?.phase ?? 'revising_proposal', p),
        commitRevision: (resObj, persist) => {
          commitPersist = persist;
          result = resObj;
        }
      });
      if (!result) result = revised;
      receipt = {
        receiptId: `rcpt-rev-${hash(`${jobId}:${result?.proposalHash ?? ''}`).slice(0, 16)}`,
        ...(result?.revisionReceipt ?? {}),
        jobKind: 'revision',
        dryRun: revision.dryRun === true,
        inputHash: row.input_hash,
        proposalHash: result?.proposalHash ?? null,
        previewHash: result?.preview?.previewHash ?? null
      };
      break;
    }
    case 'reconciliation': {
      setPhase('reconciling_previous_reviews');
      const rec = submitPreviousFoundationReview(db, projectId, payload);
      receipt = {
        receiptId: `rcpt-recon-${hash(`${jobId}:${rec?.receiptHash ?? ''}`).slice(0, 16)}`,
        jobKind: 'reconciliation',
        receiptHash: rec?.receiptHash ?? null,
        reconciledCount: rec?.reconciledCount ?? 0
      };
      result = rec;
      break;
    }
    case 'regeneration': {
      setPhase('planning_regeneration');
      const regen = planFoundationRegeneration(db, dataDir, projectId, absRoot, payload);
      receipt = {
        receiptId: `rcpt-regen-${hash(`${jobId}:${regen?.planId ?? ''}`).slice(0, 16)}`,
        jobKind: 'regeneration',
        planId: regen?.planId ?? null,
        hasConflicts: regen?.hasConflicts === true
      };
      result = { planId: regen?.planId ?? null, hasConflicts: regen?.hasConflicts === true, entityCount: regen?.entityPlan?.length ?? 0 };
      break;
    }
    case 'recovery': {
      setPhase('loading_session');
      const testDelayMs = Number(process.env.MAGICARCHIVE_TEST_RECOVERY_DELAY_MS ?? 0);
      if (Number.isFinite(testDelayMs) && testDelayMs > 0 && testDelayMs <= 35000) {
        setPhase('reconciling_knowledge_model', { testDelayMs });
        await new Promise(resolve => setTimeout(resolve, testDelayMs));
      }
      const recovered = recoverFoundationSession(
        db,
        projectId,
        absRoot,
        {
          expectedProposalHash: body.expectedProposalHash ?? payload.expectedProposalHash ?? null,
          summary: payload.summary,
          dryRun: body.dryRun === true,
          allowMaterialized: payload.allowMaterialized === true,
          invalidateApproval: payload.invalidateApproval === true,
          historicalProjectIds: Array.isArray(payload.historicalProjectIds) ? payload.historicalProjectIds : undefined,
          reuseHistoricalReviews: payload.reuseHistoricalReviews !== false
        },
        {
          onProgress: p => setPhase(p?.phase ?? 'reconciling_knowledge_model', {
            phaseTimingsMs: p?.phaseTimingsMs ?? {},
            elapsedMs: p?.elapsedMs ?? 0
          }),
          commitRecovery: (compactOutcome, persist, syncRisks) => {
            commitPersist = () => {
              persist();
              syncRisks?.();
            };
            result = compactOutcome;
          }
        }
      );
      if (!result) {
        result = {
          dryRun: true,
          migrationReceipt: recovered.migrationReceipt,
          qualityDimensions: recovered.qualityReport?.qualityDimensions ?? null,
          foundationSummary: recovered.qualityReport?.foundationSummary ?? null,
          previewHash: recovered.preview?.previewHash ?? null
        };
      }
      const mig = result.migrationReceipt;
      receipt = {
        receiptId: `rcpt-rec-${hash(`${jobId}:${mig?.toProposalHash ?? ''}`).slice(0, 16)}`,
        jobKind: 'recovery',
        dryRun: body.dryRun === true,
        inputHash: row.input_hash,
        migrationId: mig?.migrationId ?? null,
        fromProposalVersion: mig?.fromProposalVersion ?? null,
        toProposalVersion: mig?.toProposalVersion ?? null,
        fromProposalHash: mig?.fromProposalHash ?? null,
        toProposalHash: mig?.toProposalHash ?? null,
        previewHash: mig?.previewHash ?? null,
        beforeBlockingCount: mig?.beforeBlockingCount ?? null,
        afterBlockingCount: mig?.afterBlockingCount ?? null,
        removedGhostOwners: mig?.removedGhostOwners ?? [],
        phaseTimingsMs: mig?.phaseTimingsMs ?? {},
        totalDurationMs: mig?.totalDurationMs ?? null
      };
      break;
    }
    default: {
      const err = new Error(`Unsupported jobKind: ${row.job_kind}`);
      err.code = 'UNSUPPORTED_JOB_KIND';
      throw err;
    }
  }

  setPhase('committing');
  const envelope = { receipt, result };
  const raw = JSON.stringify(envelope);
  if (Buffer.byteLength(raw, 'utf8') > 16 * 1024 * 1024) {
    throw new Error('Job result exceeds bounded storage');
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    if (commitPersist){
      verifyFoundationJobAuthority(projectId,canonicalInput,getFoundationStatus(db,projectId).session,body.coreAuthority);
      commitPersist();
    }
    if (finish.run(raw, now(), projectId, jobId).changes !== 1) {
      throw new Error('Job state changed before atomic commit');
    }
    recordFoundationTelemetry(db, projectId, {
      phase: 'job_worker',
      operation: `job:${row.job_kind}`,
      durationMs: performance.now() - t0,
      serializedBytes: Buffer.byteLength(raw, 'utf8'),
      cacheHit: receipt?.cached === true
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
} catch (err) {
  db.prepare("UPDATE foundation_jobs SET state='failed', phase='failed', error=?, updated_at=? WHERE project_id=? AND job_id=? AND state='running'")
    .run(JSON.stringify({ code: err.code ?? 'JOB_FAILED', message: String(err.message).slice(0, 1000) }), now(), projectId, jobId);
  try {
    recordFoundationTelemetry(db, projectId, {
      phase: 'job_worker',
      operation: 'job:failed',
      durationMs: performance.now() - t0,
      errorCode: err.code ?? 'JOB_FAILED'
    });
  } catch { /* ignore telemetry errors on failure path */ }
} finally {
  db.close();
}
