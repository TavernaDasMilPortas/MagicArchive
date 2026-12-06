export function migrateV15(db){
 db.exec(`
 CREATE TABLE academy_entity_versions(
  project_id TEXT NOT NULL REFERENCES projects(project_id),
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version>=1),
  package_hash TEXT NOT NULL,
  snapshot_hash TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(project_id,entity_id,version)
 );
 CREATE INDEX idx_academy_entity_hash ON academy_entity_versions(project_id,package_hash);
 `);
}
