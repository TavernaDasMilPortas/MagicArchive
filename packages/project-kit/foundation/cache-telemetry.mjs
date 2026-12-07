import { hash, id } from '../../domain/index.mjs';

export const FOUNDATION_CACHE_SCHEMA_VERSION = 36;
export const FOUNDATION_GENERATOR_VERSION = 'v5.5.0';
const MAX_CACHE_BYTES_PER_PROJECT = 32 * 1024 * 1024;
const MAX_TELEMETRY_ROWS_PER_PROJECT = 2000;

function ensureCacheTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_compute_cache (
      project_id TEXT NOT NULL,
      cache_kind TEXT NOT NULL,
      cache_key TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      parser_version TEXT NOT NULL,
      generator_version TEXT NOT NULL,
      schema_version INTEGER NOT NULL,
      baseline_hash TEXT,
      policy_hash TEXT,
      payload TEXT NOT NULL,
      byte_length INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      last_accessed_at TEXT NOT NULL,
      PRIMARY KEY (project_id, cache_kind, cache_key)
    );
    CREATE TABLE IF NOT EXISTS foundation_telemetry (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      phase TEXT NOT NULL,
      operation TEXT NOT NULL,
      duration_ms REAL NOT NULL,
      serialized_bytes INTEGER NOT NULL DEFAULT 0,
      call_count INTEGER NOT NULL DEFAULT 1,
      cache_hit INTEGER NOT NULL DEFAULT 0,
      invalidated_count INTEGER NOT NULL DEFAULT 0,
      error_code TEXT,
      recorded_at TEXT NOT NULL
    );
  `);
}

export function buildCacheDimensions({
  contentHash = '',
  parserVersion = '1',
  generatorVersion = FOUNDATION_GENERATOR_VERSION,
  schemaVersion = FOUNDATION_CACHE_SCHEMA_VERSION,
  baselineHash = '',
  policyHash = ''
} = {}) {
  return {
    contentHash: String(contentHash),
    parserVersion: String(parserVersion),
    generatorVersion: String(generatorVersion),
    schemaVersion: Number(schemaVersion),
    baselineHash: String(baselineHash ?? ''),
    policyHash: String(policyHash ?? '')
  };
}

/**
 * Retrieves a cached computation ONLY if projectId, cacheKind, cacheKey and ALL
 * version/content/baseline/policy dimensions match strictly.
 */
export function getFoundationCache(db, projectId, cacheKind, cacheKey, dims = {}) {
  if (!db) return null;
  id(projectId, 'projectId');
  ensureCacheTables(db);
  const d = buildCacheDimensions(dims);
  const row = db.prepare(
    'SELECT * FROM foundation_compute_cache WHERE project_id=? AND cache_kind=? AND cache_key=?'
  ).get(projectId, String(cacheKind), String(cacheKey));
  if (!row) return null;
  if (
    row.content_hash !== d.contentHash ||
    row.parser_version !== d.parserVersion ||
    row.generator_version !== d.generatorVersion ||
    Number(row.schema_version) !== d.schemaVersion ||
    (row.baseline_hash ?? '') !== d.baselineHash ||
    (row.policy_hash ?? '') !== d.policyHash
  ) {
    return null;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE foundation_compute_cache SET last_accessed_at=? WHERE project_id=? AND cache_kind=? AND cache_key=?')
    .run(now, projectId, String(cacheKind), String(cacheKey));
  return JSON.parse(row.payload);
}

/**
 * Stores a bounded computation cache entry per project and enforces disk quota
 * by evicting least-recently-accessed entries (never deletes rollback journals).
 */
export function putFoundationCache(db, projectId, cacheKind, cacheKey, value, dims = {}, { maxBytes = MAX_CACHE_BYTES_PER_PROJECT } = {}) {
  if (!db) return null;
  id(projectId, 'projectId');
  ensureCacheTables(db);
  const d = buildCacheDimensions(dims);
  const serialized = JSON.stringify(value);
  const byteLength = Buffer.byteLength(serialized, 'utf8');
  if (byteLength > maxBytes) return null;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO foundation_compute_cache(
      project_id, cache_kind, cache_key, content_hash, parser_version, generator_version,
      schema_version, baseline_hash, policy_hash, payload, byte_length, created_at, last_accessed_at
    ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id, cache_kind, cache_key) DO UPDATE SET
      content_hash=excluded.content_hash,
      parser_version=excluded.parser_version,
      generator_version=excluded.generator_version,
      schema_version=excluded.schema_version,
      baseline_hash=excluded.baseline_hash,
      policy_hash=excluded.policy_hash,
      payload=excluded.payload,
      byte_length=excluded.byte_length,
      last_accessed_at=excluded.last_accessed_at
  `).run(
    projectId,
    String(cacheKind),
    String(cacheKey),
    d.contentHash,
    d.parserVersion,
    d.generatorVersion,
    d.schemaVersion,
    d.baselineHash,
    d.policyHash,
    serialized,
    byteLength,
    now,
    now
  );

  let total = Number(db.prepare('SELECT COALESCE(SUM(byte_length), 0) AS total FROM foundation_compute_cache WHERE project_id=?').get(projectId)?.total ?? 0);
  if (total > maxBytes) {
    const candidates = db.prepare(
      'SELECT cache_kind, cache_key, byte_length FROM foundation_compute_cache WHERE project_id=? AND NOT (cache_kind=? AND cache_key=?) ORDER BY last_accessed_at ASC'
    ).all(projectId, String(cacheKind), String(cacheKey));
    const del = db.prepare('DELETE FROM foundation_compute_cache WHERE project_id=? AND cache_kind=? AND cache_key=?');
    for (const c of candidates) {
      if (total <= maxBytes) break;
      del.run(projectId, c.cache_kind, c.cache_key);
      total -= Number(c.byte_length ?? 0);
    }
  }
  return { byteLength, cacheKey: String(cacheKey), digest: hash(serialized) };
}

