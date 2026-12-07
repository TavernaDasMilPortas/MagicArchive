import {randomBytes} from 'node:crypto';
import {lstatSync,readFileSync,existsSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {resolveSafeProjectPath} from '../project-kit/safe-path.mjs';
const name='shared-device-epoch';
export function readDeviceEpoch(data){
 const p=resolveSafeProjectPath(data,name).fullPath;
 if(!existsSync(p))return null;
 const st=lstatSync(p);if(!st.isFile()||st.nlink!==1||st.size>128)throw Error('UNSAFE_SHARED_EPOCH');
 const value=readFileSync(p,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(value))throw Error('INVALID_SHARED_EPOCH');return value;
}
// This fence is outside SQLite backups. Rotate before historical restore,
// including attempts that later roll back. Existing pairing files must be replaced.
export function rotateDeviceEpoch(data){
 readDeviceEpoch(data);
 const path=resolveSafeProjectPath(data,name).fullPath,epoch=randomBytes(32).toString('hex'),tmp=path+'.'+randomBytes(8).toString('hex')+'.tmp';
 writeFileSync(tmp,epoch+'\n',{flag:'wx',mode:0o600});
 try{renameSync(tmp,path);}finally{rmSync(tmp,{force:true});}
 return epoch;
}
