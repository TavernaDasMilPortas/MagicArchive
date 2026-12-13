import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,readdirSync,existsSync,writeFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {ensureSafeDirectory,resolveSafeProjectPath,writeAtomicSafe} from '../packages/project-kit/safe-path.mjs';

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
const preference='docs/magicarchive/sincronizacao.json';
export function enabledFor(root){
 const path=resolveSafeProjectPath(root,preference).fullPath;
 if(!existsSync(path))return true;
 if(lstatSync(path).size>1024)throw Error('Confira o arquivo de sincronização.');
 const settings=JSON.parse(readFileSync(path,'utf8'));
 if(typeof settings?.autoArchive!=='boolean'||Object.keys(settings).length!==1)throw Error('Confira o arquivo de sincronização.');
 return settings.autoArchive;
}

// Only called for committed journal events. Never stage, commit or publish files.
export function shareArchivedMission(db,rootFor,event){
 if(event.eventType!=='mission.state_changed'||event.payload?.to!=='archived'||event.payload.closureKind!=='validated_archive')return;
 const root=rootFor(event.projectId);
 if(!root||!enabledFor(root))return;
 const row=db.prepare("SELECT body,revision FROM missions WHERE project_id=? AND mission_id=? AND state='archived'").get(event.projectId,event.missionId);
 if(!row||row.revision!==event.payload.revision)return;
 const body=JSON.parse(row.body);
 if(body.archive?.closureKind!=='validated_archive'||body.humanHomologation?.approved!==true)return;
 const key=hash(JSON.stringify([event.projectId,event.missionId,row.revision])).slice(0,24);
 const relativePath=dir+'/resumo-'+key+'.md';
 const objective=line(body.objective);
 const sensitive=/(?:password|senha|token|secret|api[_-]?key|authorization)\s*[:=]|bearer\s+|-----BEGIN .*PRIVATE KEY|gh[pousr]_|github_pat_|sk-[\w-]{12,}|:\/\/[^/\s]+@/i;
 const title=sensitive.test(objective)?'Missão homologada (objetivo omitido)':objective.slice(0,240).replace(/[\\`*_{}[\]()<>#!|]/g,'\\$&');
 const date=new Date(body.archive.archivedAt).toISOString().slice(0,10);
 const content=['# '+title,'','Missão homologada e arquivada em '+date+'.','','Registro histórico da equipe. A validação e as permissões permanecem locais.',''].join('\n');
 ensureSafeDirectory(root,dir);
 const path=resolveSafeProjectPath(root,relativePath).fullPath;
 try{writeFileSync(path,content,{flag:'wx',flush:true})}
 catch(error){if(error.code!=='EEXIST')throw error}
 return relativePath;
}

export function projectNotes({data,root,action,missionId,note='',expectedHash,confirm,autoArchive}){
 data=realpathSync.native(data);root=realpathSync.native(root);
 const project=binding(data,root);
 if(action==='project-auto'){
  if(typeof autoArchive!=='boolean'||confirm!==true)throw Error('Confirme a preferência.');
  if(enabledFor(root)!==autoArchive)writeAtomicSafe(root,preference,JSON.stringify({autoArchive},null,2)+'\n');
  return {autoArchive:enabledFor(root)};
 }
 const db=new DatabaseSync(join(data,'events.sqlite'),{readOnly:true});
 try{
  const rows=db.prepare("SELECT mission_id,revision,body FROM missions WHERE project_id=? AND state='archived' AND json_extract(body,'$.archive.closureKind')='validated_archive' ORDER BY rowid DESC LIMIT 200").all(project);
  const items=rows.map(r=>({id:r.mission_id,title:line(JSON.parse(r.body).objective).slice(0,220)}));
  if(action==='project-list')return {items,autoArchive:enabledFor(root)};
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
