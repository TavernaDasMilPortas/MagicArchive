import {spawnSync} from 'node:child_process';
import {realpathSync,lstatSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {digest} from '../../../packages/domain/commands.mjs';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function captureMissionBaseline(root){
 const unknown={status:'unknown',commit:null,dirtyDigest:null,coverage:'unavailable'};
 try{
  const canonical=realpathSync(root),rootStat=lstatSync(canonical);
  const run=args=>{const r=spawnSync('git',['-c','core.fsmonitor=false','-C',canonical,...args],{timeout:3500,maxBuffer:8*1024*1024,windowsHide:true,shell:false,env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}});if(r.status!==0||r.error)throw Error('Git unavailable');return r.stdout};
  if(realpathSync(run(['rev-parse','--show-toplevel']).toString().trim())!==canonical)return unknown;
  const commit=run(['rev-parse','--verify','HEAD']).toString().trim();if(!/^[a-f0-9]{40,64}$/.test(commit))return unknown;
  const diff=run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']);
  const status=run(['status','--porcelain=v1','-z','--untracked-files=all']);
  const untracked=run(['ls-files','--others','--exclude-standard','-z']).toString().split('\0').filter(Boolean).sort();
  if(untracked.length>200)return unknown;
  let bytes=0;const files=[];
  for(const p of untracked){
   const {fullPath}=resolveSafeProjectPath(canonical,p,{allowMissingLeaf:false});const st=lstatSync(fullPath);
   if(!st.isFile()||st.nlink!==1||(bytes+=st.size)>8*1024*1024)return unknown;
   const b=readFileSync(fullPath);const post=lstatSync(fullPath);
   if(b.length!==st.size||post.mtimeMs!==st.mtimeMs||post.ctimeMs!==st.ctimeMs||post.ino!==st.ino)return unknown;
   files.push({path:p,hash:sha(b)});
  }
  if(!status.equals(run(['status','--porcelain=v1','-z','--untracked-files=all']))||!diff.equals(run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']))||commit!==run(['rev-parse','--verify','HEAD']).toString().trim())return unknown;
  return {status:'observed',commit,dirtyDigest:digest({root:digest({canonical,dev:rootStat.dev,ino:rootStat.ino}),diff:sha(diff),status:sha(status),untracked:files}),coverage:'git-visible changes; ignored files excluded; cooperative snapshot'};
 }catch{return unknown}
}
