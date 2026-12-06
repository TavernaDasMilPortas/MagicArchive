export function migrateV12(db){
 db.exec(`
 CREATE TABLE creator_preferences(project_id TEXT NOT NULL REFERENCES projects(project_id),preference_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),state TEXT NOT NULL CHECK(state IN ('active','disabled','removed')),PRIMARY KEY(project_id,preference_id));
 CREATE TABLE creator_preference_revisions(project_id TEXT NOT NULL,preference_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),body TEXT NOT NULL,PRIMARY KEY(project_id,preference_id,revision),FOREIGN KEY(project_id,preference_id) REFERENCES creator_preferences(project_id,preference_id));
 `);
}
