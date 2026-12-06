export function migrateV9(db){
 db.exec(`
 CREATE TABLE mission_questions(
  project_id TEXT NOT NULL,question_id TEXT NOT NULL,mission_id TEXT NOT NULL,plan_version INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=0),state TEXT NOT NULL CHECK(state IN ('open','deferred','answered','acknowledged')),
  body TEXT NOT NULL,PRIMARY KEY(project_id,question_id),
  FOREIGN KEY(project_id,mission_id,plan_version) REFERENCES mission_plans(project_id,mission_id,version)
 );
 CREATE TABLE mission_answers(
  project_id TEXT NOT NULL,question_id TEXT NOT NULL,answer_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),
  actor_ref TEXT NOT NULL,body TEXT NOT NULL,
  PRIMARY KEY(project_id,question_id,answer_id),
  UNIQUE(project_id,question_id,revision),
  FOREIGN KEY(project_id,question_id) REFERENCES mission_questions(project_id,question_id)
 );
 CREATE INDEX idx_mission_question_version ON mission_questions(project_id,mission_id,plan_version,state);
 `);
}
