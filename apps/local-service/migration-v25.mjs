export function migrateV25(db){
 db.exec(`CREATE TABLE entity_evolution_revisions(
 project_id TEXT NOT NULL REFERENCES projects(project_id), proposal_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,proposal_id,revision)
 );
 CREATE TABLE entity_archive_retirements(
 project_id TEXT NOT NULL, entity_id TEXT NOT NULL, version INTEGER NOT NULL,
 snapshot_hash TEXT NOT NULL, body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,entity_id,version),
 FOREIGN KEY(project_id,entity_id,version) REFERENCES academy_entity_versions(project_id,entity_id,version)
 );`);
}
