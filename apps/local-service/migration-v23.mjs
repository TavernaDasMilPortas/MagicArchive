export function migrateV23(db){
 db.exec(`CREATE TABLE managed_worktree_revisions(
 project_id TEXT NOT NULL REFERENCES projects(project_id), resource_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,resource_id,revision)
 );`);
}
