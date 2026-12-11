import {parentPort,workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {probeCapabilities} from '../../../packages/diagnostics/capabilities.mjs';
try{
 if(workerData.kind==='host'){
  const v=probeCapabilities({root:workerData.root,installRoot:workerData.installRoot});
  parentPort.postMessage({kind:'host',status:'observed',platform:v.platform,node:v.node,executables:v.executables,installation:v.installation,hostCompatibility:v.hostCompatibility,project:v.project,limitations:v.limitations});
 }else if(workerData.kind==='database'){
  const db=new DatabaseSync(workerData.dbFile,{readOnly:true});try{db.exec('PRAGMA busy_timeout=2000; PRAGMA query_only=ON;');const quick=db.prepare('PRAGMA quick_check(1)').all();const foreign=db.prepare('PRAGMA foreign_key_check').iterate();let violations=0,truncated=false;for(const _ of foreign){if(++violations>=1000){truncated=true;break}}parentPort.postMessage({kind:'database',scope:'local_database',status:'observed',integrity:quick.length===1&&quick[0].quick_check==='ok',foreignKeyViolations:violations,truncated,schemaVersion:db.prepare('PRAGMA user_version').get().user_version});}finally{db.close()}
 }else throw Error('Unknown probe');
}catch{parentPort.postMessage({kind:workerData.kind,status:'unavailable',reason:'probe_failed'});}
