import {homedir} from 'node:os';
import {join} from 'node:path';
import {inspectOrphanLock,archiveOrphanLock} from './service-lock.mjs';
import {inspectRestoreRecovery,recoverRestore} from './restore-recovery.mjs';
const args=process.argv.slice(2);
const value=key=>{const i=args.indexOf(key);return i<0?undefined:args[i+1]};
const data=value('--data')??process.env.MAGICARCHIVE_DATA??join(process.env.LOCALAPPDATA??homedir(),'MagicArchive');
const demo=args.includes('--demo');
try{
 const opts={expectedHash:value('--expected-hash'),confirm:args.includes('--confirm')};
 const result=args.includes('--restore-db')?recoverRestore(data,opts):args.includes('--inspect-restore')?inspectRestoreRecovery(data):args.includes('--archive-orphan')?archiveOrphanLock(data,{demo,...opts}):inspectOrphanLock(data,{demo});
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1}
