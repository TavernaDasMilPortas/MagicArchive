export function migrateV21(db){
 db.exec(`CREATE TABLE guild_global_versions(
 global_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>=1),
 body TEXT NOT NULL, body_hash TEXT NOT NULL, PRIMARY KEY(global_id,version)
 );
 CREATE TABLE guild_global_origins(
 global_id TEXT NOT NULL, version INTEGER NOT NULL, project_id TEXT NOT NULL REFERENCES projects(project_id),
 body TEXT NOT NULL, body_hash TEXT NOT NULL, PRIMARY KEY(global_id,version),
 FOREIGN KEY(global_id,version) REFERENCES guild_global_versions(global_id,version)
 );
 CREATE TABLE guild_local_adaptations(
 project_id TEXT NOT NULL REFERENCES projects(project_id), alias_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,alias_id,revision)
 );`);
}
