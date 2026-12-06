export function migrateV22(db){
 db.exec(`CREATE TABLE academy_experiment_revisions(
 project_id TEXT NOT NULL REFERENCES projects(project_id), experiment_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,experiment_id,revision)
 );`);
}
