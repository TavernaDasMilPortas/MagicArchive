import {DatabaseSync} from 'node:sqlite';
const ddl=`CREATE TABLE IF NOT EXISTS human_intents (
 project_id TEXT NOT NULL,
 intent_id TEXT NOT NULL,
 request_key TEXT NOT NULL,
 state TEXT NOT NULL,
 revision INTEGER NOT NULL,
 body TEXT NOT NULL,
 body_hash TEXT NOT NULL,
 PRIMARY KEY(project_id,intent_id),
 UNIQUE(project_id,request_key)
)`;
function signature(db){
 const t=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='human_intents'").get();
 if(!t)return null;
 return t.sql.replace(/\s+/g,' ').trim();
}
export function verifyV42(db){
 const expected=new DatabaseSync(':memory:');
 try{
  expected.exec(ddl);
  if(signature(db)!==signature(expected))throw Error('Incompatible existing V6 table: human_intents; preserve database for review');
 }finally{expected.close()}
}
export function migrateV42(db){db.exec(ddl);verifyV42(db)}
