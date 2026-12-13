import {existsSync,lstatSync,realpathSync,readFileSync,writeFileSync,readdirSync,cpSync,rmSync,mkdirSync,linkSync} from 'node:fs';
import {join,resolve,dirname,basename} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {sha256File} from './backup.mjs';
import {assertServiceStopped,acquireServiceLock,inspectOrphanLock,archiveOrphanLock} from './service-lock.mjs';
export const IMPORT_RECOVERY_MARKER='library-import-recovery.json';
export const LIBRARY_IMPORT_PATHS=Object.freeze([...['events.sqlite','knowledge.sqlite','demo.sqlite','demo-knowledge.sqlite'].flatMap(n=>[n,n+'-wal',n+'-shm']),'token','demo-token','projects','last-library-import.json','staging','academy-journal','foundation-journal','artifacts','evaluation-suites','telemetry-consent','queue']);
const hash=x=>createHash('sha256').update(x).digest('hex');
function stat(path){try{return lstatSync(path)}catch(e){if(e.code==='ENOENT')return null;throw e}}
function safeTree(path){
 const s=stat(path);if(!s)return null;
 if(s.isSymbolicLink()||(s.isFile()&&s.nlink!==1))throw Error('Unsafe link in recovery tree');
 if(s.isFile())return {kind:'file',size:s.size,sha256:sha256File(path)};
 if(!s.isDirectory())throw Error('Unsupported file type in recovery tree');
 return {kind:'directory',children:readdirSync(path).sort().map(n=>[n,safeTree(join(path,n))])};
}
// An archived service lock is diagnostic metadata, never a library to merge.
// Permit safe archives from a prior successful recovery when retrying into an otherwise empty root.
export function assertFreshLibraryDestination(path,{ownLocks=false}={}){
 const s=stat(path);if(!s)return;
 if(!s.isDirectory()||s.isSymbolicLink())throw Error('Transfer destination must be a real new or empty data directory');
 for(const name of readdirSync(path)){
  if(ownLocks&&['service.lock','demo-service.lock'].includes(name))continue;
  if(/^(?:demo-)?service\.lock\.orphan-[a-f0-9-]{36}$/.test(name)){
   const file=join(path,name),entry=stat(file);
   if(entry?.isFile()&&!entry.isSymbolicLink()&&entry.nlink===1&&entry.size<=65536)continue;
  }
  throw Error('Transfer destination must be a new or empty data directory; existing libraries are preserved');
 }
}
function exactDir(path){const abs=resolve(path),s=stat(abs);if(!s?.isDirectory()||s.isSymbolicLink()||realpathSync(abs)!==abs)throw Error('Unsafe recovery directory');return abs}
function inventory(root){return LIBRARY_IMPORT_PATHS.map(name=>({name,tree:safeTree(join(root,name))}))}
function fingerprint(entries){return hash(JSON.stringify(entries))}
export function writeLibraryImportJournal(dataDir,snapshotDir){
 const data=exactDir(dataDir),snapshot=exactDir(snapshotDir);
 if(dirname(data)!==dirname(snapshot)||!basename(snapshot).startsWith('.ma-import-rollback-'))throw Error('Invalid snapshot location');
 const original=inventory(snapshot),current=inventory(data);
 if(fingerprint(original)!==fingerprint(current))throw Error('Snapshot does not match destination before import');
 const raw=JSON.stringify({schemaVersion:1,dataDir:data,snapshotDir:snapshot,original,createdAt:new Date().toISOString()});
 const marker=join(data,IMPORT_RECOVERY_MARKER);
 const temp=join(data,'.ma-import-journal-'+randomUUID());
 try{writeFileSync(temp,raw,{flag:'wx',mode:0o600,flush:true});
  try{linkSync(temp,marker);}
  catch(err){
   // Some Windows filesystems deny hard links. Never replace an existing journal.
   // A partial write must block import and remain visible for recovery.
   if(process.platform!=='win32'||!['EPERM','ENOTSUP','EACCES'].includes(err.code))throw err;
   writeFileSync(marker,raw,{flag:'wx',mode:0o600,flush:true});
   if(readFileSync(marker,'utf8')!==raw)throw Error('Import journal verification failed');
  }
 }
 finally{if(existsSync(temp))rmSync(temp);}
 return hash(raw);
}
function inspect(dataDir){
 const data=exactDir(dataDir),marker=join(data,IMPORT_RECOVERY_MARKER),s=stat(marker);
 if(!s)return null;
 if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>32*1024*1024)throw Error('Unsafe import recovery journal');
 const raw=readFileSync(marker),body=JSON.parse(raw);
 if(body.schemaVersion!==1||body.dataDir!==data||typeof body.snapshotDir!=='string'||dirname(resolve(body.snapshotDir))!==dirname(data)||!basename(body.snapshotDir).startsWith('.ma-import-rollback-'))throw Error('Invalid import recovery journal');
 const snapshot=exactDir(body.snapshotDir),original=inventory(snapshot);
 if(fingerprint(body.original)!==fingerprint(original))throw Error('Recovery snapshot changed; preserve it for manual review');
 const current=inventory(data);
 return {data,marker,markerHash:hash(raw),snapshot,original,current,previewHash:hash(JSON.stringify({markerHash:hash(raw),current}))};
}
function recoveryAuthority(dataDir,p){
 const locks=[false,true].map(demo=>({demo,...inspectOrphanLock(dataDir,{demo})}));
 const updatePending=existsSync(join(dataDir,'updates','update.lock'));
 return {locks,updatePending,canRecover:!updatePending&&locks.every(l=>!l.present||l.canArchive),previewHash:hash(JSON.stringify({journalPreview:p.previewHash,locks,updatePending}))};
}
export function inspectLibraryImportRecovery(dataDir){
 const p=inspect(dataDir);if(!p)return {present:false,canRecover:false};
 const authority=recoveryAuthority(dataDir,p);
 return {present:true,...authority,changed:p.current.filter((x,i)=>fingerprint(x)!==fingerprint(p.original[i])).map(x=>x.name),originalSnapshotPreserved:true,requiresStoppedCore:true};
}
export function verifyLibraryImportRollback(dataDir,expectedHash){
 const p=inspect(dataDir);
 if(!p||p.markerHash!==expectedHash||fingerprint(p.current)!==fingerprint(p.original))throw Error('Rollback not verified; preserve recovery journal and snapshot');
 return true;
}
export function clearLibraryImportJournal(dataDir,expectedHash){
 const marker=join(dataDir,IMPORT_RECOVERY_MARKER),s=stat(marker);
 if(!s?.isFile()||s.isSymbolicLink()||s.nlink!==1||sha256File(marker)!==expectedHash)throw Error('Import recovery journal changed');
 rmSync(marker);
}
export function recoverLibraryImport(dataDir,{expectedPreviewHash,confirm=false}={}){
 if(confirm!==true||typeof expectedPreviewHash!=='string'||! /^[a-f0-9]{64}$/.test(expectedPreviewHash))throw Error('Explicit recovery confirmation and exact preview hash required');
 const initial=inspect(dataDir);
 if(!initial)throw Error('No interrupted library import found');
 const authority=recoveryAuthority(dataDir,initial);
 if(!authority.canRecover||authority.previewHash!==expectedPreviewHash)throw Error('Recovery preview changed or service/update is active or unverified');
 const archivedLocks=[];
 // The exact preview authorizes only provably orphaned locks, never a live process.
 for(const l of authority.locks)if(l.present)archivedLocks.push(archiveOrphanLock(dataDir,{demo:l.demo,expectedHash:l.hash,confirm:true}));
 assertServiceStopped(dataDir,'library import recovery');
 const real=acquireServiceLock(dataDir,{port:null});let demo;
 try{
  demo=acquireServiceLock(dataDir,{demo:true,port:null});
  const p=inspect(dataDir);
  if(!p||p.previewHash!==initial.previewHash||existsSync(join(dataDir,'updates','update.lock')))throw Error('Recovery preview changed');
  // Preserve every interrupted destination byte BEFORE attempting rollback.
  // Unlike blind recovery, a user change made after interruption is kept.
  const interrupted=join(dirname(p.data),'.ma-import-interrupted-'+randomUUID());
  mkdirSync(interrupted,{mode:0o700});
  for(const e of p.current)if(e.tree)cpSync(join(p.data,e.name),join(interrupted,e.name),{recursive:true,errorOnExist:true,force:false});
  if(fingerprint(inventory(interrupted))!==fingerprint(p.current)||inspect(dataDir).previewHash!==p.previewHash)throw Error('Destination changed while preserving interrupted bytes');
  for(const e of p.original){
   const dest=join(p.data,e.name);if(stat(dest))rmSync(dest,{recursive:true,force:true});
   if(e.tree)cpSync(join(p.snapshot,e.name),dest,{recursive:true,errorOnExist:true,force:false});
  }
  if(fingerprint(inventory(p.data))!==fingerprint(p.original))throw Error('Rollback verification failed; retain all snapshots and recovery marker');
  const receipt={recoveryId:randomUUID(),recovered:true,recoveredAt:new Date().toISOString(),previewHash:expectedPreviewHash,journalHash:p.markerHash,originalSnapshotPreserved:true,interruptedSnapshotPreserved:true,interruptedSnapshot:interrupted,originalSnapshot:p.snapshot,archivedLocks,restoredInventoryHash:fingerprint(p.original)};
  const receiptPath=join(interrupted,'recovery-receipt.json'),raw=JSON.stringify(receipt,null,2)+'\n';
  writeFileSync(receiptPath,raw,{flag:'wx',mode:0o600,flush:true});
  if(sha256File(receiptPath)!==hash(raw))throw Error('Recovery receipt could not be verified; preserve journal');
  clearLibraryImportJournal(p.data,p.markerHash);
  return {...receipt,receiptPath,receiptHash:hash(raw)};
 }finally{demo?.release();real.release()}
}
