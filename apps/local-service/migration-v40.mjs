export function migrateV40(db) {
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
    CREATE INDEX IF NOT EXISTS idx_learning_exp_mission
      ON learning_experience_proposals(project_id, mission_id, state);
    CREATE INDEX IF NOT EXISTS idx_learning_exp_fingerprint
      ON learning_experience_proposals(project_id, fingerprint);

    CREATE TABLE IF NOT EXISTS foundation_incremental_proposals (
      project_id TEXT NOT NULL,
      evolution_id TEXT NOT NULL,
      mission_id TEXT,
      target_paths_json TEXT NOT NULL,
      recommended_strategy TEXT NOT NULL,
      state TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      proposal_hash TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, evolution_id)
    );
    CREATE INDEX IF NOT EXISTS idx_foundation_inc_project_state
      ON foundation_incremental_proposals(project_id, state);
  `);
}
