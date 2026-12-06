export function migrateV8(db){
 db.exec(`
 CREATE TABLE missions(
  project_id TEXT NOT NULL REFERENCES projects(project_id),mission_id TEXT NOT NULL,
  scope_id TEXT NOT NULL UNIQUE REFERENCES scopes(scope_id),parent_id TEXT,
  state TEXT NOT NULL CHECK(state IN ('preparing','planned','executing','review','implemented','validated','blocked','suspended','awaiting_creator','archived')),
  revision INTEGER NOT NULL CHECK(revision>=0),current_plan_version INTEGER CHECK(current_plan_version>=1),body TEXT NOT NULL,
  PRIMARY KEY(project_id,mission_id),FOREIGN KEY(project_id,parent_id) REFERENCES missions(project_id,mission_id)
 );
 CREATE TABLE mission_plans(
  project_id TEXT NOT NULL,mission_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=1),hash TEXT NOT NULL,body TEXT NOT NULL,
  PRIMARY KEY(project_id,mission_id,version),FOREIGN KEY(project_id,mission_id) REFERENCES missions(project_id,mission_id)
 );
 CREATE TABLE mission_run_links(
  project_id TEXT NOT NULL,session_id TEXT NOT NULL,run_id TEXT NOT NULL,mission_id TEXT NOT NULL,attribution TEXT NOT NULL CHECK(attribution='explicit'),
  PRIMARY KEY(project_id,session_id,run_id),FOREIGN KEY(project_id,mission_id) REFERENCES missions(project_id,mission_id)
 );
 CREATE TABLE session_bindings(
  project_id TEXT NOT NULL,session_id TEXT NOT NULL,binding_version INTEGER NOT NULL CHECK(binding_version>=1),mission_id TEXT NOT NULL,
  is_primary INTEGER NOT NULL CHECK(is_primary IN (0,1)),state TEXT NOT NULL CHECK(state IN ('active','superseded')),
  PRIMARY KEY(project_id,session_id,binding_version),FOREIGN KEY(project_id,mission_id) REFERENCES missions(project_id,mission_id)
 );
 CREATE UNIQUE INDEX idx_session_primary ON session_bindings(project_id,session_id) WHERE is_primary=1 AND state='active';
 CREATE TABLE mission_criterion_results(
  project_id TEXT NOT NULL,mission_id TEXT NOT NULL,plan_version INTEGER NOT NULL,task_id TEXT NOT NULL,criterion_id TEXT NOT NULL,
  result_id TEXT NOT NULL UNIQUE,evidence_id TEXT NOT NULL REFERENCES evidence(evidence_id),accepted INTEGER NOT NULL CHECK(accepted IN (0,1)),
  body TEXT NOT NULL,PRIMARY KEY(project_id,mission_id,plan_version,task_id,criterion_id,result_id),
  FOREIGN KEY(project_id,mission_id,plan_version) REFERENCES mission_plans(project_id,mission_id,version)
 );
 CREATE INDEX idx_mission_state ON missions(project_id,state);
 `);
}
