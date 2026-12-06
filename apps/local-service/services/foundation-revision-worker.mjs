import {workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {realpathSync} from 'node:fs';
import {reviseFoundationProposal,getFoundationStatus} from '../../../packages/project-kit/foundation/ritual.mjs';
const {dbFile,root,projectId,jobId}=workerData;
const db=new DatabaseSync(dbFile);
db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
const now=()=>new Date().toISOString();
const select=db.prepare("SELECT body,state FROM foundation_revision_jobs WHERE project_id=? AND job_id=?");
const finish=db.prepare("UPDATE foundation_revision_jobs SET state='completed',result=?,error=NULL,updated_at=? WHERE project_id=? AND job_id=? AND state='running'");
const progress=db.prepare("UPDATE foundation_revision_jobs SET body=?,updated_at=? WHERE project_id=? AND job_id=? AND state='running'");
try{
 const row=select.get(projectId,jobId);if(!row||row.state!=='running')throw Error('Revision job is not running');
 const body=JSON.parse(row.body);
 const session=getFoundationStatus(db,projectId).session;
 if(!session||realpathSync(session.projectRoot)!==realpathSync(root))throw Error('Foundation root mismatch');
 let committed=false;
 const complete=(result,persist=null)=>{
   const raw=JSON.stringify(result);if(Buffer.byteLength(raw)>16*1024*1024)throw Error('Revision result exceeds bounded storage');
   db.exec('BEGIN IMMEDIATE');
   try{if(persist)persist();if(finish.run(raw,now(),projectId,jobId).changes!==1)throw Error('Revision job changed before completion');db.exec('COMMIT');committed=true;}catch(e){db.exec('ROLLBACK');throw e;}
 };
 const result=reviseFoundationProposal(db,projectId,root,body.revision,{onProgress:p=>{body.progress=p;if(progress.run(JSON.stringify(body),now(),projectId,jobId).changes!==1)throw Error('Revision job no longer running');},commitRevision:complete});
 if(!committed)complete(result);
}catch(e){
 db.prepare("UPDATE foundation_revision_jobs SET state='failed',error=?,updated_at=? WHERE project_id=? AND job_id=? AND state='running'").run(JSON.stringify({code:e.code??'REVISION_FAILED',message:String(e.message).slice(0,1000)}),now(),projectId,jobId);
}finally{db.close();}
