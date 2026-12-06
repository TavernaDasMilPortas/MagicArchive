import {spawnSync} from 'node:child_process';
import {realpathSync,lstatSync,readFileSync} from 'node:fs';
import {relative} from 'node:path';
import {createHash} from 'node:crypto';
import {digest} from '../../../packages/domain/commands.mjs';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function captureMissionBaseline(root){
 const unknown=reason=>({status:'unknown',commit:null,dirtyDigest:null,coverage:'unavailable',reason});
 let stage='canonical_root';
 try{
  const canonical=realpathSync.native(root),rootStat=lstatSync(canonical,{bigint:true});
  const run=args=>{const r=spawnSync('git',['-c','core.fsmonitor=false','-C',canonical,...args],{timeout:3500,maxBuffer:8*1024*1024,windowsHide:true,shell:false,env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}});if(r.status!==0||r.error)throw Error('Git unavailable');return r.stdout};
  stage='git_root';
  const gitRoot=realpathSync.native(run(['rev-parse','--show-toplevel']).toString().trim());
  if(relative(canonical,gitRoot)!==''){
   const gitStat=lstatSync(gitRoot,{bigint:true});
   if(rootStat.ino===0n||rootStat.dev!==gitStat.dev||rootStat.ino!==gitStat.ino||!gitStat.isDirectory())return unknown('root_mismatch');
  }
  if(run(['rev-parse','--show-prefix']).toString().trim()!=='')return unknown('not_git_root');
  stage='head';
  const commit=run(['rev-parse','--verify','HEAD']).toString().trim();if(!/^[a-f0-9]{40,64}$/.test(commit))return unknown('invalid_head');
  stage='git_diff';
  const diff=run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']);
  stage='git_status';
  const status=run(['status','--porcelain=v1','-z','--untracked-files=all']);
  stage='untracked_inventory';
  const untracked=run(['ls-files','--others','--exclude-standard','-z']).toString().split('\0').filter(Boolean).sort();
  if(untracked.length>200)return unknown('untracked_limit');
  let bytes=0;const files=[];
  stage='untracked_content';
  for(const p of untracked){
   const {fullPath}=resolveSafeProjectPath(canonical,p,{allowMissingLeaf:false});const st=lstatSync(fullPath);
   if(!st.isFile()||st.nlink!==1||(bytes+=st.size)>8*1024*1024)return unknown(stage);
   const b=readFileSync(fullPath);const post=lstatSync(fullPath);
   if(b.length!==st.size||post.mtimeMs!==st.mtimeMs||post.ctimeMs!==st.ctimeMs||post.ino!==st.ino)return unknown(stage);
   files.push({path:p,hash:sha(b)});
  }
  stage='baseline_recheck';
  if(!status.equals(run(['status','--porcelain=v1','-z','--untracked-files=all']))||!diff.equals(run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']))||commit!==run(['rev-parse','--verify','HEAD']).toString().trim())return unknown(stage);
  return {status:'observed',commit,dirtyDigest:digest({root:digest({canonical,dev:String(rootStat.dev),ino:String(rootStat.ino)}),diff:sha(diff),status:sha(status),untracked:files}),coverage:'git-visible changes; ignored files excluded; cooperative snapshot'};
 }catch{return unknown(stage)}
}
