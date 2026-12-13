import {existsSync,lstatSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {digest} from '../../../packages/domain/commands.mjs';
import {ensureSafeDirectory,resolveSafeProjectPath,writeAtomicSafe} from '../../../packages/project-kit/safe-path.mjs';
import {enabledFor} from '../../../scripts/project-notes.mjs';
import {execFileSync} from 'node:child_process';

const gitChecks=new Map();
export function pendingFiles(root){
 const last=gitChecks.get(root);
 if(last&&Date.now()-last.at<5000)return last.count;
 let count=null;
 try{
  if(existsSync(safe(root,'.git'))){
   const paths=execFileSync('git',['-c','core.fsmonitor=false','ls-files','-z','--others','--exclude-standard','--',
    '.agents/agents','.agents/skills','.agents/rules','.agents/workflows','docs/magicarchive','docs/acervo-magicarchive'],
    {cwd:root,encoding:'utf8',timeout:1500,windowsHide:true,stdio:['ignore','pipe','ignore']});
   count=paths.split('\0').filter(Boolean).length;
  }
 }catch{/* A folder without a usable Git installation remains readable. */}
 gitChecks.set(root,{at:Date.now(),count});
 return count;
}

// These are historical references. No imported object is passed to an activation,
// execution, promotion or approval API.
const directory='docs/acervo-magicarchive';
const kinds=['learning','version','mage'];
const safe=(root,path)=>resolveSafeProjectPath(root,path).fullPath;
function clean(value,n=300){
 const text=typeof value==='string'?value.replace(/[\x00-\x1f\x7f]+/g,' ').trim():'';
 if(/(?:password|senha|token|secret|api[_-]?key|authorization)\s*[:=]|bearer\s+|-----BEGIN .*PRIVATE KEY|gh[pousr]_|github_pat_|sk-[\w-]{12,}|:\/\/[^/\s]+@|[a-z]:[\\/]|\/(?:home|Users)\//i.test(text))return '[conteúdo privado omitido]';
 return text.slice(0,n);
}
const strings=xs=>Array.isArray(xs)?xs.filter(x=>typeof x==='string').slice(0,16).map(x=>clean(x,130)):[];
function record({kind,id,revision,title,state,summary,paths,competencies,parents,sourceHash}){
 if(!kinds.includes(kind)||!Number.isSafeInteger(revision)||revision<1||!clean(id,180)||!clean(title))throw Error('Registro inválido');
 return {schema:1,kind,id:clean(id,180),revision,title:clean(title),state:clean(state,80),summary:clean(summary,1600),
  paths:strings(paths),competencies:strings(competencies),parents:strings(parents),
  sourceHash:typeof sourceHash==='string'&&/^[a-f0-9]{64}$/.test(sourceHash)?sourceHash:null};
}
function filename(r){return r.kind+'-'+digest(r)+'.json'}
export function localReferences(ctx,{curation,history,temporary}){
 const out=[];
 const lessons=curation.libraryRecords(ctx),versions=history.libraryRecords(ctx);
 for(const x of lessons.items)out.push(record({kind:'learning',id:x.proposalId,revision:x.revision??1,
  title:x.title||x.proposal?.title||x.proposalId,state:x.state,summary:x.summary??x.proposal?.summary,
  competencies:[x.targetKind??x.proposal?.destination],sourceHash:x.recordHash}));
 for(const x of versions.items)out.push(record({kind:'version',id:x.entityId,revision:x.version,title:x.entityId,
  state:x.state,summary:x.reason,paths:x.files?.map(f=>f.path),parents:x.parents?.map(p=>p.entityId+' v'+p.version),sourceHash:x.snapshotHash}));
 for(const x of temporary.list(ctx)){
  const d=x.activationReceipt?.definition;
  if(!d||!['promoted_to_permanent','ascension_rolled_back'].includes(x.state))continue;
  out.push(record({kind:'mage',id:d.id,revision:x.revision,title:d.title||d.id,state:x.state,
   summary:x.role,paths:d.paths,competencies:d.competencies,parents:[d.genealogy?.parentDefinitionId],sourceHash:x.activationReceipt.definitionHash}));
 }
 return {items:out,truncated:Boolean(lessons.truncated||versions.truncated)};
}
export function publishReferences(root,load,device=null){
 if(!enabledFor(root))return {enabled:false};
 const {items,truncated}=load();
 // A version removed in Git during conflict resolution must not reappear
 // every time the original machine starts its service.
 const ledger=device?'project-memory/'+digest([device.projectId,root])+'.json':null;
 const file=ledger&&safe(device.data,ledger);
 const done=new Set(file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[]);
 const pending=items.filter(r=>!done.has(filename(r)));
 if(pending.length)ensureSafeDirectory(root,directory);
 let created=0;
 for(const r of pending){
  const path=safe(root,directory+'/'+filename(r));
  done.add(filename(r));
  if(existsSync(path))continue;
  try{writeFileSync(path,JSON.stringify(r,null,2)+'\n',{flag:'wx',flush:true});created++}
  catch(e){if(e.code!=='EEXIST')throw e}
 }
 if(ledger&&pending.length)writeAtomicSafe(device.data,ledger,JSON.stringify([...done]));
 return {enabled:true,created,truncated};
}
export function readReferences(root,local=[]){
 const dir=safe(root,directory),items=[],groups=new Map();
 const result={items,invalid:0,conflicts:0,truncated:false};
 if(!existsSync(dir))return result;
 const names=readdirSync(dir).filter(n=>/^(learning|version|mage)-.*\.json$/.test(n)).sort();
 result.truncated=names.length>3000;
 const known=new Set(local.map(filename));
 for(const name of names.slice(0,3000)){
  try{
   if(!/^(learning|version|mage)-[a-f0-9]{64}\.json$/.test(name))throw Error();
   const path=directory+'/'+name,file=safe(root,path),stat=lstatSync(file);
   if(!stat.isFile()||stat.size>48000)throw Error();
   const raw=JSON.parse(readFileSync(file,'utf8')),r=record(raw);
   if(filename(r)!==name||digest(raw)!==digest(r))throw Error();
   const key=JSON.stringify([r.kind,r.id,r.revision]);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push({...r,path,hash:digest(r),local:known.has(name)});
  }catch{result.invalid++}
 }
 for(const group of groups.values()){
  const conflict=group.length>1;
  if(conflict)result.conflicts++;
  for(const item of group)items.push({...item,conflict});
 }
 items.sort((a,b)=>Number(b.conflict)-Number(a.conflict)||b.revision-a.revision||a.title.localeCompare(b.title));
 return result;
}
