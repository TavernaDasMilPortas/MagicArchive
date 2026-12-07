export function migrateV36(db) {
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
    CREATE INDEX IF NOT EXISTS idx_foundation_jobs_state ON foundation_jobs(state, created_at);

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
    CREATE INDEX IF NOT EXISTS idx_foundation_compute_cache_lru ON foundation_compute_cache(project_id, last_accessed_at);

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
    CREATE INDEX IF NOT EXISTS idx_foundation_telemetry_project ON foundation_telemetry(project_id, recorded_at);
  `);
}
