import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { hash, id } from '../../domain/index.mjs';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import { FOUNDATION_GENERATOR_VERSION, recordFoundationTelemetry } from './cache-telemetry.mjs';
import { getCompetency } from '../grimoires/registry.mjs';

export const SUMMARY_MAX_BYTES = 32 * 1024;
export const SECTION_DEFAULT_MAX_BYTES = 24 * 1024;
const VALID_SECTIONS = new Set(['specialists', 'skills', 'dossiers', 'artifacts', 'contracts', 'reviews', 'pending_reviews', 'findings']);

function cleanFamilyDisplayName(rawName) {
  const s = String(rawName ?? '').trim();
  if (!s) return null;
  return s.replace(/^(Art[ií]fice)\s*[·-]\s*(Art[ií]fice\b)/i, '$2');
}

function fail(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}

function ensureArtifactCacheTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_artifact_cache (
      project_id TEXT NOT NULL,
      proposal_hash TEXT NOT NULL,
      base_hashes_digest TEXT NOT NULL,
      generator_version TEXT NOT NULL,
      preview_hash TEXT NOT NULL,
      manifest_json TEXT NOT NULL,
      artifacts_json TEXT NOT NULL,
      byte_length INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, proposal_hash, base_hashes_digest, generator_version)
    );
  `);
}

function safeJsonParse(raw, fallback = null) {
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function versionHashForRow(row) {
  if (!row) return hash('not_started');
  return row.proposalHash || hash(`${row.stage ?? 'unknown'}:${row.updatedAt ?? ''}:${row.sessionId ?? ''}`);
}

/**
 * Queries SQLite directly with JSON1 projections so a >12 MiB session row
 * is NEVER pulled across the SQLite boundary for summary reads.
 */
export function getFoundationSummary(db, projectId, opts = {}) {
  const t0 = performance.now();
  id(projectId, 'projectId');
  const row = db.prepare(`
    SELECT
      stage,
      updated_at AS updatedAt,
      length(body) AS bodyBytes,
      json_extract(body, '$.sessionId') AS sessionId,
      json_extract(body, '$.proposalVersion') AS proposalVersion,
      json_extract(body, '$.requiresV5Recomposition') AS requiresV5Recomposition,
      json_extract(body, '$.proposal.proposalHash') AS proposalHash,
      json_extract(body, '$.proposal.proposalVersion') AS proposalProposalVersion,
      json_extract(body, '$.proposal.summary') AS proposalSummary,
      json_extract(body, '$.proposal.qualityProfile') AS qualityProfile,
      json_extract(body, '$.guidance.guidanceId') AS guidanceId,
      json_extract(body, '$.guidance.guidanceHash') AS guidanceHash,
      json_extract(body, '$.humanDecision') AS humanDecisionJson,
      json_extract(body, '$.approval.proposalHash') AS approvedProposalHash,
      json_extract(body, '$.approval.at') AS approvedAt,
      json_extract(body, '$.materialization.proposalHash') AS materializedProposalHash,
      json_extract(body, '$.materialization.at') AS materializedAt,
      json_extract(body, '$.qualityReport.foundationSummary') AS qualitySummaryJson,
      json_extract(body, '$.qualityReport.qualityDimensions') AS qualityDimensionsJson,
      json_extract(body, '$.qualityReport.deterministicValidation.blockingCount') AS blockingCount,
      json_extract(body, '$.qualityReport.semanticReview.reviewedCount') AS reviewedCount,
      json_extract(body, '$.qualityReport.semanticReview.requiredCount') AS requiredCount,
      json_array_length(body, '$.qualityReport.semanticReview.limited') AS limitedCount,
      COALESCE(json_array_length(body, '$.qualityReport.semanticReview.pendingIds'), json_array_length(body, '$.qualityReport.semanticReview.missing'), 0) AS pendingIdsCount,
      json_array_length(body, '$.qualityReport.deterministicValidation.findings') AS findingsCount,
      json_extract(body, '$.discovery.completeness.eligibleFiles') AS eligibleFiles,
      json_extract(body, '$.discovery.completeness.coverage') AS coverageJson,
      json_extract(body, '$.discovery.metrics') AS discoveryMetricsJson,
      json_array_length(body, '$.proposal.proposedSpecialists') AS specialistsCount,
      json_array_length(body, '$.proposal.proposedSkills') AS skillsCount,
      COALESCE(json_array_length(body, '$.proposal.systemDossiers'), json_array_length(body, '$.proposal.proposedDossiers'), 0) AS dossiersCount,
      COALESCE(json_array_length(body, '$.proposal.plannedArtifacts'), json_array_length(body, '$.preview.files'), 0) AS artifactsCount,
      COALESCE(json_array_length(body, '$.proposal.proposedBoundaryContracts'), json_array_length(body, '$.proposal.knowledgeModel.boundaryContracts'), 0) AS boundaryContractsCount,
      COALESCE(json_array_length(body, '$.proposal.proposedContracts'), json_array_length(body, '$.proposal.knowledgeModel.contracts'), 0) AS serializedContractsCount,
      json_array_length(body, '$.proposal.semanticReviewRecords') AS reviewsCount,
      json_array_length(body, '$.proposal.revisions') AS revisionsCount
    FROM foundation_sessions
    WHERE project_id = ?
  `).get(projectId);

  if (!row) {
    const empty = {
      schemaVersion: 2,
      view: 'compact_summary',
      exists: false,
      projectId,
      stage: 'not_started',
      versionHash: hash('not_started'),
      counts: {
        specialists: 0,
        skills: 0,
        dossiers: 0,
        artifacts: 0,
        contracts: 0,
        reviews: 0,
        findings: 0,
        revisions: 0
      },
      gaps: ['Foundation not started'],
      nextSteps: ['begin_foundation_guidance'],
      sections: [...VALID_SECTIONS].map(s => ({ section: s, totalCount: 0, cursor: null }))
    };
    return empty;
  }

  const versionHash = versionHashForRow(row);
  const qualitySummary = safeJsonParse(row.qualitySummaryJson, {});
  const qualityDimensions = safeJsonParse(row.qualityDimensionsJson, null);
  const coverage = safeJsonParse(row.coverageJson, {});
  const discoveryMetrics = safeJsonParse(row.discoveryMetricsJson, {});
  const humanDecision = safeJsonParse(row.humanDecisionJson, null);
  const boundaryContractsCount = Number(row.boundaryContractsCount ?? 0);
  const serializedContractsCount = Number(row.serializedContractsCount ?? 0);
  const pendingReviewsCount = Number(row.pendingIdsCount ?? Math.max(0, Number(row.requiredCount ?? 0) - Number(row.reviewedCount ?? 0)));
  const counts = {
    specialists: Number(row.specialistsCount ?? 0),
    skills: Number(row.skillsCount ?? 0),
    dossiers: Number(row.dossiersCount ?? 0),
    artifacts: Number(row.artifactsCount ?? 0),
    contracts: boundaryContractsCount + serializedContractsCount,
    boundaryContracts: boundaryContractsCount,
    serializedContracts: serializedContractsCount,
    reviews: Number(row.reviewsCount ?? 0),
    pending_reviews: pendingReviewsCount,
    findings: Number(row.findingsCount ?? 0),
    revisions: Number(row.revisionsCount ?? 0)
  };

  const gaps = [];
  if (Number(row.blockingCount ?? 0) > 0) gaps.push(`deterministic_blocking:${row.blockingCount}`);
  if (Number(row.pendingIdsCount ?? 0) > 0) gaps.push(`semantic_review_pending:${row.pendingIdsCount}`);
  if (Number(row.limitedCount ?? 0) > 0) gaps.push(`semantic_review_limited:${row.limitedCount}`);
  if (row.requiresV5Recomposition === 1 || row.requiresV5Recomposition === true) gaps.push('requires_v5_recomposition');

  const nextSteps = [];
  if (row.stage === 'composition' && Number(row.pendingIdsCount ?? 0) > 0) nextSteps.push('queue_foundation_revision');
  if (row.stage === 'composition' && qualitySummary?.eligibleForApproval === true) nextSteps.push('local_human_approval');
  if (row.stage === 'approval') nextSteps.push('local_human_materialization');
  if (!nextSteps.length) nextSteps.push('get_foundation_section');

  const activeJobRow = (() => {
    try {
      return db.prepare(`
        SELECT job_id, job_kind, state, phase, progress_json, body, updated_at
        FROM foundation_jobs
        WHERE project_id = ? AND state IN ('queued', 'running')
        ORDER BY created_at DESC, rowid DESC
        LIMIT 1
      `).get(projectId);
    } catch { return null; }
  })();
  const lastRecoveryRow = (() => {
    try {
      return db.prepare(`
        SELECT job_id, job_kind, state, phase, progress_json, body, error, updated_at
        FROM foundation_jobs
        WHERE project_id = ? AND job_kind = 'recovery'
        ORDER BY created_at DESC, rowid DESC
        LIMIT 1
      `).get(projectId);
    } catch { return null; }
  })();
  const formatJobSummary = r => {
    if (!r) return null;
    const progress = safeJsonParse(r.progress_json, null);
    const body = safeJsonParse(r.body, null);
    return {
      jobId: r.job_id,
      jobKind: r.job_kind,
      state: r.state,
      phase: r.phase,
      dryRun: body?.dryRun === true,
      elapsedMs: typeof progress?.elapsedMs === 'number' ? progress.elapsedMs : null,
      phaseTimingsMs: progress?.phaseTimingsMs ?? null,
      error: r.error ? safeJsonParse(r.error, null) : null,
      updatedAt: r.updated_at
    };
  };

  const summaryText = typeof row.proposalSummary === 'string' ? row.proposalSummary.slice(0, 600) : null;
  const summary = {
    schemaVersion: 2,
    view: 'compact_summary',
    exists: true,
    projectId,
    stage: row.stage,
    sessionId: row.sessionId ?? null,
    updatedAt: row.updatedAt,
    versionHash,
    sourceBytesStored: Number(row.bodyBytes ?? 0),
    proposal: {
      proposalVersion: Number(row.proposalProposalVersion ?? row.proposalVersion ?? 1),
      proposalHash: row.proposalHash ?? null,
      qualityProfile: row.qualityProfile ?? null,
      summary: summaryText,
      requiresV5Recomposition: Boolean(row.requiresV5Recomposition)
    },
    guidance: row.guidanceId ? { guidanceId: row.guidanceId, guidanceHash: row.guidanceHash ?? null } : null,
    foundation: {
      eligibleForApproval: typeof qualitySummary?.eligibleForApproval === 'boolean' ? qualitySummary.eligibleForApproval : null,
      readyToMaterialize: typeof qualitySummary?.readyToMaterialize === 'boolean' ? qualitySummary.readyToMaterialize : null,
      state: qualitySummary?.state ?? null,
      headline: qualitySummary?.headline ?? null,
      blockingCount: row.blockingCount ?? 0,
      reviewedCount: row.reviewedCount ?? 0,
      requiredCount: row.requiredCount ?? 0,
      limitedCount: row.limitedCount ?? 0,
      pendingIdsCount: pendingReviewsCount,
      pendingCount: pendingReviewsCount,
      humanDecision: humanDecision?.decision ?? null,
      approvedProposalHash: row.approvedProposalHash ?? null,
      materializedProposalHash: row.materializedProposalHash ?? null,
      stateDistinction: {
        proposed: Boolean(row.proposalHash),
        approved: Boolean(row.approvedProposalHash && row.approvedProposalHash === row.proposalHash),
        materialized: Boolean(row.materializedProposalHash && row.materializedProposalHash === row.proposalHash)
      },
      activeJob: formatJobSummary(activeJobRow),
      lastRecoveryJob: formatJobSummary(lastRecoveryRow)
    },
    ...(qualityDimensions ? { qualityDimensions } : {}),
    investigation: {
      eligibleFiles: row.eligibleFiles ?? null,
      uniqueFilesRead: coverage?.uniqueFilesRead ?? null,
      completeFiles: coverage?.completeFiles ?? null,
      partialFiles: coverage?.partialFiles ?? null,
      unreadEligibleFiles: coverage?.unreadEligibleFiles ?? null,
      readBytes: coverage?.readBytes ?? discoveryMetrics?.contextBytesRead ?? null
    },
    counts,
    gaps,
    nextSteps,
    sections: [...VALID_SECTIONS].map(section => ({
      section,
      totalCount: counts[section] ?? 0,
      cursor: `${versionHash}:0`
    }))
  };

  let serialized = JSON.stringify(summary);
  if (Buffer.byteLength(serialized, 'utf8') > SUMMARY_MAX_BYTES) {
    summary.proposal.summary = summary.proposal.summary ? summary.proposal.summary.slice(0, 200) : null;
    summary.gaps = summary.gaps.slice(0, 10);
    summary.truncated = true;
    serialized = JSON.stringify(summary);
  }
  const serializedBytes = Buffer.byteLength(serialized, 'utf8');
  if (opts.recordTelemetry !== false) {
    recordFoundationTelemetry(db, projectId, {
      phase: 'summary',
      operation: 'get_foundation_summary',
      durationMs: performance.now() - t0,
      serializedBytes
    });
  }
  return summary;
}

function sectionSqlPaths(section) {
  switch (section) {
    case 'specialists': return ['$.proposal.proposedSpecialists'];
    case 'skills': return ['$.proposal.proposedSkills'];
    case 'dossiers': return ['$.proposal.systemDossiers', '$.proposal.proposedDossiers'];
    case 'artifacts': return ['$.proposal.plannedArtifacts', '$.preview.files'];
    case 'contracts': return ['$.proposal.proposedBoundaryContracts', '$.proposal.knowledgeModel.boundaryContracts', '$.proposal.proposedContracts', '$.proposal.knowledgeModel.contracts'];
    case 'reviews': return ['$.proposal.semanticReviewRecords'];
    case 'pending_reviews': return ['$.qualityReport.semanticReview.pendingIds', '$.qualityReport.semanticReview.missing'];
    case 'findings': return ['$.qualityReport.deterministicValidation.findings'];
    default: return [];
  }
}

function projectSectionItem(section, item, idx) {
  if (!item || typeof item !== 'object') {
    if (section === 'pending_reviews') {
      const entityId = String(item ?? '');
      const colonIdx = entityId.indexOf(':');
      return {
        index: idx,
        entityId,
        entityKind: colonIdx > 0 ? entityId.slice(0, colonIdx) : 'specialist',
        status: 'pending'
      };
    }
    return { index: idx, value: String(item ?? '').slice(0, 240) };
  }
  switch (section) {
    case 'specialists': {
      const skillIds = [...new Set([
        ...(Array.isArray(item.skillIds) ? item.skillIds : []),
        ...(Array.isArray(item.relatedSkills) ? item.relatedSkills : []),
        ...(Array.isArray(item.skillBindings) ? item.skillBindings.map(b => b?.skillId).filter(Boolean) : []),
        ...(item.skillPath && item.id ? [item.id] : [])
      ])];
      const dossierIds = [...new Set([
        ...(Array.isArray(item.dossierIds) ? item.dossierIds : []),
        ...(Array.isArray(item.systems) ? item.systems.map(sid => `dossier:${sid}`) : []),
        ...(item.dossier ? [item.dossier] : [])
      ])];
      return {
        index: idx,
        id: item.id ?? null,
        name: cleanFamilyDisplayName(item.name ?? item.title ?? item.id ?? null),
        role: item.role ?? null,
        paths: Array.isArray(item.paths) ? item.paths.slice(0, 16) : [],
        systems: Array.isArray(item.systems) ? item.systems.slice(0, 16) : [],
        skillIds: skillIds.slice(0, 16),
        dossierIds: dossierIds.slice(0, 16),
        responsibilitiesCount: Array.isArray(item.responsibilities) ? item.responsibilities.length : 0
      };
    }
    case 'skills':
      return {
        index: idx,
        id: item.id ?? null,
        ownerId: item.ownerId ?? null,
        title: typeof item.title === 'string' ? item.title.slice(0, 160) : null,
        scenariosCount: Array.isArray(item.concreteScenarios) ? item.concreteScenarios.length : 0,
        evidenceRefs: Array.isArray(item.evidenceRefs) ? item.evidenceRefs.slice(0, 8) : []
      };
    case 'dossiers':
      return {
        index: idx,
        id: item.id ?? null,
        systemId: item.systemId ?? null,
        title: typeof item.title === 'string' ? item.title.slice(0, 160) : null,
        paths: Array.isArray(item.paths) ? item.paths.slice(0, 12) : [],
        dependsOn: Array.isArray(item.dependsOn) ? item.dependsOn.slice(0, 12) : [],
        entryPoints: Array.isArray(item.entryPoints) ? item.entryPoints.slice(0, 8) : []
      };
    case 'artifacts': {
      const content = typeof item.content === 'string' ? item.content : '';
      return {
        index: idx,
        path: item.path ?? item.relativePath ?? null,
        kind: item.kind ?? null,
        contentHash: item.contentHash ?? (content ? hash(content) : null),
        byteLength: Buffer.byteLength(content, 'utf8'),
        previewExcerpt: content.slice(0, 200)
      };
    }
    case 'contracts':
      return {
        index: idx,
        id: item.id ?? null,
        contractKind: item.producer && item.consumer ? 'boundary_contract' : 'serialized_contract',
        claimRole: item.claimRole ?? null,
        producer: item.producer ?? null,
        consumer: item.consumer ?? null,
        component: item.component ?? null,
        property: item.property ?? null,
        systemId: item.systemId ?? null,
        description: typeof (item.description ?? item.invariant ?? item.name) === 'string' ? String(item.description ?? item.invariant ?? item.name).slice(0, 240) : null
      };
    case 'reviews':
      return {
        index: idx,
        entityId: item.entityId ?? null,
        status: item.status ?? null,
        summary: typeof item.summary === 'string' ? item.summary.slice(0, 240) : null,
        gapsCount: Array.isArray(item.gaps) ? item.gaps.length : 0,
        evidenceRefsCount: Array.isArray(item.evidenceRefs) ? item.evidenceRefs.length : 0
      };
    case 'findings':
      return {
        index: idx,
        code: item.code ?? null,
        classification: item.classification ?? null,
        entityId: item.entityId ?? null,
        message: typeof item.message === 'string' ? item.message.slice(0, 240) : null
      };
    default:
      return item;
  }
}

function parseCursor(cursor, expectedVersionHash) {
  if (cursor == null || cursor === '') return 0;
  if (typeof cursor === 'number') {
    if (!Number.isSafeInteger(cursor) || cursor < 0) fail('INVALID_CURSOR', 'Cursor must be a non-negative integer');
    return cursor;
  }
  const s = String(cursor);
  if (/^\d+$/.test(s)) return Number(s);
  const idx = s.lastIndexOf(':');
  if (idx <= 0) fail('INVALID_CURSOR', 'Malformed section cursor');
  const ver = s.slice(0, idx);
  const off = Number(s.slice(idx + 1));
  if (!Number.isSafeInteger(off) || off < 0) fail('INVALID_CURSOR', 'Malformed section offset');
  if (ver !== expectedVersionHash) fail('VERSION_CURSOR_MISMATCH', 'Session version changed; reload summary before continuing pagination');
  return off;
}

/**
 * Origin-paginated projection of a foundation section bounded by both item count and byte budget.
 */
export function getFoundationSection(db, projectId, {
  section,
  cursor = null,
  limit = 20,
  maxBytes = SECTION_DEFAULT_MAX_BYTES,
  expectedVersionHash = null
} = {}) {
  const t0 = performance.now();
  id(projectId, 'projectId');
  if (!VALID_SECTIONS.has(section)) fail('INVALID_SECTION', `Unsupported section: ${section}`);
  const boundedLimit = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 20)));
  const boundedMaxBytes = Math.min(SUMMARY_MAX_BYTES, Math.max(1024, Math.trunc(Number(maxBytes) || SECTION_DEFAULT_MAX_BYTES)));

  const meta = db.prepare(`
    SELECT
      stage,
      updated_at AS updatedAt,
      json_extract(body, '$.sessionId') AS sessionId,
      json_extract(body, '$.proposal.proposalHash') AS proposalHash
    FROM foundation_sessions
    WHERE project_id = ?
  `).get(projectId);

  if (!meta) fail('FOUNDATION_NOT_FOUND', 'Foundation session not found');
  const versionHash = versionHashForRow(meta);
  if (expectedVersionHash && expectedVersionHash !== versionHash) {
    fail('VERSION_CURSOR_MISMATCH', 'Foundation version changed; reload summary before paginating');
  }

  const lenStmt = db.prepare(`SELECT json_array_length(body, ?) AS len FROM foundation_sessions WHERE project_id = ?`);
  // Stream a bounded slice per source instead of reparsing the large JSON document
  // once for every projected entity. JSON quoting preserves scalar review IDs.
  const stmt = db.prepare(`
    SELECT j.key AS itemIndex, CASE WHEN j.type IN ('object','array') THEN j.value ELSE json_quote(j.value) END AS itemJson
    FROM foundation_sessions f, json_each(f.body, ?) j
    WHERE f.project_id = ? AND j.key >= ? AND j.key < ?
    ORDER BY j.key
  `);

  // Resolve source JSON arrays without pulling the full session row.
  // For 'contracts', combine boundaryContracts (deduped) + serialized contracts; for other sections, pick first non-empty path.
  const candidatePaths = sectionSqlPaths(section);
  const sources = [];
  if (section === 'contracts') {
    const boundaryPath = candidatePaths.slice(0, 2).find(p => Number(lenStmt.get(p, projectId)?.len ?? 0) > 0);
    if (boundaryPath) sources.push({ path: boundaryPath, len: Number(lenStmt.get(boundaryPath, projectId)?.len ?? 0) });
    const serializedPath = candidatePaths.slice(2).find(p => Number(lenStmt.get(p, projectId)?.len ?? 0) > 0);
    if (serializedPath) sources.push({ path: serializedPath, len: Number(lenStmt.get(serializedPath, projectId)?.len ?? 0) });
  } else {
    const chosen = candidatePaths.find(p => Number(lenStmt.get(p, projectId)?.len ?? 0) > 0);
    if (chosen) sources.push({ path: chosen, len: Number(lenStmt.get(chosen, projectId)?.len ?? 0) });
  }

  const offset = parseCursor(cursor, versionHash);
  const totalCount = sources.reduce((sum, s) => sum + s.len, 0);
  const items = [];
  let runningBytes = 256; // envelope overhead

  let sourceBase=0;
  page: for(const src of sources){
    const first=Math.max(0,offset-sourceBase);
    const remaining=boundedLimit-items.length;
    if(remaining<=0)break;
    if(first<src.len){
      const stop=Math.min(src.len,first+remaining);
      for(const row of stmt.iterate(src.path,projectId,first,stop)){
        const i=sourceBase+Number(row.itemIndex);
        const parsed=safeJsonParse(row.itemJson,null);
        const projected=projectSectionItem(section,parsed,i);
        const itemBytes=Buffer.byteLength(JSON.stringify(projected),'utf8')+2;
        if(items.length>0&&runningBytes+itemBytes>boundedMaxBytes)break page;
        items.push(projected);
        runningBytes+=itemBytes;
      }
    }
    sourceBase+=src.len;
  }

  const nextIndex = offset + items.length;
  const hasMore = nextIndex < totalCount;
  const result = {
    schemaVersion: 2,
    projectId,
    section,
    versionHash,
    offset,
    totalCount,
    returnedCount: items.length,
    hasMore,
    nextCursor: hasMore ? `${versionHash}:${nextIndex}` : null,
    items,
    gaps: hasMore ? [`${totalCount - nextIndex} remaining items in ${section}`] : [],
    nextSteps: hasMore ? [`get_foundation_section:${section}:${versionHash}:${nextIndex}`] : ['get_foundation_summary']
  };
  result.serializedBytes = Buffer.byteLength(JSON.stringify(result), 'utf8');
  recordFoundationTelemetry(db, projectId, {
    phase: 'section',
    operation: `get_foundation_section:${section}`,
    durationMs: performance.now() - t0,
    serializedBytes: result.serializedBytes
  });
  return result;
}

/**
 * Fetches exact detail for one entity without transmitting unrelated megabytes.
 */
export function getFoundationEntityDetail(db, projectId, { entityId, entityKind = null, maxBytes = SECTION_DEFAULT_MAX_BYTES } = {}) {
  id(projectId, 'projectId');
  if (typeof entityId !== 'string' || !entityId.trim()) fail('INVALID_ENTITY_ID', 'entityId is required');
  const row = db.prepare(`
    SELECT
      stage,
      updated_at AS updatedAt,
      json_extract(body, '$.sessionId') AS sessionId,
      json_extract(body, '$.proposal.proposalHash') AS proposalHash,
      body
    FROM foundation_sessions WHERE project_id = ?
  `).get(projectId);
  if (!row) fail('FOUNDATION_NOT_FOUND', 'Foundation session not found');
  const session = JSON.parse(row.body);
  const versionHash = versionHashForRow(row);
  const p = session.proposal ?? {};

  const collections = [
    ['specialist', p.proposedSpecialists ?? [], x => x.id === entityId],
    ['skill', p.proposedSkills ?? [], x => x.id === entityId],
    ['dossier', p.systemDossiers ?? p.proposedDossiers ?? [], x => x.id === entityId || x.systemId === entityId || `dossier:${x.systemId}` === entityId],
    ['contract', [...(p.proposedBoundaryContracts ?? p.knowledgeModel?.boundaryContracts ?? []), ...(p.proposedContracts ?? p.knowledgeModel?.contracts ?? [])], x => x.id === entityId || `contract:${x.id}` === entityId || `boundary:${x.id}` === entityId],
    ['review', p.semanticReviewRecords ?? [], x => x.entityId === entityId],
    ['artifact', p.plannedArtifacts ?? session.preview?.files ?? [], x => (x.path ?? x.relativePath) === entityId]
  ];

  for (const [kind, list, pred] of collections) {
    if (entityKind && entityKind !== kind) continue;
    const found = list.find(pred);
    if (found) {
      let entity = found;
      let truncated = false;
      const raw = JSON.stringify(found);
      if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
        truncated = true;
        entity = { ...found };
        for (const key of Object.keys(entity)) {
          if (typeof entity[key] === 'string' && entity[key].length > 2000) {
            entity[key] = entity[key].slice(0, 2000) + '\n[truncated; use paginated artifact reader]';
          } else if (Array.isArray(entity[key]) && entity[key].length > 20) {
            entity[key] = entity[key].slice(0, 20);
          }
        }
      }
      return {
        projectId,
        versionHash,
        entityKind: kind,
        entityId,
        truncated,
        entity
      };
    }
  }
  if (!entityKind || entityKind === 'competency') {
    const comp = getCompetency(entityId);
    if (comp) {
      const boundInSession = (p.proposedSpecialists ?? []).some(s =>
        (s.skillBindings ?? []).some(b => b.skillId === entityId)
      );
      const { markdown: _md, ...rest } = comp;
      return {
        projectId,
        versionHash,
        entityKind: 'competency',
        entityId,
        boundInSession,
        truncated: false,
        entity: rest
      };
    }
  }
  fail('ENTITY_NOT_FOUND', `Entity ${entityId} not found in foundation session`);
}

export function getFoundationDiff(db, projectId, { cursor = 0, limit = 20 } = {}) {
  id(projectId, 'projectId');
  const row = db.prepare(`
    SELECT
      stage,
      updated_at AS updatedAt,
      json_extract(body, '$.sessionId') AS sessionId,
      json_extract(body, '$.proposal.proposalHash') AS proposalHash,
      json_extract(body, '$.proposal.revisions') AS revisionsJson
    FROM foundation_sessions WHERE project_id = ?
  `).get(projectId);
  if (!row) fail('FOUNDATION_NOT_FOUND', 'Foundation session not found');
  const versionHash = versionHashForRow(row);
  const revisions = safeJsonParse(row.revisionsJson, []) ?? [];
  const off = Math.max(0, Math.trunc(Number(cursor) || 0));
  const lim = Math.min(50, Math.max(1, Math.trunc(Number(limit) || 20)));
  const items = revisions.slice(off, off + lim).map((r, i) => ({
    index: off + i,
    revisionVersion: r.revisionVersion ?? r.version ?? null,
    summary: typeof r.summary === 'string' ? r.summary.slice(0, 300) : null,
    proposalHash: r.proposalHash ?? null,
    at: r.at ?? null
  }));
  const hasMore = off + items.length < revisions.length;
  return {
    projectId,
    versionHash,
    totalCount: revisions.length,
    returnedCount: items.length,
    hasMore,
    nextCursor: hasMore ? off + items.length : null,
    items
  };
}

export function readCachedFoundationPreview(db, root, session) {
  if (!db || !session?.projectId || !session?.proposal) return null;
  ensureArtifactCacheTable(db);
  const absRoot = realpathSync(resolve(root));
  const proposalHash = session.proposal.proposalHash ?? null;
  if (!proposalHash) return null;
  const rows = db.prepare(
    'SELECT * FROM foundation_artifact_cache WHERE project_id=? AND proposal_hash=? AND generator_version=? ORDER BY created_at DESC LIMIT 1'
  ).all(session.projectId, proposalHash, FOUNDATION_GENERATOR_VERSION);
  if (!rows.length) return null;
  const row = rows[0];
  const manifest = JSON.parse(row.manifest_json);
  // Verify disk base hashes of the target output files still match before returning cached immutable snapshot.
  for (const [rel, expectedBaseHash] of Object.entries(manifest.baseHashes ?? {})) {
    const { fullPath } = resolveSafeProjectPath(absRoot, rel, { allowedPrefixes: ['docs/magicarchive/', '.agents/'] });
    const actualBase = existsSync(fullPath) ? hash(readFileSync(fullPath)) : null;
    if (actualBase !== expectedBaseHash) return null;
  }
  const artifacts = JSON.parse(row.artifacts_json);
  return { manifest, artifacts, previewHash: row.preview_hash, proposalHash: row.proposal_hash };
}

export function buildCompactQualityProjection(report, { cursor = 0, limit = 25 } = {}) {
  if (!report) return null;
  const off = Math.max(0, Math.trunc(Number(cursor) || 0));
  const lim = Math.min(100, Math.max(1, Math.trunc(Number(limit) || 25)));
  const allFindings = report.deterministicValidation?.findings ?? [];

  const groupedMap = new Map();
  for (const f of allFindings) {
    const code = String(f.code ?? 'UNKNOWN');
    const cls = String(f.classification ?? 'warning');
    const key = `${cls}:${code}`;
    const entry = groupedMap.get(key) ?? { code, classification: cls, count: 0, sampleEntities: [] };
    entry.count += 1;
    if (entry.sampleEntities.length < 5 && f.entityId && !entry.sampleEntities.includes(f.entityId)) {
      entry.sampleEntities.push(f.entityId);
    }
    groupedMap.set(key, entry);
  }
  const findingsSummary = [...groupedMap.values()].sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  const pageItems = allFindings.slice(off, off + lim).map(f => ({
    entityId: f.entityId,
    entityKind: f.entityKind,
    code: f.code,
    classification: f.classification,
    message: typeof f.message === 'string' ? f.message.slice(0, 320) : ''
  }));
  const hasMore = off + pageItems.length < allFindings.length;

  const rubric = report.operationalRubric ?? {};
  const sr = report.semanticReview ?? {};
  const pendingIds = Array.isArray(sr.pendingIds)
    ? sr.pendingIds
    : (Array.isArray(sr.missing) ? sr.missing : []);
  const pendingPageLimit = 40;
  const pendingPageItems = pendingIds.slice(0, pendingPageLimit);

  const projection = {
    schemaVersion: 2,
    view: 'compact_quality',
    evaluatedAt: report.evaluatedAt ?? null,
    foundationSummary: report.foundationSummary ?? null,
    qualityDimensions: report.qualityDimensions ?? null,
    deterministicValidation: {
      passed: report.deterministicValidation?.passed ?? false,
      blockingCount: report.deterministicValidation?.blockingCount ?? 0,
      warningCount: report.deterministicValidation?.warningCount ?? 0,
      acceptableGapCount: report.deterministicValidation?.acceptableGapCount ?? 0,
      totalFindings: allFindings.length
    },
    findingsSummary,
    findingsPage: {
      cursor: off,
      limit: lim,
      total: allFindings.length,
      hasMore,
      nextCursor: hasMore ? off + pageItems.length : null,
      items: pageItems
    },
    semanticReview: {
      status: sr.status ?? null,
      complete: Boolean(sr.complete),
      requiredCount: sr.requiredCount ?? 0,
      reviewedCount: sr.reviewedCount ?? 0,
      pendingCount: pendingIds.length,
      pendingIds: pendingPageItems,
      pendingIdsTruncated: pendingIds.length > pendingPageLimit,
      pendingPaginationHint: pendingIds.length > pendingPageLimit ? 'Use get_foundation_section(section: "pending_reviews", cursor, limit) to paginate all pending entities.' : null,
      limited: Array.isArray(sr.limited) ? sr.limited.slice(0, 20) : [],
      certifiesIntellectualQuality: false,
      revisionCount: sr.revisionCount ?? 0,
      lastAuthor: sr.lastAuthor ?? null
    },
    operationalRubric: {
      profile: rubric.profile ?? null,
      builderCount: rubric.builderCount ?? 0,
      weightedScore: rubric.weightedScore ?? null,
      passingThreshold: rubric.passingThreshold ?? 85,
      rubricPassed: Boolean(rubric.rubricPassed),
      approvalBlockedByDeterministicGates: Boolean(rubric.approvalBlockedByDeterministicGates),
      deterministicBlockersCount: rubric.deterministicBlockersCount ?? 0,
      overallStatus: rubric.overallStatus ?? null,
      enforced: Boolean(rubric.enforced),
      weightedBreakdown: rubric.weightedBreakdown ?? null,
      eliminatoryBlockersCount: (rubric.eliminatoryBlockers ?? []).length,
      intellectualAssessment: rubric.intellectualAssessment
        ? {
            ...rubric.intellectualAssessment,
            findings: (rubric.intellectualAssessment.findings ?? []).slice(0, 20)
          }
        : null
    },
    previousProposalReview: report.previousProposalReview ?? null
  };

  if (Buffer.byteLength(JSON.stringify(projection), 'utf8') > SUMMARY_MAX_BYTES) {
    projection.findingsPage.items = projection.findingsPage.items.slice(0, 10);
    projection.findingsPage.hasMore = allFindings.length > off + projection.findingsPage.items.length;
    projection.findingsPage.nextCursor = projection.findingsPage.hasMore ? off + projection.findingsPage.items.length : null;
    projection.findingsSummary = projection.findingsSummary.slice(0, 25);
    projection.truncated = true;
  }
  return projection;
}

export function writeCachedFoundationPreview(db, preview, artifactsByPath) {
  if (!db || !preview?.projectId || !preview?.proposalHash || !preview?.previewHash) return;
  ensureArtifactCacheTable(db);
  const baseHashesDigest = hash(JSON.stringify(preview.baseHashes ?? {}));
  const manifestJson = JSON.stringify(preview);
  const artifactsJson = JSON.stringify(artifactsByPath ?? {});
  const byteLength = Buffer.byteLength(manifestJson, 'utf8') + Buffer.byteLength(artifactsJson, 'utf8');
  if (byteLength > 48 * 1024 * 1024) return;
  db.prepare(`
    INSERT INTO foundation_artifact_cache(
      project_id, proposal_hash, base_hashes_digest, generator_version, preview_hash, manifest_json, artifacts_json, byte_length, created_at
    ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id, proposal_hash, base_hashes_digest, generator_version) DO UPDATE SET
      preview_hash=excluded.preview_hash,
      manifest_json=excluded.manifest_json,
      artifacts_json=excluded.artifacts_json,
      byte_length=excluded.byte_length
  `).run(
    preview.projectId,
    preview.proposalHash,
    baseHashesDigest,
    FOUNDATION_GENERATOR_VERSION,
    preview.previewHash,
    manifestJson,
    artifactsJson,
    byteLength,
    new Date().toISOString()
  );
}
