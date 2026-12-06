export function migrateV18(db){
 db.exec(`CREATE TABLE contract_candidate_versions(
 project_id TEXT NOT NULL REFERENCES projects(project_id), contract_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=1), body TEXT NOT NULL, body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,contract_id,version)
 );
 CREATE TABLE contract_fixture_evaluations(
 project_id TEXT NOT NULL, contract_id TEXT NOT NULL, version INTEGER NOT NULL,
 evaluation_id TEXT NOT NULL, body TEXT NOT NULL,
 PRIMARY KEY(project_id,contract_id,version,evaluation_id),
 FOREIGN KEY(project_id,contract_id,version) REFERENCES contract_candidate_versions(project_id,contract_id,version)
 );`);
}
