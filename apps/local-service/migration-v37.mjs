export function migrateV37(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_risks (
      project_id TEXT NOT NULL,
      risk_id TEXT NOT NULL,
      severity TEXT NOT NULL,
      category TEXT NOT NULL,
      state TEXT NOT NULL,
      owner_id TEXT,
      system_id TEXT,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      rationale TEXT,
      evidence_refs TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'foundation',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, risk_id)
    );
    CREATE INDEX IF NOT EXISTS idx_foundation_risks_state ON foundation_risks(project_id, state, severity);

    CREATE TABLE IF NOT EXISTS foundation_entity_fingerprints (
      project_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_kind TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      deps_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (project_id, entity_id)
    );
  `);
}
