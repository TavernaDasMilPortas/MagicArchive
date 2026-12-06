export function migrateV29(db){
 db.exec(`
 CREATE TABLE forge_mission_uses(project_id TEXT NOT NULL REFERENCES projects(project_id),use_id TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,use_id,revision));
 `);
}
