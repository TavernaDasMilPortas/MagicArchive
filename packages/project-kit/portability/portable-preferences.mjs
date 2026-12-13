import {verifyArchiveIntegrity} from './archive-integrity.mjs';
import {verifyV44} from '../../../apps/local-service/migration-v44.mjs';
import {validateOperationalSettings} from '../../../apps/local-service/services/operational-settings.mjs';
import {digest} from '../../domain/commands.mjs';

const hex=/^[a-f0-9]{64}$/;
export function inspectPortablePreferences(db){
 verifyArchiveIntegrity(db);
 const schema=Number(db.prepare('PRAGMA user_version').get().user_version);
 if(schema<44)return {schema,available:false,projects:0,revisions:0,digest:null};
 verifyV44(db);
 const latest=new Map(),records=[];
 for(const row of db.prepare('SELECT project_id,revision,body,body_hash FROM project_operational_settings ORDER BY project_id,revision').iterate()){
  const b=JSON.parse(row.body),prev=latest.get(row.project_id);
  if(!b||b.projectId!==row.project_id||!Number.isSafeInteger(row.revision)||row.revision!==(prev?.revision??0)+1||b.revision!==row.revision||!hex.test(row.body_hash)||digest(b)!==row.body_hash||!hex.test(b.priorHash)||prev&&b.priorHash!==prev.hash)throw Error('Portable preference history is damaged');
  validateOperationalSettings(b.settings);
  latest.set(row.project_id,{revision:row.revision,hash:row.body_hash});
  records.push([row.project_id,row.revision,row.body_hash]);
 }
 return {schema,available:true,projects:latest.size,revisions:records.length,digest:digest(records)};
}
