import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations,LATEST_SCHEMA_VERSION,listAppliedMigrations} from '../apps/local-service/migrations.mjs';
import {V6_SCHEMA_TABLES,ensureV6SchemaGroup} from '../apps/local-service/migration-v41.mjs';

function legacyDb(version){
 const db=new DatabaseSync(':memory:');
 applyMigrations(db);
 for(const name of V6_SCHEMA_TABLES)db.exec('DROP TABLE '+name);
 db.exec('DROP TABLE human_intents');
 db.prepare('DELETE FROM schema_migrations WHERE version>?').run(version);
 if(version===39)db.exec('DROP TABLE learning_experience_proposals; DROP TABLE foundation_incremental_proposals;');
 db.exec('PRAGMA user_version='+version);
 return db;
}

test('CLOSE-02: migrate 39 and 40 with old ad hoc V6 records intact; rerun is idempotent',()=>{
 for(const version of [39,40]){
  const db=legacyDb(version);
  try{
   ensureV6SchemaGroup(db,'council');
   db.prepare('INSERT INTO council_requests VALUES(?,?,?,?,?,?,?,?,?)').run('fixture','req-1','technical','open',1,'{"old":true}','historical-hash','at','at');
   assert.equal(applyMigrations(db),LATEST_SCHEMA_VERSION);
   for(const name of V6_SCHEMA_TABLES)assert(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name),name);
   assert.equal(db.prepare('SELECT body FROM council_requests WHERE request_id=?').get('req-1').body,'{"old":true}');
   assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
   assert.equal(applyMigrations(db),LATEST_SCHEMA_VERSION);
   assert.equal(listAppliedMigrations(db).filter(x=>x.version===41).length,1);
  }finally{db.close()}
 }
});

test('CLOSE-02: incompatible preexisting V6 table rolls back migration without data loss',()=>{
 const db=legacyDb(40);
 try{
  db.exec("CREATE TABLE council_requests(custom TEXT); INSERT INTO council_requests VALUES('keep');");
  assert.throws(()=>applyMigrations(db),/Incompatible existing V6 table: council_requests/);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,40);
  assert.equal(db.prepare('SELECT custom FROM council_requests').get().custom,'keep');
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='temporary_mages'").get(),undefined);
 }finally{db.close()}
});

test('CLOSE-02: a current schema with missing or altered authority tables fails closed before service boot',()=>{
 for(const broken of ['missing','altered']){
  const db=new DatabaseSync(':memory:');
  try{
   applyMigrations(db);
   db.prepare('INSERT INTO council_requests VALUES(?,?,?,?,?,?,?,?,?)').run('fixture','req-1','technical','open',1,'{"old":true}','historical-hash','at','at');
   if(broken==='missing')db.exec('DROP TABLE policy_approvals');
   else db.exec('ALTER TABLE policy_approvals ADD COLUMN unexpected TEXT');
   assert.throws(()=>applyMigrations(db),/Incompatible existing V6 table: policy_approvals/);
   assert.equal(db.prepare('PRAGMA user_version').get().user_version,LATEST_SCHEMA_VERSION);
   assert.equal(db.prepare('SELECT body FROM council_requests WHERE request_id=?').get('req-1').body,'{"old":true}');
   if(broken==='missing')assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='policy_approvals'").get(),undefined);
   else assert(db.prepare("SELECT name FROM pragma_table_info('policy_approvals') WHERE name='unexpected'").get());
  }finally{db.close()}
 }
});
