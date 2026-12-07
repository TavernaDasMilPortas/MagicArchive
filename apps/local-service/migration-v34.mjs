export function migrateV34(db){
 db.exec(`CREATE TABLE shared_devices (
 device_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, project_uuid TEXT NOT NULL,
 label TEXT NOT NULL, permission TEXT NOT NULL CHECK(permission IN ('read','coordinate')),
 secret_hash TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, revoked_at TEXT
 ); CREATE INDEX shared_devices_project ON shared_devices(project_id);`);
}
