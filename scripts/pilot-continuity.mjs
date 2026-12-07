import {DatabaseSync} from 'node:sqlite';
import {existsSync,lstatSync,readdirSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,constants} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {createBackup,sha256File} from './backup.mjs';
import {acquireServiceLock,assertServiceStopped} from './service-lock.mjs';
import {applyMigrations,getSchemaVersion} from '../apps/local-service/migrations.mjs';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
import {rotateDeviceEpoch} from '../packages/adapter-antigravity/shared-epoch.mjs';
import {queueStats} from '../packages/adapter-antigravity/queue.mjs';
import {databaseLearningInventory} from '../packages/project-kit/foundation/learning-providers.mjs';
const roots=['staging','academy-journal','foundation-journal','artifacts','evaluation-suites','telemetry-consent'];
const hash=b=>createHash('sha256').update(b).digest('hex');
const deny=/(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|secret|token|password)[^/]*|mcp[_-]?config[^/]*)(?:\/|$)|\.(?:pem|key|pfx|p12)$/i;
function safeFile(p){const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1)throw Error('CONTINUITY_UNSAFE_FILE');return s;}
function queueEmpty(source){const q=queueStats(resolveSafeProjectPath(source,'queue').fullPath);if(q.pending||q.retrying||q.failed)throw Error('CONTINUITY_QUEUE_NOT_EMPTY: reconcile hook queue before updating');}
function inspectDb(db,projectId){
 const table=n=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);
 const quote=s=>'"'+s.replaceAll('"','""')+'"';
 for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()){
  const cols=db.prepare('PRAGMA table_info('+quote(name)+')').all().map(c=>c.name);
  for(const col of ['project_id','origin_project_id',...(name==='events'?['project']:[])])if(cols.includes(col)&&db.prepare('SELECT 1 FROM '+quote(name)+' WHERE '+quote(col)+' IS NOT NULL AND '+quote(col)+'<>? LIMIT 1').get(projectId))throw Error('CONTINUITY_OTHER_PROJECT: '+name);
 }
 if(table('missions')&&db.prepare("SELECT 1 FROM missions WHERE state IN ('executing','review','blocked','awaiting_creator') LIMIT 1").get())throw Error('CONTINUITY_ACTIVE_MISSION');
 // Managed worktree paths are anchored to the old data root and Git metadata.
 // Never copy a live worktree to a different root and claim it is owned there.
 if(table('managed_worktree_revisions')&&db.prepare("SELECT 1 FROM managed_worktree_revisions a WHERE a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND COALESCE(json_extract(a.body,'$.state'),'unknown')<>'removed' LIMIT 1").get())throw Error('CONTINUITY_MANAGED_WORKTREE: finish and remove the owned worktree through its original Core first');
 if(table('forge_sandbox_trials')&&db.prepare("SELECT 1 FROM forge_sandbox_trials WHERE json_extract(body,'$.status') IN ('running','recovery_required') LIMIT 1").get())throw Error('CONTINUITY_ACTIVE_FORGE_TRIAL');
 if(table('forge_mission_uses')&&db.prepare("SELECT 1 FROM forge_mission_uses a WHERE a.revision=(SELECT MAX(b.revision) FROM forge_mission_uses b WHERE b.project_id=a.project_id AND b.use_id=a.use_id) AND json_extract(a.body,'$.state') IN ('running','recovery_required') LIMIT 1").get())throw Error('CONTINUITY_ACTIVE_FORGE_USE');
 if(table('operations')&&db.prepare("SELECT 1 FROM operations WHERE state IN ('pending','running','unknown_effect','recovery_required') LIMIT 1").get())throw Error('CONTINUITY_UNSETTLED_OPERATION');
 if(table('foundation_revision_jobs')&&db.prepare("SELECT 1 FROM foundation_revision_jobs WHERE state IN ('queued','running') LIMIT 1").get())throw Error('CONTINUITY_ACTIVE_FOUNDATION_JOB');
 if(table('foundation_sessions')&&db.prepare("SELECT 1 FROM foundation_sessions WHERE stage IN ('approval','materialization','rollback_incomplete') LIMIT 1").get())throw Error('CONTINUITY_UNSETTLED_APPROVAL');
 if(table('shared_devices')&&db.prepare('SELECT 1 FROM shared_devices WHERE revoked_at IS NULL LIMIT 1').get())throw Error('CONTINUITY_SHARED_DEVICES');
}
function markLegacyFoundation(db,projectId){
 const row=db.prepare('SELECT body FROM foundation_sessions WHERE project_id=?').get(projectId);if(!row)return false;
 const session=JSON.parse(row.body);if(!session.proposal||session.proposal.qualityProfile==='v5_operational_entities_v1')return false;
 session.requiresV5Recomposition=true;
 if(session.qualityReport?.foundationSummary)session.qualityReport.foundationSummary={...session.qualityReport.foundationSummary,eligibleForApproval:false,readyToMaterialize:false,state:'legacy_proposal_requires_v5_recomposition'};
 db.prepare('UPDATE foundation_sessions SET body=? WHERE project_id=? AND body=?').run(JSON.stringify(session),projectId,row.body);
 return true;
}
function healthy(db){if(!db.prepare('PRAGMA quick_check').all().every(x=>x.quick_check==='ok')||db.prepare('PRAGMA foreign_key_check').all().length)throw Error('CONTINUITY_DATABASE_INTEGRITY');}
// Explicit offline transfer. Source locks remain held through workspace CAS.
// Old storage remains intact; new credentials are not copied.
export function withPilotContinuity(previous,destination,projectId,activate){
 if(previous.projectId!==projectId)throw Error('CONTINUITY_PROJECT_MISMATCH');
 const source=previous.data;
 assertServiceStopped(source,'pilot continuity');
 const lock=acquireServiceLock(source,{port:null});let demo;
 try{
  demo=acquireServiceLock(source,{demo:true,port:null});
  for(const name of ['restore-recovery.json','updates/update.lock','shared-peers','shared-authority.json'])if(existsSync(resolveSafeProjectPath(source,name).fullPath))throw Error('CONTINUITY_RECONCILE_FIRST: '+name);
  queueEmpty(source);
  const dbPath=resolveSafeProjectPath(source,'events.sqlite',{allowMissingLeaf:false}).fullPath;
  safeFile(dbPath);
  for(const name of ['knowledge.sqlite','demo.sqlite','demo-knowledge.sqlite']){const p=resolveSafeProjectPath(source,name).fullPath;if(existsSync(p))safeFile(p);}
  const original=new DatabaseSync(dbPath,{readOnly:true});
  let sourceLearning;
  try{healthy(original);inspectDb(original,projectId);sourceLearning=databaseLearningInventory(original,projectId);}finally{original.close();}
  const backup=createBackup({dataDir:source,targetDir:join(destination,'continuity-backup')});
  const databases=[];let requiresV5Recomposition=false;
  for(const e of backup.manifest.files.filter(f=>f.name.endsWith('.sqlite'))){
   const src=join(backup.target,e.name),dest=join(destination,e.name);
   if(sha256File(src)!==e.sha256)throw Error('CONTINUITY_BACKUP_HASH');
   if(e.name.startsWith('demo'))continue;
   copyFileSync(src,dest,constants.COPYFILE_EXCL);
   const db=new DatabaseSync(dest);
   try{
    const before=getSchemaVersion(db);
    if(e.name==='events.sqlite'){
     applyMigrations(db);inspectDb(db,projectId);requiresV5Recomposition=markLegacyFoundation(db,projectId);
     const next=databaseLearningInventory(db,projectId),byId=new Map(next.providers.map(p=>[p.id,p]));
     for(const old of sourceLearning.providers.filter(p=>p.state==='preserve_in_place')){const n=byId.get(old.id);if(!n||n.rows!==old.rows||n.sha256!==old.sha256)throw Error('CONTINUITY_LEARNING_CHANGED: '+old.id);}
    }
    healthy(db);databases.push({name:e.name,before,after:getSchemaVersion(db),backupHash:e.sha256});
   }finally{db.close();}
  }
  const entries=[];let total=0;
  function walk(rel,copy,out){
   const path=resolveSafeProjectPath(source,rel).fullPath;if(!existsSync(path))return;
   const st=lstatSync(path);if(st.isSymbolicLink()||deny.test(rel))throw Error('CONTINUITY_UNSAFE_ARTIFACT: '+rel);
   if(st.isDirectory()){for(const n of readdirSync(path).sort())walk(rel+'/'+n,copy,out);return;}
   safeFile(path);if(st.size>32*1024*1024||out.length>=20000)throw Error('CONTINUITY_ARTIFACT_LIMIT');
   const bytes=readFileSync(path);if(copy&&(total+=bytes.length)>256*1024*1024)throw Error('CONTINUITY_BYTE_LIMIT');
   const sha=hash(bytes);out.push({path:rel,sha256:sha,bytes:bytes.length});
   if(copy){const dest=resolveSafeProjectPath(destination,rel).fullPath;mkdirSync(dirname(dest),{recursive:true,mode:0o700});writeFileSync(dest,bytes,{flag:'wx',mode:0o600});}
  }
  for(const root of roots)walk(root,true,entries);
  const check=[];for(const root of roots)walk(root,false,check);
  if(JSON.stringify(entries)!==JSON.stringify(check))throw Error('CONTINUITY_SOURCE_CHANGED');
  for(const e of entries)if(sha256File(resolveSafeProjectPath(destination,e.path,{allowMissingLeaf:false}).fullPath)!==e.sha256)throw Error('CONTINUITY_ARTIFACT_HASH');
  queueEmpty(source);
  const verifySource=new DatabaseSync(dbPath,{readOnly:true});try{inspectDb(verifySource,projectId);const latest=databaseLearningInventory(verifySource,projectId);if(JSON.stringify(latest)!==JSON.stringify(sourceLearning))throw Error('CONTINUITY_SOURCE_LEARNING_CHANGED');}finally{verifySource.close();}
  rotateDeviceEpoch(destination);
  const excluded=readdirSync(source).filter(n=>!roots.includes(n)&&!['events.sqlite','knowledge.sqlite'].includes(n)).sort();
  const report={schemaVersion:1,projectId,sourceCommit:previous.package.sourceCommit,databases,entries,excluded,scope:'known-local-acervo-only',complete:false,credentialsTransferred:false,sourceRetained:true,requiresV5Recomposition,learningProvidersVerified:sourceLearning.providers.filter(p=>p.state==='preserve_in_place').map(({id,rows,sha256})=>({id,rows,sha256})),limitations:['Close host before transfer; external writers are not OS-fenced.','Unknown roots and historical path references remain in source; review before use.','New plugin and device authorization required.','Old Foundation proposal requires explicit fresh review under current rubric.']};
  writeFileSync(join(destination,'continuity-report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  return activate(report);
 }finally{demo?.release();lock.release();}
}
