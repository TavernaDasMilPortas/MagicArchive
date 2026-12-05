import React,{useEffect,useRef,useState} from 'react';
type Release={tag:string;version:string;notes:string;size:number;channel:string};
type Job={id:string;from:string;to:string;phase:string;message?:string;hostReviewRequired?:boolean};
type Status={version:string;job:Job|null;reason:string|null;activeMissions:boolean};
const active=new Set(['downloading','verifying','ready','stopping','backing_up','installing','restarting']);
const labels:Record<string,string>={downloading:'Baixando a nova edição',verifying:'Verificando integridade',ready:'Aguardando encerramento seguro',stopping:'Fechando os portões',backing_up:'Salvando o acervo',installing:'Instalando arquivos',restarting:'Reabrindo a biblioteca',completed:'Nova edição instalada',rolled_back:'Versão anterior restaurada',failed:'Atualização não realizada',cancelled:'Atualização cancelada',recovery_required:'Recuperação manual necessária'};
export function UpdateCenter({token}:{token:string}){
 const [channel,setChannel]=useState(()=>localStorage.getItem('ma-update-channel')==='experimental'?'experimental':'stable');
 const [auto,setAuto]=useState(()=>localStorage.getItem('ma-update-auto')!=='off');
 const [version,setVersion]=useState('');
 const [available,setAvailable]=useState<Release|null>(null);
 const [reason,setReason]=useState<string|null>(null);
 const [job,setJob]=useState<Job|null>(null);
 const [missions,setMissions]=useState(false);
 const [open,setOpen]=useState(()=>Boolean(sessionStorage.getItem('ma-update-completed')));
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const modal=useRef<HTMLDialogElement>(null);
 const request=async(path:string,body?:unknown)=>{
  const res=await fetch('/api/update/'+path,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(35000),cache:'no-store'});
  const value=await res.json();if(!res.ok)throw Error(value.error??'Falha na atualização');return value;
 };
 const check=async(notify:boolean)=>{
  setBusy(true);setError('');
  try{const s=await request('status') as Status;setVersion(s.version);setMissions(s.activeMissions);setJob(s.job);if(s.reason){setReason(s.reason);return;}
   const x=await request('check?channel='+channel);setAvailable(x.available);setReason(x.reason);
   if(notify&&x.available&&sessionStorage.getItem('ma-dismissed-release')!==x.available.tag)setOpen(true);
  }catch(e){if(!notify)setError(String((e as Error).message));}finally{setBusy(false);}
 };
 useEffect(()=>{let stop=false;const poll=async()=>{
  try{const s=await request('status') as Status;if(stop)return;setVersion(s.version);setMissions(s.activeMissions);setJob(s.job);
   if(s.job&&active.has(s.job.phase)){sessionStorage.setItem('ma-update-job',s.job.id);setOpen(true);}
   if(s.job?.phase==='completed'&&s.version===s.job.to&&sessionStorage.getItem('ma-update-job')===s.job.id){
    sessionStorage.removeItem('ma-update-job');sessionStorage.setItem('ma-update-completed',s.job.to);window.location.reload();
   }
   if(s.job&&['failed','cancelled','rolled_back','recovery_required'].includes(s.job.phase)&&sessionStorage.getItem('ma-update-job')===s.job.id){sessionStorage.removeItem('ma-update-job');setOpen(true);}
  }catch{/* Service can be offline while the independent updater runs. Keep dialog open. */}
 };void poll();const timer=window.setInterval(poll,2500);return()=>{stop=true;clearInterval(timer);};},[token]);
 useEffect(()=>{if(!auto)return;void check(true);const timer=window.setInterval(()=>void check(true),15*60*1000);return()=>clearInterval(timer);},[token,channel,auto]);
 useEffect(()=>{if(open&&!modal.current?.open)modal.current?.showModal();if(!open&&modal.current?.open)modal.current?.close();},[open]);
 const updating=!!job&&active.has(job.phase);
 const dismiss=()=>{if(updating)return;if(available)sessionStorage.setItem('ma-dismissed-release',available.tag);sessionStorage.removeItem('ma-update-completed');setOpen(false);};
 const apply=async()=>{if(!available)return;setBusy(true);setError('');try{const r=await request('apply',{channel,tag:available.tag});setJob(r.job);sessionStorage.setItem('ma-update-job',r.job.id);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const completed=sessionStorage.getItem('ma-update-completed');
 return <><button className="update-entry" type="button" onClick={()=>{setOpen(true);void check(false);}}>Edições {version?'v'+version:''}{available?' · nova':''}</button>
 <dialog ref={modal} className="update-dialog" onCancel={e=>{e.preventDefault();dismiss();}} aria-labelledby="update-title">
 <h2 id="update-title">Carta de uma nova edição</h2><p>MagicArchive {version?'v'+version:''}</p>
 {completed&&<p>Biblioteca atualizada para v{completed}. Reabra o Antigravity se precisar atualizar a instalação nativa do plugin. Seus artefatos permanecem; use a Fundação para revisar melhorias no gerador.</p>}
 {!updating&&<><label>Canal <select value={channel} onChange={e=>{setChannel(e.target.value);localStorage.setItem('ma-update-channel',e.target.value);setAvailable(null);}}><option value="stable">Estável</option><option value="experimental">Experimental</option></select></label><label className="update-option"><input type="checkbox" checked={auto} onChange={e=>{setAuto(e.target.checked);localStorage.setItem('ma-update-auto',e.target.checked?'on':'off');}}/> Verificar automaticamente</label></>}
 {reason&&<p>{reason}</p>}
 {job&&<p role="status">{labels[job.phase]??job.phase} {job.from} → {job.to}. {job.message??''}</p>}
 {updating&&<p>O navegador permanece aberto; a reconexão e a recarga serão automáticas após a nova versão responder. Não feche o processo atualizador.</p>}
 {!updating&&available&&<><h3>v{available.version} · {available.channel}</h3><p>{(available.size/1048576).toFixed(1)} MB</p><pre>{available.notes||'Consulte as notas da edição.'}</pre><p>Atualizar não altera skills, grimórios ou a planta. O backup de dados é criado antes da instalação.</p><button type="button" className="btn-gold" disabled={busy||missions} onClick={()=>void apply()}>Atualizar biblioteca</button>{missions&&<p>Encerre as missões ativas para continuar.</p>}</>}
 {error&&<p role="alert">{error}</p>}
 {!updating&&<div className="entry-actions"><button type="button" disabled={busy} onClick={()=>void check(false)}>{busy?'Consultando…':'Verificar versões'}</button><button type="button" onClick={dismiss}>Fechar</button></div>}
 </dialog></>;
}
