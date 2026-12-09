import {spawnSync} from 'node:child_process';
import {realpathSync,statSync} from 'node:fs';
import {relative} from 'node:path';
// No commit messages, author identities, patches, hooks or executable content.
// Only bounded commit IDs and paths already admitted by the project inventory.
export function inspectGitHistory(root,{allowedPaths=new Set(),maxCommits=20,runner=spawnSync}={}){
 const limit=Math.max(1,Math.min(50,Number.isSafeInteger(maxCommits)?maxCommits:20));
 const unknown=reason=>({status:'unknown',reason,commits:[],complete:false});
 const deadline=Date.now()+5000;
 const run=args=>{if(Date.now()>=deadline)throw Error('History time budget');return runner('git',['-c','core.fsmonitor=false','-c','core.quotepath=false','-C',root,...args],{encoding:'utf8',timeout:Math.max(1,Math.min(3000,deadline-Date.now())),maxBuffer:512*1024,windowsHide:true,shell:false,env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}})};
 try{
  const head=run(['rev-parse','--show-toplevel']);if(head.status!==0)return unknown('git_root_unavailable');
  const a=realpathSync.native(root),b=realpathSync.native(head.stdout.trim());if(relative(a,b)!==''){const x=statSync(a,{bigint:true}),y=statSync(b,{bigint:true});if(x.ino===0n||x.ino!==y.ino||x.dev!==y.dev)return unknown('git_root_unavailable');}
  const prefix=run(['rev-parse','--show-prefix']);if(prefix.status!==0||prefix.stdout.trim()!=='')return unknown('not_git_root');
  const list=run(['log','--format=%H','-n',String(limit+1)]);if(list.status!==0||list.error)return unknown('history_unavailable');
  const ids=list.stdout.trim().split(/\r?\n/).filter(x=>/^[a-f0-9]{40,64}$/.test(x));
  const commits=[];let omitted=0;
  for(const id of ids.slice(0,limit)){
   const result=run(['diff-tree','--root','--no-commit-id','--name-only','--no-renames','-r','-z',id,'--']);
   if(result.status!==0||result.error)return {status:'partial',reason:'path_budget_or_git_error',commits,complete:false};
   const paths=[...new Set(result.stdout.split('\0').filter(Boolean))];
   const relevant=paths.filter(p=>allowedPaths.has(p)).sort();
   omitted+=paths.length-relevant.length;
   commits.push({commit:id,paths:relevant.slice(0,100),truncated:relevant.length>100});
  }
  return {status:'observed',commits,complete:false,depthLimited:ids.length>limit,omittedPaths:omitted,limitations:['Bounded recent history; merge and renamed/deleted paths outside current inventory may be omitted.','Commit path evidence is not causal or semantic proof.']};
 }catch{return unknown('git_error')}
}
