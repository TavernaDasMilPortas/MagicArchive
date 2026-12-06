import {randomUUID,createHash} from 'node:crypto';
import {lstatSync,readFileSync,writeFileSync} from 'node:fs';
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
