import {lstatSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolveSafeProjectPath,normalizeSafeRelPath} from '../safe-path.mjs';
import {isSensitiveRelPath} from './discovery.mjs';
// Explicit semantic evidence is local, bounded and never copies source into a proposal.
export function bindRevisionFiles(root,paths){
 if(!Array.isArray(paths)||!paths.length||paths.length>256)throw Error('Semantic system evidence requires 1–256 observed source files');
 const result=Object.create(null);let bytes=0;
 for(const path of paths){
  const rel=normalizeSafeRelPath(path);
  if(isSensitiveRelPath(rel)||Object.hasOwn(result,rel))throw Error('Unsafe or duplicate semantic evidence path: '+rel);
  const full=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath,st=lstatSync(full);
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>2*1024*1024||bytes+st.size>8*1024*1024)throw Error('Semantic evidence must be a bounded regular file: '+rel);
  const content=readFileSync(full),after=lstatSync(full);
  if(content.length!==st.size||after.size!==st.size||after.mtimeMs!==st.mtimeMs||after.ino!==st.ino)throw Error('Semantic evidence changed during read: '+rel);
  bytes+=content.length;result[rel]=createHash('sha256').update(content).digest('hex');
 }
 return result;
}
export function staleRevisionSystems(root,model){
 if(!root||!model)return [];
 return (model.systems??[]).filter(sys=>{
  const expected=sys.semanticSourceHashes;
  if(!expected)return sys.discoveryMethod==='archmage_semantic_review';
  try{
   const actual=bindRevisionFiles(root,Object.keys(expected));
   return Object.entries(expected).some(([path,hash])=>actual[path]!==hash);
  }catch{return true;}
 }).map(s=>s.id);
}
