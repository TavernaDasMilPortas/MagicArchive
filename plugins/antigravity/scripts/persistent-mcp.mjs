import {pathToFileURL} from 'node:url';
import {readCompanionBinding} from './companion-binding.mjs';
try{
 const b=readCompanionBinding();
 delete process.env.MAGICARCHIVE_PERSISTENT_RECEIPT;
 delete process.env.MAGICARCHIVE_PILOT_DATA_PARENT;
 process.env.MAGICARCHIVE_PLUGIN_ROOT=b.runtimeDir;
 process.env.MAGICARCHIVE_DATA=b.dataDir;
 process.env.MAGICARCHIVE_PLUGIN_DATA=b.dataDir;
 const {runBridgeStdio}=await import(pathToFileURL(b.bridge).href);
 runBridgeStdio();
}catch{
 console.error('MagicArchive Companion not bound to a verified local runtime/data directory; install or repair using the official Setup.');
 process.exitCode=1;
}
