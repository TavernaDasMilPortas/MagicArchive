import {spawnSync} from 'node:child_process';
import {realpathSync,lstatSync,readFileSync} from 'node:fs';
import {relative} from 'node:path';
import {createHash} from 'node:crypto';
import {digest} from '../../../packages/domain/commands.mjs';
import {resolveSafeProjectPath} from '../../../packages/project-kit/safe-path.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const DEFAULT_CONTENT_LIMIT_FILES=200;
const DEFAULT_CONTENT_LIMIT_BYTES=8*1024*1024;
const DEFAULT_MAX_UNTRACKED_INVENTORY=10000;
const normPath=p=>String(p??'').replace(/\\/g,'/').replace(/^\.\//,'').replace(/\/+$/,'');
const pathInside=(file,prefix)=>{
 const f=normPath(file),p=normPath(prefix);
 if(!p||p==='.')return true;
 return f===p||f.startsWith(p+'/');
};
function isPriorityPath(relPath,scope,externalDependencies){
 const included=Array.isArray(scope?.included)?scope.included.filter(Boolean):[];
 const excluded=Array.isArray(scope?.excluded)?scope.excluded.filter(Boolean):[];
 const ext=Array.isArray(externalDependencies)?externalDependencies.filter(Boolean):[];
 if(ext.some(e=>pathInside(relPath,e)))return true;
 if(!included.length)return false;
 if(excluded.some(e=>pathInside(relPath,e)))return false;
 return included.some(i=>pathInside(relPath,i));
}
export function captureMissionBaseline(root,opts={}){
 const unknown=(reason,diagnostics=null)=>diagnostics?({status:'unknown',commit:null,dirtyDigest:null,coverage:'unavailable',reason,diagnostics}):({status:'unknown',commit:null,dirtyDigest:null,coverage:'unavailable',reason});
 const contentLimitFiles=Number.isSafeInteger(opts?.contentLimitFiles)&&opts.contentLimitFiles>0?opts.contentLimitFiles:DEFAULT_CONTENT_LIMIT_FILES;
 const contentLimitBytes=Number.isSafeInteger(opts?.contentLimitBytes)&&opts.contentLimitBytes>0?opts.contentLimitBytes:DEFAULT_CONTENT_LIMIT_BYTES;
 const maxUntrackedInventory=Number.isSafeInteger(opts?.maxUntrackedInventory)&&opts.maxUntrackedInventory>0?opts.maxUntrackedInventory:DEFAULT_MAX_UNTRACKED_INVENTORY;
 const scope=opts?.scope&&typeof opts.scope==='object'?opts.scope:null;
 const externalDependencies=Array.isArray(opts?.externalDependencies)?opts.externalDependencies:[];
 let stage='canonical_root';
 try{
  const canonical=realpathSync.native(root),rootStat=lstatSync(canonical,{bigint:true});
  const run=args=>{const r=spawnSync('git',['-c','core.fsmonitor=false','-C',canonical,...args],{timeout:3500,maxBuffer:16*1024*1024,windowsHide:true,shell:false,env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}});if(r.status!==0||r.error)throw Error('Git unavailable');return r.stdout};
  stage='git_root';
  // Keep the root, prefix and revision from the same Git process. Reject
  // ambiguous output (including a directory with an embedded newline).
  const rows=run(['rev-parse','--show-toplevel','--show-prefix','--verify','HEAD']).toString().replace(/\r?\n$/,'').split(/\r?\n/);
  if(rows.length!==3)return unknown('ambiguous_git_root');
  const [top,prefix,commit]=rows;
  const gitRoot=realpathSync.native(top);
  if(relative(canonical,gitRoot)!==''){
   const gitStat=lstatSync(gitRoot,{bigint:true});
   if(rootStat.ino===0n||rootStat.dev!==gitStat.dev||rootStat.ino!==gitStat.ino||!gitStat.isDirectory())return unknown('root_mismatch');
  }
  if(prefix!=='')return unknown('not_git_root');
  stage='head';
  if(!/^[a-f0-9]{40,64}$/.test(commit))return unknown('invalid_head');
  stage='git_diff';
  const diff=run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']);
  stage='git_status';
  const status=run(['status','--porcelain=v1','-z','--untracked-files=all']);
  stage='untracked_inventory';
  const untracked=run(['ls-files','--others','--exclude-standard','-z']).toString().split('\0').filter(Boolean).sort();
  if(untracked.length>maxUntrackedInventory){
   return unknown('untracked_inventory_limit',{stage,totalUntracked:untracked.length,limit:maxUntrackedInventory,hint:`Repository has ${untracked.length} untracked files (exceeds hard safety ceiling ${maxUntrackedInventory}). Clean or .gitignore generated artifacts before observing baseline.`});
  }
  const useFullContent=untracked.length<=contentLimitFiles;
  let totalBytes=0;
  let fellBackToTiered=false;
  const fullFiles=[];
  if(useFullContent){
   stage='untracked_content';
   for(const p of untracked){
    const {fullPath}=resolveSafeProjectPath(canonical,p,{allowMissingLeaf:false});const st=lstatSync(fullPath);
    if(!st.isFile()||st.nlink!==1)return unknown(stage,{stage,path:p,hint:'Untracked entry is not a regular single-link file.'});
    if((totalBytes+=st.size)>contentLimitBytes){fellBackToTiered=true;break}
    const b=readFileSync(fullPath);const post=lstatSync(fullPath);
    if(b.length!==st.size||post.mtimeMs!==st.mtimeMs||post.ctimeMs!==st.ctimeMs||post.ino!==st.ino)return unknown(stage,{stage,path:p,hint:'Untracked file changed concurrently during baseline capture.'});
    fullFiles.push({path:p,hash:sha(b)});
   }
  }
  let dirtyDigest;
  let coverage='git-visible changes; ignored files excluded; cooperative snapshot';
  let extra={};
  if(useFullContent&&!fellBackToTiered){
   stage='baseline_recheck';
   if(!status.equals(run(['status','--porcelain=v1','-z','--untracked-files=all']))||!diff.equals(run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']))||commit!==run(['rev-parse','--verify','HEAD']).toString().trim())return unknown(stage);
   dirtyDigest=digest({root:digest({canonical,dev:String(rootStat.dev),ino:String(rootStat.ino)}),diff:sha(diff),status:sha(status),untracked:fullFiles});
  }else{
   const inScopeUntracked=[];
   const outsideScopeUntracked=[];
   for(const p of untracked){
    if(isPriorityPath(p,scope,externalDependencies))inScopeUntracked.push(p);
    else outsideScopeUntracked.push(p);
   }
   if(inScopeUntracked.length>contentLimitFiles){
    return unknown('scoped_untracked_limit',{stage:'scoped_untracked_content',totalUntracked:untracked.length,inScopeUntrackedCount:inScopeUntracked.length,outsideScopeUntrackedCount:outsideScopeUntracked.length,limit:contentLimitFiles,hint:`Authorized mission scope has ${inScopeUntracked.length} untracked files (exceeds content-hash limit ${contentLimitFiles}). Narrow mission scope or clean generated files inside scope.`});
   }
   let scopedBytes=0;
   const scopedHashed=[];
   stage='scoped_untracked_content';
   for(const p of inScopeUntracked){
    const {fullPath}=resolveSafeProjectPath(canonical,p,{allowMissingLeaf:false});const st=lstatSync(fullPath);
    if(!st.isFile()||st.nlink!==1)return unknown(stage,{stage,path:p,hint:'Untracked file inside mission scope is not a regular single-link file.'});
    if((scopedBytes+=st.size)>contentLimitBytes){
     return unknown('scoped_untracked_bytes_limit',{stage,path:p,inScopeUntrackedCount:inScopeUntracked.length,bytes:scopedBytes,limit:contentLimitBytes,hint:`Untracked files inside mission scope exceed ${contentLimitBytes} bytes.`});
    }
    const b=readFileSync(fullPath);const post=lstatSync(fullPath);
    if(b.length!==st.size||post.mtimeMs!==st.mtimeMs||post.ctimeMs!==st.ctimeMs||post.ino!==st.ino)return unknown(stage,{stage,path:p,hint:'Untracked file inside mission scope changed during baseline capture.'});
    scopedHashed.push({path:p,hash:sha(b)});
   }
   const outsideFingerprinted=[];
   stage='outside_untracked_stat';
   for(const p of outsideScopeUntracked){
    const {fullPath}=resolveSafeProjectPath(canonical,p,{allowMissingLeaf:false});const st=lstatSync(fullPath);
    if(!st.isFile()||st.nlink!==1)return unknown(stage,{stage,path:p,hint:'Untracked entry outside mission scope is not a regular single-link file.'});
    outsideFingerprinted.push({path:p,size:st.size,mtimeMs:Math.trunc(st.mtimeMs),ctimeMs:Math.trunc(st.ctimeMs),ino:String(st.ino)});
   }
   stage='baseline_recheck';
   if(!status.equals(run(['status','--porcelain=v1','-z','--untracked-files=all']))||!diff.equals(run(['diff','--no-ext-diff','--no-textconv','--binary','HEAD','--']))||commit!==run(['rev-parse','--verify','HEAD']).toString().trim())return unknown(stage);
   const scopedDigest=digest({mode:'scoped_v1',commit,scopedUntracked:scopedHashed});
   dirtyDigest=digest({root:digest({canonical,dev:String(rootStat.dev),ino:String(rootStat.ino)}),diff:sha(diff),status:sha(status),mode:'tiered_untracked',scopedUntracked:scopedHashed,outsideUntracked:outsideFingerprinted});
   coverage='git-visible changes; scoped untracked content-hashed; out-of-scope untracked stat-fingerprinted; cooperative snapshot';
   extra={mode:'tiered_untracked',scopedDigest,summary:{totalUntracked:untracked.length,inScopeUntrackedCount:inScopeUntracked.length,outsideScopeUntrackedCount:outsideScopeUntracked.length,contentHashedCount:scopedHashed.length,statFingerprintedCount:outsideFingerprinted.length}};
  }
  return {status:'observed',commit,dirtyDigest,coverage,...extra};
 }catch(err){return unknown(stage,{stage,error:err?.message??'baseline_error'})}
}
