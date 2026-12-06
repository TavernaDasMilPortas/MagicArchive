export function migrateV20(db){
 db.exec(`CREATE TABLE engineering_tool_dispositions(
 project_id TEXT NOT NULL, tool_id TEXT NOT NULL, version INTEGER NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,tool_id,version,revision),
 FOREIGN KEY(project_id,tool_id,version) REFERENCES engineering_tool_versions(project_id,tool_id,version)
 );`);
}
