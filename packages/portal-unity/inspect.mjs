import {lstatSync,readdirSync,readFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolveSafeProjectPath} from '../project-kit/safe-path.mjs';
import {isExcludedRelPath} from '../project-kit/knowledge.mjs';
import {fail} from '../domain/commands.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sort=(a,b)=>a<b?-1:a>b?1:0;
export function inspectUnityAssets(root,{maxFiles=4000,maxBytes=16000000}={}){
 if(!Number.isSafeInteger(maxFiles)||maxFiles<1||maxFiles>10000||!Number.isSafeInteger(maxBytes)||maxBytes<1024||maxBytes>32000000)fail('INVALID_INPUT','Invalid inspection budget');
 root=realpathSync(root);const gaps=[],files=[],references=[],guids=new Map(),stack=['Assets'];let bytes=0,visited=0,limited=false,gapCount=0,referenceCount=0;
 const gap=(path,reason)=>{gapCount++;if(gaps.length<100)gaps.push({path,reason})};
 function read(rel){
  const p=resolveSafeProjectPath(root,rel,{allowedPrefixes:['Assets'],allowMissingLeaf:false}).fullPath;
  const st=lstatSync(p);if(!st.isFile()||st.nlink!==1||st.size>2000000||bytes+st.size>maxBytes){gap(rel,'file_or_byte_budget');return null}
  const b=readFileSync(p),after=lstatSync(p);bytes+=b.length;
  if(st.size!==b.length||after.ino!==st.ino||after.mtimeMs!==st.mtimeMs||after.ctimeMs!==st.ctimeMs){gap(rel,'changed_during_read');return null}
  return b;
 }
 while(stack.length&&!limited){
  const rel=stack.pop();let entries;
  try{entries=readdirSync(resolveSafeProjectPath(root,rel,{allowedPrefixes:['Assets'],allowMissingLeaf:false}).fullPath,{withFileTypes:true}).sort((a,b)=>sort(a.name,b.name))}
  catch{gap(rel,'directory_unavailable');continue}
  for(const e of entries){
   if(++visited>maxFiles){limited=true;gap(rel,'inventory_budget');break}
   const path=rel+'/'+e.name;
   if(e.isSymbolicLink()||isExcludedRelPath(path)||/(?:secret|credential|password|token|\.env)/i.test(path)){gap(path,'excluded_or_link');continue}
   if(e.isDirectory()){stack.push(path);continue}
   if(!e.isFile()||! /\.(meta|unity|prefab)$/i.test(path))continue;
   let b;try{b=read(path)}catch{gap(path,'read_failed');continue}if(!b)continue;
   const content=b.toString('utf8');files.push({path,sha256:sha(b),bytes:b.length});
   if(path.endsWith('.meta')){
    const guid=content.match(/^guid:\s*([a-f0-9]{32})\s*$/m)?.[1];
    if(!guid){gap(path,'invalid_meta_guid');continue}
    const list=guids.get(guid)??[];list.push(path.slice(0,-5));guids.set(guid,list);continue;
   }
   if(!content.startsWith('%YAML')){gap(path,'not_text_yaml');continue}
   for(const block of content.split(/^--- !u!/m).slice(1)){
    if(!/^114\s/.test(block))continue;
    const match=block.match(/^\s*m_Script:\s*\{fileID:\s*(-?\d+)(?:,\s*guid:\s*([a-f0-9]{32}),\s*type:\s*\d+)?\}\s*$/m);
    if(!match){gap(path,'unsupported_script_reference');continue}
    referenceCount++;if(references.length>=10000){limited=true;gap(path,'reference_budget');break}
    references.push({path,objectId:block.match(/^114\s+&(-?\d+)/)?.[1]??null,fileId:match[1],guid:match[2]??null});
   }
   if(limited)break;
  }
 }
 const resolved=references.map(ref=>({...ref,status:ref.fileId==='0'?'null_script_pointer':ref.guid&&guids.get(ref.guid)?.length===1?'local_guid_observed':ref.guid&&guids.has(ref.guid)?'ambiguous_local_guid':'unresolved_external_or_missing'}));
 const duplicates=[...guids].filter(([,paths])=>paths.length>1).map(([guid,paths])=>({guid,paths:paths.sort(sort)}));
 return {schemaVersion:1,mode:'bounded_static_yaml',coverage:gapCount===0?'bounded_scan_completed':'partial',visited,bytes,files,referenceCount,references:resolved,duplicates,gaps,gapCount,editorVerified:false,limitations:['No Unity deserialization, runtime, compilation or test evidence.','Unresolved GUIDs may refer to packages; they are not certified missing.','Reads are cooperative, not an OS sandbox.']};
}
