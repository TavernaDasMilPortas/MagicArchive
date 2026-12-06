export function migrateV31(db){db.exec(`
 CREATE TABLE guild_summary_approvals(global_id TEXT NOT NULL,version INTEGER NOT NULL,origin_project_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(global_id,version,revision),FOREIGN KEY(global_id,version) REFERENCES guild_global_versions(global_id,version));
 CREATE TABLE guild_summary_adoptions(project_id TEXT NOT NULL REFERENCES projects(project_id),global_id TEXT NOT NULL,version INTEGER NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,global_id,version,revision),FOREIGN KEY(global_id,version) REFERENCES guild_global_versions(global_id,version));
 `)}
