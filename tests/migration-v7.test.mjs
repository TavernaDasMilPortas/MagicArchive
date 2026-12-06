import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {applyMigrations,LATEST_SCHEMA_VERSION} from '../apps/local-service/migrations.mjs';
import {openStore} from '../apps/local-service/store.mjs';
import {ensureProjectScope} from '../apps/local-service/services/scopes.mjs';

test('T-A07-P: v6 archives, pending plans, unknown table, raw event bytes and cursor high-water survive migration',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-migration-v7-'));try{
 const path=join(dir,'db.sqlite');const legacy=new DatabaseSync(path);
 legacy.exec("CREATE TABLE events(cursor INTEGER PRIMARY KEY AUTOINCREMENT,project TEXT NOT NULL,event_id TEXT UNIQUE NOT NULL,body TEXT NOT NULL); CREATE INDEX idx_project ON events(project,cursor); CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at TEXT NOT NULL); CREATE TABLE foundation_learning_archives(project_id TEXT NOT NULL,archive_id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(project_id,archive_id)); CREATE TABLE foundation_regeneration_plans(project_id TEXT PRIMARY KEY,body TEXT NOT NULL); CREATE TABLE private_unknown(x TEXT); PRAGMA user_version=6;");
 const raw='{ "schemaVersion":1, "eventId":"legacy", "eventType":"run.started","projectId":"p","sessionId":"s","runId":"r","source":"agent","payload":{} }';
 legacy.prepare('INSERT INTO events(cursor,project,event_id,body) VALUES(?,?,?,?)').run(9,'p','legacy',raw);
 legacy.prepare('INSERT INTO events(cursor,project,event_id,body) VALUES(?,?,?,?)').run(50,'p','deleted','{}');
 legacy.exec("DELETE FROM events WHERE event_id='deleted'; INSERT INTO foundation_learning_archives VALUES('q','archive','custom bytes'); INSERT INTO foundation_regeneration_plans VALUES('q','pending plan'); INSERT INTO private_unknown VALUES('preserve me')");
 legacy.close();
 const st=openStore(path);try{
 assert.equal(st.schemaVersion(),LATEST_SCHEMA_VERSION);assert.equal(st.db.prepare("SELECT body FROM events WHERE event_id='legacy'").get().body,raw);
 assert.equal(st.db.prepare("SELECT body FROM foundation_learning_archives WHERE archive_id='archive'").get().body,'custom bytes');
 assert.equal(st.db.prepare("SELECT body FROM foundation_regeneration_plans WHERE project_id='q'").get().body,'pending plan');
 assert.equal(st.db.prepare('SELECT x FROM private_unknown').get().x,'preserve me');
 assert.equal(st.db.prepare("SELECT state FROM projects WHERE project_id='q'").get().state,'unbound');
 assert.equal(st.append({eventType:'run.started',projectId:'p',eventId:'new',runId:'n',source:'agent'}).cursor,51);
 assert.equal(applyMigrations(st.db),LATEST_SCHEMA_VERSION);
 assert.equal(st.db.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{st.close()}
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('T-A07-N: unrecognized schema aborts without removing custom artifacts',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE events(cursor INTEGER PRIMARY KEY AUTOINCREMENT,project TEXT NOT NULL,event_id TEXT NOT NULL UNIQUE,body TEXT NOT NULL,custom TEXT); PRAGMA user_version=6; INSERT INTO events(project,event_id,body,custom) VALUES('p','e','{}','keep');");
 assert.throws(()=>applyMigrations(db),/Unrecognized events schema/);
 assert.equal(db.prepare('PRAGMA user_version').get().user_version,6);
 assert.equal(db.prepare('SELECT custom FROM events').get().custom,'keep');
 assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='scopes'").get(),undefined);
 }finally{db.close()}
});
test('T-F01: persisted authority marker without matching scope/digest receipt never validates after replay',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-v7-receipt-'));try{
 const st=openStore(join(dir,'db'));try{
 const e={eventId:'trusted',projectId:'p',eventType:'checker.completed',source:'checker',agentDefinitionId:'mage',payload:{status:'passed',executionId:'exec1'},evidenceRefs:['test']};
 st.appendTrustedReceipt(e);
 assert.equal(st.replay('p').entityEvidence[0].independentlyValidated.count,1);
 const scope=ensureProjectScope(st.db,'other');
 const forged={...e,eventId:'forged',projectId:'other',authority:'core_receipt_v1'};
 st.db.prepare('INSERT INTO events(project,scope_id,event_id,body) VALUES(?,?,?,?)').run('other',scope,'forged',JSON.stringify(forged));
 assert.equal(st.replay('other').entityEvidence[0].independentlyValidated.count,0);
 st.db.exec("UPDATE events SET body=json_set(body,'$.payload.executionId','changed') WHERE event_id='trusted'");
 assert.equal(st.replay('p').entityEvidence[0].independentlyValidated.count,0);
 }finally{st.close()}
 }finally{rmSync(dir,{recursive:true,force:true})}
});
