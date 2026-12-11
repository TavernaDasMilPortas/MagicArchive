import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {ensureSafeDirectory,resolveSafeProjectPath} from './safe-path.mjs';
export const PROJECT_IDENTITY_PATH='docs/magicarchive/project-identity.json';
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fail=(code,message)=>{const e=new Error(message);e.code=code;throw e;};
export function readPortableProjectIdentity(root){
 const {fullPath}=resolveSafeProjectPath(root,PROJECT_IDENTITY_PATH);
 let stat;try{stat=lstatSync(fullPath);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 if(!stat.isFile()||stat.nlink!==1||stat.size>4096)fail('PROJECT_IDENTITY_UNSAFE','Invalid portable identity file');
 let parsed;try{parsed=JSON.parse(readFileSync(fullPath,'utf8'));}catch{fail('PROJECT_IDENTITY_INVALID','Malformed portable identity');}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||Object.keys(parsed).sort().join(',')!=='projectUuid,schemaVersion'||parsed.schemaVersion!==1||typeof parsed.projectUuid!=='string'||!uuidPattern.test(parsed.projectUuid))fail('PROJECT_IDENTITY_INVALID','Unsupported or malformed portable identity');
 return {...parsed,identityPath:PROJECT_IDENTITY_PATH,identityHash:createHash('sha256').update(JSON.stringify({schemaVersion:1,projectUuid:parsed.projectUuid})).digest('hex')};
}
export function createPortableProjectIdentity(root,{confirm=false}={}){
 if(confirm!==true)fail('LOCAL_CONFIRMATION_REQUIRED','Creating a project identity requires explicit local confirmation');
 if(readPortableProjectIdentity(root))fail('PROJECT_IDENTITY_EXISTS','An identity already exists; review and adopt it instead of replacing it');
 ensureSafeDirectory(root,'docs/magicarchive');
 const {fullPath}=resolveSafeProjectPath(root,PROJECT_IDENTITY_PATH);
 writeFileSync(fullPath,JSON.stringify({schemaVersion:1,projectUuid:randomUUID()},null,2)+'\n',{flag:'wx',mode:0o600});
 return readPortableProjectIdentity(root);
}
// A portable UUID is correlation, NOT authentication, pairing, or permission.
export function openPortableProjectIdentities(db){
 const byProject=db.prepare('SELECT * FROM portable_project_identities WHERE project_id=?');
 const byUuid=db.prepare('SELECT * FROM portable_project_identities WHERE project_uuid=?');
 const insert=db.prepare('INSERT INTO portable_project_identities(project_id,project_uuid,identity_hash,adopted_at) VALUES(?,?,?,?)');
 function inspect(projectId,root){
   const identity=readPortableProjectIdentity(root),binding=byProject.get(projectId)??null;
   return {identity,binding,state:!identity?(binding?'identity_missing':'uninitialized'):binding?(binding.project_uuid===identity.projectUuid&&binding.identity_hash===identity.identityHash?'bound':'identity_conflict'):byUuid.get(identity.projectUuid)?'duplicate_local_identity':'unbound',sharedAuthority:'not_connected'};
 }
 function adopt(projectId,root,{expectedIdentityHash,confirm=false}={}){
   if(confirm!==true)fail('LOCAL_CONFIRMATION_REQUIRED','Adoption requires explicit local confirmation');
   db.exec('BEGIN IMMEDIATE');
   try{
     const current=inspect(projectId,root);
     if(!current.identity||current.identity.identityHash!==expectedIdentityHash)fail('PROJECT_IDENTITY_CHANGED','Inspect the current manifest before adoption');
     if(!['unbound','bound'].includes(current.state))fail('PROJECT_IDENTITY_CONFLICT','Existing binding or duplicate local identity; no automatic reassociation');
     if(current.state==='unbound')insert.run(projectId,current.identity.projectUuid,current.identity.identityHash,new Date().toISOString());
     const result=inspect(projectId,root);db.exec('COMMIT');return result;
   }catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {inspect,adopt,initialize(projectId,root,input={}){
   if(byProject.get(projectId))fail('PROJECT_IDENTITY_CONFLICT','Existing binding; restore the original manifest');
   const identity=createPortableProjectIdentity(root,input);
   // File creation is exclusive. If DB adoption fails, the manifest remains
   // visible and can be explicitly adopted on retry; never silently replaced.
   return adopt(projectId,root,{confirm:true,expectedIdentityHash:identity.identityHash});
 }};
}
function normRoot(p){const r=realpathSync(resolve(p));return process.platform==='win32'?r.toLowerCase():r;}
export function rebindProjectRoot(db,{dataDir,projectId,newRoot,confirm=false,expectedProjectUuid=null,legacyRootAlias=null,legacyRootAliases=[],rotateToken=true,materializeManifest=true,port=null}={}){
 if(confirm!==true)fail('LOCAL_CONFIRMATION_REQUIRED','Official rebind requires explicit local confirmation');
 if(typeof projectId!=='string'||!/^project-[a-f0-9]{16}$/.test(projectId))fail('INVALID_INPUT','Valid canonical projectId (project-<16hex>) required');
 if(typeof newRoot!=='string'||!newRoot.trim())fail('INVALID_INPUT','Target root path required');
 const resolvedInput=resolve(newRoot);
 if(!existsSync(resolvedInput))fail('ROOT_NOT_FOUND','Target project root does not exist');
 const rootStat=lstatSync(resolvedInput);
 if(rootStat.isSymbolicLink()||!rootStat.isDirectory())fail('PROJECT_ROOT_UNSAFE','Target root must be a real directory, not a symlink');
 const canonicalRoot=realpathSync(resolvedInput);
 const normNew=normRoot(canonicalRoot);

 const dbBinding=db.prepare('SELECT * FROM portable_project_identities WHERE project_id=?').get(projectId)??null;
 const diskIdentity=readPortableProjectIdentity(canonicalRoot);
 if(expectedProjectUuid&&dbBinding&&dbBinding.project_uuid!==expectedProjectUuid)fail('PROJECT_IDENTITY_CONFLICT','Database UUID differs from expected portable projectUuid');
 if(expectedProjectUuid&&diskIdentity&&diskIdentity.projectUuid!==expectedProjectUuid)fail('PROJECT_IDENTITY_CONFLICT','Target root manifest UUID differs from expected portable projectUuid');
 if(dbBinding&&diskIdentity&&dbBinding.project_uuid!==diskIdentity.projectUuid)fail('PROJECT_IDENTITY_CONFLICT','Target root belongs to a different portable projectUuid');
 if(!dbBinding&&diskIdentity){
  const other=db.prepare('SELECT project_id FROM portable_project_identities WHERE project_uuid=?').get(diskIdentity.projectUuid);
  if(other&&other.project_id!==projectId)fail('PROJECT_IDENTITY_CONFLICT','Target root portable UUID is already bound to another project');
 }

 const hasActivations=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='project_activations'").get());
 if(hasActivations){
  const rows=db.prepare('SELECT project_id,root_path FROM project_activations WHERE project_id<>?').all(projectId);
  for(const row of rows){
   if(typeof row.root_path==='string'&&existsSync(row.root_path)){
    try{if(normRoot(row.root_path)===normNew)fail('ROOT_COLLISION',`Target root is already bound to project ${row.project_id}`);}catch(e){if(e.code==='ROOT_COLLISION')throw e;}
   }else if(typeof row.root_path==='string'&&(process.platform==='win32'?row.root_path.toLowerCase()===normNew:resolve(row.root_path)===canonicalRoot)){
    fail('ROOT_COLLISION',`Target root is already bound to project ${row.project_id}`);
   }
  }
 }
 const projectsDir=join(resolve(dataDir),'projects');
 mkdirSync(projectsDir,{recursive:true});
 for(const name of readdirSync(projectsDir)){
  if(!/^project-[a-f0-9]{16}\.json$/.test(name)||name===`${projectId}.json`)continue;
  try{
   const otherCfg=JSON.parse(readFileSync(join(projectsDir,name),'utf8'));
   if(typeof otherCfg?.root==='string'&&(process.platform==='win32'?resolve(otherCfg.root).toLowerCase()===normNew:resolve(otherCfg.root)===canonicalRoot)){
    fail('ROOT_COLLISION',`Target root is already configured for ${otherCfg.projectId??name}`);
   }
  }catch(e){if(e.code==='ROOT_COLLISION')throw e;}
 }

 const cfgPath=join(projectsDir,`${projectId}.json`);
 let prevCfg={};
 if(existsSync(cfgPath)){
  try{prevCfg=JSON.parse(readFileSync(cfgPath,'utf8'));}catch{}
 }
 const aliases=new Set(Array.isArray(prevCfg.legacyRootAliases)?prevCfg.legacyRootAliases:[]);
 if(typeof prevCfg.root==='string'&&prevCfg.root!==canonicalRoot)aliases.add(prevCfg.root);
 if(typeof legacyRootAlias==='string'&&legacyRootAlias!==canonicalRoot)aliases.add(legacyRootAlias);
 if(!Array.isArray(legacyRootAliases)||legacyRootAliases.length>1000||legacyRootAliases.some(x=>typeof x!=='string'||x.length>4096))fail('INVALID_INPUT','Invalid root alias inventory');
 for(const alias of legacyRootAliases)if(alias!==canonicalRoot)aliases.add(alias);

 const now=new Date().toISOString();
 db.exec('BEGIN IMMEDIATE');
 try{
  if(!dbBinding&&diskIdentity){
   db.prepare('INSERT INTO portable_project_identities(project_id,project_uuid,identity_hash,adopted_at) VALUES(?,?,?,?)').run(projectId,diskIdentity.projectUuid,diskIdentity.identityHash,now);
  }else if(!dbBinding&&expectedProjectUuid){
   const ih=createHash('sha256').update(JSON.stringify({schemaVersion:1,projectUuid:expectedProjectUuid})).digest('hex');
   db.prepare('INSERT INTO portable_project_identities(project_id,project_uuid,identity_hash,adopted_at) VALUES(?,?,?,?)').run(projectId,expectedProjectUuid,ih,now);
  }
  if(hasActivations){
   const act=db.prepare('SELECT project_id,root_path FROM project_activations WHERE project_id=?').get(projectId);
   if(act&&typeof act.root_path==='string'&&act.root_path!==canonicalRoot)aliases.add(act.root_path);
   if(act)db.prepare('UPDATE project_activations SET root_path=?, updated_at=? WHERE project_id=?').run(canonicalRoot,now,projectId);
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}

 const boundIdentity=db.prepare('SELECT * FROM portable_project_identities WHERE project_id=?').get(projectId)??null;
 if(materializeManifest&&boundIdentity&&!diskIdentity){
  ensureSafeDirectory(canonicalRoot,'docs/magicarchive');
  const {fullPath}=resolveSafeProjectPath(canonicalRoot,PROJECT_IDENTITY_PATH);
  writeFileSync(fullPath,JSON.stringify({schemaVersion:1,projectUuid:boundIdentity.project_uuid},null,2)+'\n',{flag:'wx',mode:0o600});
 }

 const nextToken=rotateToken||typeof prevCfg.token!=='string'||!/^[a-f0-9]{64}$/i.test(prevCfg.token)?randomBytes(32).toString('hex'):prevCfg.token;
 const nextCfg={
  ...prevCfg,
  projectId,
  root:canonicalRoot,
  data:resolve(dataDir),
  port:port??prevCfg.port??47831,
  token:nextToken,
  projectUuid:boundIdentity?.project_uuid??prevCfg.projectUuid??null,
  legacyRootAliases:[...aliases],
  reboundAt:now
 };
 writeFileSync(cfgPath,JSON.stringify(nextCfg,null,2)+'\n',{mode:0o600});
 return {
  rebound:true,
  projectId,
  projectUuid:nextCfg.projectUuid,
  root:canonicalRoot,
  legacyRootAliases:nextCfg.legacyRootAliases,
  tokenRotated:nextToken!==prevCfg.token,
  configPath:cfgPath
 };
}
