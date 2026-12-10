// Durable Foundation job queue. Worker threads compute outside HTTP requests;
// revision and general job publication commit atomically in SQLite transactions.
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { id, hash } from '../../../packages/domain/index.mjs';
import { assertRevisionSchema } from '../../../packages/project-kit/foundation/revision-schema.mjs';
import { getFoundationStatus, assertRecoveryAllowed } from '../../../packages/project-kit/foundation/ritual.mjs';
import { openFoundationGuidance } from '../../../packages/project-kit/foundation/guidance.mjs';

const fail = (code, message) => { const e = Error(message); e.code = code; throw e; };
const now = () => new Date().toISOString();
const active = "('queued','running')";
const VALID_JOB_KINDS = new Set(['composition', 'investigation', 'revision', 'reconciliation', 'regeneration', 'preview', 'recovery','materialization']);

function ensureGeneralJobsTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_jobs (
      project_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      job_kind TEXT NOT NULL,
      request_key TEXT NOT NULL,
      input_hash TEXT NOT NULL,
      state TEXT NOT NULL,
      phase TEXT NOT NULL DEFAULT 'queued',
      progress_json TEXT,
      body TEXT NOT NULL,
      result TEXT,
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, job_id),
      UNIQUE (project_id, request_key)
    );
  `);
}

export function openFoundationJobs(db, { dbFile, rootFor, isPaused = () => false, workerTimeoutMs = 600000 } = {}) {
  ensureGeneralJobsTable(db);

  // Legacy V5 revision jobs statements (preserved intact for backward compatibility)
  const read = db.prepare('SELECT * FROM foundation_revision_jobs WHERE project_id=? AND job_id=?');
  const key = db.prepare('SELECT * FROM foundation_revision_jobs WHERE project_id=? AND request_key=?');
  const insert = db.prepare("INSERT INTO foundation_revision_jobs(project_id,job_id,request_key,input_hash,state,body,created_at,updated_at) VALUES(?,?,?,?,'queued',?,?,?)");
  const anyRev = db.prepare('SELECT 1 FROM foundation_revision_jobs WHERE state IN ' + active + ' LIMIT 1');
  const oneRev = db.prepare('SELECT 1 FROM foundation_revision_jobs WHERE project_id=? AND state IN ' + active + ' LIMIT 1');
  const nextRev = db.prepare("SELECT * FROM foundation_revision_jobs WHERE state='queued' ORDER BY created_at,job_id LIMIT 1");
  const latestRev = db.prepare('SELECT * FROM foundation_revision_jobs WHERE project_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1');
  const runningRev = db.prepare("UPDATE foundation_revision_jobs SET state='running',updated_at=? WHERE project_id=? AND job_id=? AND state='queued'");
  const settleRev = db.prepare("UPDATE foundation_revision_jobs SET state=?,error=?,updated_at=? WHERE project_id=? AND job_id=? AND state='running'");
  const countRev = db.prepare('SELECT COUNT(*) AS n FROM foundation_revision_jobs WHERE project_id=?');

  // Generalized V5.5 foundation_jobs statements
  const readGen = db.prepare('SELECT * FROM foundation_jobs WHERE project_id=? AND job_id=?');
  const keyGen = db.prepare('SELECT * FROM foundation_jobs WHERE project_id=? AND request_key=?');
  const insertGen = db.prepare("INSERT INTO foundation_jobs(project_id,job_id,job_kind,request_key,input_hash,state,phase,progress_json,body,created_at,updated_at) VALUES(?,?,?,?,?,'queued','queued',?,?,?,?)");
  const anyGen = db.prepare('SELECT 1 FROM foundation_jobs WHERE state IN ' + active + ' LIMIT 1');
  const oneGen = db.prepare('SELECT 1 FROM foundation_jobs WHERE project_id=? AND state IN ' + active + ' LIMIT 1');
  const nextGen = db.prepare("SELECT * FROM foundation_jobs WHERE state='queued' ORDER BY created_at,job_id LIMIT 1");
  const latestGen = db.prepare('SELECT * FROM foundation_jobs WHERE project_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1');
  const runningGen = db.prepare("UPDATE foundation_jobs SET state='running',phase='starting',updated_at=? WHERE project_id=? AND job_id=? AND state='queued'");
  const settleGen = db.prepare("UPDATE foundation_jobs SET state=?,phase=?,error=?,updated_at=? WHERE project_id=? AND job_id=? AND state='running'");
  const countGen = db.prepare('SELECT COUNT(*) AS n FROM foundation_jobs WHERE project_id=?');

  let busy = false;

  function view(r, includeResult = false) {
    if (!r) return null;
    const b = JSON.parse(r.body);
    const result = r.result ? JSON.parse(r.result) : null;
    return {
      projectId: r.project_id,
      jobId: r.job_id,
      state: r.state,
      dryRun: b.revision.dryRun === true,
      baseProposalHash: b.revision.baseProposalHash,
      progress: b.progress ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      error: r.error ? JSON.parse(r.error) : null,
      receipt: result?.revisionReceipt ?? null,
      ...(includeResult && result ? { result } : {})
    };
  }

  function viewGen(r, includeResult = false) {
    if (!r) return null;
    const b = JSON.parse(r.body);
    const parsedResult = r.result ? JSON.parse(r.result) : null;
    const progress = r.progress_json ? JSON.parse(r.progress_json) : { phase: r.phase };
    return {
      projectId: r.project_id,
      jobId: r.job_id,
      jobKind: r.job_kind,
      requestKey: r.request_key,
      inputHash: r.input_hash,
      state: r.state,
      phase: r.phase,
      dryRun: b.dryRun === true,
      expectedProposalHash: b.expectedProposalHash ?? null,
      expectedGuidanceHash: b.expectedGuidanceHash ?? null,
      progress,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      error: r.error ? JSON.parse(r.error) : null,
      receipt: parsedResult?.receipt ?? null,
      ...(includeResult && parsedResult ? { result: parsedResult.result ?? parsedResult } : {})
    };
  }

  function submit(projectId, input, coreAuthority=null) {
    id(projectId, 'projectId');
    if (isPaused()) fail('FOUNDATION_JOB_PAUSED', 'Foundation is paused');
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['requestKey', 'revision'].includes(k))) throw Error('Invalid revision job request');
    id(input.requestKey, 'requestKey');
    assertRevisionSchema(input.revision);
    if (input.revision.regenerationPlanId) throw Error('Regeneration plan revisions use their separate continuity workflow');
    if (Buffer.byteLength(JSON.stringify(input.revision)) > 240000) throw Error('Revision job input limit exceeded');
    const digest = hash(JSON.stringify(input.revision)), prior = key.get(projectId, input.requestKey);
    if (prior) { if (prior.input_hash !== digest) fail('FOUNDATION_JOB_KEY_CONFLICT', 'Request key already used for different input'); return view(prior); }
    const current = getFoundationStatus(db, projectId).session;
    if (!rootFor(projectId) || !current || !['composition', 'approval', 'rolled_back'].includes(current.stage) || current.proposal.proposalHash !== input.revision.baseProposalHash) fail('PROPOSAL_HASH_MISMATCH', 'Reload the current proposal before queueing');
    if (oneRev.get(projectId) || oneGen.get(projectId)) fail('FOUNDATION_JOB_ACTIVE', 'A revision is already queued/running for this project');
    if (countRev.get(projectId).n >= 256) fail('FOUNDATION_JOB_HISTORY_LIMIT', 'Revision history limit reached; export/review history before maintenance');
    const jobId = 'fjob-' + randomUUID(), at = now();
    insert.run(projectId, jobId, input.requestKey, digest, JSON.stringify({ revision: input.revision, coreAuthority, progress: { phase: 'queued' } }), at, at);
    return view(read.get(projectId, jobId));
  }

  function submitJob(projectId, input = {}, coreAuthority=null) {
    id(projectId, 'projectId');
    if (isPaused()) fail('FOUNDATION_JOB_PAUSED', 'Foundation is paused');
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_JOB_REQUEST', 'Invalid job request');
    const allowedKeys = ['jobKind', 'requestKey', 'payload', 'dryRun', 'expectedProposalHash', 'expectedGuidanceHash', 'dryRunReceiptId'];
    if (Object.keys(input).some(k => !allowedKeys.includes(k))) fail('INVALID_JOB_REQUEST', 'Unknown job request field');
    if (!VALID_JOB_KINDS.has(input.jobKind)) fail('INVALID_JOB_KIND', `Unsupported jobKind: ${input.jobKind}`);
    id(input.requestKey, 'requestKey');
    const payload = input.payload ?? {};
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('INVALID_JOB_PAYLOAD', 'Job payload must be an object');
    if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 512000) fail('JOB_INPUT_TOO_LARGE', 'Job input exceeds 512 KiB limit');

    if (!rootFor(projectId)) fail('PROJECT_UNREGISTERED', 'Project is not registered');

    const dryRun = input.dryRun === true || payload.dryRun === true;
    const expectedProposalHash = input.expectedProposalHash ?? payload.baseProposalHash ?? payload.expectedProposalHash ?? null;
    const expectedGuidanceHash = input.expectedGuidanceHash ?? payload.expectedGuidanceHash ?? payload.guidanceHash ?? null;

    if (input.jobKind === 'revision') {
      assertRevisionSchema({ ...payload, dryRun });
    }

    const canonicalInput = {
      jobKind: input.jobKind,
      payload,
      dryRun,
      expectedProposalHash,
      expectedGuidanceHash
    };
    const digest = hash(JSON.stringify(canonicalInput));
    const applySignature = hash(JSON.stringify({ jobKind: input.jobKind, payload: { ...payload, dryRun: true }, expectedProposalHash, expectedGuidanceHash }));

    // Check idempotency BEFORE mutable session/hash preconditions so replays after completion
    // (when proposalHash has already advanced) return the original job cleanly without duplicating work.
    const prior = keyGen.get(projectId, input.requestKey);
    if (prior) {
      if (prior.input_hash !== digest) fail('FOUNDATION_JOB_KEY_CONFLICT', 'Request key already used for different job input');
      return viewGen(prior);
    }

    if (['revision', 'reconciliation', 'preview', 'regeneration', 'recovery','materialization'].includes(input.jobKind)) {
      const current = getFoundationStatus(db, projectId).session;
      if (!current) fail('FOUNDATION_NOT_STARTED', 'Start Foundation before queueing this job');
      if (expectedProposalHash && current.proposal?.proposalHash !== expectedProposalHash) {
        fail('PROPOSAL_HASH_MISMATCH', 'Proposal hash mismatch; reload before queueing');
      }
      if(input.jobKind==='materialization'&&(!coreAuthority||dryRun||current.stage!=='approval'||current.approval?.previewHash!==payload.expectedPreviewHash||current.approval?.proposalHash!==expectedProposalHash))fail('POLICY_DENIED','Exact creator-authorized approved materialization required');
      if (input.jobKind === 'recovery') {
        assertRecoveryAllowed(current, {
          allowMaterialized: payload.allowMaterialized === true,
          invalidateApproval: payload.invalidateApproval === true
        });
      }
    }
    if (['composition', 'investigation'].includes(input.jobKind)) {
      const g = openFoundationGuidance(db).get(projectId);
      if (!g.exists) fail('GUIDANCE_NOT_STARTED', 'Begin guidance before queueing this job');
      if (expectedGuidanceHash && g.guidanceHash !== expectedGuidanceHash) {
        fail('GUIDANCE_CAS_CONFLICT', 'Guidance hash mismatch; reload before queueing');
      }
    }

    // Dry-run receipt verification when explicitly linking an apply job to a prior dry-run.
    if (!dryRun && input.dryRunReceiptId) {
      const dryRows = db.prepare("SELECT * FROM foundation_jobs WHERE project_id=? AND job_kind=? AND state='succeeded'").all(projectId, input.jobKind);
      const matched = dryRows.find(r => {
        const res = r.result ? JSON.parse(r.result) : null;
        return res?.receipt?.receiptId === input.dryRunReceiptId;
      });
      if (!matched) fail('DRY_RUN_RECEIPT_INVALID', 'Dry-run receipt not found or expired for this project/jobKind');
      const dryBody = JSON.parse(matched.body);
      const applyNormalized = hash(JSON.stringify({ jobKind: input.jobKind, payload: { ...payload, dryRun: true }, expectedProposalHash, expectedGuidanceHash }));
      if (dryBody.applySignature !== applyNormalized) {
        fail('DRY_RUN_PRECONDITION_CHANGED', 'Input or proposal preconditions changed since dry-run; rerun dry-run');
      }
    }

    if (oneGen.get(projectId) || oneRev.get(projectId)) {
      fail('FOUNDATION_JOB_ACTIVE', 'Another Foundation job is already queued or running for this project');
    }
    if (countGen.get(projectId).n >= 512) {
      fail('FOUNDATION_JOB_HISTORY_LIMIT', 'Job history limit reached; archive/clean before queueing more');
    }

    const jobId = `job-${randomUUID()}`;
    const at = now();
    const bodyObj = { ...canonicalInput, applySignature, coreAuthority };
    insertGen.run(
      projectId,
      jobId,
      input.jobKind,
      input.requestKey,
      digest,
      JSON.stringify({ phase: 'queued', at }),
      JSON.stringify(bodyObj),
      at,
      at
    );
    return viewGen(readGen.get(projectId, jobId));
  }

  function get(projectId, jobId, includeResult = false) {
    id(projectId, 'projectId');
    id(jobId, 'jobId');
    const row = read.get(projectId, jobId);
    if (row) return view(row, includeResult === true);
    const gen = readGen.get(projectId, jobId);
    if (gen) return viewGen(gen, includeResult === true);
    fail('FOUNDATION_JOB_NOT_FOUND', 'Revision job not found in project');
  }

  function getJob(projectId, jobId, includeResult = false) {
    id(projectId, 'projectId');
    id(jobId, 'jobId');
    const row = readGen.get(projectId, jobId);
    if (!row) fail('FOUNDATION_JOB_NOT_FOUND', 'Foundation job not found in project');
    return viewGen(row, includeResult === true);
  }

  function listJobs(projectId, { cursor = 0, limit = 20, jobKind = null } = {}) {
    id(projectId, 'projectId');
    const off = Math.max(0, Math.trunc(Number(cursor) || 0));
    const lim = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 20)));
    const rows = jobKind
      ? db.prepare('SELECT * FROM foundation_jobs WHERE project_id=? AND job_kind=? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?').all(projectId, jobKind, lim + 1, off)
      : db.prepare('SELECT * FROM foundation_jobs WHERE project_id=? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?').all(projectId, lim + 1, off);
    const hasMore = rows.length > lim;
    const items = rows.slice(0, lim).map(r => viewGen(r, false));
    return { projectId, items, hasMore, nextCursor: hasMore ? off + items.length : null };
  }

  function cancel(projectId, jobId) {
    const row = read.get(projectId, jobId);
    if (row) {
      const job = view(row);
      if (job.state === 'cancelled') return job;
      if (db.prepare("UPDATE foundation_revision_jobs SET state='cancelled',updated_at=? WHERE project_id=? AND job_id=? AND state='queued'").run(now(), projectId, jobId).changes !== 1) {
        fail('FOUNDATION_JOB_NOT_CANCELLABLE', 'Only queued revisions can be cancelled; wait for running receipt');
      }
      return view(read.get(projectId, jobId));
    }
    return cancelJob(projectId, jobId);
  }

  function cancelJob(projectId, jobId) {
    const job = getJob(projectId, jobId);
    if (job.state === 'cancelled') return job;
    if (job.state === 'running' && job.phase === 'committing') {
      fail('NON_CANCELLABLE_COMMIT_PHASE', 'Job is in atomic commit phase and cannot be safely cancelled; poll for final receipt');
    }
    if (db.prepare("UPDATE foundation_jobs SET state='cancelled',phase='cancelled',updated_at=? WHERE project_id=? AND job_id=? AND state='queued'").run(now(), projectId, jobId).changes !== 1) {
      fail('FOUNDATION_JOB_NOT_CANCELLABLE', `Job in state ${job.state} (${job.phase}) cannot be cancelled safely`);
    }
    return getJob(projectId, jobId);
  }

  function recoverInterrupted() {
    const errJson = JSON.stringify({
      code: 'CORE_RESTARTED',
      message: 'Interrupted before atomic completion; reload state and explicitly resubmit with a new key'
    });
    const ts = now();
    const revChanges = db.prepare("UPDATE foundation_revision_jobs SET state='interrupted',error=?,updated_at=? WHERE state='running'").run(errJson, ts).changes;
    const genChanges = db.prepare("UPDATE foundation_jobs SET state='interrupted',phase='interrupted',error=?,updated_at=? WHERE state='running'").run(errJson, ts).changes;
    return revChanges + genChanges;
  }

  async function runWorker(workerUrl, workerDataObj, onExit) {
    let worker;
    try {
      worker = new Worker(workerUrl, { workerData: workerDataObj });
    } catch (e) {
      return { startError: e };
    }
    await new Promise(resolve => {
      let error = null;
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; worker.terminate().catch(() => {}); }, workerTimeoutMs);
      worker.on('error', e => { error = e; });
      worker.once('exit', code => {
        clearTimeout(timer);
        try { onExit({ code, error, timedOut }); } finally { resolve(); }
      });
    });
    return { startError: null };
  }

  async function workOnce() {
    if (busy || isPaused()) return null;
    const revRow = nextRev.get();
    const genRow = revRow ? null : nextGen.get();
    if (!revRow && !genRow) return null;

    busy = true;
    try {
      if (revRow) {
        if (!runningRev.run(now(), revRow.project_id, revRow.job_id).changes) return null;
        const root = rootFor(revRow.project_id);
        if (!root) {
          settleRev.run('failed', JSON.stringify({ code: 'PROJECT_UNREGISTERED', message: 'Project no longer registered' }), now(), revRow.project_id, revRow.job_id);
          return get(revRow.project_id, revRow.job_id);
        }
        const { startError } = await runWorker(
          new URL('./foundation-revision-worker.mjs', import.meta.url),
          { dbFile, root, projectId: revRow.project_id, jobId: revRow.job_id },
          ({ code, error, timedOut }) => {
            settleRev.run(
              'interrupted',
              JSON.stringify({ code: timedOut ? 'WORKER_DEADLINE' : 'WORKER_EXIT', message: timedOut ? 'Revision exceeded worker deadline before completion' : String(error?.message ?? ('Worker exit ' + code + ' without completion')).slice(0, 250) }),
              now(),
              revRow.project_id,
              revRow.job_id
            );
          }
        );
        if (startError) {
          settleRev.run('failed', JSON.stringify({ code: 'WORKER_START_FAILED', message: String(startError.message).slice(0, 250) }), now(), revRow.project_id, revRow.job_id);
        }
        return get(revRow.project_id, revRow.job_id);
      }

      if (!runningGen.run(now(), genRow.project_id, genRow.job_id).changes) return null;
      const root = rootFor(genRow.project_id);
      if (!root) {
        settleGen.run('failed', 'failed', JSON.stringify({ code: 'PROJECT_UNREGISTERED', message: 'Project no longer registered' }), now(), genRow.project_id, genRow.job_id);
        return getJob(genRow.project_id, genRow.job_id);
      }
      const { startError } = await runWorker(
        new URL('./foundation-job-worker.mjs', import.meta.url),
        { dbFile, root, projectId: genRow.project_id, jobId: genRow.job_id },
        ({ code, error, timedOut }) => {
          settleGen.run(
            'interrupted',
            'interrupted',
            JSON.stringify({ code: timedOut ? 'WORKER_DEADLINE' : 'WORKER_EXIT', message: timedOut ? 'Job exceeded worker deadline before completion' : String(error?.message ?? ('Worker exit ' + code + ' without completion')).slice(0, 250) }),
            now(),
            genRow.project_id,
            genRow.job_id
          );
        }
      );
      if (startError) {
        settleGen.run('failed', 'failed', JSON.stringify({ code: 'WORKER_START_FAILED', message: String(startError.message).slice(0, 250) }), now(), genRow.project_id, genRow.job_id);
      }
      return getJob(genRow.project_id, genRow.job_id);
    } finally {
      busy = false;
    }
  }

  return {
    submit,
    get,
    cancel,
    submitJob,
    getJob,
    listJobs,
    cancelJob,
    workOnce,
    recoverInterrupted,
    isWorkerBusy: () => busy,
    latest: projectId => view(latestRev.get(projectId)),
    latestJob: projectId => viewGen(latestGen.get(projectId)),
    latestRecoveryJob: projectId => {
      const r = db.prepare("SELECT * FROM foundation_jobs WHERE project_id=? AND job_kind='recovery' ORDER BY created_at DESC,rowid DESC LIMIT 1").get(projectId);
      return viewGen(r);
    },
    activeJob: projectId => {
      const r = db.prepare("SELECT * FROM foundation_jobs WHERE project_id=? AND state IN ('queued','running') ORDER BY created_at DESC,rowid DESC LIMIT 1").get(projectId);
      return viewGen(r);
    },
    hasActive: projectId => Boolean(projectId === undefined ? (anyRev.get() || anyGen.get()) : (oneRev.get(projectId) || oneGen.get(projectId)))
  };
}
