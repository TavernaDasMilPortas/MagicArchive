export function migrateV38(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_activations (
      project_id TEXT PRIMARY KEY,
      root_path TEXT NOT NULL,
      status TEXT NOT NULL,
      consent_nonce TEXT,
      consent_expires_at TEXT,
      consent_granted_at TEXT,
      plugin_version TEXT,
      core_port INTEGER,
      last_resume_hint TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_project_activations_root ON project_activations(root_path);
  `);
}
