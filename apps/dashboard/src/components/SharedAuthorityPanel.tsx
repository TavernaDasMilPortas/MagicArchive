import React,{useEffect,useState} from 'react';
import {apiFetch} from '../api';
type Device={deviceId:string;label:string;permission:string;revision:number;revokedAt:string|null};
type Status={listener:string;endpoint:string|null;identity:{state:string;identity:{projectUuid:string;identityHash:string}|null};devices:Device[];peer:{deviceId:string;endpoint:string;permission:string}|null};
export function SharedAuthorityPanel({project,token}:{project:string;token:string}){
 const [status,setStatus]=useState<Status|null>(null),[label,setLabel]=useState('PC secundário'),[permission,setPermission]=useState('coordinate'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const suffix='?project='+encodeURIComponent(project),path='/api/v1/shared-authority'+suffix;
 const reload=()=>apiFetch<Status>(path,token).then(setStatus);
 useEffect(()=>{reload().catch(()=>setMessage('Autoridade compartilhada indisponível neste contexto.'));},[project,token]);
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setMessage('');try{await fn();await reload();setMessage('Operação concluída.');}catch(e){setMessage(e instanceof Error?e.message:'Operação recusada.');}finally{setBusy(false);}};
 const identity=(action:string)=>run(()=>apiFetch('/api/v1/project-identity'+suffix,token,{action,confirm:true,expectedIdentityHash:status?.identity.identity?.identityHash}));
 return <section className="entry" aria-label="Biblioteca entre computadores">
  <div className="entry-head"><strong>Biblioteca entre computadores</strong><span className="badge">{status?.peer?'Cliente pareado':status?.listener??'Consultando'}</span></div>
  <p className="meta">Git transporta arquivos versionados. O Core autorizado mantém missões e aprendizados em um único estado. A execução e a validação do clone remoto ainda não são suportadas.</p>
  {status&&<><p>Identidade: {status.identity.state} · {status.identity.identity?.projectUuid??'não inicializada'}</p>
  {status.identity.state==='uninitialized'&&<button disabled={busy} onClick={()=>{if(window.confirm('Criar a identidade portátil deste projeto?'))identity('initialize');}}>Criar identidade portátil</button>}
  {status.identity.state==='unbound'&&<button disabled={busy} onClick={()=>{if(window.confirm('Adotar a identidade versionada deste projeto?'))identity('adopt');}}>Adotar identidade do Git</button>}
  {status.endpoint&&<p className="meta">Autoridade: {status.endpoint}</p>}
  {status.peer?<><p>Pareado: {status.peer.endpoint} · {status.peer.permission}</p><button disabled={busy} onClick={()=>run(()=>apiFetch(path,token,{action:'test'}))}>Testar conexão</button><p className="meta">Use o MCP deste projeto para consultar ou coordenar missões. Sem retorno automático ao estado local.</p></>:<>
  {status.listener==='listening'&&status.identity.state==='bound'&&<><label>Nome do dispositivo <input value={label} maxLength={120} onChange={e=>setLabel(e.target.value)}/></label><label>Permissão <select value={permission} onChange={e=>setPermission(e.target.value)}><option value="read">Consulta</option><option value="coordinate">Coordenação</option></select></label>
  <button disabled={busy||!label.trim()} onClick={()=>{if(!window.confirm('Autorizar dispositivo? O arquivo gerado é secreto. Transfira por canal seguro e apague a cópia de transporte.'))return;run(async()=>{const d=await apiFetch<Record<string,unknown>>(path,token,{action:'issue',label,permission,confirm:true});const url=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='magicarchive-pairing.private.json';a.click();URL.revokeObjectURL(url);});}}>Gerar arquivo privado de pareamento</button></>}
  {status.identity.state==='bound'&&<label>Importar arquivo privado de pareamento <input type="file" accept=".json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file||file.size>200000||!window.confirm('Associar este clone à autoridade indicada? As missões locais serão bloqueadas para evitar dois estados. Confira a origem do arquivo.'))return;run(async()=>apiFetch(path,token,{action:'import',descriptor:JSON.parse(await file.text()),confirm:true}));}}/></label>}
  {status.devices.map(d=><div key={d.deviceId} className="entry"><strong>{d.label}</strong> · {d.permission} · {d.revokedAt?'revogado':'autorizado'} {!d.revokedAt&&<button disabled={busy} onClick={()=>{if(window.confirm('Revogar este dispositivo?'))run(()=>apiFetch(path,token,{action:'revoke',deviceId:d.deviceId,expectedRevision:d.revision,confirm:true}));}}>Revogar</button>}</div>)}
  </>}</>}
  <button disabled={busy} onClick={()=>run(reload)}>Atualizar estado</button>
  <p role="status" className="meta">{message}</p>
 </section>;
}
