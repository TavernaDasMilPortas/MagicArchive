import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync,openSync,readSync,fstatSync,closeSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../../packages/project-kit/safe-path.mjs';
const MAX_FILES=50000,MAX_TOTAL=2*1024*1024*1024;
function boundedFile(path,max){
 const st=lstatSync(path);
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>max)throw Error('Invalid portable file');
 return st;
}
function hashFile(path,max){
 const st=boundedFile(path,max),fd=openSync(path,'r');
 try{
  const a=fstatSync(fd),h=createHash('sha256'),b=Buffer.alloc(65536);let count=0,n;
  if(a.dev!==st.dev||a.ino!==st.ino||a.size!==st.size)throw Error('Portable file changed');
  while((n=readSync(fd,b,0,b.length,null))>0){count+=n;if(count>st.size)throw Error('Portable file grew');h.update(b.subarray(0,n))}
  const z=fstatSync(fd);
  if(count!==st.size||a.size!==z.size||a.mtimeMs!==z.mtimeMs||a.ctimeMs!==z.ctimeMs)throw Error('Portable file changed');
  return {sha256:h.digest('hex'),size:count};
 }finally{closeSync(fd)}
}
export function verifyPortable(root){
 const st=lstatSync(root);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Portable root must be a directory');
 root=realpathSync(root);
 const sumPath=resolveSafeProjectPath(root,'SHA256SUMS.txt',{allowMissingLeaf:false}).fullPath;
 boundedFile(sumPath,8*1024*1024);
 const raw=readFileSync(sumPath,'utf8'),lines=raw.trimEnd().split(/\r?\n/),expected=new Map(),folded=new Set();
 if(!lines.length||lines.length>MAX_FILES)throw Error('Invalid manifest size');
 for(const line of lines){
  const m=line.match(/^([0-9a-f]{64})  (.+)$/);
  if(!m)throw Error('Invalid manifest entry');
  const path=normalizeSafeRelPath(m[2]);
  if(path!==m[2]||path==='SHA256SUMS.txt'||folded.has(path.toLowerCase()))throw Error('Duplicate or noncanonical manifest entry');
  expected.set(path,m[1]);folded.add(path.toLowerCase());
 }
 for(const path of ['RELEASE_MANIFEST.json','package.json','apps/local-service/server.mjs','apps/dashboard/dist/index.html','packages/mcp-server/index.mjs','scripts/pilot.mjs'])if(!expected.has(path))throw Error('Required portable artifact missing: '+path);
 let total=0,count=0,visited=0;
 function walk(rel=''){
  const dir=rel?resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath:root;
  for(const d of readdirSync(dir,{withFileTypes:true})){
   if(++visited>MAX_FILES*2)throw Error('Portable inventory exceeds limit');
   const path=rel?rel+'/'+d.name:d.name;
   if(d.isSymbolicLink())throw Error('Portable symlink rejected');
   if(d.isDirectory()){walk(path);continue}
   if(path==='SHA256SUMS.txt')continue;
   if(!d.isFile()||!expected.has(path))throw Error('Unexpected portable artifact: '+path);
   const x=hashFile(resolveSafeProjectPath(root,path,{allowMissingLeaf:false}).fullPath,MAX_TOTAL-total);
   total+=x.size;count++;
   if(x.sha256!==expected.get(path))throw Error('Portable artifact hash mismatch: '+path);
  }
 }
 walk();if(count!==expected.size)throw Error('Portable inventory incomplete');
 if(readFileSync(sumPath,'utf8')!==raw)throw Error('Portable manifest changed');
 const manifest=JSON.parse(readFileSync(join(root,'RELEASE_MANIFEST.json'),'utf8'));
 const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
 if(manifest.schemaVersion!==1||manifest.version!==version||manifest.buildMode!=='candidate'||manifest.publication?.state!=='blocked'||manifest.trackedClean!==true||!/^[a-f0-9]{40}$/.test(manifest.sourceCommit??''))throw Error('Expected clean, unpublished, Git-bound candidate package');
 return {status:'candidate_integrity_checked',sourceCommit:manifest.sourceCommit,version,versions:manifest.versions,fileCount:count,bytes:total,publicationAuthorized:false,signatureVerified:false,limitations:['Local manifest verifies content integrity, not author identity. Compare the outer ZIP hash with the trusted CI artifact.','No Consagracao, Unity or Antigravity acceptance implied.']};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 try{console.log(JSON.stringify(verifyPortable(process.argv[2]??fileURLToPath(new URL('../..',import.meta.url))),null,2))}catch(e){console.error(e.message);process.exitCode=1}
}
