import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,readdirSync,lstatSync,readFileSync,writeFileSync,realpathSync,copyFileSync,renameSync,rmSync} from 'node:fs';
import {join,resolve,relative,sep,isAbsolute,dirname,basename} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {createBackup,sha256File} from './backup.mjs';
import {assertServiceStopped,acquireServiceLock} from './service-lock.mjs';
import {readPortableProjectIdentity} from '../packages/project-kit/project-identity.mjs';
import {learningInventory} from '../packages/project-kit/foundation/learning-continuity.mjs';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
const DATA_ROOTS=['staging','academy-journal','foundation-journal','artifacts','evaluation-suites','telemetry-consent','queue'];
const EXCLUDED_ROOTS=new Set(['token','demo-token','projects','backups','updates','service.lock','demo-service.lock','events.sqlite','knowledge.sqlite','demo.sqlite','demo-knowledge.sqlite']);
const MAX_BYTES=256*1024*1024,MAX_FILE=32*1024*1024,MAX_FILES=20000;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const forbidden=rel=>/(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|secret|token|password)[^/]*|mcp[_-]?config[^/]*)(?:\/|$)|\.(?:pem|key|pfx|p12)$/i.test(rel);
function inside(root,path){const d=relative(root,path);return d===''||(!isAbsolute(d)&&d!=='..'&&!d.startsWith('..'+sep))}
function readVersion(root,rel){try{return JSON.parse(readFileSync(join(root,rel),'utf8')).version??null}catch{return null}}
function inventoryTables(path){
 if(!existsSync(path))return null;
 const db=new DatabaseSync(path,{readOnly:true});try{
  const tables=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>({name:row.name,definitionHash:hash(row.sql??''),classification:'preserve'}));
  const integrity=db.prepare('PRAGMA quick_check').all().every(x=>x.quick_check==='ok');
  if(!integrity)throw Error('Snapshot database integrity failed');
  const schema=Number(db.prepare('PRAGMA user_version').get().user_version);
  const cursor=tables.some(t=>t.name==='events')?Number(db.prepare('SELECT COALESCE(MAX(cursor),0) AS c FROM events').get().c):null;
  return {schema,integrity,cursor,tables};
 }finally{db.close()}
}
export function createLibrarySnapshot({dataDir,targetDir,installRoot=fileURLToPath(new URL('..',import.meta.url)),_beforeVerify=null}={}){
 if(!dataDir||!targetDir)throw Error('Explicit snapshot source and target required');
 const source=realpathSync(dataDir),target=resolve(targetDir);
 if(existsSync(target))throw Error('Snapshot destination already exists');
 // Only explicit destination, never a captured data subtree. The update worker
 // uses updates/<job>/library-snapshot; the snapshot itself is not a data root.
 for(const name of [...DATA_ROOTS,'projects'])if(inside(join(source,name),target))throw Error('Snapshot destination overlaps captured files');
 assertServiceStopped(source,'coordinated snapshot');
 const realLock=acquireServiceLock(source,{port:null});let demoLock;
 const staging=target+'.partial-'+randomUUID();
 let published=false,total=0,entries=[],excluded=[],projects=[];
 try{
  demoLock=acquireServiceLock(source,{demo:true,port:null});
  mkdirSync(staging,{recursive:true,mode:0o700});
  const sql=createBackup({dataDir:source,targetDir:join(staging,'sqlite')});
  const databases=sql.manifest.files.filter(e=>e.name.endsWith('.sqlite')).map(e=>({name:e.name,sha256:e.sha256,bytes:e.bytes,...inventoryTables(join(staging,'sqlite',e.name))}));
  function capture(root,rel,scope,destination){
   if(forbidden(rel)){excluded.push({scope,path:rel,reason:'credential-like name excluded'});return}
   const {fullPath}=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false});
   const st=lstatSync(fullPath);
   if(!st.isFile()||st.nlink!==1||st.size>MAX_FILE||entries.length>=MAX_FILES||total+st.size>MAX_BYTES)throw Error('Snapshot file or byte limit exceeded');
   const bytes=readFileSync(fullPath);if(bytes.length!==st.size)throw Error('Source changed during snapshot');
   const dest=join(staging,destination);
   mkdirSync(dirname(dest),{recursive:true,mode:0o700});writeFileSync(dest,bytes,{flag:'wx',mode:0o600});
   const sha=hash(bytes);if(sha256File(dest)!==sha)throw Error('Snapshot copy verification failed');
   entries.push({scope,path:rel,destination,bytes:bytes.length,sha256:sha});total+=bytes.length;
  }
  function enumerate(root,rel,scope,prefix,copy){
   const {fullPath}=resolveSafeProjectPath(root,rel);if(!existsSync(fullPath))return [];
   const st=lstatSync(fullPath);if(st.isSymbolicLink())throw Error('Snapshot source symlink');
   if(forbidden(rel)){if(copy)excluded.push({scope,path:rel,reason:'credential-like name excluded'});return []}
   if(st.isFile()){
    if(copy)capture(root,rel,scope,prefix+'/'+rel);
    return [rel];
   }
   if(!st.isDirectory())throw Error('Unsupported snapshot source');
   return readdirSync(fullPath,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(d=>enumerate(root,rel+'/'+d.name,scope,prefix,copy));
  }
  const dataPaths=DATA_ROOTS.flatMap(name=>enumerate(source,name,'local_data','local',true)).sort();
  for(const n of readdirSync(source)){
   if(EXCLUDED_ROOTS.has(n)||DATA_ROOTS.includes(n)||/\.sqlite-(?:wal|shm)$/.test(n)||/\.lock(?:\.orphan-.*|\.recovery)?$/.test(n))continue;
   excluded.push({scope:'local_data',path:n,reason:'unknown source preserved in place; not classified'});
  }
  const configDir=join(source,'projects');const configured=existsSync(configDir)?readdirSync(configDir).filter(n=>/^project-[a-f0-9]{16}\.json$/.test(n)).sort():[];
  const configFingerprints=new Map();
  let db=null;
  try{
   if(existsSync(join(staging,'sqlite','events.sqlite')))db=new DatabaseSync(join(staging,'sqlite','events.sqlite'),{readOnly:true});
   for(const name of configured){
    const configPath=resolveSafeProjectPath(source,'projects/'+name,{allowMissingLeaf:false}).fullPath;
    const rawConfig=readFileSync(configPath,'utf8');configFingerprints.set(configPath,hash(rawConfig));
    const config=JSON.parse(rawConfig);
    if(config.projectId!==name.slice(0,-5)||typeof config.root!=='string')throw Error('Invalid project config');
    const root=realpathSync(config.root);
    if(inside(root,source)||inside(source,root)||inside(root,target))throw Error('Project and snapshot/service roots overlap');
    if(!db)throw Error('Project inventory requires events snapshot');
    const inventory=learningInventory(db,config.projectId,root);
    for(const item of inventory.entries)capture(root,item.path,config.projectId,'projects/'+config.projectId+'/'+item.path);
    const diskIdentity=readPortableProjectIdentity(root);
    const hasIdentity=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='portable_project_identities'").get();
    const dbIdentity=hasIdentity?db.prepare('SELECT project_uuid,identity_hash FROM portable_project_identities WHERE project_id=?').get(config.projectId):null;
    if(dbIdentity&&diskIdentity&&(dbIdentity.project_uuid!==diskIdentity.projectUuid||dbIdentity.identity_hash!==diskIdentity.identityHash))throw Error('Project portable identity conflicts with snapshot database');
    const uuid=dbIdentity?.project_uuid??diskIdentity?.projectUuid??config.projectUuid??null;
    const portableBinding={projectId:config.projectId,projectUuid:uuid,identityHash:dbIdentity?.identity_hash??diskIdentity?.identityHash??(uuid?hash(JSON.stringify({schemaVersion:1,projectUuid:uuid})):null),legacyRootAliases:[...new Set([...(Array.isArray(config.legacyRootAliases)?config.legacyRootAliases.filter(x=>typeof x==='string'):[]),root])],rootBasename:basename(root),port:Number.isInteger(config.port)?config.port:47831,allowUnityBatchmode:config.allowUnityBatchmode===true,inventoryDigest:inventory.digest};
    projects.push({projectId:config.projectId,inventoryDigest:inventory.digest,files:inventory.entries.length,exclusions:inventory.excluded,config:{port:config.port??null,allowUnityBatchmode:config.allowUnityBatchmode===true},portableBinding,root});
   }
   if(_beforeVerify)_beforeVerify();
   for(const [path,expected] of configFingerprints)if(hash(readFileSync(path))!==expected)throw Error('Project configuration changed during snapshot');
   // Verify list and bytes after capture. A hook may append after this cut;
   // its original queue remains untouched and is never replaced on rollback.
   const nextPaths=DATA_ROOTS.flatMap(name=>enumerate(source,name,'local_data','local',false)).sort();
   if(JSON.stringify(dataPaths)!==JSON.stringify(nextPaths))throw Error('Data inventory changed during snapshot');
   const roots=new Map(projects.map(p=>[p.projectId,p.root]));
   for(const e of entries){
    const root=e.scope==='local_data'?source:roots.get(e.scope);
    const actual=resolveSafeProjectPath(root,e.path,{allowMissingLeaf:false}).fullPath;
    if(sha256File(actual)!==e.sha256)throw Error('Source changed during snapshot');
   }
   for(const p of projects)if(learningInventory(db,p.projectId,p.root).digest!==p.inventoryDigest)throw Error('Project learning changed during snapshot');
  }finally{db?.close()}
  const manifest={schemaVersion:2,createdAt:new Date().toISOString(),scope:'local-library-snapshot',complete:false,
   versions:{core:readVersion(installRoot,'package.json'),companion:readVersion(installRoot,'plugins/antigravity/plugin.json'),upm:readVersion(installRoot,'integrations/unity/com.taverna.magicarchive.editor/package.json')},
   databases,files:entries,projects:projects.map(({root,...p})=>p),excluded,bytes:total,limitations:[
    'Local-only snapshot; artifacts may themselves contain private text. Credentials are not intentionally copied; content is not secret-scanned.',
    'Unknown roots and learning inventory exclusions are preserved in place, not represented as backed up.',
    'Cooperative freeze of current Core only; older Companion and external human writers are not isolated.',
    'Queue cut is observed; later hooks remain in original queue, not restored from this copy.',
    'Not a whole-project Git backup. V2 restore of artifact paths remains explicit/manual.'
   ]};
  writeFileSync(join(staging,'library-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(staging,target);published=true;
  return {target,sqliteDir:join(target,'sqlite'),manifest};
 }finally{
  demoLock?.release();realLock.release();
  if(!published)rmSync(staging,{recursive:true,force:true});
 }
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const args=process.argv.slice(2),value=k=>args[args.indexOf(k)+1];
 const data=args.includes('--data')?value('--data'):process.env.MAGICARCHIVE_DATA??join(process.env.LOCALAPPDATA??homedir(),'MagicArchive');
 if(!args.includes('--target'))throw Error('--target required (local private directory)');
 const result=createLibrarySnapshot({dataDir:data,targetDir:value('--target')});
 console.log(JSON.stringify({target:result.target,files:result.manifest.files.length,databases:result.manifest.databases.length,complete:false,limitations:result.manifest.limitations},null,2));
}
