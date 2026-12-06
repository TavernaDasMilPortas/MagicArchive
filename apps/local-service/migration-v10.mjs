export function migrateV10(db){
 db.exec(`
 CREATE TABLE invocation_consent(project_id TEXT PRIMARY KEY REFERENCES projects(project_id),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)));
 CREATE TABLE invocation_observations(project_id TEXT NOT NULL REFERENCES projects(project_id),event_id TEXT NOT NULL,session_id TEXT NOT NULL,invocation_num INTEGER,phase TEXT NOT NULL CHECK(phase IN ('PreInvocation','PostInvocation')),model_name TEXT,occurred_at TEXT NOT NULL,received_at TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,event_id));
 CREATE INDEX idx_invocation_project ON invocation_observations(project_id,session_id,invocation_num);
 `);
}
