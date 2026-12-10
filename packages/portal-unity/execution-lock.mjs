import {mkdirSync,lstatSync,realpathSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {acquireServiceLock,inspectOrphanLock} from '../../scripts/service-lock.mjs';
// Shared across MagicArchive installations/projects for this OS user.
// A stale lock deliberately requires explicit local review: the Unity child
// may still exist even when the Core that launched it has exited.
export function managedUnityLockDir(){return join(process.env.LOCALAPPDATA??homedir(),'.magicarchive-unity-execution-v1')}
export function acquireManagedUnityExecution({root,lockDir=managedUnityLockDir()}={}){
 const canonical=realpathSync(root);
 if(existsSync(join(canonical,'Temp','UnityLockfile')))return {acquired:false,reason:'editor_lock_detected'};
 mkdirSync(lockDir,{recursive:true,mode:0o700});
 const st=lstatSync(lockDir);
 if(!st.isDirectory()||st.isSymbolicLink())throw Error('Unsafe managed Unity lock directory');
 let lock;try{lock=acquireServiceLock(lockDir,{port:null})}
 catch{return {acquired:false,reason:'managed_unity_busy_or_recovery_required',recovery:inspectOrphanLock(lockDir)}}
 if(existsSync(join(canonical,'Temp','UnityLockfile'))){lock.release();return {acquired:false,reason:'editor_lock_detected'}}
 return {acquired:true,release:()=>lock.release(),root:canonical};
}
