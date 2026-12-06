export function migrateV24(db){
 db.exec(`CREATE TABLE chamber_revisions(
 project_id TEXT NOT NULL REFERENCES projects(project_id), chamber_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,chamber_id,revision)
 );`);
}
