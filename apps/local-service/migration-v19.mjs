export function migrateV19(db){
 db.exec(`CREATE TABLE portal_capability_snapshots(
 project_id TEXT NOT NULL REFERENCES projects(project_id), revision INTEGER NOT NULL CHECK(revision>=1),
 body TEXT NOT NULL, body_hash TEXT NOT NULL, PRIMARY KEY(project_id,revision)
 );`);
}
