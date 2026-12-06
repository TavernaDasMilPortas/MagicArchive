import {createHash} from 'node:crypto';
import {lstatSync,openSync,closeSync,fstatSync,readSync,constants,realpathSync} from 'node:fs';
import {resolveSafeProjectPath,normalizeSafeRelPath} from '../../../packages/project-kit/safe-path.mjs';
import {relative,isAbsolute} from 'node:path';
import {isExcludedRelPath} from '../../../packages/project-kit/knowledge.mjs';
import {assertShape,fail,digest} from '../../../packages/domain/commands.mjs';
const maxFile=2*1024*1024,maxTotal=8*1024*1024;
export function validateInspection(input){
 assertShape(input,['paths']);
 if(!Array.isArray(input.paths)||!input.paths.length||input.paths.length>32)fail('INVALID_INPUT','Choose 1–32 explicit files');
 const paths=input.paths.map(p=>{
  if(typeof p!=='string'||p.length>500)fail('INVALID_INPUT','Invalid relative path');
  let rel;try{rel=normalizeSafeRelPath(p)}catch{fail('INVALID_INPUT','Unsafe relative path')}
  if(isExcludedRelPath(rel)||/(?:^|\/)(?:\.git|node_modules|library|temp|obj|logs|builds?)(?:\/|$)/i.test(rel)||/(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|secret|token|password|auth)[^/]*)(?:\/|$)/i.test(rel))fail('POLICY_DENIED','Sensitive path excluded',403);
  return rel;
 });
 if(new Set(paths).size!==paths.length)fail('INVALID_INPUT','Duplicate files');
 return {paths:paths.sort()};
}
export function workspaceInspection(getRoot,{protectedRoots=[]}={}){
 function identity(ctx){
  const configured=getRoot(ctx.projectId);if(!configured)throw Error('Project unavailable');
  const root=realpathSync(configured),st=lstatSync(root);
  if(!st.isDirectory()||st.isSymbolicLink())throw Error('Invalid project root');
  return {root,rootFingerprint:digest({root,dev:st.dev,ino:st.ino})};
 }
 return {readOnly:true,validate:validateInspection,bind(ctx){return {rootFingerprint:identity(ctx).rootFingerprint}},run(input,ctx){
  const {root,rootFingerprint}=identity(ctx);
  if(ctx.binding?.rootFingerprint!==rootFingerprint)throw Error('Registered project root changed since submission');
  let total=0;const files=[];
  for(const rel of input.paths){
   const {fullPath}=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false});
   for(const protectedRoot of protectedRoots){let canonical;try{canonical=realpathSync(protectedRoot)}catch{continue}const delta=relative(canonical,fullPath);if(delta===''||(!isAbsolute(delta)&&delta!=='..'&&!delta.startsWith('..'+(process.platform==='win32'?'\\':'/'))))throw Error('Protected service path');}
   const st=lstatSync(fullPath);
   if(!st.isFile()||st.nlink!==1||st.size>maxFile||total+st.size>maxTotal)throw Error('File or budget unsupported');
   const fd=openSync(fullPath,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
   try{
    const before=fstatSync(fd);if(!before.isFile()||before.nlink!==1||before.size!==st.size||before.ino!==st.ino||before.dev!==st.dev)throw Error('File changed');
    const bytes=Buffer.alloc(before.size);let offset=0;
    while(offset<bytes.length){const n=readSync(fd,bytes,offset,bytes.length-offset,offset);if(n<=0)throw Error('File changed');offset+=n;}
    const after=fstatSync(fd);
    if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw Error('File changed');
    resolveSafeProjectPath(root,rel,{allowMissingLeaf:false});const final=lstatSync(fullPath);
    if(final.ino!==after.ino||final.dev!==after.dev||final.mtimeMs!==after.mtimeMs||final.ctimeMs!==after.ctimeMs||final.size!==after.size)throw Error('Path changed');
    total+=bytes.length;files.push({path:rel,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
   }finally{closeSync(fd)}
  }
  return {complete:true,files,totalBytes:total,manifestHash:digest(files),limitations:['Explicit file observations, not a whole-project snapshot or validation','Cooperative filesystem protection; not an OS sandbox']};
 }};
}
