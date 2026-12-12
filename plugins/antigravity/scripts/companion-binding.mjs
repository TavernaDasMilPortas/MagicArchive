import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
// Local installer binding, not shipped in the reusable template.
export const bindingPath=fileURLToPath(new URL('./companion-binding.json',import.meta.url));
export function readCompanionBinding(path=bindingPath){
 const st=lstatSync(path);
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>16384)throw Error('COMPANION_BINDING_INVALID');
 const b=JSON.parse(readFileSync(path,'utf8'));
 if(b.schemaVersion!==1||Object.keys(b).sort().join(',')!=='dataDir,runtimeDir,schemaVersion')throw Error('COMPANION_BINDING_INVALID');
 for(const p of [b.runtimeDir,b.dataDir]){
  if(typeof p!=='string'||!isAbsolute(p)||/[\r\n\0]/.test(p)||!lstatSync(p).isDirectory()||lstatSync(p).isSymbolicLink()||realpathSync.native(p)!==p)throw Error('COMPANION_BINDING_PATH_INVALID');
 }
 const bridge=join(b.runtimeDir,'packages','mcp-server','pilot-app-bridge.mjs');
 const bs=lstatSync(bridge);
 if(!bs.isFile()||bs.isSymbolicLink()||realpathSync.native(bridge)!==bridge)throw Error('COMPANION_BRIDGE_INVALID');
 return {...b,bridge};
}
