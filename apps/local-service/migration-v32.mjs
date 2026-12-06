export function migrateV32(db){db.exec(`
 CREATE TABLE foundation_guidance(project_id TEXT PRIMARY KEY, guidance_id TEXT NOT NULL, body_hash TEXT NOT NULL, body TEXT NOT NULL);
 CREATE TABLE foundation_guidance_history(project_id TEXT NOT NULL,guidance_id TEXT NOT NULL,body_hash TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,guidance_id,body_hash));
 CREATE TABLE foundation_revision_jobs(project_id TEXT NOT NULL,job_id TEXT NOT NULL,request_key TEXT NOT NULL,input_hash TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,result TEXT,error TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(project_id,job_id),UNIQUE(project_id,request_key));
 CREATE UNIQUE INDEX foundation_revision_one_active ON foundation_revision_jobs(project_id) WHERE state IN ('queued','running');
 CREATE INDEX foundation_revision_queue ON foundation_revision_jobs(state,created_at);
`);}
