export function migrateV39(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(project_activations)').all().map(c => c.name));
  if (!cols.has('consent_action')) {
    db.exec('ALTER TABLE project_activations ADD COLUMN consent_action TEXT;');
  }
  if (!cols.has('consent_proposal_hash')) {
    db.exec('ALTER TABLE project_activations ADD COLUMN consent_proposal_hash TEXT;');
  }
  if (!cols.has('consent_preview_hash')) {
    db.exec('ALTER TABLE project_activations ADD COLUMN consent_preview_hash TEXT;');
  }
  if (!cols.has('consent_hmac')) {
    db.exec('ALTER TABLE project_activations ADD COLUMN consent_hmac TEXT;');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_consent_nonces (
      nonce TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      used_at TEXT NOT NULL
    );
  `);
}
