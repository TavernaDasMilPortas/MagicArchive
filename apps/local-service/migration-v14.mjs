export function migrateV14(db){
 db.exec(`
 CREATE TABLE engineering_tool_versions(
   project_id TEXT NOT NULL REFERENCES projects(project_id),
   tool_id TEXT NOT NULL,
   version INTEGER NOT NULL CHECK(version>=1),
   package_hash TEXT NOT NULL,
   body TEXT NOT NULL,
   proposed_by TEXT NOT NULL,
   created_at TEXT NOT NULL,
   PRIMARY KEY(project_id,tool_id,version)
 );
 `);
}
