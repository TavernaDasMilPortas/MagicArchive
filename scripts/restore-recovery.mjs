import {existsSync,lstatSync,realpathSync,readFileSync,copyFileSync,renameSync,rmSync} from 'node:fs';
import {join,resolve,dirname,basename} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {assertServiceStopped,acquireServiceLock} from './service-lock.mjs';
const DATABASES=new Set(['events.sqlite','knowledge.sqlite','demo.sqlite','demo-knowledge.sqlite']);
const hash=b=>createHash('sha256').update(b).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function fileHash(path){
 let st;try{st=lstatSync(path)}catch(e){if(e.code==='ENOENT')return null;throw e}
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1)throw Error('Unsafe recovery file');
 return hash(readFileSync(path));
}
function recoveryDir(data,path,prefix){
 if(typeof path!=='string'||dirname(resolve(path))!==dirname(data)||!basename(path).startsWith(prefix))throw Error('Invalid recovery directory');
 const st=lstatSync(path);if(!st.isDirectory()||st.isSymbolicLink()||realpathSync(path)!==resolve(path))throw Error('Unsafe recovery directory');
 return resolve(path);
}
function inspect(dataDir){
 const data=realpathSync(dataDir),marker=join(data,'restore-recovery.json');
 const markerHash=fileHash(marker);if(!markerHash)return {present:false,canRecover:false};
 const raw=readFileSync(marker);if(hash(raw)!==markerHash)throw Error('Recovery marker changed');
 const m=JSON.parse(raw);
 if(m.schemaVersion!==2||!Array.isArray(m.files)||!Array.isArray(m.incoming)||!m.incoming.length||m.incoming.length>4)throw Error('Unknown restore journal; manual review required');
 const preSwap=recoveryDir(data,m.preSwap,'.ma-restore-preswap-');
 recoveryDir(data,m.staging,'.ma-restore-stage-');
 const incoming=new Map(),originals=new Map();
 for(const e of m.incoming){
  if(!DATABASES.has(e.name)||!hex(e.sha256)||incoming.has(e.name))throw Error('Invalid incoming manifest');
  incoming.set(e.name,e.sha256);
 }
 const names=[...incoming.keys()].flatMap(n=>[n,n+'-wal',n+'-shm']);
 for(const e of m.files){
  if(!names.includes(e.name)||!hex(e.sha256)||originals.has(e.name))throw Error('Invalid original manifest');
  if(fileHash(join(preSwap,e.name))!==e.sha256)throw Error('Original recovery bytes changed');
  originals.set(e.name,e.sha256);
 }
 const actions=names.map(name=>{
  const original=originals.get(name)??null,installed=incoming.get(name)??null,current=fileHash(join(data,name));
  // A missing target can be a crash between removing old bytes and rename.
  // A foreign hash is never overwritten; human edits require reconciliation.
  const action=current===original?'preserve':current===installed||current===null?(original?'restore':'remove'):'conflict';
  return {name,original,installed,current,action};
 });
 return {present:true,canRecover:actions.every(x=>x.action!=='conflict'),markerHash,actions,preSwap,marker,data};
}
export function inspectRestoreRecovery(dataDir){
 const {data,marker,preSwap,...report}=inspect(dataDir);return report;
}
// Internal helper for restore's catch path, while its exclusive locks are held.
// This function does not automatically acquire/release locks.
export function reconcileRestoreUnderLock(dataDir,expectedHash){
 const plan=inspect(dataDir);
 if(!plan.present||!plan.canRecover||plan.markerHash!==expectedHash)throw Error('Restore recovery requires review: current bytes diverged or marker changed');
 for(const action of plan.actions){
  const dest=join(plan.data,action.name);
  if(fileHash(dest)!==action.current)throw Error('Recovery target changed');
  if(action.action==='preserve')continue;
  if(action.action==='remove'){rmSync(dest);continue}
  const src=join(plan.preSwap,action.name);
  const temp=dest+'.recovery-'+randomUUID();
  copyFileSync(src,temp);
  if(fileHash(temp)!==action.original||fileHash(dest)!==action.current)throw Error('Recovery source or target changed');
  renameSync(temp,dest);
 }
 for(const action of plan.actions)if(fileHash(join(plan.data,action.name))!==action.original)throw Error('Restore recovery verification failed');
 if(fileHash(plan.marker)!==expectedHash)throw Error('Recovery marker changed');
 rmSync(plan.marker);
 return {recovered:true,files:plan.actions.length,originalSnapshotsPreserved:true};
}
export function recoverRestore(dataDir,{expectedHash,confirm=false}={}){
 if(confirm!==true||!hex(expectedHash))throw Error('Explicit restore recovery confirmation and marker hash required');
 assertServiceStopped(dataDir,'restore recovery');
 const lock=acquireServiceLock(dataDir,{port:null});let demo;
 try{demo=acquireServiceLock(dataDir,{demo:true,port:null});return reconcileRestoreUnderLock(dataDir,expectedHash)}
 finally{demo?.release();lock.release()}
}
