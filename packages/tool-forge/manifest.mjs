import {createHash} from 'node:crypto';
import {assertShape,digest,fail} from '../domain/commands.mjs';
import {identifier,shortText,hashValue} from '../domain/missions.mjs';
import {normalizeSafeRelPath} from '../project-kit/safe-path.mjs';
import {isExcludedRelPath} from '../project-kit/knowledge.mjs';
const sha=content=>createHash('sha256').update(content,'utf8').digest('hex');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function array(x,max,min=0){if(!Array.isArray(x)||x.length<min||x.length>max)fail('INVALID_INPUT','Invalid manifest array size');return x}
function integer(x,min,max){if(!Number.isSafeInteger(x)||x<min||x>max)fail('INVALID_INPUT','Invalid resource limit');return x}
function path(x){let p;try{if(typeof x!=='string'||x.length>300)throw Error();p=normalizeSafeRelPath(x)}catch{fail('INVALID_INPUT','Unsafe tool path')}if(isExcludedRelPath(p)||/(?:secret|credential|password|token|\.env)/i.test(p))fail('POLICY_DENIED','Sensitive or excluded path',403);return p}
function uniquePaths(paths){if(new Set(paths.map(p=>p.toLowerCase())).size!==paths.length)fail('INVALID_INPUT','Duplicate or case-colliding paths');return paths}
function schema(node,depth=0){
 if(depth>6)fail('INVALID_INPUT','Schema nesting limit');
 assertShape(node,['type','properties','required','additionalProperties','items'],['type']);
 if(!['object','array','string','integer','number','boolean','null'].includes(node.type))fail('INVALID_INPUT','Unsupported schema type');
 if(node.type==='object'){
  assertShape(node,['type','properties','required','additionalProperties']);
  if(node.additionalProperties!==false||!node.properties||Array.isArray(node.properties)||Object.getPrototypeOf(node.properties)!==Object.prototype||Object.keys(node.properties).length>32)fail('INVALID_INPUT','Object schema must be closed and bounded');
  const names=Object.keys(node.properties).sort(cmp);
  const required=array(node.required,32).map(identifier);
  if(new Set(required).size!==required.length||required.some(k=>!names.includes(k)))fail('INVALID_INPUT','Invalid schema required fields');
  const properties=Object.fromEntries(names.map(k=>[identifier(k),schema(node.properties[k],depth+1)]));
  return {type:'object',properties,required:[...required].sort(cmp),additionalProperties:false};
 }
 if(node.type==='array'){assertShape(node,['type','items']);return {type:'array',items:schema(node.items,depth+1)}}
 assertShape(node,['type']);return {type:node.type};
}
export function normalizeToolPackage(input){
 assertShape(input,['manifest','files']);
 const m=assertShape(input.manifest,['toolId','title','purpose','runtime','entrypoint','origin','license','dependencies','permissions','risk','timeoutMs','maxMemoryMiB','inputSchema','outputSchema','tests']);
 if(!['node','python','dotnet'].includes(m.runtime)||!['R0','R1','R2','R3'].includes(m.risk))fail('INVALID_INPUT','Unsupported declared runtime or risk');
 const entrypoint=path(m.entrypoint),ext={node:/\.(mjs|cjs|js)$/i,python:/\.py$/i,dotnet:/\.cs$/i}[m.runtime];
 if(!ext.test(entrypoint))fail('INVALID_INPUT','Entrypoint extension does not match declared runtime');
 let bytes=0;const files=array(input.files,24,1).map(f=>{
  assertShape(f,['path','sha256','content']);
  const p=path(f.path),h=hashValue(f.sha256);
  if(typeof f.content!=='string'||f.content.includes('\0')||/Bearer\s+[\w.-]{16,}/i.test(f.content))fail('INVALID_INPUT','Text source only; sensitive source is not accepted');
  const size=Buffer.byteLength(f.content,'utf8');bytes+=size;
  if(size>65536||bytes>131072)fail('INVALID_INPUT','Tool package byte budget exceeded');
  if(sha(f.content)!==h)fail('INTEGRITY_FAILED','Tool file digest mismatch',422);
  return {path:p,sha256:h,content:f.content};
 }).sort((a,b)=>cmp(a.path,b.path));
 uniquePaths(files.map(f=>f.path));
 const byPath=new Map(files.map(f=>[f.path,f]));
 if(!byPath.has(entrypoint))fail('INVALID_INPUT','Entrypoint absent from package');
 const dependencies=array(m.dependencies,23).map(d=>{
  assertShape(d,['path','sha256']);const p=path(d.path),h=hashValue(d.sha256);
  if(p===entrypoint||byPath.get(p)?.sha256!==h)fail('INTEGRITY_FAILED','Local dependency missing or hash mismatch',422);
  return {path:p,sha256:h};
 }).sort((a,b)=>cmp(a.path,b.path));
 uniquePaths(dependencies.map(d=>d.path));
 const tests=uniquePaths(array(m.tests,16,1).map(path)).sort(cmp);
 if(tests.some(p=>p===entrypoint||!byPath.has(p)))fail('INVALID_INPUT','Declared test file absent or identical to entrypoint');
 assertShape(m.permissions,['readPaths','writePaths','network']);
 const readPaths=uniquePaths(array(m.permissions.readPaths,32).map(path)).sort(cmp),writePaths=uniquePaths(array(m.permissions.writePaths,32).map(path)).sort(cmp);
 if(m.permissions.network!==false)fail('POLICY_DENIED','Network not supported for staged tool protocol',403);
 if(writePaths.length&&m.risk==='R0')fail('INVALID_INPUT','Write request contradicts declared read-only risk');
 const inputSchema=schema(m.inputSchema),outputSchema=schema(m.outputSchema);
 if(inputSchema.type!=='object'||outputSchema.type!=='object'||Buffer.byteLength(JSON.stringify({inputSchema,outputSchema}))>16384)fail('INVALID_INPUT','Bounded object input/output schemas required');
 const manifest={schemaVersion:1,toolId:identifier(m.toolId),title:shortText(m.title,120),purpose:shortText(m.purpose,1000),runtime:m.runtime,entrypoint,origin:shortText(m.origin,500),license:shortText(m.license,120),dependencies,permissions:{readPaths,writePaths,network:false},risk:m.risk,timeoutMs:integer(m.timeoutMs,50,120000),maxMemoryMiB:integer(m.maxMemoryMiB,16,4096),inputSchema,outputSchema,tests};
 const fileManifest=files.map(({path,sha256,content})=>({path,sha256,bytes:Buffer.byteLength(content,'utf8')}));
 return {manifest,files,fileManifest,bytes,packageHash:digest({manifest,files:fileManifest})};
}
// A stored package is untrusted data. Revalidate all source digests when read.
export function validateStoredPackage(body){
 const {schemaVersion,...manifest}=body.manifest??{};
 if(schemaVersion!==1)fail('INTEGRITY_FAILED','Unknown tool manifest schema',422);
 return normalizeToolPackage({manifest,files:body.files});
}
