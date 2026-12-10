import { ensureV6SchemaGroup } from '../migration-v41.mjs';
import { randomUUID } from 'node:crypto';
import { assertShape, assertRevision, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, shortText } from '../../../packages/domain/missions.mjs';
import { ensureProjectScope } from './scopes.mjs';

export const COUNCIL_TIERS = Object.freeze(['consultation', 'assistance', 'technical', 'supreme']);

export function ensureCouncilTables(db) {
  ensureV6SchemaGroup(db, 'council');
}

const insidePath = (a, b) => {
  const na = String(a ?? '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  const nb = String(b ?? '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  if (!na || !nb) return false;
  return na === nb || na.startsWith(nb + '/');
};

export function openCouncil(db, { now = () => new Date().toISOString(), resolveEvidence = () => [], validateMission = null, verifyNativeReview=null } = {}) {
  ensureCouncilTables(db);

  function projectOf(ctx) {
    if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind) || ctx.principalId !== (ctx.kind === 'local_user' ? 'local-user' : 'agent:' + ctx.projectId)) {
      fail('POLICY_DENIED', 'Authenticated project actor required', 403);
    }
    return identifier(ctx.projectId);
  }

  function tx(fn) {
    // Savepoint composes with the broker's outer transaction. A failed
    // intent receipt rolls back the canonical domain mutation as well.
    db.exec('SAVEPOINT n3_domain_decision');
    try {
      const out = fn();
      db.exec('RELEASE n3_domain_decision');
      return out;
    } catch (e) {
      db.exec('ROLLBACK TO n3_domain_decision');
      db.exec('RELEASE n3_domain_decision');
      throw e;
    }
  }

  function viewReq(row) {
    if (!row) fail('NOT_FOUND', 'Council request not found', 404);
    const b = JSON.parse(row.body);
    if (digest(b) !== row.body_hash || b.projectId !== row.project_id || b.requestId !== row.request_id || b.state!==row.state || b.revision!==row.revision || b.tier!==row.tier) {
      fail('INTEGRITY_FAILED', 'Council request integrity failed', 422);
    }
    return { ...b, requestHash: row.body_hash };
  }

  function saveReq(b, insert = false) {
    const clean = { ...b };
    delete clean.requestHash;
    const h = digest(clean);
    if (insert) {
      db.prepare('INSERT INTO council_requests VALUES(?,?,?,?,?,?,?,?,?)').run(
        clean.projectId, clean.requestId, clean.tier, clean.state, clean.revision, JSON.stringify(clean), h, clean.createdAt, clean.updatedAt
      );
    } else {
      db.prepare('UPDATE council_requests SET tier=?, state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND request_id=?').run(
        clean.tier, clean.state, clean.revision, JSON.stringify(clean), h, clean.updatedAt, clean.projectId, clean.requestId
      );
    }
    return viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(clean.projectId, clean.requestId));
  }

  function openRequest(ctx, input) {
    const p = projectOf(ctx);
    assertShape(
      input,
      ['requestId', 'tier', 'missionId', 'taskId', 'requesterId', 'sessionId', 'runId', 'question', 'participants', 'riskLevel', 'deadlineAt', 'budget', 'evidenceRefs', 'blocking'],
      ['tier', 'requesterId', 'question']
    );
    if (!COUNCIL_TIERS.includes(input.tier)) fail('INVALID_INPUT', `Invalid council tier: ${input.tier}`);
    const requestId = input.requestId ? identifier(input.requestId) : `cnl-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const requesterId = identifier(input.requesterId);
    const question = shortText(input.question, 1500);
    const mission = typeof validateMission==='function'?validateMission(ctx,input):null;
    if(input.blocking!==undefined&&typeof input.blocking!=='boolean')fail('INVALID_INPUT','blocking must be boolean');
    if(input.blocking===true&&(!mission?.plan?.hash||!input.taskId||!['technical','supreme','assistance'].includes(input.tier)))fail('INVALID_INPUT','Blocking Council request requires a current task and technical, assistance or supreme tier');
    const riskLevel = ['R1', 'R2', 'R3', 'R4'].includes(input.riskLevel) ? input.riskLevel : (input.tier === 'supreme' ? 'R3' : 'R1');
    const participants = Array.isArray(input.participants) ? [...new Set(input.participants.map(identifier))].slice(0, 16) : [];
    const evidenceRefs = Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(x => shortText(x, 300)).slice(0, 20) : [];
    if (input.deadlineAt != null && !Number.isFinite(Date.parse(input.deadlineAt))) fail('INVALID_INPUT', 'Invalid deadlineAt');
    const at = now();

    return tx(() => {
      ensureProjectScope(db, p);
      if (db.prepare('SELECT 1 FROM council_requests WHERE project_id=? AND request_id=?').get(p, requestId)) {
        fail('REVISION_CONFLICT', 'Council request ID already exists', 409);
      }
      const body = {
        schemaVersion: 1,
        projectId: p,
        requestId,
        requesterPrincipalId:ctx.principalId,
        requesterIdentityStatus:'authenticated_project_principal_not_native_instance',
        tier: input.tier,
        missionId: input.missionId ? identifier(input.missionId) : null,
        planVersion:mission?.planVersion??null,
        planHash:mission?.plan?.hash??null,
        blocking:input.blocking===true,
        taskId: input.taskId ? identifier(input.taskId) : null,
        requesterId,
        requesterSessionId: input.sessionId ? identifier(input.sessionId) : null,
        requesterRunId: input.runId ? identifier(input.runId) : null,
        question,
        participants,
        riskLevel,
        deadlineAt: input.deadlineAt ? new Date(input.deadlineAt).toISOString() : null,
        budget: input.budget ?? null,
        evidenceRefs,
        opinions: [],
        divergences: [],
        resolution: null,
        appeals: [],
        state: 'open',
        revision: 1,
        createdAt: at,
        updatedAt: at
      };
      return saveReq(body, true);
    });
  }

  function submitOpinion(ctx, input) {
    const p = projectOf(ctx);
    assertShape(
      input,
      ['requestId', 'authorId', 'sessionId', 'runId', 'position', 'recommendation', 'divergence', 'evidenceRefs', 'provenanceKind', 'expectedRevision'],
      ['requestId', 'authorId', 'recommendation']
    );
    const authorId = identifier(input.authorId);
    const recommendation = shortText(input.recommendation, 1500);
    const divergence = input.divergence ? shortText(input.divergence, 1000) : null;
    const evidenceRefs = Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(x => shortText(x, 300)).slice(0, 20) : [];
    const at = now();

    return tx(() => {
      const cur = viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(p, identifier(input.requestId)));
      if(input.expectedRevision!==undefined){assertRevision(input.expectedRevision);if(cur.revision!==input.expectedRevision)fail('REVISION_CONFLICT','Council request revision changed',409,true);}
      if(cur.opinions.length>=100)fail('INVALID_INPUT','Council opinion limit reached');
      if (['resolved', 'timed_out', 'blocked_non_bypassable_gate'].includes(cur.state)) {
        fail('INVALID_TRANSITION', `Cannot submit opinion when council request is "${cur.state}"`, 422);
      }
      if (cur.deadlineAt && Date.parse(at) > Date.parse(cur.deadlineAt)) {
        fail('INVALID_TRANSITION', 'Council request deadline expired; expire/replan required', 422);
      }
      const sameActor = authorId === cur.requesterId || (
        cur.requesterSessionId && cur.requesterRunId && input.sessionId === cur.requesterSessionId && input.runId === cur.requesterRunId
      );
      const declared = input.provenanceKind ?? (sameActor ? 'simulated_by_primary_agent' : 'distinct_agent_opinion');
      // A project token authenticates a project principal, not a specialist
      // instance. Distinct caller-supplied IDs cannot prove independence.
      const effectiveProvenance = sameActor ? 'simulated_by_primary_agent'
        : ctx.kind==='local_user' ? 'local_user_opinion' : 'reported_unverified';
      const independentEvaluation = false;

      const opinion = {
        opinionId: `opn-${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        authorId,
        sessionId: input.sessionId ? identifier(input.sessionId) : null,
        runId: input.runId ? identifier(input.runId) : null,
        position: input.position ? shortText(input.position, 200) : 'review',
        recommendation,
        divergence,
        evidenceRefs,
        sameActorAsRequester: sameActor,
        effectiveProvenance,
        declaredProvenance:declared,
        authorPrincipalId:ctx.principalId,
        independentEvaluation,
        at
      };
      const opinions = [...cur.opinions, opinion];
      const divergences = divergence
        ? [...cur.divergences, { opinionId: opinion.opinionId, authorId, divergence, recommendation, evidenceRefs, at }]
        : cur.divergences;

      return saveReq({
        ...cur,
        opinions,
        divergences,
        state: cur.state === 'open' ? 'opinions_recorded' : cur.state,
        revision: cur.revision + 1,
        updatedAt: at
      });
    });
  }

  // Typed human review is not a native agent identity. The reviewer must
  // differ from the authenticated requester and evaluate exact Core evidence.
  function attestHumanReview(ctx,input){
    const p=projectOf(ctx);
    if(ctx.kind!=='local_user')fail('POLICY_DENIED','Independent human review requires local creator authority',403);
    assertShape(input,['requestId','expectedRevision','recommendation','evidenceRefs','reason']);
    assertRevision(input.expectedRevision);
    const recommendation=shortText(input.recommendation,1000),reason=shortText(input.reason,500);
    if(!Array.isArray(input.evidenceRefs)||!input.evidenceRefs.length||input.evidenceRefs.length>20)fail('INSUFFICIENT_EVIDENCE','Exact Core evidence required',422);
    const refs=[...new Set(input.evidenceRefs.map(x=>shortText(x,300)))],at=now();
    return tx(()=>{
      const cur=viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(p,identifier(input.requestId)));
      if(cur.revision!==input.expectedRevision)fail('REVISION_CONFLICT','Council revision changed',409);
      if(cur.requesterPrincipalId!=='agent:'+p)fail('POLICY_DENIED','Requester must be a distinct authenticated project principal',403);
      if(!['open','opinions_recorded','blocked_insufficient_evidence'].includes(cur.state)||cur.deadlineAt&&Date.parse(cur.deadlineAt)<=Date.parse(at))fail('INVALID_TRANSITION','Current open Council request required',422);
      if(typeof validateMission==='function'&&cur.missionId){const m=validateMission(ctx,cur);if(m.planVersion!==cur.planVersion||m.plan?.hash!==cur.planHash)fail('REVISION_CONFLICT','Council plan changed',409);}
      const verified=resolveEvidence(ctx,cur,refs);
      if(!Array.isArray(verified)||refs.some(x=>!verified.includes(x)))fail('INSUFFICIENT_EVIDENCE','Unverified or stale review evidence',422);
      if(cur.opinions.length>=100)fail('CAPACITY_EXCEEDED','Council opinion limit reached',409);
      const opinion={opinionId:'opn-'+randomUUID().replace(/-/g,'').slice(0,12),authorId:'local-user',sessionId:null,runId:null,position:'human_review',recommendation,divergence:null,evidenceRefs:refs,verifiedEvidenceRefs:verified,sameActorAsRequester:false,effectiveProvenance:'local_user_typed_review',declaredProvenance:'local_user_typed_review',authorPrincipalId:'local-user',independentEvaluation:false,humanReviewAttested:true,distinctAuthenticatedPrincipal:true,reason,at};
      return saveReq({...cur,opinions:[...cur.opinions,opinion],state:'opinions_recorded',revision:cur.revision+1,updatedAt:at});
    });
  }

  // Internal callback only: the receipt is resolved from the Core-owned
  // process ledger, never supplied by an agent as identity evidence.
  function recordNativeReview(ctx,{requestId,expectedRevision,dispatchId}){
    const p=projectOf(ctx);if(ctx.kind!=='local_user'||!verifyNativeReview)fail('POLICY_DENIED','Trusted native review callback required',403);
    return tx(()=>{
      const cur=viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(p,identifier(requestId)));
      if(cur.opinions.some(o=>o.dispatchId===dispatchId))return cur;
      if(cur.revision!==expectedRevision||!['open','opinions_recorded','blocked_insufficient_evidence'].includes(cur.state)||cur.deadlineAt&&Date.parse(cur.deadlineAt)<=Date.parse(now()))fail('REVISION_CONFLICT','Current Council revision required',409);
      if(cur.opinions.length>=100)fail('CAPACITY_EXCEEDED','Council opinion limit reached',409);
      const receipt=verifyNativeReview(ctx,cur,identifier(dispatchId));
      if(!receipt||!receipt.evidenceRefs?.length||!receipt.summaryDigest||!receipt.externalRunRef)fail('INSUFFICIENT_EVIDENCE','Core-owned native review receipt required',422);
      const refs=resolveEvidence(ctx,cur,receipt.evidenceRefs);
      if(!refs.length||receipt.evidenceRefs.some(x=>!refs.includes(x)))fail('INSUFFICIENT_EVIDENCE','Review evidence changed',422);
      const at=now(),opinion={opinionId:'opn-'+randomUUID().replace(/-/g,'').slice(0,12),authorId:receipt.specialistId,sessionId:receipt.externalRunRef,runId:receipt.externalRunRef,instanceId:receipt.instanceId,dispatchId,position:'native_review',recommendation:shortText(receipt.response.slice(0,1500),1500),divergence:null,evidenceRefs:refs,summaryDigest:receipt.summaryDigest,effectiveProvenance:receipt.independentEvaluation?'verified_distinct_cli_review':'observed_cli_requester_identity_unverified',independentEvaluation:receipt.independentEvaluation===true,authorPrincipalId:'core-owned-cli-process',at};
      return saveReq({...cur,opinions:[...cur.opinions,opinion],state:'opinions_recorded',revision:cur.revision+1,updatedAt:at});
    });
  }
  function resolveRequest(ctx, input) {
    const p = projectOf(ctx);
    assertShape(
      input,
      ['requestId', 'expectedRevision', 'decision', 'outcome', 'criteriaUsed', 'reason', 'evidenceRefs', 'actorId'],
      ['requestId', 'expectedRevision', 'decision', 'reason']
    );
    assertRevision(input.expectedRevision);
    const outcome = input.outcome ?? 'resolved';
    if (!['resolved', 'blocked_insufficient_evidence', 'blocked_non_bypassable_gate', 'escalated_to_supreme'].includes(outcome)) {
      fail('INVALID_INPUT', `Unknown council outcome: ${outcome}`);
    }
    const decision = shortText(input.decision, 1000);
    const reason = shortText(input.reason, 1000);
    const criteriaUsed = Array.isArray(input.criteriaUsed) ? input.criteriaUsed.map(x => shortText(x, 200)).slice(0, 20) : [];
    const evidenceRefs = Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(x => shortText(x, 300)).slice(0, 20) : [];
    const at = now();

    return tx(() => {
      const cur = viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(p, identifier(input.requestId)));
      if (cur.revision !== input.expectedRevision) fail('REVISION_CONFLICT', 'Council request revision changed', 409);

      const isUser = ctx.kind === 'local_user' && ctx.principalId === 'local-user';
      // No authenticated native coordinator identity exists on this route.
      // Reject final decisions attributed to a caller-supplied actor ID.
      const isCoordinator = false;
      if(!['open','opinions_recorded','blocked_insufficient_evidence'].includes(cur.state))fail('INVALID_TRANSITION','Council request is not open for resolution',422);
      if(cur.deadlineAt&&Date.parse(at)>=Date.parse(cur.deadlineAt))fail('INVALID_TRANSITION','Council request has expired',422);
      if(typeof validateMission==='function'&&cur.missionId){const m=validateMission(ctx,cur);if(m.planVersion!==cur.planVersion||m.plan?.hash!==cur.planHash)fail('REVISION_CONFLICT','Council request belongs to an obsolete plan',409);}

      // Gate enforcement: supreme tier or R3/R4 risks CANNOT be resolved by agents (must be local_user)
      if ((cur.tier === 'supreme' || ['R3', 'R4'].includes(cur.riskLevel)) && outcome === 'resolved' && !isUser) {
        fail('POLICY_DENIED', `Tier "${cur.tier}" / risk "${cur.riskLevel}" resolution requires local_user authority (non-bypassable gate)`, 403);
      }
      if (!isUser && !isCoordinator) {
        fail('POLICY_DENIED', 'Only local_user or coordinator may resolve council requests', 403);
      }
      const verifiedRefs=outcome==='resolved'?resolveEvidence(ctx,cur,evidenceRefs):[];
      if(outcome==='resolved'&&(!Array.isArray(verifiedRefs)||!verifiedRefs.length||
        evidenceRefs.length===0||evidenceRefs.some(ref=>!verifiedRefs.includes(ref)))) {
        fail('INSUFFICIENT_EVIDENCE','Resolution requires project-scoped Core evidence; use blocked_insufficient_evidence when lacking',422);
      }

      const nextTier = outcome === 'escalated_to_supreme' ? 'supreme' : cur.tier;
      const nextState = outcome === 'escalated_to_supreme' ? 'open' : outcome;
      const resolution = {
        outcome,
        decision,
        reason,
        criteriaUsed,
        evidenceRefs,
        verifiedEvidenceRefs:verifiedRefs,
        acceptanceAuthorized:false,
        authority: isUser ? 'local_user' : `coordinator:${input.actorId}`,
        preservedOpinionsCount: cur.opinions.length,
        preservedDivergencesCount: cur.divergences.length,
        independentOpinionsCount: cur.opinions.filter(o=>o.independentEvaluation===true&&o.effectiveProvenance==='verified_distinct_cli_review').length,
        humanAttestedOpinionsCount:cur.opinions.filter(o=>o.humanReviewAttested===true&&o.authorPrincipalId==='local-user').length,
        simulatedOpinionsCount: cur.opinions.filter(o => o.effectiveProvenance==='simulated_by_primary_agent').length,
        unverifiedOpinionsCount:cur.opinions.filter(o=>o.effectiveProvenance!=='simulated_by_primary_agent'&&o.independentEvaluation!==true&&o.humanReviewAttested!==true).length,
        appealAvailable: nextTier !== 'supreme' && outcome === 'resolved',
        resolvedAt: at
      };

      return saveReq({
        ...cur,
        tier: nextTier,
        state: nextState,
        resolution,
        revision: cur.revision + 1,
        updatedAt: at
      });
    });
  }

  function appealDecision(ctx, { requestId, expectedRevision, reason }) {
    const p = projectOf(ctx);
    assertRevision(expectedRevision);
    const cleanReason = shortText(reason, 800);
    const at = now();
    return tx(() => {
      const cur = viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(p, identifier(requestId)));
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Council request revision changed', 409);
      if (cur.state!=='resolved'||!cur.resolution || cur.tier === 'supreme') fail('INVALID_TRANSITION', 'Only non-supreme resolved council decisions can be appealed', 422);
      return saveReq({
        ...cur,
        tier: 'supreme',
        state: 'open',
        appeals: [...cur.appeals, { previousTier: cur.tier, previousResolution: cur.resolution, reason: cleanReason, appealedBy: ctx.principalId, at }],
        resolution: null,
        revision: cur.revision + 1,
        updatedAt: at
      });
    });
  }

  function checkTimeouts(ctx, { asOf = now() } = {}) {
    const p = projectOf(ctx);
    const cutoff = Date.parse(asOf);
    if(!Number.isFinite(cutoff))fail('INVALID_INPUT','Invalid timeout observation');
    const openRows = db.prepare("SELECT * FROM council_requests WHERE project_id=? AND state IN ('open','opinions_recorded')").all(p);
    const expired = [];
    for (const row of openRows) {
      const cur = viewReq(row);
      if (cur.deadlineAt && Date.parse(cur.deadlineAt) <= cutoff) {
        const updated = tx(() => saveReq({
          ...cur,
          state: 'timed_out',
          resolution: {
            outcome: 'timed_out',
            decision: 'expired_without_auto_approval',
            reason: `Deadline ${cur.deadlineAt} elapsed without resolution`,
            authority: 'core_timeout_guard',
            preservedOpinionsCount: cur.opinions.length,
            preservedDivergencesCount: cur.divergences.length,
            resolvedAt: asOf
          },
          revision: cur.revision + 1,
          updatedAt: asOf
        }));
        expired.push(updated);
      }
    }
    return { expired };
  }

  function sendCorrespondence(ctx, input) {
    const p = projectOf(ctx);
    assertShape(
      input,
      ['correspondenceId', 'senderId', 'senderOwnershipPaths', 'targetOwnerId', 'discoveredPath', 'summary', 'evidenceRefs', 'applyForeignWrite'],
      ['senderId', 'targetOwnerId', 'discoveredPath', 'summary']
    );
    if (input.applyForeignWrite === true) {
      fail('OWNERSHIP_VIOLATION', 'Arcane Correspondence cannot write to a foreign system outside sender ownership', 403);
    }
    const senderPaths = Array.isArray(input.senderOwnershipPaths) ? input.senderOwnershipPaths.map(String) : [];
    const discoveredPath = shortText(input.discoveredPath, 500);
    const withinSender = senderPaths.some(sp => insidePath(discoveredPath, sp));
    if (withinSender) {
      fail('INVALID_INPUT', 'Arcane Correspondence is for discoveries outside sender ownership');
    }
    const correspondenceId = input.correspondenceId ? identifier(input.correspondenceId) : `cor-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const targetOwnerId = identifier(input.targetOwnerId);
    const senderId = identifier(input.senderId);
    const summary = shortText(input.summary, 1500);
    const evidenceRefs = Array.isArray(input.evidenceRefs) ? input.evidenceRefs.map(x => shortText(x, 300)).slice(0, 20) : [];
    const at = now();

    return tx(() => {
      ensureProjectScope(db, p);
      if (db.prepare('SELECT 1 FROM arcane_correspondence WHERE project_id=? AND correspondence_id=?').get(p, correspondenceId)) {
        fail('REVISION_CONFLICT', 'Correspondence ID already exists', 409);
      }
      const body = {
        schemaVersion: 1,
        projectId: p,
        correspondenceId,
        senderId,
        targetOwnerId,
        discoveredPath,
        summary,
        evidenceRefs,
        state: 'pending_delivery',
        revision: 1,
        writeToForeignSystemAuthorized: false,
        autoWorkerDispatched: false,
        createdAt: at,
        updatedAt: at
      };
      db.prepare('INSERT INTO arcane_correspondence VALUES(?,?,?,?,?,?,?,?,?)').run(
        p, correspondenceId, targetOwnerId, 'pending_delivery', 1, JSON.stringify(body), digest(body), at, at
      );
      return { ...body, correspondenceHash: digest(body) };
    });
  }

  function listCorrespondence(ctx, { targetOwnerId = null } = {}) {
    const p = projectOf(ctx);
    const rows = targetOwnerId
      ? db.prepare('SELECT body, body_hash FROM arcane_correspondence WHERE project_id=? AND target_owner_id=? ORDER BY created_at ASC').all(p, identifier(targetOwnerId))
      : db.prepare('SELECT body, body_hash FROM arcane_correspondence WHERE project_id=? ORDER BY created_at ASC').all(p);
    return rows.map(r=>{const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==p)fail('INTEGRITY_FAILED','Correspondence record integrity failed',422);return {...b,correspondenceHash:r.body_hash};});
  }

  return {
    openRequest,
    submitOpinion,
    resolveRequest,
    attestHumanReview,
    recordNativeReview,
    appealDecision,
    checkTimeouts,
    listRequests:(ctx,{missionId=null,limit=100}={})=>{
      const p=projectOf(ctx);
      if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail('INVALID_INPUT','limit must be 1..100');
      const rows=missionId
        ? db.prepare('SELECT * FROM council_requests WHERE project_id=? AND json_extract(body,\'$.missionId\')=? ORDER BY updated_at DESC,request_id LIMIT ?').all(p,identifier(missionId),limit+1)
        : db.prepare('SELECT * FROM council_requests WHERE project_id=? ORDER BY updated_at DESC,request_id LIMIT ?').all(p,limit+1);
      return {items:rows.slice(0,limit).map(viewReq),truncated:rows.length>limit,independentNativeIdentityVerified:false};
    },
    readRequest: (ctx, id) => viewReq(db.prepare('SELECT * FROM council_requests WHERE project_id=? AND request_id=?').get(projectOf(ctx), identifier(id))),
    sendCorrespondence,
    listCorrespondence
  };
}
