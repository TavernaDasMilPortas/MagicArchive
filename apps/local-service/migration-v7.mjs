// The migration never drops unknown application tables or rewrites legacy JSON.
// Abort if a custom event schema would be lost by rebuilding its table.
const quote=name=>'"'+String(name).replaceAll('"','""')+'"';
export function migrateV7(db) {
 const eventCols=db.prepare('PRAGMA table_info(events)').all().map(x=>x.name);
 if(eventCols.join(',')!=='cursor,project,event_id,body')throw Error('Unrecognized events schema; manual migration required');
 const custom=db.prepare("SELECT name FROM sqlite_master WHERE tbl_name='events' AND sql IS NOT NULL AND ((type='index' AND name<>'idx_project') OR type='trigger')").all();
 if(custom.length)throw Error('Custom events indexes/triggers require explicit migration');
 const views=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='view'").all();
 if(views.some(v=>/\bevents\b/i.test(v.sql??'')))throw Error('Custom events view requires explicit migration');
 const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x=>x.name);
 for(const table of tables) {
  if(table==='events')continue;
  if(db.prepare('PRAGMA foreign_key_list('+quote(table)+')').all().some(x=>x.table==='events'))throw Error('Custom foreign key to events requires explicit migration');
 }
 const oldSeq=Number(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='events'").get()?.seq??0);
 db.exec(`
 CREATE TABLE scopes(
  scope_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('global','technology','project','mission')),
  parent_scope_id TEXT REFERENCES scopes(scope_id),
  CHECK(parent_scope_id IS NULL OR parent_scope_id<>scope_id)
 );
 CREATE TABLE projects(
  project_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL UNIQUE REFERENCES scopes(scope_id),
  root_fingerprint TEXT,
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  state TEXT NOT NULL CHECK(state IN ('unbound','registered','archived'))
 );
 CREATE TABLE IF NOT EXISTS foundation_learning_archives(
  project_id TEXT NOT NULL,archive_id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,archive_id)
 );
 CREATE TABLE IF NOT EXISTS foundation_regeneration_plans(project_id TEXT PRIMARY KEY,body TEXT NOT NULL);
 `);
 // Adopt all known sources of project IDs, including projects with no event yet.
 const known=['delegations','metrics_outcomes','metrics_telemetry','metrics_settings','world_layouts',
 'world_layout_history','foundation_sessions','foundation_learning_archives','foundation_regeneration_plans'];
 const scopes=db.prepare("INSERT OR IGNORE INTO scopes(scope_id,kind) VALUES(?,'project')");
 const projects=db.prepare("INSERT OR IGNORE INTO projects(project_id,scope_id,state) VALUES(?,?,'unbound')");
 function adopt(rows){for(const row of rows){if(typeof row.project_id!=='string'||!row.project_id)throw Error('Invalid legacy project identity');const sid='project:'+row.project_id;scopes.run(sid);projects.run(row.project_id,sid);}}
 adopt(db.prepare('SELECT DISTINCT project AS project_id FROM events').all());
 for(const name of known){
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))continue;
  adopt(db.prepare('SELECT DISTINCT project_id FROM '+quote(name)).all());
 }
 db.exec(`
 CREATE TABLE events_v7(
  cursor INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT REFERENCES projects(project_id),
  scope_id TEXT NOT NULL REFERENCES scopes(scope_id),
  event_id TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  CHECK(project IS NOT NULL OR scope_id LIKE 'global:%' OR scope_id LIKE 'technology:%')
 );
 INSERT INTO events_v7(cursor,project,scope_id,event_id,body)
 SELECT cursor,project,'project:'||project,event_id,body FROM events ORDER BY cursor;
 DROP TABLE events;
 ALTER TABLE events_v7 RENAME TO events;
 CREATE INDEX idx_project ON events(project,cursor);
 CREATE INDEX idx_events_scope ON events(scope_id,cursor);
 CREATE TABLE operations(
  operation_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL REFERENCES scopes(scope_id),
  principal_id TEXT NOT NULL, kind TEXT NOT NULL,idempotency_key TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','running','completed','failed','cancelled','unknown_effect','recovery_required')),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  epoch INTEGER NOT NULL DEFAULT 0 CHECK(epoch>=0),
  body TEXT NOT NULL,
  UNIQUE(principal_id,scope_id,kind,idempotency_key)
 );
 CREATE TABLE outbox(
  operation_id TEXT NOT NULL REFERENCES operations(operation_id),
  sequence INTEGER NOT NULL CHECK(sequence>=0),
  kind TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','running','completed','failed','cancelled','unknown_effect','recovery_required')),
  body TEXT NOT NULL,PRIMARY KEY(operation_id,sequence)
 );
 CREATE TABLE evidence(
  evidence_id TEXT PRIMARY KEY,
  scope_id TEXT NOT NULL REFERENCES scopes(scope_id),
  operation_id TEXT REFERENCES operations(operation_id),
  event_id TEXT UNIQUE REFERENCES events(event_id),
  kind TEXT NOT NULL,provenance TEXT NOT NULL,
  baseline_digest TEXT,artifact_hash TEXT,coverage_json TEXT,body TEXT NOT NULL
 );
 CREATE TABLE projection_versions(name TEXT PRIMARY KEY,version INTEGER NOT NULL CHECK(version>=1),cursor INTEGER NOT NULL CHECK(cursor>=0));
 `);
 const maxCursor=Number(db.prepare('SELECT COALESCE(MAX(cursor),0) AS c FROM events').get().c);
 const high=Math.max(oldSeq,maxCursor);
 const changed=db.prepare("UPDATE sqlite_sequence SET seq=? WHERE name='events'").run(high).changes;
 if(!changed)db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('events',?)").run(high);
 if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Migration foreign-key check failed');
}
