import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,readdirSync,existsSync,writeFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {ensureSafeDirectory,resolveSafeProjectPath} from '../packages/project-kit/safe-path.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const dir='docs/magicarchive/memoria';
const line=s=>String(s??'').replace(/[\x00-\x1f\x7f]+/g,' ').trim();
function binding(data,root){
 const matches=[];
 for(const name of readdirSync(join(data,'projects'))){
  if(!/^project-[a-f0-9]{16}\.json$/.test(name))continue;
  const p=resolveSafeProjectPath(data,'projects/'+name,{allowMissingLeaf:false}).fullPath;
  if(lstatSync(p).size>65536)continue;
  const cfg=JSON.parse(readFileSync(p,'utf8'));
  if(cfg.projectId+'.json'===name&&typeof cfg.root==='string'&&existsSync(cfg.root)&&realpathSync.native(cfg.root)===root)matches.push(cfg.projectId);
 }
 if(matches.length!==1)throw Error('Escolha um projeto registrado sem identidades duplicadas.');
 return matches[0];
}
export function projectNotes({data,root,action,missionId,note='',expectedHash,confirm}){
 data=realpathSync.native(data);root=realpathSync.native(root);
 const project=binding(data,root);
 const db=new DatabaseSync(join(data,'events.sqlite'),{readOnly:true});
 try{
  const rows=db.prepare("SELECT mission_id,revision,body FROM missions WHERE project_id=? AND state='archived' AND json_extract(body,'$.archive.closureKind')='validated_archive' ORDER BY rowid DESC LIMIT 200").all(project);
  const items=rows.map(r=>({id:r.mission_id,title:line(JSON.parse(r.body).objective).slice(0,220)}));
  if(action==='project-list')return {items};
  const r=rows.find(x=>x.mission_id===missionId);
  if(!r||typeof note!=='string'||note.length>4000)throw Error('Confira a missão e o tamanho da nota.');
  const body=JSON.parse(r.body);
  const key=hash(JSON.stringify([project,missionId,r.revision])).slice(0,24);
  const relativePath=dir+'/missao-'+key+'.md';
  const content=['# '+line(body.objective),'','Registro histórico de missão homologada. Não concede permissões nem substitui a validação local.','','## Conhecimento para a equipe','',note.trim()||'Sem observações adicionais.',''].join('\n');
  const previewHash=hash(JSON.stringify([root,relativePath,content]));
  if(action==='project-preview')return {content,relativePath,previewHash};
  if(action!=='project-write'||confirm!==true||previewHash!==expectedHash)throw Error('A prévia mudou. Revise de novo.');
  ensureSafeDirectory(root,dir);
  const path=resolveSafeProjectPath(root,relativePath).fullPath;
  if(existsSync(path)){
   if(readFileSync(path,'utf8').replaceAll('\r\n','\n')===content.replaceAll('\r\n','\n'))return {state:'unchanged',relativePath};
   throw Error('Já existe uma edição local. Compare as versões no Git.');
  }
  writeFileSync(path,content,{flag:'wx',flush:true});
  return {state:'created',relativePath};
 }finally{db.close()}
}
