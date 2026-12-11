import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
// Only a canonical, non-executable domain action literal is exempt from the
// lexical ban. All references to the actual sink (including computed 'eval')
// remain rejected. Do not generalize to arbitrary quoted strings.
export function assertSafePortalCode(code,path='source'){
 const scanned=code.replace(/(['"])academy\.eval\.trial\1/g,'$1academy.review.trial$1');
 if(/\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|eval)\b|document\.write\s*\(|new\s+Function\s*\(/.test(scanned))throw Error('Unsafe application HTML or code sink: '+path);
 return true;
}
export function assertPortalSourceSafety(){
 const root=fileURLToPath(new URL('../apps/dashboard/src/',import.meta.url));
 const files=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.(tsx?|jsx?|mjs)$/.test(e.name))files.push(p)}}
 for(const d of ['portal','ui','transport','world'])walk(join(root,d));
 files.push(fileURLToPath(new URL('../packages/mcp-server/portal-projection.mjs',import.meta.url)));
 for(const p of files)assertSafePortalCode(readFileSync(p,'utf8'),p);
 return {ok:true,files:files.length};
}
