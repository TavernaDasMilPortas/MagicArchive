import React,{useEffect,useRef,useState} from 'react';
import {apiFetch,type MissionView} from '../api';

type CouncilRequest={requestId:string;missionId:string;planVersion:number|null;planHash:string|null;taskId:string|null;blocking?:boolean;supersedesRequestId?:string;tier:string;state:string;revision:number;question:string;opinions:Array<{opinionId:string;authorId:string;recommendation:string;divergence?:string|null;effectiveProvenance:string;independentEvaluation:boolean}>;resolution?:{decision:string;reason:string;authority:string;acceptanceAuthorized:false}|null};
const tiers:Record<string,string>={consultation:'Consulta',assistance:'Auxílio',technical:'Técnico',supreme:'Supremo'};
const states:Record<string,string>={open:'Aberto',opinions_recorded:'Pareceres registrados',resolved:'Decidido',timed_out:'Expirado',blocked_insufficient_evidence:'Sem evidência suficiente',blocked_non_bypassable_gate:'Gate obrigatório bloqueado'};

function CouncilDecision({item,mission,project,token,onChange}:{item:CouncilRequest;mission:MissionView;project:string;token:string;onChange:()=>void}){
 const [refs,setRefs]=useState<string[]|null>(null),[chosen,setChosen]=useState<string[]>([]),[reason,setReason]=useState(''),[decision,setDecision]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const stale=item.planVersion!==mission.planVersion||item.planHash!==mission.plan?.hash;
 const closed=['archived','validated'].includes(mission.state);
 const canResolve=!stale&&!closed&&['open','opinions_recorded','blocked_insufficient_evidence'].includes(item.state);
 const suffix='?project='+encodeURIComponent(project),base='/api/v1/council/'+encodeURIComponent(item.requestId);
 useEffect(()=>{
  if(!canResolve)return;
  const controller=new AbortController();
  setRefs(null);setChosen([]);
  void apiFetch<{refs:string[];revision:number}>(base+'/evidence'+suffix,token,undefined,controller.signal)
   .then(v=>{if(!controller.signal.aborted&&v.revision===item.revision)setRefs(v.refs)})
   .catch(()=>{if(!controller.signal.aborted)setError('Não foi possível verificar as evidências. Atualize o Conselho.')});
  return()=>controller.abort();
 },[base,suffix,token,item.revision,canResolve]);
 const resolve=async(outcome:'resolved'|'blocked_insufficient_evidence')=>{
  if(lock.current||!reason.trim()||!decision.trim()||(outcome==='resolved'&&!chosen.length))return;
  lock.current=true;setBusy(true);setError('');
  try{await apiFetch(base+'/resolve'+suffix,token,{expectedRevision:item.revision,outcome,decision:decision.trim(),reason:reason.trim(),evidenceRefs:outcome==='resolved'?chosen:[]});onChange();}
  catch(e){setError(e instanceof Error?e.message:String(e));}finally{lock.current=false;setBusy(false);}
 };
 return <article className="entry">
  <div className="entry-head"><strong>{tiers[item.tier]??item.tier} · {states[item.state]??item.state}</strong></div>
  <p>{item.question}</p><p className="meta">Plano v{item.planVersion??'—'} · {item.taskId??'Missão inteira'}{item.blocking?' · bloqueia tarefa e dependentes até decisão fundamentada':''}{item.supersedesRequestId?' · reemitida após revisão de plano':''}{stale?' · plano histórico; reabra a consulta no plano atual':''}</p>
  {(item.opinions??[]).map(o=><details key={o.opinionId}><summary>{o.authorId} · {o.effectiveProvenance==='simulated_by_primary_agent'?'Autoavaliação':'Parecer sem independência comprovada'}</summary><p>{o.recommendation}</p>{o.divergence&&<p>Divergência: {o.divergence}</p>}</details>)}
  {item.resolution&&<p>Decisão registrada: {item.resolution.decision} · {item.resolution.reason}. Não autoriza homologação técnica.</p>}
  {error&&<p role="alert">{error}</p>}
  {canResolve&&<details><summary>Registrar decisão do criador</summary>
    <p className="meta">O Core valida os recibos do plano atual. Uma decisão do Conselho não libera escrita, promoção nem aceite de missão.</p>
    {refs===null?<p>Consultando recibos…</p>:refs.length===0?<p>Sem recibos atuais elegíveis. Registre evidências ou revise o plano antes de decidir.</p>:refs.map(ref=><label key={ref} style={{display:'block',overflowWrap:'anywhere'}}><input type="checkbox" checked={chosen.includes(ref)} disabled={busy} onChange={e=>setChosen(old=>e.target.checked?[...old,ref]:old.filter(x=>x!==ref))}/> {ref}</label>)}
    <label>Decisão<input value={decision} maxLength={1000} onChange={e=>setDecision(e.target.value)}/></label>
    <label>Motivo<textarea value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label>
    <div className="btn-row"><button disabled={busy||!decision.trim()||!reason.trim()||!chosen.length} onClick={()=>void resolve('resolved')}>Registrar decisão fundamentada</button><button disabled={busy||!decision.trim()||!reason.trim()} onClick={()=>void resolve('blocked_insufficient_evidence')}>Registrar falta de evidência</button></div>
  </details>}
 </article>;
}
export function MissionCouncilPanel({project,token,mission,onMissionChange}:{project:string;token:string;mission:MissionView;onMissionChange?:()=>void}){
 const [items,setItems]=useState<CouncilRequest[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[question,setQuestion]=useState(''),[tier,setTier]=useState('technical'),[taskId,setTaskId]=useState(''),[blocking,setBlocking]=useState(false),[busy,setBusy]=useState(false);
 const lock=useRef(false),requestId=useRef<string|null>(null);
 const suffix='?project='+encodeURIComponent(project);
 const reload=()=>setRefresh(n=>n+1);
 const changed=()=>{reload();onMissionChange?.()};
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');
  void apiFetch<{items:CouncilRequest[]}>('/api/v1/council'+suffix+'&missionId='+encodeURIComponent(mission.missionId),token,undefined,controller.signal)
   .then(v=>{if(!controller.signal.aborted)setItems(v.items)})
   .catch(e=>{if(!controller.signal.aborted){setItems([]);setError(e instanceof Error?e.message:String(e))}})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[project,token,mission.missionId,mission.revision,refresh,suffix]);
 const create=async()=>{
  if(lock.current||!mission.plan||!question.trim())return;
  lock.current=true;setBusy(true);setError('');
  if(!requestId.current)requestId.current=crypto.randomUUID();
  try{await apiFetch('/api/v1/council'+suffix,token,{requestId:requestId.current,tier,missionId:mission.missionId,...(taskId?{taskId}:{}),blocking:Boolean(blocking&&taskId&&tier!=='consultation'),requesterId:'local-user',question:question.trim()});requestId.current=null;setQuestion('');setBlocking(false);changed();}
  catch(e){setError((e instanceof Error?e.message:String(e))+' — atualize a lista antes de repetir.');}finally{lock.current=false;setBusy(false);}
 };
 const canOpen=!!mission.plan&&!['archived','validated'].includes(mission.state);
 return <section className="entry" aria-label="Conselho da missão">
  <div className="entry-head"><strong>Conselho da missão</strong><button disabled={loading||busy} onClick={reload}>Atualizar Conselho</button></div>
  <p className="meta">Consultas persistidas pelo Core. Uma consulta bloqueante impede novas reservas e a renovação das vigentes na tarefa e suas dependentes. Uma decisão não equivale a aceite técnico nem autorização de escrita.</p>
  {loading&&<p role="status">Consultando Conselho…</p>}{error&&<p role="alert">{error}</p>}
  {!loading&&!error&&!items.length&&<p>Nenhuma consulta registrada.</p>}
  {canOpen&&<details><summary>Abrir consulta</summary><label>Nível<select value={tier} onChange={e=>{setTier(e.target.value);requestId.current=null}}>{Object.entries(tiers).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label>Tarefa<select value={taskId} onChange={e=>{setTaskId(e.target.value);requestId.current=null}}><option value="">Missão inteira</option>{mission.plan?.tasks.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
   {taskId&&tier!=='consultation'&&<label><input type="checkbox" checked={blocking} disabled={busy} onChange={e=>{setBlocking(e.target.checked);requestId.current=null}}/> Bloquear a tarefa e suas dependentes até decisão fundamentada</label>}
   <label>Questão<textarea value={question} maxLength={1500} onChange={e=>{setQuestion(e.target.value);requestId.current=null}}/></label>
   <button disabled={busy||!question.trim()} onClick={()=>void create()}>Registrar consulta</button>
  </details>}
  {items.map(item=><CouncilDecision key={item.requestId+':'+item.revision} item={item} mission={mission} project={project} token={token} onChange={changed}/>)}
 </section>;
}
