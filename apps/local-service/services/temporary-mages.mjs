import { ensureV6SchemaGroup } from '../migration-v41.mjs';
import { randomUUID } from 'node:crypto';
import { assertShape, assertRevision, digest, fail } from '../../../packages/domain/commands.mjs';
import { identifier, shortText, scopeAllows } from '../../../packages/domain/missions.mjs';
import { requireCoreAction } from './policy.mjs';
import { normalizeSafeRelPath, resolveSafeProjectPath } from '../../../packages/project-kit/safe-path.mjs';
import { ensureProjectScope } from './scopes.mjs';

const CATCHALL_ROOTS = new Set(['.', 'assets', 'src', 'source', 'packages', 'lib']);

function ensureTempTables(db) {
  ensureV6SchemaGroup(db, 'temporaryMages');
}

export function openTemporaryMages(db, { now = () => new Date().toISOString(), missions=null, rootFor=null, catalogFor=()=>[], resolveEvidence=()=>[] } = {}) {
  ensureTempTables(db);

  function projectOf(ctx) {
    if (!ctx || !['local_user', 'project_agent'].includes(ctx.kind) || ctx.principalId !== (ctx.kind === 'local_user' ? 'local-user' : 'agent:' + ctx.projectId)) {
      fail('POLICY_DENIED', 'Authenticated project actor required', 403);
    }
    return identifier(ctx.projectId);
  }

  function requireUser(ctx) {
    const p = projectOf(ctx);
    if (ctx.kind !== 'local_user') fail('POLICY_DENIED', 'Local user approval required for temporary mage ascension', 403);
    return p;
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

  function readRow(p, tid) {
    const row = db.prepare('SELECT * FROM temporary_mages WHERE project_id=? AND temporary_id=?').get(p, identifier(tid));
    if (!row) fail('NOT_FOUND', 'Temporary mage not found', 404);
    const body = JSON.parse(row.body);
    if (digest(body) !== row.body_hash || body.projectId !== row.project_id || body.temporaryId !== row.temporary_id || body.missionId!==row.mission_id || body.state!==row.state || body.revision!==row.revision) {
      fail('INTEGRITY_FAILED', 'Temporary mage record altered', 422);
    }
    const exps = db.prepare('SELECT * FROM temporary_mage_experiences WHERE project_id=? AND temporary_id=? ORDER BY created_at ASC').all(p,row.temporary_id).map(r=>{
      const e=JSON.parse(r.body);
      if(digest(e)!==r.body_hash||e.projectId!==r.project_id||e.temporaryId!==r.temporary_id||e.missionId!==r.mission_id||e.experienceId!==r.experience_id||(e.runId??null)!==(r.run_id??null))fail('INTEGRITY_FAILED','Temporary mage experience changed',422);
      return e;
    });
    const effectiveState=body.state==='active'&&body.budget.expiresAt&&Date.parse(body.budget.expiresAt)<=Date.parse(now())?'expired_observed':body.state==='promoted_to_permanent'&&!body.activationReceipt?'promotion_unverified':body.state;
    return {...body,recordHash:row.body_hash,experiences:exps,effectiveState,hostInvocationVerified:false,executionAuthorized:false};
  }

  const inside=(p,r)=>{p=p.toLowerCase();r=r.toLowerCase();return p===r||p.startsWith(r+'/')};
  function bounded(m,paths){
    return paths.every(p=>scopeAllows(m.scope,p)&&!(m.scope.excluded??[]).some(ex=>inside(ex,p)));
  }
  function cleanView(v){
    const {recordHash,experiences,effectiveState,hostInvocationVerified,executionAuthorized,...body}=v;
    return body;
  }
  function persist(old,next){
    const body=cleanView(next);
    const changes=db.prepare('UPDATE temporary_mages SET state=?,revision=?,body=?,body_hash=?,updated_at=? WHERE project_id=? AND temporary_id=? AND revision=?')
      .run(body.state,body.revision,JSON.stringify(body),digest(body),body.updatedAt,old.projectId,old.temporaryId,old.revision).changes;
    if(changes!==1)fail('REVISION_CONFLICT','Temporary mage changed',409);
    return readRow(old.projectId,old.temporaryId);
  }
  function ensureNoLiveReservations(cur){
    const rows=db.prepare("SELECT body FROM delegations WHERE project_id=? AND mission_id=? AND specialist_id=? AND state IN ('reserved','running_declared','waiting')").all(cur.projectId,cur.missionId,cur.temporaryId);
    if(rows.some(r=>{const d=JSON.parse(r.body);return !Number.isFinite(d.leaseExpiresAt)||d.leaseExpiresAt>Date.parse(now())}))fail('POLICY_DENIED','Release or reconcile current cooperative reservations first',403);
  
  }

  function spawn(ctx, input) {
    const p = projectOf(ctx);
    assertShape(input, ['temporaryId', 'missionId', 'role', 'paths', 'competencies', 'budget', 'parentDefinitionId', 'reason'], ['missionId', 'paths', 'budget', 'reason']);
    const missionId = identifier(input.missionId);
    const role = input.role ? identifier(input.role) : 'specialist';
    const reason = shortText(input.reason, 500);
    if (!Array.isArray(input.paths) || input.paths.length < 1 || input.paths.length > 20) {
      fail('INVALID_INPUT', 'Temporary mage requires 1..20 bounded paths');
    }
    const paths = [...new Set(input.paths.map(raw => {
      const n = normalizeSafeRelPath(raw);
      if (CATCHALL_ROOTS.has(n.toLowerCase())) fail('INVALID_INPUT', `Temporary mage path cannot be catch-all root "${n}"`);
      return n;
    }))].sort();

    assertShape(input.budget, ['maxTasks', 'maxRuns', 'expiresAt'], ['maxTasks', 'maxRuns']);
    if (!Number.isSafeInteger(input.budget.maxTasks) || input.budget.maxTasks < 1 || input.budget.maxTasks > 20 || !Number.isSafeInteger(input.budget.maxRuns) || input.budget.maxRuns < 1 || input.budget.maxRuns > 10) {
      fail('INVALID_INPUT', 'Temporary mage budget must bound maxTasks (1..20) and maxRuns (1..10)');
    }
    const competencies = Array.isArray(input.competencies) ? [...new Set(input.competencies.map(c => shortText(c, 80)))].slice(0, 20) : [];
    const parentDefinitionId = input.parentDefinitionId ? identifier(input.parentDefinitionId) : null;
    const temporaryId = input.temporaryId ? identifier(input.temporaryId) : `temp-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const at = now();
    if(input.budget.expiresAt!=null&&(!Number.isFinite(Date.parse(input.budget.expiresAt))||Date.parse(input.budget.expiresAt)<=Date.parse(at)))fail('INVALID_INPUT','Temporary mage expiry must be a future timestamp');
    let planVersion=null,planHash=null;
    if(missions){
      if(!temporaryId.startsWith('temp-'))fail('INVALID_INPUT','Temporary mage IDs require temp- prefix');
      const m=missions.read(ctx,missionId);
      if(!m.plan||!['planned','executing','review'].includes(m.state))fail('INVALID_TRANSITION','Temporary mage needs a current live mission plan',422);
      if(!bounded(m,paths))fail('SCOPE_DENIED','Temporary mage paths exceed the mission scope or overlap an exclusion',403);
      const root=rootFor?.(p);if(!root)fail('INVALID_INPUT','Workspace unavailable');
      for(const path of paths)resolveSafeProjectPath(root,path);
      const cat=catalogFor(p);
      if(parentDefinitionId&&!cat.some(e=>e.id===parentDefinitionId&&e.routingEligible!==false&&!['superseded','retired','historical'].includes(e.lifecycleState)))fail('NOT_FOUND','Parent specialist not in current catalog',404);
      if(cat.some(e=>e.id===temporaryId))fail('REVISION_CONFLICT','Temporary ID collides with catalog',409);
      requireCoreAction(ctx,{operationKind:'temporary_mage.spawn',targetPaths:[],missionId,planVersion:m.planVersion,targetHash:m.plan.hash});
      planVersion=m.planVersion;planHash=m.plan.hash;
    }

    return tx(() => {
      ensureProjectScope(db, p);
      if(db.prepare("SELECT COUNT(*) AS n FROM temporary_mages WHERE project_id=? AND mission_id=? AND state='active'").get(p,missionId).n>=10)fail('CAPACITY_EXCEEDED','Archive existing temporary definitions before creating more',409);
      if (db.prepare('SELECT 1 FROM temporary_mages WHERE project_id=? AND temporary_id=?').get(p, temporaryId)) {
        fail('REVISION_CONFLICT', 'Temporary mage ID already exists', 409);
      }
      const leaseId = `lease-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const body = {
        schemaVersion: 1,
        projectId: p,
        temporaryId,
        lifecycleKind: 'temporary',
        missionId,
        planVersion,planHash,
        executionMode:'cooperative_reference_only',
        reservationReceipts:[],
        role,
        paths,
        competencies,
        budget: { maxTasks: input.budget.maxTasks, maxRuns: input.budget.maxRuns, usedTasks: 0, usedRuns: 0, expiresAt: input.budget.expiresAt ? new Date(input.budget.expiresAt).toISOString() : null, accounting:'cooperative_reservations_not_provider_usage' },
        lease: { leaseId, state: 'leased', missionId, paths },
        genealogy: { parentDefinitionId, spawnedBy: ctx.principalId, originMissionId: missionId, promotedToPermanentId: null },
        state: 'active',
        revision: 1,
        reason,
        promotionAuthorized: false,
        ascensionProposal: null,
        createdAt: at,
        updatedAt: at
      };
      db.prepare('INSERT INTO temporary_mages VALUES(?,?,?,?,?,?,?,?,?)').run(p, temporaryId, missionId, 'active', 1, JSON.stringify(body), digest(body), at, at);
      return readRow(p, temporaryId);
    });
  }

  function recordExperience(ctx, input) {
    const p = projectOf(ctx);
    assertShape(input, ['temporaryId', 'runId', 'summary', 'evidenceRefs'], ['temporaryId', 'summary', 'evidenceRefs']);
    if (!Array.isArray(input.evidenceRefs) || input.evidenceRefs.length < 1 || input.evidenceRefs.length > 20) {
      fail('INVALID_INPUT', 'Experience requires at least 1 evidenceRef');
    }
    const summary = shortText(input.summary, 1000);
    const runId = input.runId ? identifier(input.runId) : null;
    const refs = input.evidenceRefs.map(x => shortText(x, 300));
    const at = now();

    return tx(() => {
      const cur = readRow(p, input.temporaryId);
      if(missions){
        const m=missions.read(ctx,cur.missionId);
        if(!m.plan||m.planVersion!==cur.planVersion||m.plan.hash!==cur.planHash||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Temporary mage experience belongs to an older or closed plan',409);
        const tasks=[...new Set((cur.reservationReceipts??[]).map(r=>r.taskId))];
        const available=new Set(tasks.flatMap(taskId=>resolveEvidence(ctx,{missionId:cur.missionId,planVersion:cur.planVersion,planHash:cur.planHash,taskId},refs)));
        if(refs.some(r=>!available.has(r)))fail('INSUFFICIENT_EVIDENCE','Experience must resolve to current Core evidence from a reserved task',422);
        if(runId&&!db.prepare('SELECT 1 FROM mission_run_links WHERE project_id=? AND mission_id=? AND run_id=?').get(p,cur.missionId,runId))fail('SCOPE_DENIED','Run is not linked to this mission',403);
      }
      const expId = `texp-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const body = { experienceId: expId, projectId: p, temporaryId: cur.temporaryId, missionId: cur.missionId, runId, summary, evidenceRefs: refs, provenance:missions?'core_task_receipts_not_native_attribution':'reported_unverified', actor: ctx.principalId, at };
      db.prepare('INSERT INTO temporary_mage_experiences VALUES(?,?,?,?,?,?,?,?)').run(p, expId, cur.temporaryId, cur.missionId, runId, JSON.stringify(body), digest(body), at);
      return body;
    });
  }

  // Called only inside the canonical delegation reservation transaction.
  // A successful reservation is not a host invocation.
  function bindReservation(ctx,record){
    const p=projectOf(ctx),cur=readRow(p,record.specialistId);
    if(!missions)fail('CAPABILITY_UNAVAILABLE','Canonical mission service required for temporary reservation',503);
    const m=missions.read(ctx,record.missionId);
    if(cur.effectiveState!=='active'||cur.lease.state!=='leased'||cur.missionId!==m.missionId||cur.planVersion!==m.planVersion||cur.planHash!==m.plan?.hash||record.planVersion!==m.planVersion||m.state!=='executing')fail('POLICY_DENIED','Temporary mage is expired, archived, or bound to a different mission plan',403);
    if(record.writeScope.length||!record.readScope.length||![...record.paths,...record.readScope].every(path=>cur.paths.some(root=>inside(path,root))&&m.scope.included.some(root=>inside(path,root))&&!(m.scope.excluded??[]).some(ex=>inside(ex,path)||inside(path,ex))))fail('SCOPE_DENIED','Temporary reservation exceeds its read-only scoped definition',403);
    if(!m.plan.tasks.some(t=>t.id===record.taskId))fail('INVALID_INPUT','Unknown temporary mage task');
    const prior=cur.reservationReceipts??[];
    if(prior.some(x=>x.delegationId===record.delegationId))fail('REVISION_CONFLICT','Temporary reservation already recorded',409);
    const usedTasks=new Set([...prior.map(x=>x.taskId),record.taskId]).size,usedRuns=prior.length+1;
    if(usedTasks>cur.budget.maxTasks||usedRuns>cur.budget.maxRuns)fail('CAPACITY_EXCEEDED','Temporary mage operational reservation limit reached',409);
    const receipt={delegationId:record.delegationId,leaseId:record.leaseId,taskId:record.taskId,planVersion:record.planVersion,at:now(),hostInvoked:false};
    persist(cur,{...cur,budget:{...cur.budget,usedTasks,usedRuns},reservationReceipts:[...prior,receipt],revision:cur.revision+1,updatedAt:receipt.at});
    return {temporaryId:cur.temporaryId,definitionRevision:cur.revision+1,hostInvoked:false,mode:'cooperative_reference_only'};
  }

  function guardLiveReservation(ctx,record){
    const cur=readRow(projectOf(ctx),record.specialistId),m=missions.read(ctx,record.missionId);
    if(cur.effectiveState!=='active'||cur.lease.state!=='leased'||cur.planVersion!==m.planVersion||cur.planHash!==m.plan?.hash||cur.missionId!==record.missionId||
       !(cur.reservationReceipts??[]).some(x=>x.delegationId===record.delegationId&&x.leaseId===record.leaseId)){
      fail('POLICY_DENIED','Temporary mage reservation is stale, expired or no longer authorized',403);
    }
  }

  function archive(ctx, { temporaryId, expectedRevision, reason }) {
    const p = projectOf(ctx);
    assertRevision(expectedRevision);
    const cleanReason = shortText(reason, 500);
    const at = now();
    return tx(() => {
      const cur = readRow(p, temporaryId);
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Temporary mage revision changed', 409);
      if (cur.state === 'archived') return cur;
      if(!['active','ascension_proposed','ascension_approved'].includes(cur.state))fail('INVALID_TRANSITION','Temporary definition cannot be archived from this state',422);
      ensureNoLiveReservations(cur);
      const next = {
        ...cur,
        state: 'archived',
        revision: cur.revision + 1,
        lease: { ...cur.lease, state: 'released', releasedAt: at },
        archiveReason: cleanReason,
        archivedAt: at,
        updatedAt: at
      };
      Object.assign(next,cleanView(next));
      delete next.recordHash;delete next.experiences;delete next.effectiveState;delete next.hostInvocationVerified;delete next.executionAuthorized;
      db.prepare('UPDATE temporary_mages SET state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND temporary_id=?')
        .run('archived', next.revision, JSON.stringify(next), digest(next), at, p, cur.temporaryId);
      return readRow(p, cur.temporaryId);
    });
  }

  function proposeAscension(ctx, { temporaryId, expectedRevision, targetPermanentId, reason, evidenceRefs }) {
    const p = projectOf(ctx);
    assertRevision(expectedRevision);
    const permId = identifier(targetPermanentId);
    const cleanReason = shortText(reason, 800);
    if (!Array.isArray(evidenceRefs) || evidenceRefs.length < 1) fail('INSUFFICIENT_EVIDENCE', 'Ascension proposal requires evidenceRefs', 422);
    const at = now();
    return tx(() => {
      const cur = readRow(p, temporaryId);
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Temporary mage revision changed', 409);
      if(!['active','archived'].includes(cur.state))fail('INVALID_TRANSITION','Temporary mage already has an ascension decision',422);
      ensureNoLiveReservations(cur);
      if (cur.experiences.length < 1) fail('INSUFFICIENT_EVIDENCE', 'Cannot propose ascension without recorded mission experience', 422);
      const observed=new Set(cur.experiences.filter(e=>!missions||e.provenance==='core_task_receipts_not_native_attribution').flatMap(e=>e.evidenceRefs));
      if(evidenceRefs.some(ref=>!observed.has(ref)))fail('INSUFFICIENT_EVIDENCE','Ascension requires preserved scoped experience references',422);
      const next = {
        ...cur,
        state: 'ascension_proposed',
        lease:{...cur.lease,state:'released',releasedAt:at},
        revision: cur.revision + 1,
        promotionAuthorized: false,
        ascensionProposal: { targetPermanentId: permId, reason: cleanReason, evidenceRefs: evidenceRefs.map(x => shortText(x, 300)), proposedBy: ctx.principalId, at },
        updatedAt: at
      };
      Object.assign(next,cleanView(next));
      delete next.recordHash;delete next.experiences;delete next.effectiveState;delete next.hostInvocationVerified;delete next.executionAuthorized;
      db.prepare('UPDATE temporary_mages SET state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND temporary_id=?')
        .run('ascension_proposed', next.revision, JSON.stringify(next), digest(next), at, p, cur.temporaryId);
      return readRow(p, cur.temporaryId);
    });
  }

  function approveAscension(ctx, { temporaryId, expectedRevision, reason }) {
    const p = requireUser(ctx);
    assertRevision(expectedRevision);
    const cleanReason = shortText(reason, 800);
    const at = now();
    return tx(() => {
      const cur = readRow(p, temporaryId);
      if (cur.revision !== expectedRevision) fail('REVISION_CONFLICT', 'Temporary mage revision changed', 409);
      if (cur.state !== 'ascension_proposed' || !cur.ascensionProposal) {
        fail('INVALID_TRANSITION', 'Temporary mage must have an ascension_proposed state before approval', 422);
      }
      if (cur.experiences.length < 1) fail('INSUFFICIENT_EVIDENCE', 'Ascension requires preserved experience evidence', 422);
      const permId = cur.ascensionProposal.targetPermanentId;
      const next = {
        ...cur,
        state: 'ascension_approved',
        revision: cur.revision + 1,
        promotionAuthorized: false,
        ascensionApproval:{targetPermanentId:permId,approvedBy:'local-user',reason:cleanReason,at,requiresCanonicalMaterialization:true},
        updatedAt: at
      };
      Object.assign(next,cleanView(next));
      delete next.recordHash;delete next.experiences;delete next.effectiveState;delete next.hostInvocationVerified;delete next.executionAuthorized;
      db.prepare('UPDATE temporary_mages SET state=?, revision=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND temporary_id=?')
        .run('ascension_approved', next.revision, JSON.stringify(next), digest(next), at, p, cur.temporaryId);
      return readRow(p, cur.temporaryId);
    });
  }

  // Canonical permanent definition lives in the same durable record as its
  // ancestry. Activation is a separate human decision; it does not write host
  // manifests or claim discovery, competence inheritance or execution.
  function activationPreview(ctx,temporaryId){
    const p=projectOf(ctx),cur=readRow(p,temporaryId);
    if(cur.state!=='ascension_approved'||!cur.ascensionApproval||!cur.ascensionProposal)fail('INVALID_TRANSITION','Approved ascension required',422);
    const id=identifier(cur.ascensionApproval.targetPermanentId);
    if(id.startsWith('temp-')||id.startsWith('guild.'))fail('POLICY_DENIED','Reserved permanent identifier',403);
    const existing=catalogFor(p);
    if(!Array.isArray(existing))fail('CAPABILITY_UNAVAILABLE','Canonical catalog unavailable',503);
    const overlap=(a,b)=>inside(a,b)||inside(b,a);
    if(existing.some(e=>e.id.toLowerCase()===id.toLowerCase()||(e.aliases??[]).some(x=>x.toLowerCase()===id.toLowerCase())))fail('REVISION_CONFLICT','Permanent identifier already exists',409);
    const active=db.prepare("SELECT temporary_id FROM temporary_mages WHERE project_id=? AND state='promoted_to_permanent'").all(p).map(r=>readRow(p,r.temporary_id));
    if(active.some(e=>e.activationReceipt?.definition?.id.toLowerCase()===id.toLowerCase()))fail('REVISION_CONFLICT','Permanent identifier already activated',409);
    const conflicts=[...existing,...active.map(e=>e.activationReceipt?.definition).filter(Boolean)].filter(e=>e.routingEligible!==false&&!['retired','historical','superseded'].includes(e.lifecycleState)&&e.scope!=='general'&&e.scope!=='global'&&e.ownershipMode!=='explicit_shared'&&(e.paths??[]).some(path=>cur.paths.some(target=>overlap(path,target))));
    if(conflicts.length)fail('REVISION_CONFLICT','Ownership overlaps an active specialist; evolve that specialist instead',409);
    ensureNoLiveReservations(cur);
    const definition={id,title:id,role:'specialist',scope:'project',projectId:p,entityKind:'agent_definition',lifecycleKind:'permanent',executionMode:'specialist_definition',version:1,paths:cur.paths,competencies:cur.competencies,expectedPermissions:['read-only'],ownershipMode:'exclusive',state:'active',routingEligible:true,genealogy:{temporaryId:cur.temporaryId,parentDefinitionId:cur.genealogy.parentDefinitionId,originMissionId:cur.missionId},evidenceIds:cur.ascensionProposal.evidenceRefs};
    const body={temporaryId:cur.temporaryId,revision:cur.revision,recordHash:cur.recordHash,definition,hostDiscoveryStatus:'not_tested',hostMaterialized:false,executionAuthorized:false};
    return {...body,previewHash:digest(body)};
  }
  function activateAscension(ctx,{temporaryId,expectedRevision,expectedPreviewHash}){
    const p=requireUser(ctx);assertRevision(expectedRevision);
    return tx(()=>{
      const cur=readRow(p,temporaryId),preview=activationPreview(ctx,temporaryId);
      if(cur.revision!==expectedRevision||preview.previewHash!==expectedPreviewHash)fail('REVISION_CONFLICT','Ascension activation preview changed',409);
      const at=now(),activationReceipt={kind:'canonical_permanent_definition',definition:preview.definition,definitionHash:digest(preview.definition),previewHash:preview.previewHash,activatedBy:ctx.principalId,at,hostMaterialized:false,hostDiscoveryStatus:'not_tested'};
      return persist(cur,{...cur,state:'promoted_to_permanent',revision:cur.revision+1,genealogy:{...cur.genealogy,promotedToPermanentId:preview.definition.id},activationReceipt,updatedAt:at});
    });
  }
  function rollbackAscension(ctx,{temporaryId,expectedRevision,reason}){
    const p=requireUser(ctx);assertRevision(expectedRevision);const why=shortText(reason,500);
    return tx(()=>{
      const cur=readRow(p,temporaryId);
      if(cur.revision!==expectedRevision||cur.state!=='promoted_to_permanent'||!cur.activationReceipt)fail('REVISION_CONFLICT','Current activated ascension required',409);
      const id=cur.activationReceipt.definition.id;
      if(db.prepare("SELECT 1 FROM delegations WHERE project_id=? AND specialist_id=? AND state IN ('reserved','running_declared','waiting') LIMIT 1").get(p,id))fail('POLICY_DENIED','Reconcile permanent specialist reservations first',403);
      const at=now();
      return persist(cur,{...cur,state:'ascension_rolled_back',revision:cur.revision+1,rollbackReceipt:{reason:why,by:ctx.principalId,at,definitionHash:cur.activationReceipt.definitionHash},updatedAt:at});
    });
  }
  function permanentDefinitions(ctx){
    const p=projectOf(ctx);
    return db.prepare("SELECT temporary_id FROM temporary_mages WHERE project_id=? AND state='promoted_to_permanent' ORDER BY temporary_id").all(p).map(r=>readRow(p,r.temporary_id)).map(r=>{
      const receipt=r.activationReceipt;
      if(!receipt?.definition||receipt.definitionHash!==digest(receipt.definition)||receipt.definition.projectId!==p)fail('INTEGRITY_FAILED','Activated definition changed',422);
      return receipt.definition;
    });
  }

  function list(ctx, { missionId = null } = {}) {
    const p = projectOf(ctx);
    const rows = missionId
      ? db.prepare('SELECT temporary_id FROM temporary_mages WHERE project_id=? AND mission_id=? ORDER BY created_at ASC').all(p, identifier(missionId))
      : db.prepare('SELECT temporary_id FROM temporary_mages WHERE project_id=? ORDER BY created_at ASC').all(p);
    return rows.map(r => readRow(p, r.temporary_id));
  }

  // Bounded native desk query, with pending decisions ahead of history.
  function listForDesk(ctx,{limit=30}={}){
    const p=projectOf(ctx);
    if(!Number.isSafeInteger(limit)||limit<1||limit>60)fail('INVALID_INPUT','Invalid temporary mage desk limit');
    const rows=db.prepare("SELECT temporary_id FROM temporary_mages WHERE project_id=? ORDER BY CASE WHEN state='ascension_proposed' THEN 0 ELSE 1 END, updated_at DESC, temporary_id LIMIT ?").all(p,limit+1);
    return {items:rows.slice(0,limit).map(r=>readRow(p,r.temporary_id)),truncated:rows.length>limit};
  }

  return { spawn, recordExperience, bindReservation, guardLiveReservation, archive, proposeAscension, approveAscension, read: (ctx, tid) => readRow(projectOf(ctx), tid), list, listForDesk, activationPreview, activateAscension, rollbackAscension, permanentDefinitions };
}
