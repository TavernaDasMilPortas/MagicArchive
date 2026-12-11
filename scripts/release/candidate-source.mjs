import {spawnSync} from 'node:child_process';
import {relative,resolve,sep} from 'node:path';
import {lstatSync} from 'node:fs';

// Strict distribution path: only Git-tracked sources plus the freshly rebuilt
// dashboard output. Local scratch files must not leak into a CI candidate.
export function verifiedSourceFilter(root,provenance,expectedCommit,{runner=spawnSync}={}){
 if(!/^[a-f0-9]{40}$/.test(expectedCommit??'')||provenance.sourceCommit!==expectedCommit||provenance.trackedClean!==true||provenance.buildMode!=='candidate')throw Error('Verified candidate requires the exact clean tested commit');
 if(!provenance.versions?.companion||!provenance.versions?.upm)throw Error('Missing Companion or UPM version');
 root=resolve(root);
 const inventory=runner('git',['-C',root,'ls-files','-z'],{encoding:'utf8',timeout:10000,maxBuffer:16*1024*1024,windowsHide:true,shell:false});
 if(inventory?.status!==0||typeof inventory.stdout!=='string'||!inventory.stdout.endsWith('\0'))throw Error('Cannot read Git candidate source inventory');
 const files=new Set(inventory.stdout.split('\0').filter(Boolean)),dirs=new Set();
 if(!files.has('package.json'))throw Error('Invalid Git candidate source inventory');
 for(const file of files){const parts=file.split('/');for(let i=1;i<parts.length;i++)dirs.add(parts.slice(0,i).join('/'));}
 return path=>{
  const rel=relative(root,resolve(path)).split(sep).join('/');
  if(!rel||rel==='..'||rel.startsWith('../')||rel.startsWith('/'))return false;
  const st=lstatSync(path);
  if(st.isSymbolicLink()||(!st.isFile()&&!st.isDirectory()))return false;
  const generated=rel==='apps/dashboard/dist'||rel.startsWith('apps/dashboard/dist/');
  return generated||(st.isDirectory()?dirs.has(rel):files.has(rel));
 };
}
