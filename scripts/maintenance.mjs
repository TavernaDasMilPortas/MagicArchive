import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const BLOCKING=new Set(['stopping','backing_up','installing','restarting','recovery_required']);
export function maintenanceState(data){
 const lockPath=join(data,'updates','update.lock');
 if(!existsSync(lockPath))return {frozen:false,jobId:null,phase:'normal'};
 try{
  const lock=JSON.parse(readFileSync(lockPath,'utf8'));
  const job=JSON.parse(readFileSync(join(data,'updates','status.json'),'utf8'));
  if(typeof lock.id!=='string'||job.id!==lock.id)return {frozen:true,jobId:null,phase:'recovery_required'};
  if(['completed','rolled_back','cancelled','failed'].includes(job.phase)){
   // A completed activation is usable only after durable terminal status. A
   // rollback has no new-version activation. Unknown/inconsistent status is denied.
   if(job.phase==='completed'&&job.activationEpoch!==job.id)return {frozen:true,jobId:job.id,phase:'recovery_required'};
   return {frozen:false,jobId:job.id,phase:job.phase};
  }
  if(BLOCKING.has(job.phase))return {frozen:true,jobId:job.id,phase:job.phase};
  if(['downloading','verifying','ready'].includes(job.phase))return {frozen:false,jobId:job.id,phase:job.phase};
 }catch{}
 return {frozen:true,jobId:null,phase:'recovery_required'};
}
export function maintenanceHealth(db){
 const integrity=db.prepare('PRAGMA quick_check').all().every(x=>x.quick_check==='ok');
 const foreignKeys=db.prepare('PRAGMA foreign_key_check').all().length;
 const schemaVersion=Number(db.prepare('PRAGMA user_version').get().user_version);
 const rows=db.prepare('SELECT COUNT(*) AS n,COALESCE(MAX(cursor),0) AS cursor FROM events').get();
 return {integrity,foreignKeys,schemaVersion,eventCount:Number(rows.n),cursor:Number(rows.cursor)};
}
