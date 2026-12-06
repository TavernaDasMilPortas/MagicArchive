export function migrateV33(db){db.exec(`
 CREATE TABLE portable_project_identities(
 project_id TEXT PRIMARY KEY,
 project_uuid TEXT NOT NULL UNIQUE,
 identity_hash TEXT NOT NULL,
 adopted_at TEXT NOT NULL
 );
`);}
