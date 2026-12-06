export function migrateV11(db){
 db.exec(`
 CREATE TABLE evaluation_suites(project_id TEXT NOT NULL REFERENCES projects(project_id),suite_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=1),suite_hash TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,suite_id,version));
 CREATE TABLE evaluation_trials(project_id TEXT NOT NULL,trial_id TEXT NOT NULL,suite_id TEXT NOT NULL,suite_version INTEGER NOT NULL,package_hash TEXT NOT NULL,environment_hash TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,trial_id),FOREIGN KEY(project_id,suite_id,suite_version) REFERENCES evaluation_suites(project_id,suite_id,version));
 CREATE UNIQUE INDEX idx_trial_identity ON evaluation_trials(project_id,suite_id,suite_version,package_hash,environment_hash);
 `);
}
