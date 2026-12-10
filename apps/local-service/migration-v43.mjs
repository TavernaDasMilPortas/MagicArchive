import {DatabaseSync} from 'node:sqlite';
const tables={
 arsenal_promotions:'project_id TEXT NOT NULL,tool_id TEXT NOT NULL,version INTEGER NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,tool_id,version)',
 learning_intent_effects:'project_id TEXT NOT NULL,intent_id TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,intent_id)',
 foundation_incremental_journals:'project_id TEXT NOT NULL,evolution_id TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(project_id,evolution_id)',
 arsenal_reuse_reviews:'project_id TEXT NOT NULL,tool_id TEXT NOT NULL,version INTEGER NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,tool_id,version)',
 arsenal_promotion_attempts:'project_id TEXT NOT NULL,attempt_id TEXT NOT NULL,state TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(project_id,attempt_id)'
};
const create=db=>{for(const [name,fields] of Object.entries(tables))db.exec('CREATE TABLE IF NOT EXISTS '+name+'('+fields+')')};
const signature=(db,name)=>JSON.stringify({columns:db.prepare('SELECT name,type,"notnull",dflt_value,pk FROM pragma_table_info(?) ORDER BY cid').all(name),unique:db.prepare('SELECT name,origin,partial FROM pragma_index_list(?) WHERE "unique"=1').all(name).map(x=>({origin:x.origin,partial:x.partial,columns:db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno').all(x.name).map(y=>y.name)})).map(x=>JSON.stringify(x)).sort()});
export function verifyV43(db){const expected=new DatabaseSync(':memory:');try{create(expected);for(const name of Object.keys(tables)){if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)||signature(db,name)!==signature(expected,name))throw Error('Incompatible V6 learning table: '+name+'; preserve database for review')}}finally{expected.close()}}
export function migrateV43(db){create(db);verifyV43(db)}