/**
 * Conservatively invalidates cached entries for a project, optionally scoped by cacheKind or key prefix.
 */
export function invalidateFoundationCache(db, projectId, { cacheKind = null, keyPrefix = null } = {}) {
  if (!db) return 0;
  id(projectId, 'projectId');
  ensureCacheTables(db);
  if (cacheKind && keyPrefix) {
    return db.prepare('DELETE FROM foundation_compute_cache WHERE project_id=? AND cache_kind=? AND cache_key LIKE ?')
      .run(projectId, String(cacheKind), `${keyPrefix}%`).changes;
  }
  if (cacheKind) {
    return db.prepare('DELETE FROM foundation_compute_cache WHERE project_id=? AND cache_kind=?')
      .run(projectId, String(cacheKind)).changes;
  }
  return db.prepare('DELETE FROM foundation_compute_cache WHERE project_id=?').run(projectId).changes;
}

/**
 * Records non-sensitive operational telemetry (never code, prompts, or secrets).
 */
export function recordFoundationTelemetry(db, projectId, {
  phase = 'foundation',
  operation,
  durationMs = 0,
  serializedBytes = 0,
  callCount = 1,
  cacheHit = false,
  invalidatedCount = 0,
  errorCode = null
} = {}) {
  if (!db || !projectId || !operation) return null;
  id(projectId, 'projectId');
  ensureCacheTables(db);
  const safeError = errorCode ? String(errorCode).replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 64) : null;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO foundation_telemetry(
      project_id, phase, operation, duration_ms, serialized_bytes, call_count, cache_hit, invalidated_count, error_code, recorded_at
    ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    projectId,
    String(phase).slice(0, 48),
    String(operation).slice(0, 64),
    Math.max(0, Number(durationMs) || 0),
    Math.max(0, Math.trunc(Number(serializedBytes) || 0)),
    Math.max(1, Math.trunc(Number(callCount) || 1)),
    cacheHit ? 1 : 0,
    Math.max(0, Math.trunc(Number(invalidatedCount) || 0)),
    safeError,
    now
  );
  const count = Number(db.prepare('SELECT COUNT(*) AS n FROM foundation_telemetry WHERE project_id=?').get(projectId)?.n ?? 0);
  if (count > MAX_TELEMETRY_ROWS_PER_PROJECT) {
    db.prepare(`
      DELETE FROM foundation_telemetry
      WHERE project_id=? AND id IN (
        SELECT id FROM foundation_telemetry WHERE project_id=? ORDER BY id ASC LIMIT ?
      )
    `).run(projectId, projectId, count - MAX_TELEMETRY_ROWS_PER_PROJECT);
  }
  return { recordedAt: now };
}

export function readFoundationTelemetrySummary(db, projectId, { limit = 50 } = {}) {
  if (!db) return { available: false, items: [] };
  id(projectId, 'projectId');
  ensureCacheTables(db);
  const boundedLimit = Math.min(200, Math.max(1, Math.trunc(Number(limit) || 50)));
  const rows = db.prepare(
    'SELECT phase, operation, duration_ms, serialized_bytes, call_count, cache_hit, invalidated_count, error_code, recorded_at FROM foundation_telemetry WHERE project_id=? ORDER BY id DESC LIMIT ?'
  ).all(projectId, boundedLimit);
  const agg = db.prepare(`
    SELECT
      COUNT(*) AS totalCalls,
      COALESCE(SUM(cache_hit), 0) AS cacheHits,
      COALESCE(SUM(CASE WHEN cache_hit=0 THEN 1 ELSE 0 END), 0) AS cacheMisses,
      COALESCE(SUM(invalidated_count), 0) AS totalInvalidated,
      COALESCE(SUM(serialized_bytes), 0) AS totalBytes,
      COALESCE(AVG(duration_ms), 0) AS avgDurationMs
    FROM foundation_telemetry WHERE project_id=?
  `).get(projectId);
  return {
    available: true,
    projectId,
    tokenTelemetry: { status: 'unavailable', reason: 'no_official_host_token_counter' },
    totals: {
      totalCalls: Number(agg?.totalCalls ?? 0),
      cacheHits: Number(agg?.cacheHits ?? 0),
      cacheMisses: Number(agg?.cacheMisses ?? 0),
      totalInvalidated: Number(agg?.totalInvalidated ?? 0),
      totalBytes: Number(agg?.totalBytes ?? 0),
      avgDurationMs: Math.round(Number(agg?.avgDurationMs ?? 0) * 100) / 100
    },
    recent: rows.map(r => ({
      phase: r.phase,
      operation: r.operation,
      durationMs: r.duration_ms,
      serializedBytes: r.serialized_bytes,
      callCount: r.call_count,
      cacheHit: r.cache_hit === 1,
      invalidatedCount: r.invalidated_count,
      errorCode: r.error_code,
      recordedAt: r.recorded_at
    }))
  };
}
