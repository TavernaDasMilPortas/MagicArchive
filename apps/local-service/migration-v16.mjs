export function migrateV16(db){
 db.exec(`
 CREATE TABLE evaluation_reproductions(
  project_id TEXT NOT NULL REFERENCES projects(project_id),
  reproduction_id TEXT NOT NULL,
  baseline_trial_id TEXT NOT NULL,
  candidate_trial_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(project_id,reproduction_id),
  FOREIGN KEY(project_id,baseline_trial_id) REFERENCES evaluation_trials(project_id,trial_id),
  FOREIGN KEY(project_id,candidate_trial_id) REFERENCES evaluation_trials(project_id,trial_id)
 );
 `);
}
