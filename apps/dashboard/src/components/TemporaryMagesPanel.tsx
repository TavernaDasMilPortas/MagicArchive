import React,{useEffect,useRef,useState} from 'react';
import {apiFetch,type MissionView} from '../api';

type Mage={temporaryId:string;state:string;effectiveState:string;revision:number;planVersion:number|null;planHash:string|null;paths:string[];competencies:string[];budget:{maxTasks:number;maxRuns:number;usedTasks:number;usedRuns:number;expiresAt:string|null};experiences:{experienceId:string;summary:string;evidenceRefs:string[];provenance?:string}[];ascensionProposal?:{targetPermanentId:string;reason:string;evidenceRefs:string[]}|null;ascensionApproval?:{targetPermanentId:string;requiresCanonicalMaterialization:boolean};reservationReceipts?:{delegationId:string;taskId:string}[]};
const labels:Record<string,string>={active:'Preparado',expired_observed:'Prazo expirado',archived:'Arquivado',ascension_proposed:'Ascensão proposta',ascension_approved:'Ascensão aprovada — materialização pendente',promotion_unverified:'Promoção histórica sem prova'};
function MageCard({mage,project,token,refresh,closed}:{mage:Mage;project:string;token:string;refresh:()=>void;closed:boolean}){
 const [reason,setReason]=useState(''),[target,setTarget]=useState(''),[refs,setRefs]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),available=[...new Set(mage.experiences.flatMap(x=>x.evidenceRefs))];
 async function act(path:string,extra:Record<string,unknown>={}){
  if(lock.current||!reason.trim())return;lock.current=true;setBusy(true);setError('');
  try{await apiFetch('/api/v1/temporary-mages/'+path+'?project='+encodeURIComponent(project),token,{temporaryId:mage.temporaryId,expectedRevision:mage.revision,reason:reason.trim(),...extra});setReason('');refresh()}
  catch(e){setError(e instanceof Error?e.message:String(e))}finally{lock.current=false;setBusy(false)}
 }
 const archivable=['active','ascension_proposed','ascension_approved'].includes(mage.state);
 return <article className="entry"><div className="entry-head"><strong>{mage.temporaryId}</strong><span className="badge">{labels[mage.effectiveState]??mage.effectiveState}</span></div>
  <p className="meta">Plano v{mage.planVersion??'—'} · revisão {mage.revision} · referência cooperativa, sem execução nativa comprovada.</p>
  <p>Escopo: {mage.paths.join(', ')}</p>
  <p className="meta">Tarefas reservadas {mage.budget.usedTasks}/{mage.budget.maxTasks} · reservas {mage.budget.usedRuns}/{mage.budget.maxRuns}{mage.budget.expiresAt?' · prazo '+new Date(mage.budget.expiresAt).toLocaleString():''}</p>
  {mage.reservationReceipts?.length?<details><summary>Reservas registradas ({mage.reservationReceipts.length})</summary>{mage.reservationReceipts.map(x=><p key={x.delegationId}>{x.taskId} · {x.delegationId}</p>)}</details>:null}
  <details><summary>Experiências preservadas ({mage.experiences.length})</summary>{mage.experiences.map(x=><div key={x.experienceId}><p>{x.summary}</p><p className="meta">{x.provenance==='core_task_receipts_not_native_attribution'?'Recibos de tarefa verificados pelo Core; autoria nativa não comprovada.':'Relato sem prova de execução.'} · {x.evidenceRefs.join(', ')}</p></div>)}</details>
  {mage.ascensionProposal&&<p>Ascensão: {mage.ascensionProposal.targetPermanentId} — {mage.ascensionProposal.reason}</p>}
  {mage.ascensionApproval&&<p role="status">Decisão humana registrada. A definição permanente ainda deve passar por materialização e ativação canônicas.</p>}
  {error&&<p role="alert">{error}</p>}
  {!closed&&(archivable||(['active','archived'].includes(mage.state)&&available.length>0))&&<details><summary>Decisões sobre este mago</summary>
    <label>Motivo<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label>
    {archivable&&<button disabled={busy||!reason.trim()} onClick={()=>void act('archive')}>Arquivar referência</button>}
    {mage.state==='ascension_proposed'&&<button disabled={busy||!reason.trim()} onClick={()=>void act('ascension/approve')}>Aprovar proposta de ascensão</button>}
    {['active','archived'].includes(mage.state)&&available.length>0&&<div><label>ID permanente pretendido<input value={target} onChange={e=>setTarget(e.target.value)}/></label>{available.map(ref=><label key={ref} style={{display:'block'}}><input type="checkbox" checked={refs.includes(ref)} onChange={e=>setRefs(old=>e.target.checked?[...old,ref]:old.filter(x=>x!==ref))}/>{ref}</label>)}<button disabled={busy||!reason.trim()||!target.trim()||!refs.length} onClick={()=>void act('ascension/propose',{targetPermanentId:target.trim(),evidenceRefs:refs})}>Propor ascensão supervisionada</button></div>}
  </details>}
 </article>
}
export function TemporaryMagesPanel({project,token,mission}:{project:string;token:string;mission:MissionView}){
 const [items,setItems]=useState<Mage[]>([]),[refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[paths,setPaths]=useState(''),[reason,setReason]=useState(''),[tasks,setTasks]=useState(1),[runs,setRuns]=useState(2);
 const lock=useRef(false),requestId=useRef<string|null>(null);
 const suffix='?project='+encodeURIComponent(project),reload=()=>setRefresh(n=>n+1),closed=['archived','validated'].includes(mission.state);
 useEffect(()=>{const c=new AbortController();setLoading(true);void apiFetch<{items:Mage[]}>('/api/v1/temporary-mages'+suffix+'&missionId='+encodeURIComponent(mission.missionId),token,undefined,c.signal).then(x=>{if(!c.signal.aborted)setItems(x.items)}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:String(e))}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[suffix,token,mission.missionId,mission.revision,refresh]);
 async function prepare(){if(lock.current||!paths.trim()||!reason.trim())return;lock.current=true;setBusy(true);setError('');if(!requestId.current)requestId.current='temp-'+crypto.randomUUID();try{await apiFetch('/api/v1/temporary-mages'+suffix,token,{temporaryId:requestId.current,missionId:mission.missionId,paths:paths.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),budget:{maxTasks:tasks,maxRuns:runs},reason:reason.trim()});requestId.current=null;setPaths('');setReason('');reload()}catch(e){setError((e instanceof Error?e.message:String(e))+' — atualize antes de repetir.')}finally{lock.current=false;setBusy(false)}}
 return <section className="entry" aria-label="Magos temporários"><div className="entry-head"><strong>Magos temporários</strong><button disabled={loading||busy} onClick={reload}>Atualizar</button></div>
 <p className="meta">Definições vinculadas ao plano, com escopo e limites de reservas cooperativas. Não é controle de cotas de IA nem lançamento de agentes.</p>
 {loading&&<p role="status">Consultando referências temporárias…</p>}{error&&<p role="alert">{error}</p>}
 {!loading&&!items.length&&!error&&<p>Nenhuma definição temporária registrada.</p>}
 {!closed&&!!mission.plan&&['planned','executing','review'].includes(mission.state)&&<details><summary>Preparar mago temporário</summary>
  <label>Caminhos específicos (um por linha)<textarea value={paths} onChange={e=>{setPaths(e.target.value);requestId.current=null}}/></label>
  <label>Objetivo e motivo<textarea value={reason} maxLength={500} onChange={e=>{setReason(e.target.value);requestId.current=null}}/></label>
  <label>Máximo de tarefas<input type="number" min={1} max={20} value={tasks} onChange={e=>{setTasks(Number(e.target.value));requestId.current=null}}/></label>
  <label>Máximo de reservas<input type="number" min={1} max={10} value={runs} onChange={e=>{setRuns(Number(e.target.value));requestId.current=null}}/></label>
  <button disabled={busy||!paths.trim()||!reason.trim()||!Number.isInteger(tasks)||tasks<1||tasks>20||!Number.isInteger(runs)||runs<1||runs>10} onClick={()=>void prepare()}>Registrar referência temporária</button></details>}
 {items.map(mage=><MageCard key={mage.temporaryId+':'+mage.revision} mage={mage} project={project} token={token} refresh={reload} closed={closed}/>)}</section>
}
