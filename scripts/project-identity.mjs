import {createHash} from 'node:crypto';
import {existsSync,readFileSync,realpathSync,writeFileSync,renameSync,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const pin=(data,root)=>join(data,'identity-'+hash(root)+'.json');
export function inspectIdentities(db,data,root){
 const ids=db.prepare('SELECT project_id FROM project_activations WHERE lower(root_path)=lower(?) ORDER BY project_id').all(root);
 const candidates=ids.map(({project_id:id})=>{
  if(!/^project-[a-f0-9]{16}$/.test(id))throw Error('INVALID_PROJECT_ID');
  const references={};
  for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name!='project_activations' AND name NOT LIKE 'sqlite_%'").all()){
   const fields=db.prepare("SELECT name FROM pragma_table_info(?) WHERE name IN ('project','project_id','scope_id')").all(name);
   if(!fields.length)continue;
   const n=db.prepare('SELECT count(*) n FROM "'+name.replaceAll('"','""')+'" WHERE '+fields.map(f=>f.name+'=?').join(' OR ')).get(...fields.map(f=>f.name==='scope_id'?'project:'+id:id)).n;
   if(n)references[name]=n;
  }
  let configuration=null;
  if(existsSync(join(data,'projects',id+'.json'))){
   const path=resolveSafeProjectPath(data,'projects/'+id+'.json',{allowMissingLeaf:false}).fullPath;
   const file=lstatSync(path);if(!file.isFile()||file.nlink!==1||file.size>65536)throw Error('INVALID_CONFIG');
   const cfg=JSON.parse(readFileSync(path,'utf8'));
   if(cfg.projectId!==id||realpathSync.native(cfg.root)!==root)throw Error('INVALID_CONFIG');
   configuration=hash(cfg);
  }
  return {id,references,configuration};
 });
 const eligible=candidates.filter(c=>c.configuration&&candidates.every(o=>o===c||!Object.keys(o.references).length));
 return {candidates,canonical:eligible.length===1?eligible[0].id:null,previewHash:hash({root,candidates})};
}
export function resolveIdentityPin(db,data,root){
 const file=pin(data,root);
 if(!existsSync(file)||!lstatSync(file).isFile())throw Error('PROJECT_ID_ROOT_AMBIGUOUS');
 const saved=JSON.parse(readFileSync(file,'utf8')),live=inspectIdentities(db,data,root);
 if(!live.canonical||saved.canonical!==live.canonical||saved.root!==root)throw Error('PROJECT_ID_ROOT_AMBIGUOUS');
 return live.canonical;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [action,dir,path,expected]=process.argv.slice(2),data=realpathSync.native(dir),root=realpathSync.native(path);
 const db=new DatabaseSync(join(data,'events.sqlite'),{readOnly:true});
 try{
  const preview=inspectIdentities(db,data,root),file=pin(data,root);
  if(action==='preview')console.log(JSON.stringify(preview,null,2));
  else if(action==='select'&&preview.canonical&&preview.candidates.length>1&&expected===preview.previewHash){
   writeFileSync(file,JSON.stringify({...preview,root,at:new Date().toISOString()}),{flag:'wx',mode:0o600});
  }else if(action==='undo'&&expected===preview.previewHash&&existsSync(file))renameSync(file,file+'.'+Date.now()+'.bak');
  else throw Error('PROJECT_ID_ROOT_AMBIGUOUS');
 }finally{db.close()}
}
