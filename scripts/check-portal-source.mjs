import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
export function assertPortalSourceSafety(){
 const root=fileURLToPath(new URL('../apps/dashboard/src/',import.meta.url));
 const files=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.(tsx?|jsx?|mjs)$/.test(e.name))files.push(p)}}
 for(const d of ['portal','ui','transport','world'])walk(join(root,d));
 files.push(fileURLToPath(new URL('../packages/mcp-server/portal-projection.mjs',import.meta.url)));
 for(const p of files){const code=readFileSync(p,'utf8');if(/\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|eval)\b|document\.write\s*\(|new\s+Function\s*\(/.test(code))throw Error('Unsafe application HTML or code sink: '+p)}
 return {ok:true,files:files.length};
}
