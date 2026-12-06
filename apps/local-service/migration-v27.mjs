export function migrateV27(db){
 db.exec(`
 CREATE TABLE forge_reserved_suites(
 project_id TEXT NOT NULL REFERENCES projects(project_id),suite_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=1),body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,suite_id,version));
 CREATE TABLE forge_sandbox_trials(
 project_id TEXT NOT NULL REFERENCES projects(project_id),trial_id TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,trial_id));
 `);
}
