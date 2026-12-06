export function migrateV13(db){
 db.exec(`
 CREATE TABLE research_budget(project_id TEXT PRIMARY KEY REFERENCES projects(project_id),revision INTEGER NOT NULL CHECK(revision>=1),max_reserved INTEGER NOT NULL CHECK(max_reserved>=0 AND max_reserved<=100));
 CREATE TABLE research_queue(project_id TEXT NOT NULL REFERENCES projects(project_id),research_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),state TEXT NOT NULL CHECK(state IN ('queued','reserved','reported','cancelled')),impact INTEGER NOT NULL,units INTEGER NOT NULL CHECK(units>=1 AND units<=100),body TEXT NOT NULL,PRIMARY KEY(project_id,research_id));
 CREATE TABLE research_sources(project_id TEXT NOT NULL,research_id TEXT NOT NULL,source_id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,research_id,source_id),FOREIGN KEY(project_id,research_id) REFERENCES research_queue(project_id,research_id));
 CREATE TABLE research_history(project_id TEXT NOT NULL,research_id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,research_id,revision),FOREIGN KEY(project_id,research_id) REFERENCES research_queue(project_id,research_id));
 `);
}
