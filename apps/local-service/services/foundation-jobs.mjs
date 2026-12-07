// Durable revision queue. A worker thread computes outside the HTTP request;
// revision publication and the completed receipt commit in the same SQLite transaction.
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';
import {id,hash} from '../../../packages/domain/index.mjs';
import {assertRevisionSchema} from '../../../packages/project-kit/foundation/revision-schema.mjs';
import {getFoundationStatus} from '../../../packages/project-kit/foundation/ritual.mjs';
const fail=(code,message)=>{const e=Error(message);e.code=code;throw e;};
const now=()=>new Date().toISOString();
const active="('queued','running')";
export function openFoundationJobs(db,{dbFile,rootFor,isPaused=()=>false,workerTimeoutMs=600000}={}){
 const read=db.prepare('SELECT * FROM foundation_revision_jobs WHERE project_id=? AND job_id=?');
 const key=db.prepare('SELECT * FROM foundation_revision_jobs WHERE project_id=? AND request_key=?');
 const insert=db.prepare("INSERT INTO foundation_revision_jobs(project_id,job_id,request_key,input_hash,state,body,created_at,updated_at) VALUES(?,?,?,?,'queued',?,?,?)");
 const any=db.prepare("SELECT 1 FROM foundation_revision_jobs WHERE state IN "+active+" LIMIT 1");
 const one=db.prepare("SELECT 1 FROM foundation_revision_jobs WHERE project_id=? AND state IN "+active+" LIMIT 1");
 const next=db.prepare("SELECT * FROM foundation_revision_jobs WHERE state='queued' ORDER BY created_at,job_id LIMIT 1");
 const latest=db.prepare('SELECT * FROM foundation_revision_jobs WHERE project_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1');
 const running=db.prepare("UPDATE foundation_revision_jobs SET state='running',updated_at=? WHERE project_id=? AND job_id=? AND state='queued'");
 const settle=db.prepare("UPDATE foundation_revision_jobs SET state=?,error=?,updated_at=? WHERE project_id=? AND job_id=? AND state='running'");
 const count=db.prepare('SELECT COUNT(*) AS n FROM foundation_revision_jobs WHERE project_id=?');
 let busy=false;
 function view(r,includeResult=false){
   if(!r)return null;const b=JSON.parse(r.body);
   const result=r.result?JSON.parse(r.result):null;
   return {projectId:r.project_id,jobId:r.job_id,state:r.state,dryRun:b.revision.dryRun===true,baseProposalHash:b.revision.baseProposalHash,progress:b.progress??null,createdAt:r.created_at,updatedAt:r.updated_at,error:r.error?JSON.parse(r.error):null,receipt:result?.revisionReceipt??null,...(includeResult&&result?{result}:{})};
 }
 function submit(projectId,input){
   id(projectId,'projectId');
   if(isPaused())fail('FOUNDATION_JOB_PAUSED','Foundation is paused');
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['requestKey','revision'].includes(k)))throw Error('Invalid revision job request');
   id(input.requestKey,'requestKey');assertRevisionSchema(input.revision);
   if(input.revision.regenerationPlanId)throw Error('Regeneration plan revisions use their separate continuity workflow');
   if(Buffer.byteLength(JSON.stringify(input.revision))>240000)throw Error('Revision job input limit exceeded');
   const digest=hash(JSON.stringify(input.revision)),prior=key.get(projectId,input.requestKey);
   if(prior){if(prior.input_hash!==digest)fail('FOUNDATION_JOB_KEY_CONFLICT','Request key already used for different input');return view(prior);}
   const current=getFoundationStatus(db,projectId).session;
   if(!rootFor(projectId)||!current||!['composition','approval','rolled_back'].includes(current.stage)||current.proposal.proposalHash!==input.revision.baseProposalHash)fail('PROPOSAL_HASH_MISMATCH','Reload the current proposal before queueing');
   if(one.get(projectId))fail('FOUNDATION_JOB_ACTIVE','A revision is already queued/running for this project');
   if(count.get(projectId).n>=256)fail('FOUNDATION_JOB_HISTORY_LIMIT','Revision history limit reached; export/review history before maintenance');
   const jobId='fjob-'+randomUUID(),at=now();
   insert.run(projectId,jobId,input.requestKey,digest,JSON.stringify({revision:input.revision,progress:{phase:'queued'}}),at,at);
   return view(read.get(projectId,jobId));
 }
 function get(projectId,jobId,includeResult=false){id(projectId,'projectId');id(jobId,'jobId');const row=read.get(projectId,jobId);if(!row)fail('FOUNDATION_JOB_NOT_FOUND','Revision job not found in project');return view(row,includeResult===true);}
 function cancel(projectId,jobId){
   const job=get(projectId,jobId);
   if(job.state==='cancelled')return job;
   if(db.prepare("UPDATE foundation_revision_jobs SET state='cancelled',updated_at=? WHERE project_id=? AND job_id=? AND state='queued'").run(now(),projectId,jobId).changes!==1)fail('FOUNDATION_JOB_NOT_CANCELLABLE','Only queued revisions can be cancelled; wait for running receipt');
   return get(projectId,jobId);
 }
 function recoverInterrupted(){
   // The worker commits its result in the same transaction as a published revision.
   // A running row left by a dead Core therefore cannot hide a committed effect.
   return db.prepare("UPDATE foundation_revision_jobs SET state='interrupted',error=?,updated_at=? WHERE state='running'").run(JSON.stringify({code:'CORE_RESTARTED',message:'Interrupted before atomic completion; reload proposal and explicitly resubmit with a new key'}),now()).changes;
 }
 async function workOnce(){
   if(busy||isPaused())return null;const row=next.get();if(!row)return null;
   busy=true;
   try{
    if(!running.run(now(),row.project_id,row.job_id).changes)return null;
    const root=rootFor(row.project_id);if(!root){settle.run('failed',JSON.stringify({code:'PROJECT_UNREGISTERED',message:'Project no longer registered'}),now(),row.project_id,row.job_id);return get(row.project_id,row.job_id);}
    let worker;
    try{worker=new Worker(new URL('./foundation-revision-worker.mjs',import.meta.url),{workerData:{dbFile,root,projectId:row.project_id,jobId:row.job_id}});}catch(e){settle.run('failed',JSON.stringify({code:'WORKER_START_FAILED',message:String(e.message).slice(0,250)}),now(),row.project_id,row.job_id);return get(row.project_id,row.job_id);}
    await new Promise(resolve=>{
     let error=null;let timedOut=false;
     const timer=setTimeout(()=>{timedOut=true;worker.terminate().catch(()=>{});},workerTimeoutMs);
     worker.on('error',e=>{error=e;});
     worker.once('exit',code=>{clearTimeout(timer);
       try{settle.run('interrupted',JSON.stringify({code:timedOut?'WORKER_DEADLINE':'WORKER_EXIT',message:timedOut?'Revision exceeded worker deadline before completion':String(error?.message??('Worker exit '+code+' without completion')).slice(0,250)}),now(),row.project_id,row.job_id);}finally{resolve();}
     });
    });
    return get(row.project_id,row.job_id);
   }finally{busy=false;}
 }
 return {submit,get,cancel,workOnce,recoverInterrupted,isWorkerBusy:()=>busy,latest:projectId=>view(latest.get(projectId)),hasActive:projectId=>Boolean(projectId===undefined?any.get():one.get(projectId))};
}
