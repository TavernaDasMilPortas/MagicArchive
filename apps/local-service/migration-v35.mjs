export function migrateV35(db){
 db.exec(`CREATE TABLE learning_curation_revisions(
 project_id TEXT NOT NULL, proposal_id TEXT NOT NULL, revision INTEGER NOT NULL,
 body_hash TEXT NOT NULL, body TEXT NOT NULL,
 PRIMARY KEY(project_id,proposal_id,revision)
 );`);
}
