import { assertShape, assertRevision, assertKey, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, hashValue, shortText } from '../../../packages/domain/missions.mjs';
import { randomUUID } from 'node:crypto';

const VALID_TARGET_KINDS = new Set(['skill', 'grimoire', 'specialist', 'rule', 'workflow', 'decree','dossier']);
const VALID_EPISTEMIC = new Set(['fact', 'hypothesis']);

function ensureExperienceTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS learning_experience_proposals (
      project_id TEXT NOT NULL,
      proposal_id TEXT NOT NULL,
      mission_id TEXT,
      run_id TEXT,
      session_id TEXT,
      source_kind TEXT NOT NULL,
      epistemic_status TEXT NOT NULL,
      target_kind TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      attempt TEXT,
      error_observed TEXT,
      root_cause TEXT,
      fix_applied TEXT,
      reproduction TEXT,
      entity_ids_json TEXT NOT NULL,
      evidence_refs_json TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      state TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      provenance_json TEXT NOT NULL,
      decision_json TEXT,
      candidate_json TEXT,
      body_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, proposal_id)
    );
  `);
}

export function openLearningCuration(db, { learning, history, forge, forgeUses, promotionGate, now = () => new Date().toISOString() } = {}) {
  ensureExperienceTable(db);

  function project(ctx) {
    if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind) || ctx.principalId !== (ctx.kind === 'local_user' ? 'local-user' : 'agent:' + ctx.projectId)) {
      fail('POLICY_DENIED', 'Authenticated project actor required', 403);
    }
    return identifier(ctx.projectId);
  }
  function user(ctx) {
    const p = project(ctx);
    if (ctx.kind !== 'local_user') fail('POLICY_DENIED', 'Independent local review required', 403);
    return p;
  }
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  const latest = (p, id) => db.prepare('SELECT * FROM learning_curation_revisions WHERE project_id=? AND proposal_id=? ORDER BY revision DESC LIMIT 1').get(p, hashValue(id));
  const getExp = (p, id) => db.prepare('SELECT * FROM learning_experience_proposals WHERE project_id=? AND proposal_id=?').get(p, identifier(id));

  function decode(row) {
    if (!row) fail('NOT_FOUND', 'Curation item not found', 404);
    const b = JSON.parse(row.body);
    if (digest(b) !== row.body_hash || b.projectId !== row.project_id || b.proposalId !== row.proposal_id || b.revision !== row.revision) {
      fail('INTEGRITY_FAILED', 'Curation history changed', 422);
    }
    return b;
  }

  function expCore(row) {
    if (!row) fail('NOT_FOUND', 'Curation item not found', 404);
    const entityIds = JSON.parse(row.entity_ids_json);
    const evidenceRefs = JSON.parse(row.evidence_refs_json);
    const provenance = JSON.parse(row.provenance_json);
    const decision = row.decision_json ? JSON.parse(row.decision_json) : null;
    const candidate = row.candidate_json ? JSON.parse(row.candidate_json) : null;
    const core = {
      schemaVersion: 2,
      projectId: row.project_id,
      proposalId: row.proposal_id,
      missionId: row.mission_id,
      runId: row.run_id,
      sessionId: row.session_id,
      sourceKind: row.source_kind,
      epistemicStatus: row.epistemic_status,
      targetKind: row.target_kind,
      title: row.title,
      summary: row.summary,
      attempt: row.attempt,
      errorObserved: row.error_observed,
      rootCause: row.root_cause,
      fixApplied: row.fix_applied,
      reproduction: row.reproduction,
      entityIds,
      evidenceRefs,
      fingerprint: row.fingerprint,
      state: row.state,
      revision: row.revision,
      provenance,
      decision,
      candidate,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
    return core;
  }

  function formatExpRow(row, extra = {}) {
    const core = expCore(row);
    if (digest(core) !== row.body_hash) fail('INTEGRITY_FAILED', 'Experience record changed', 422);
    const evidenceRefs = core.evidenceRefs;
    const epistemic = core.provenance?.evidenceAssessment ?? { binding: 'legacy_unverified', receipts: [], unresolvedRefs: evidenceRefs };
    return {
      ...core,
      knowledgeState: core.epistemicStatus === 'hypothesis' ? 'hypothesis' : 'reported_observation',
      evidenceAssessment: epistemic,
      validatedLearning: false,
      recordHash: row.body_hash,
      source: { missionId: row.mission_id, runId: row.run_id, sessionId: row.session_id, kind: row.source_kind, evidenceId: evidenceRefs[0] ?? null },
      proposal: { proposalId: row.proposal_id, destination: row.target_kind, title: row.title, summary: row.summary, reason: row.summary, path: null, required: [] },
      promotionAuthorized: false,
      autoPromoted: false,
      behavioralProof: false,
      executionAuthorized: false,
      ...extra
    };
  }

  const view = row => ({
    ...decode(row),
    recordHash: row.body_hash,
    promotionAuthorized: false,
    autoPromoted: false,
    behavioralProof: false,
    executionAuthorized: false
  });

  function put(b) {
    db.prepare('INSERT INTO learning_curation_revisions VALUES(?,?,?,?,?)').run(b.projectId, b.proposalId, b.revision, digest(b), JSON.stringify(b));
    return view(latest(b.projectId, b.proposalId));
  }

  function captureExperience(ctx, p, input) {
    assertShape(
      input,
      ['proposalKind', 'proposalId', 'missionId', 'runId', 'sessionId', 'targetKind', 'epistemicStatus', 'title', 'summary', 'attempt', 'errorObserved', 'rootCause', 'fixApplied', 'reproduction', 'entityIds', 'evidenceRefs', 'idempotencyKey'],
      ['targetKind', 'epistemicStatus', 'title', 'summary', 'evidenceRefs']
    );
    if (input.proposalKind !== undefined && input.proposalKind !== 'mission_experience') {
      fail('INVALID_INPUT', 'proposalKind must be "mission_experience" when capturing a structured mission experience');
    }
    if (!VALID_TARGET_KINDS.has(input.targetKind)) {
      fail('INVALID_INPUT', `Invalid targetKind "${input.targetKind}". Expected one of: ${[...VALID_TARGET_KINDS].join(', ')}`);
    }
    if (input.epistemicStatus === 'validated_learning') {
      fail('POLICY_DENIED', 'Agents cannot submit validated_learning directly; submit "fact" or "hypothesis" for Academy evaluation', 403);
    }
    if (!VALID_EPISTEMIC.has(input.epistemicStatus)) {
      fail('INVALID_INPUT', 'epistemicStatus must be "fact" or "hypothesis"');
    }
    const title = shortText(input.title, 300);
    const summary = shortText(input.summary, 2000);
    const missionId = input.missionId != null ? identifier(input.missionId) : null;
    const runId = input.runId != null ? identifier(input.runId) : null;
    const sessionId = input.sessionId != null ? identifier(input.sessionId) : null;
    const attempt = input.attempt != null ? shortText(input.attempt, 2000) : null;
    const errorObserved = input.errorObserved != null ? shortText(input.errorObserved, 2000) : null;
    const rootCause = input.rootCause != null ? shortText(input.rootCause, 2000) : null;
    const fixApplied = input.fixApplied != null ? shortText(input.fixApplied, 2000) : null;
    const reproduction = input.reproduction != null ? shortText(input.reproduction, 2000) : null;
    if (!Array.isArray(input.evidenceRefs) || input.evidenceRefs.length > 30 || input.evidenceRefs.some(x => typeof x !== 'string' || !x.trim() || x.length > 500)) {
      fail('INVALID_INPUT', 'evidenceRefs must be an array of non-empty strings (max 30)');
    }
    if (input.epistemicStatus === 'fact' && input.evidenceRefs.length === 0) {
      fail('INVALID_INPUT', 'Facts require at least one evidenceRef; use epistemicStatus: "hypothesis" if unverified');
    }
    if(input.entityIds!==undefined&&(!Array.isArray(input.entityIds)||input.entityIds.length>32))fail('INVALID_INPUT','entityIds must be an array with at most 32 entries');
    const entityIds = Array.isArray(input.entityIds) ? [...new Set(input.entityIds.map(x => identifier(x)))].sort() : [];
    const evidenceRefs = [...new Set(input.evidenceRefs.map(x=>shortText(x,500)))].sort();
    const idempotencyKey = input.idempotencyKey === undefined ? null : assertKey(input.idempotencyKey);
    const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    // Grouping is not identity. The same signal in different missions or with
    // different evidence is a distinct experience and must remain discoverable.
    const fingerprint = digest({ targetKind: input.targetKind, title: norm(title), rootCause: norm(rootCause) });
    const claim={missionId,runId,sessionId,targetKind:input.targetKind,epistemicStatus:input.epistemicStatus,title:norm(title),summary,attempt,errorObserved,rootCause,fixApplied,reproduction,entityIds,evidenceRefs};
    const requestHash=digest(claim);
    const sameObservation = row => {
      const v=expCore(row);
      return v.missionId===missionId&&v.epistemicStatus===input.epistemicStatus&&
        digest([...new Set(v.evidenceRefs)].sort())===digest(evidenceRefs)&&
        digest([...new Set(v.entityIds)].sort())===digest(entityIds)&&
        ['attempt','errorObserved','rootCause','fixApplied','reproduction'].every(k=>(v[k]??null)===claim[k]);
    };

    return tx(() => {
      if (missionId && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='missions'").get()) {
        const mRow = db.prepare('SELECT 1 FROM missions WHERE project_id=? AND mission_id=?').get(p, missionId);
        if (!mRow) fail('NOT_FOUND', 'Mission not found in project', 404);
      }

      if(idempotencyKey){
        const keyed=db.prepare("SELECT * FROM learning_experience_proposals WHERE project_id=? AND json_extract(provenance_json,'$.idempotencyKey')=?").all(p,idempotencyKey);
        if(keyed.length){
          if(keyed.length!==1||formatExpRow(keyed[0]).provenance.requestHash!==requestHash||(input.proposalId&&keyed[0].proposal_id!==input.proposalId))fail('IDEMPOTENCY_CONFLICT','Experience idempotency key reused with different or legacy unverified input',409);
          return formatExpRow(keyed[0],{duplicate:true});
        }
      }
      if (input.proposalId) {
        const existingById = getExp(p, input.proposalId);
        if (existingById) {
          if(formatExpRow(existingById).provenance.requestHash!==requestHash)fail('REVISION_CONFLICT','Existing experience proposalId has different content',409);
          return formatExpRow(existingById, { duplicate: true });
        }
      }

      // Preserve explicit new IDs/keys and distinct evidence. For legacy
      // unkeyed duplicate reports, retain an exact hash of the restatement in
      // provenance rather than silently discarding its contents.
      const matches = !input.proposalId&&!idempotencyKey ? db.prepare('SELECT * FROM learning_experience_proposals WHERE project_id=? AND fingerprint=? ORDER BY created_at,proposal_id').all(p, fingerprint) : [];
      const existingByFp=matches.find(row=>sameObservation(row)&&['awaiting_review','deferred'].includes(row.state));
      if (existingByFp) {
        const old=formatExpRow(existingByFp);
        const reports=old.provenance.restatements??[];
        if(old.provenance.requestHash===requestHash||reports.some(r=>r.requestHash===requestHash))return {...old,duplicate:true};
        const provenance={...old.provenance,restatements:[...reports,{requestHash,claim,actorKind:ctx.kind,actorPrincipal:ctx.principalId,capturedAt:now()}]};
        if(reports.length>=32||Buffer.byteLength(JSON.stringify(provenance),'utf8')>65536)fail('CAPACITY_EXCEEDED','Experience restatement capacity reached; submit a separately keyed report',409);
        const next={...existingByFp,revision:existingByFp.revision+1,provenance_json:JSON.stringify(provenance),updated_at:now()};
        db.prepare('UPDATE learning_experience_proposals SET provenance_json=?,revision=?,updated_at=?,body_hash=? WHERE project_id=? AND proposal_id=? AND revision=?').run(next.provenance_json,next.revision,next.updated_at,digest(expCore(next)),p,existingByFp.proposal_id,existingByFp.revision);
        return formatExpRow(getExp(p,existingByFp.proposal_id),{duplicate:true});
      }

      const count = db.prepare('SELECT COUNT(*) AS n FROM learning_experience_proposals WHERE project_id=?').get(p).n;
      if (count >= 2000) fail('CAPACITY_EXCEEDED', 'Experience proposal capacity reached', 409);

      const proposalId = input.proposalId ? identifier(input.proposalId) : `exp-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const at = now();
      const receipts=[],unresolvedRefs=[];
      for(const ref of evidenceRefs){
        let receipt=null;
        try{if(missionId&&typeof learning?.resolveEvidence==='function')receipt=learning.resolveEvidence(ctx,missionId,ref)}catch{/* A declared reference is not proof. */}
        if(receipt)receipts.push(receipt);else unresolvedRefs.push(ref);
      }
      const evidenceAssessment={binding:receipts.length===0?'reported_unverified':unresolvedRefs.length?'partially_bound_receipts':'bound_observation_receipts',receipts,unresolvedRefs};
      const provenance = {
        kind: 'mission_experience',
        requestHash,
        evidenceAssessment,
        actorKind: ctx.kind,
        actorPrincipal: ctx.principalId,
        missionId,
        runId,
        sessionId,
        entityIds,
        idempotencyKey,
        capturedAt: at
      };
      const coreForHash = {
        schemaVersion: 2,
        projectId: p,
        proposalId,
        missionId,
        runId,
        sessionId,
        sourceKind: 'mission_experience',
        epistemicStatus: input.epistemicStatus,
        targetKind: input.targetKind,
        title,
        summary,
        attempt,
        errorObserved,
        rootCause,
        fixApplied,
        reproduction,
        entityIds,
        evidenceRefs,
        fingerprint,
        state: 'awaiting_review',
        revision: 1,
        provenance,
        decision: null,
        candidate: null,
        createdAt: at,
        updatedAt: at
      };
      const bodyHash = digest(coreForHash);
      db.prepare(`
        INSERT INTO learning_experience_proposals(
          project_id, proposal_id, mission_id, run_id, session_id, source_kind, epistemic_status,
          target_kind, title, summary, attempt, error_observed, root_cause, fix_applied, reproduction,
          entity_ids_json, evidence_refs_json, fingerprint, state, revision, provenance_json,
          decision_json, candidate_json, body_hash, created_at, updated_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        p, proposalId, missionId, runId, sessionId, 'mission_experience', input.epistemicStatus,
        input.targetKind, title, summary, attempt, errorObserved, rootCause, fixApplied, reproduction,
        JSON.stringify(entityIds), JSON.stringify(evidenceRefs), fingerprint, 'awaiting_review', 1,
        JSON.stringify(provenance), null, null, bodyHash, at, at
      );
      return formatExpRow(getExp(p, proposalId), { duplicate: false });
    });
  }

  function capture(ctx, input) {
    const p = project(ctx);
    const hasExpFields = input && (input.targetKind !== undefined || input.epistemicStatus !== undefined || input.title !== undefined || input.summary !== undefined);
    const hasCoreFields = input && (input.sourceId !== undefined || input.sourceHash !== undefined);
    if (hasExpFields && hasCoreFields) {
      fail('INVALID_INPUT', 'Ambiguous proposal: do not mix core_receipt fields (sourceId/sourceHash) with mission_experience fields (targetKind/epistemicStatus/title/summary)');
    }
    if (input?.proposalKind === 'mission_experience' || (!input?.proposalKind && hasExpFields)) {
      return captureExperience(ctx, p, input);
    }
    if (input?.proposalKind !== undefined && input.proposalKind !== 'core_receipt') {
      fail('INVALID_INPUT', 'proposalKind must be "core_receipt" or "mission_experience"');
    }
    if (hasExpFields) {
      fail('INVALID_INPUT', 'core_receipt proposals must not include mission_experience fields');
    }
    assertShape(input, ['proposalKind', 'sourceId', 'sourceHash', 'proposalId', 'idempotencyKey'], ['sourceId', 'sourceHash', 'proposalId']);
    identifier(input.sourceId);
    hashValue(input.sourceHash);
    hashValue(input.proposalId);
    return tx(() => {
      const old = latest(p, input.proposalId);
      if (old) {
        const b = decode(old);
        if (b.source.sourceId !== input.sourceId || b.source.sourceHash !== input.sourceHash) {
          fail('REVISION_CONFLICT', 'Existing item has different source', 409);
        }
        return view(old);
      }
      const { proposal, observation } = learning.resolveProposal(ctx, input);
      const count = db.prepare('SELECT COUNT(*) AS n FROM learning_curation_revisions WHERE project_id=? AND revision=1').get(p).n;
      if (count >= 2000) fail('CAPACITY_EXCEEDED', 'Review curation capacity', 409);
      return put({
        schemaVersion: 1,
        projectId: p,
        proposalId: proposal.proposalId,
        revision: 1,
        state: 'awaiting_review',
        source: {
          sourceId: observation.experienceId,
          sourceHash: observation.sourceHash,
          evidenceId: observation.evidenceId,
          missionId: observation.missionId,
          planVersion: observation.planVersion,
          baselineDigest: observation.baselineDigest
        },
        proposal,
        proposalHash: digest(proposal),
        capturedAt: now(),
        capturedBy: ctx.kind,
        decision: null,
        candidate: null
      });
    });
  }

  function current(ctx, b) {
    const live = learning.resolveProposal(ctx, { sourceId: b.source.sourceId, sourceHash: b.source.sourceHash, proposalId: b.proposalId });
    if (digest(live.proposal) !== b.proposalHash) fail('REVISION_CONFLICT', 'Classification changed; re-evaluate before staging', 409);
    return live;
  }

  function allCurrent(p) {
    const revisions=db.prepare('SELECT a.* FROM learning_curation_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM learning_curation_revisions b WHERE b.project_id=a.project_id AND b.proposal_id=a.proposal_id) ORDER BY a.proposal_id').all(p).map(view);
    const experiences=db.prepare('SELECT * FROM learning_experience_proposals WHERE project_id=? ORDER BY created_at DESC, proposal_id ASC').all(p).map(r=>formatExpRow(r));
    return [...revisions,...experiences];
  }

  function relationKey(item) {
    const kind=item.targetKind??item.proposal?.destination;
    const subject=item.title ? item.title.trim().toLowerCase().replace(/\s+/g,' ') : item.proposal?.path;
    return subject?digest({kind,subject}):null;
  }
  function assess(item,all,full=false) {
    const key=relationKey(item);
    const related=key?all.filter(x=>x.proposalId!==item.proposalId&&relationKey(x)===key).map(x=>{
      const differentCause=Boolean(item.rootCause&&x.rootCause&&item.rootCause.trim().toLowerCase()!==x.rootCause.trim().toLowerCase());
      const differentFix=Boolean(item.fixApplied&&x.fixApplied&&item.fixApplied.trim().toLowerCase()!==x.fixApplied.trim().toLowerCase());
      const relation=differentCause||differentFix?'potential_conflict':item.fingerprint&&x.fingerprint===item.fingerprint?'related_observation':'related_subject';
      return {proposalId:x.proposalId,revision:x.revision,recordHash:x.recordHash,state:x.state,relation,missionId:x.missionId??x.source?.missionId??null};
    }).sort((a,b)=>a.proposalId.localeCompare(b.proposalId)):[];
    return {related:full?related:related.slice(0,30),relatedCount:related.length,relatedTruncated:!full&&related.length>30,relatedHash:digest(related),potentialConflictCount:related.filter(x=>x.relation==='potential_conflict').length,validatedLearning:false,scope:'bounded_persisted_curation_not_semantic_or_causal_proof'};
  }

  function reconciliation(ctx,input){
    if(!['incorporated','superseded','obsolete','redundant'].includes(input.decision)){
      if(input.evidence!==undefined)fail('INVALID_INPUT','Unexpected version evidence');
      return null;
    }
    if(input.decision==='obsolete'&&input.evidence===undefined)return {outcome:'obsolete'};
    const e=input.evidence;
    assertShape(e,['entityId','version','packageHash']);
    assertRevision(e.version);
    const entity=history.read(ctx,e.entityId,e.version);
    if(entity.entityId!==e.entityId||entity.version!==e.version||entity.packageHash!==hashValue(e.packageHash))fail('REVISION_CONFLICT','Evidence version changed',409);
    return {outcome:input.decision,entityId:e.entityId,version:e.version,packageHash:e.packageHash,snapshotHash:entity.snapshotHash};
  }
  function reviewDecision(ctx,item,input,reason) {
    const explicit=['incorporate','replace','archive'].includes(input.decision);
    const related=assess(item,allCurrent(ctx.projectId),true);
    if(explicit&&hashValue(input.expectedRelatedHash)!==related.relatedHash)fail('REVISION_CONFLICT','Related learning changed; refresh curation before decision',409);
    if(!explicit&&(input.expectedRelatedHash!==undefined||input.replaces!==undefined))fail('INVALID_INPUT','Explicit curatorial decision required for relationship fields');
    if(input.decision!=='replace'&&input.replaces!==undefined)fail('INVALID_INPUT','Replacement target is only valid for replace');
    let replaces=null;
    if(input.decision==='replace'){
      assertShape(input.replaces,['proposalId','revision','recordHash']);
      const selected=related.related.find(x=>x.proposalId===input.replaces.proposalId&&x.revision===input.replaces.revision&&x.recordHash===hashValue(input.replaces.recordHash));
      if(!selected||!['accepted_for_staging','candidate_linked','tool_linked'].includes(selected.state))fail('REVISION_CONFLICT','Replacement requires a related exact reviewed proposal',409);
      replaces={proposalId:selected.proposalId,revision:selected.revision,recordHash:selected.recordHash};
    }
    // No historical item is deleted or deactivated by a curatorial choice.
    const evidence=reconciliation(ctx,input);
    return {kind:input.decision,...(evidence?{evidence}:{}),reason,at:now(),actor:'local-user',...(explicit?{relatedHash:related.relatedHash,replaces,activationAuthorized:false}:{}),...(item.decision?{previous:{revision:item.revision,recordHash:item.recordHash,decision:item.decision}}:{})};
  }

  function review(ctx, input) {
    const p = user(ctx);
    assertShape(input, ['proposalId', 'expectedRevision', 'expectedRecordHash', 'decision', 'reason','expectedRelatedHash','replaces','evidence'],['proposalId','expectedRevision','expectedRecordHash','decision','reason']);
    assertRevision(input.expectedRevision);
    hashValue(input.expectedRecordHash);
    const reason = shortText(input.reason, 1000);
    const closing=['incorporated','superseded','obsolete','redundant'].includes(input.decision);
    if (!closing&&!['accept_for_staging', 'reject', 'defer','incorporate','replace','archive'].includes(input.decision)) fail('INVALID_INPUT', 'Unknown curation decision');
    const state = closing?input.decision:{accept_for_staging:'accepted_for_staging',incorporate:'accepted_for_staging',replace:'accepted_for_staging',reject:'rejected',archive:'archived',defer:'deferred'}[input.decision];

    return tx(() => {
      const isHex64 = /^[a-f0-9]{64}$/.test(String(input.proposalId ?? ''));
      const row = isHex64 ? latest(p, input.proposalId) : null;
      if (row) {
        const b = decode(row);
        if (row.revision !== input.expectedRevision || row.body_hash !== input.expectedRecordHash) fail('REVISION_CONFLICT', 'Curation revision changed', 409);
        if (!(closing?['accepted_for_staging']:['awaiting_review', 'deferred']).includes(b.state)) fail('POLICY_DENIED', 'Curation already decided', 409);
        if (state === 'accepted_for_staging') current(ctx, b);
        const decision=reviewDecision(ctx,view(row),input,reason);
        return put({ ...b, revision: b.revision + 1, state, decision });
      }

      const exp = getExp(p, input.proposalId);
      if (!exp) fail('NOT_FOUND', 'Curation item not found', 404);
      if (exp.revision !== input.expectedRevision || exp.body_hash !== input.expectedRecordHash) fail('REVISION_CONFLICT', 'Curation revision changed', 409);
      if (!(closing?['accepted_for_staging']:['awaiting_review', 'deferred']).includes(exp.state)) fail('POLICY_DENIED', 'Curation already decided', 409);
      const nextRevision = exp.revision + 1;
      const decision = reviewDecision(ctx,formatExpRow(exp),input,reason);
      const updatedAt = now();
      formatExpRow(exp);
      const nextHash = digest(expCore({...exp,state,revision:nextRevision,decision_json:JSON.stringify(decision),updated_at:updatedAt}));
      db.prepare('UPDATE learning_experience_proposals SET state=?, revision=?, decision_json=?, body_hash=?, updated_at=? WHERE project_id=? AND proposal_id=? AND revision=?')
        .run(state, nextRevision, JSON.stringify(decision), nextHash, updatedAt, p, exp.proposal_id, exp.revision);
      return formatExpRow(getExp(p, exp.proposal_id));
    });
  }

  function linkCandidate(ctx, input) {
    const p = user(ctx);
    assertShape(input, ['proposalId', 'expectedRevision', 'expectedRecordHash', 'candidate']);
    assertRevision(input.expectedRevision);
    hashValue(input.expectedRecordHash);
    assertShape(input.candidate, ['entityId', 'version', 'snapshotHash']);
    const ref = input.candidate;
    return tx(() => {
      const isHex64 = /^[a-f0-9]{64}$/.test(String(input.proposalId ?? ''));
      const row = isHex64 ? latest(p, input.proposalId) : null;
      if (row) {
        const b = decode(row);
        if (row.revision !== input.expectedRevision || row.body_hash !== input.expectedRecordHash) fail('REVISION_CONFLICT', 'Curation revision changed', 409);
        if (b.state !== 'accepted_for_staging' || b.candidate) fail('POLICY_DENIED', 'Only accepted unlinked curation items can link a candidate', 409);
        current(ctx, b);
        if (!['grimoire', 'guardian'].includes(b.proposal.destination)) fail('POLICY_DENIED', 'Destination requires its own artifact workflow', 403);
        const a = history.read(ctx, identifier(ref.entityId), ref.version);
        if (a.snapshotHash !== hashValue(ref.snapshotHash) || a.state !== 'registered_review_only') fail('REVISION_CONFLICT', 'Exact unretired archived candidate required', 409);
        return put({ ...b, revision: b.revision + 1, state: 'candidate_linked', candidate: { entityId: a.entityId, version: a.version, snapshotHash: a.snapshotHash, packageHash: a.packageHash, linkedFromRecordHash:b.recordHash??row.body_hash, linkedAt: now() } });
      }
      const exp = getExp(p, input.proposalId);
      if (!exp) fail('NOT_FOUND', 'Curation item not found', 404);
      if (exp.revision !== input.expectedRevision || exp.body_hash !== input.expectedRecordHash) fail('REVISION_CONFLICT', 'Curation revision changed', 409);
      if (exp.state !== 'accepted_for_staging' || exp.candidate_json) fail('POLICY_DENIED', 'Only accepted unlinked curation items can link a candidate', 409);
      const a = history.read(ctx, identifier(ref.entityId), ref.version);
      const source=formatExpRow(exp),kindMap={skill:['skill'],grimoire:['skill','dossier'],specialist:['skill','agent','custom_agent'],workflow:['workflow'],dossier:['dossier'],rule:['rule'],decree:['decree']};
      if(a.kind&&!kindMap[source.targetKind]?.includes(a.kind)||source.entityIds.length&&!source.entityIds.includes(a.entityId))fail('SCOPE_DENIED','Candidate does not match learning target or entity scope',403);
      if (a.snapshotHash !== hashValue(ref.snapshotHash) || a.state !== 'registered_review_only') fail('REVISION_CONFLICT', 'Exact unretired archived candidate required', 409);
      const nextRevision = exp.revision + 1;
      const updatedAt = now();
      const candidate = { entityId: a.entityId, version: a.version, snapshotHash: a.snapshotHash, packageHash: a.packageHash, linkedFromRecordHash:exp.body_hash, linkedAt: updatedAt };
      formatExpRow(exp);
      const nextHash=digest(expCore({...exp,state:'candidate_linked',revision:nextRevision,candidate_json:JSON.stringify(candidate),updated_at:updatedAt}));
      db.prepare('UPDATE learning_experience_proposals SET state=?, revision=?, candidate_json=?, body_hash=?, updated_at=? WHERE project_id=? AND proposal_id=? AND revision=?')
        .run('candidate_linked', nextRevision, JSON.stringify(candidate), nextHash, updatedAt, p, exp.proposal_id, exp.revision);
      return formatExpRow(getExp(p, exp.proposal_id));
    });
  }

  function linkTool(ctx, input) {
    const p = user(ctx);
    assertShape(input, ['proposalId', 'expectedRevision', 'expectedRecordHash', 'tool', 'reason']);
    assertRevision(input.expectedRevision);
    hashValue(input.expectedRecordHash);
    const reason = shortText(input.reason, 1000);
    assertShape(input.tool, ['toolId', 'version', 'packageHash']);
    return tx(() => {
      const row = latest(p, input.proposalId), b = decode(row);
      if (row.revision !== input.expectedRevision || row.body_hash !== input.expectedRecordHash) fail('REVISION_CONFLICT', 'Curation revision changed', 409);
      if (b.state !== 'accepted_for_staging' || b.proposal.destination !== 'forge' || b.candidate) fail('POLICY_DENIED', 'Accepted unlinked Forge proposal required', 409);
      current(ctx, b);
      const t = forge.read(ctx, identifier(input.tool.toolId), input.tool.version);
      if (t.packageHash !== hashValue(input.tool.packageHash) || t.state !== 'staged_review_only') fail('REVISION_CONFLICT', 'Exact staged tool package required', 409);
      return put({ ...b, revision: b.revision + 1, state: 'tool_linked', candidate: { kind: 'forge_tool', toolId: t.toolId, version: t.version, packageHash: t.packageHash, reason, linkedAt: now(), requiredMeasurements: ['manual_baseline', 'verified_tool_cost', 'negative_tests', 'independent_review'], measuredSavings: null } });
    });
  }

  function list(ctx, { limit = 50, offset = 0, missionId, targetKind, state } = {}) {
    const p = project(ctx);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 || offset > 2000) {
      fail('INVALID_INPUT', 'Invalid curation page');
    }
    if (missionId !== undefined && missionId !== null) identifier(missionId);
    if (targetKind !== undefined && targetKind !== null && !VALID_TARGET_KINDS.has(targetKind)) {
      fail('INVALID_INPUT', 'Invalid targetKind filter');
    }

    const all=allCurrent(p);
    const combined=all.filter(item=>{
      if(missionId&&(item.missionId??item.source?.missionId)!==missionId)return false;
      if(targetKind&&(item.targetKind??item.proposal?.destination)!==targetKind)return false;
      if(state&&item.state!==state)return false;
      return true;
    });
    const paged=combined.slice(offset,offset+limit).map(item=>({...item,curationAssessment:assess(item,all)}));
    return {
      items: paged,
      totalCount: combined.length,
      nextOffset: offset + limit < combined.length ? offset + limit : null,
      limitations: [
        'Recorded review proposals, not active rules.',
        'Source classifications may change; acceptance and linking revalidate current evidence.',
        'Candidate links confer no execution, installation or promotion authority.',
        'Persisted proposals are never auto-promoted and do not constitute behavioral learning proof.'
      ]
    };
  }

  function readAny(ctx, proposalId) {
    const p = project(ctx);
    if (/^[a-f0-9]{64}$/.test(String(proposalId ?? ''))) {
      const r = latest(p, proposalId);
      if (r) {const item=view(r);return {...item,curationAssessment:assess(item,allCurrent(p))};}
    }
    const exp = getExp(p, proposalId);
    if (exp) {const item=formatExpRow(exp);return {...item,curationAssessment:assess(item,allCurrent(p))};}
    fail('NOT_FOUND', 'Curation item not found', 404);
  }

  function trace(ctx, id) {
    const p = user(ctx);
    const isHex64 = /^[a-f0-9]{64}$/.test(String(id ?? ''));
    const revRow = isHex64 ? latest(p, id) : null;
    if (!revRow) {
      const exp = getExp(p, id);
      if (!exp) fail('NOT_FOUND', 'Curation item not found', 404);
      const formatted = formatExpRow(exp);
      return {
        proposalId: formatted.proposalId,
        revision: formatted.revision,
        state: formatted.state,
        sourceCurrent: false,
        sourceStatus: formatted.evidenceAssessment.binding,
        sourceMissionId: formatted.missionId,
        candidate: formatted.candidate,
        recordedGates: [],
        observedUses: null,
        measuredSavings: null,
        promotionAuthorized: false,
        executionAuthorized: false,
        limitations: ['Exact-version links are provenance only.', 'Persisted proposals are never auto-promoted.']
      };
    }
    const b = decode(revRow);
    let sourceCurrent = false;
    try { current(ctx, b); sourceCurrent = true; } catch { /* stale/unavailable */ }
    const result = {
      proposalId: b.proposalId,
      revision: b.revision,
      state: b.state,
      sourceCurrent,
      sourceMissionId: b.source.missionId,
      candidate: null,
      recordedGates: [],
      observedUses: null,
      measuredSavings: null,
      promotionAuthorized: false,
      executionAuthorized: false,
      limitations: [
        'Exact-version links are provenance only.',
        'Observed reuse is not causal improvement or host activation.',
        'Recorded gates are historical; their authority is not extended by this view.'
      ]
    };
    if (!b.candidate) return result;
    const c = b.candidate;
    try {
      if (c.kind === 'forge_tool') {
        const t = forge.read(ctx, c.toolId, c.version);
        if (t.packageHash !== c.packageHash) throw Error('stale');
        result.candidate = { kind: 'forge_tool', id: t.toolId, version: t.version, hash: t.packageHash, state: t.state };
        if (forgeUses) {
          const use = forgeUses.reuse(ctx, t.toolId, t.version, t.packageHash);
          result.observedUses = { successfulUses: use.successfulUses, distinctMissions: use.distinctMissions, receipts: use.receipts.map(x => ({ useId: x.useId, missionId: x.missionId, useHash: x.useHash })), hostInvocationVerified: false };
        }
      } else {
        const a = history.read(ctx, c.entityId, c.version);
        if (a.snapshotHash !== c.snapshotHash || a.packageHash !== c.packageHash) throw Error('stale');
        result.candidate = { kind: 'archived_entity', id: a.entityId, version: a.version, hash: a.snapshotHash, state: a.state };
        if (promotionGate) {
          result.recordedGates = promotionGate.list(ctx).items
            .filter(g => g.spec?.candidate?.entityId === a.entityId && g.spec.candidate.version === a.version && g.spec.candidate.snapshotHash === a.snapshotHash)
            .map(g => ({ gateId: g.gateId, gateHash: g.gateHash, state: g.state, blockers: g.evidence?.blockers ?? [] }));
        }
      }
    } catch {
      result.candidate = { kind: c.kind ?? 'archived_entity', id: c.toolId ?? c.entityId, version: c.version, state: 'verification_unavailable' };
      result.recordedGates = [];
      result.observedUses = null;
    }
    return result;
  }

  function stagingSource(ctx,input){
    const p=user(ctx);
    const item=readAny(ctx,input.proposalId);
    const expected=hashValue(input.expectedRecordHash);assertRevision(input.expectedRevision);
    if(item.state==='candidate_linked'){
      if(item.revision!==input.expectedRevision+1||item.candidate?.linkedFromRecordHash!==expected)fail('REVISION_CONFLICT','Linked candidate source changed',409);
    }else if(item.state!=='accepted_for_staging'||item.recordHash!==expected||item.revision!==input.expectedRevision)fail('REVISION_CONFLICT','Exact accepted curation required',409);
    if(item.source?.sourceId){const row=latest(p,item.proposalId);current(ctx,decode(row));}
    return item;
  }
  function libraryRecords(ctx){const items=allCurrent(project(ctx));return {items:items.slice(0,2000),truncated:items.length>2000};}
  return { capture, reconciliation, review, linkCandidate, linkTool, list, trace, read: readAny,stagingSource,libraryRecords };
}
