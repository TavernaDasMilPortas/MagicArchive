export function migrateV17(db){
 db.exec(`CREATE TABLE assisted_quota_snapshots(
 project_id TEXT NOT NULL REFERENCES projects(project_id), group_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,group_id,revision)
 );`);
}
