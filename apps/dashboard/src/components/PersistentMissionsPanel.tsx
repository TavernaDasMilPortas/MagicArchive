import React,{useEffect,useRef,useState} from 'react';
import {apiFetch,dashboardApi,type MissionView,type MissionResume,type MissionQuestionView,type CriterionResult} from '../api';

function DecisionCard({q,project,token,onChange,onError}:{q:MissionQuestionView;project:string;token:string;onChange:()=>Promise<void>;onError:(s:string)=>void}){
 const [choice,setChoice]=useState(q.recommendation);
 const [notes,setNotes]=useState('');
 const [busy,setBusy]=useState(false);
 const retry=useRef<{body:string;key:string}|null>(null);
 const canAnswer=!q.stale&&!q.expired&&['open','deferred'].includes(q.state);
 const submit=async(action:'choose'|'defer')=>{
  setBusy(true);
  try{
   const selected=action==='choose'?choice:null,body=JSON.stringify([q.revision,q.planVersion,action,selected,notes]);
   if(retry.current?.body!==body)retry.current={body,key:crypto.randomUUID()};
   await dashboardApi.answerMissionQuestion(project,token,q,action,selected,notes,retry.current.key);
   retry.current=null;await onChange();
  }catch(e){onError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}
 };
 return <section className="entry">
  <div className="entry-head"><strong>Consulta ao criador</strong><span className="badge">{q.stale?'histórica':q.expired?'expirada':q.state}</span></div>
  <p>{q.context}</p><p className="meta">Plano v{q.planVersion} · {q.blocking?'bloqueia tarefa '+q.taskId+' e dependentes':'não bloqueante'}{q.supersedesQuestionId?' · reemitida após revisão':''}</p>
  {q.options.map(o=><label key={o.id} style={{display:'block',marginBottom:8}}><input type="radio" name={'choice-'+q.questionId} checked={choice===o.id} disabled={!canAnswer||busy} onChange={()=>setChoice(o.id)}/> <strong>{o.label}</strong>{o.id===q.recommendation?' (recomendado)':''}<p className="meta">{o.impact}</p></label>)}
  {q.answer&&<p className="meta">Resposta do criador: {q.answer.choiceId??'adiada'}{q.answer.notes?' · '+q.answer.notes:''}. Não constitui validação técnica.</p>}
  {canAnswer&&<><label htmlFor={'notes-'+q.questionId}>Observações</label><textarea id={'notes-'+q.questionId} value={notes} maxLength={2000} onChange={e=>setNotes(e.target.value)}/><div className="btn-row"><button disabled={busy} onClick={()=>void submit('choose')}>Confirmar escolha</button><button disabled={busy} onClick={()=>void submit('defer')}>Adiar</button></div></>}
 </section>
}
export function PersistentMissionsPanel({project,token,onError}:{project:string;token:string;onError:(s:string)=>void}){
 const [items,setItems]=useState<MissionView[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [selected,setSelected]=useState<string|null>(null),[details,setDetails]=useState<MissionResume|null>(null),[results,setResults]=useState<CriterionResult[]>([]);
 const [objective,setObjective]=useState(''),[included,setIncluded]=useState(''),[excluded,setExcluded]=useState(''),[busy,setBusy]=useState(false);
 const retry=useRef<{body:string;key:string}|null>(null);
 const selectedRef=useRef(selected);selectedRef.current=selected;
 const mounted=useRef(true);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const refresh=async(next?:string,signal?:AbortSignal)=>{
  const page=await dashboardApi.missions(project,token,next,signal);if(!mounted.current||signal?.aborted)return;
  setItems(old=>next?[...old,...page.items]:page.items);setCursor(page.nextCursor);
 };
 const load=async(id:string,signal?:AbortSignal)=>{
  const [m,r]=await Promise.all([dashboardApi.resumeMission(project,token,id,signal),dashboardApi.missionResults(project,token,id,signal)]);
  if(!mounted.current||signal?.aborted||selectedRef.current!==id)return;setDetails(m);setResults(r.items);
 };
 useEffect(()=>{const c=new AbortController();void refresh(undefined,c.signal).catch(e=>{if(!c.signal.aborted)onError(String(e))});return()=>c.abort()},[project,token]);
 useEffect(()=>{if(!selected)return;const c=new AbortController();setDetails(null);setResults([]);void load(selected,c.signal).catch(e=>{if(!c.signal.aborted)onError(String(e))});return()=>c.abort()},[selected,project,token]);
 const create=async()=>{
  const paths=(s:string)=>s.split('\n').map(p=>p.trim()).filter(Boolean),scope={included:paths(included),excluded:paths(excluded)};
  const body=JSON.stringify([objective,scope]);if(retry.current?.body!==body)retry.current={body,key:crypto.randomUUID()};
  setBusy(true);try{const m=await dashboardApi.createMission(project,token,objective,scope,retry.current.key);retry.current=null;if(!mounted.current)return;setObjective('');setSelected(m.missionId);await refresh()}catch(e){onError(String(e))}finally{setBusy(false)}
 };
 const [handoff,setHandoff]=useState<{missionId:string;missionRevision:number;handoffId:string;prompt:string;state:string}|null>(null),[handoffStatus,setHandoffStatus]=useState('');
 const handoffPath=(id:string)=>'/api/v1/missions/'+encodeURIComponent(id)+'/handoff?project='+encodeURIComponent(project);
 const preparePrompt=async(m:MissionView)=>{setBusy(true);setHandoff(null);setHandoffStatus('');try{
  const prepared=await apiFetch<NonNullable<typeof handoff>>(handoffPath(m.missionId),token);
  if(mounted.current){setHandoff(prepared);setHandoffStatus('Preparado; não enviado ao host.')}
 }catch(e){if(mounted.current)onError(String(e))}finally{if(mounted.current)setBusy(false)}};
 const copyPrompt=async()=>{if(!handoff)return;setBusy(true);try{
  await navigator.clipboard.writeText(handoff.prompt);
  if(!mounted.current)return;
  setHandoffStatus('Copiado localmente; registrando recibo.');
  try{await apiFetch(handoffPath(handoff.missionId),token,{expectedRevision:handoff.missionRevision,expectedHandoffId:handoff.handoffId,action:'copied'},undefined,'POST',crypto.randomUUID());if(mounted.current)setHandoffStatus('Copiado; recibo registrado. Não enviado nem confirmado pelo host.')}
  catch(e){if(mounted.current)setHandoffStatus('Copiado localmente; recibo não confirmado: '+String(e))}
 }catch(e){if(mounted.current)setHandoffStatus('Cópia não confirmada: '+String(e))}finally{if(mounted.current)setBusy(false)}};
 return <section className="entry">
  <div className="entry-head"><strong>Missões persistentes</strong><span className="badge">Companion · experimental</span></div>
  <p className="meta">Marcos independentes do chat. O comando nativo /mission ainda não foi verificado no host.</p>
  <details><summary>Criar missão</summary>
   <label htmlFor="new-mission-objective">Objetivo</label><textarea id="new-mission-objective" value={objective} maxLength={2000} onChange={e=>setObjective(e.target.value)}/>
   <label htmlFor="new-mission-included">Escopo incluído (um caminho relativo por linha)</label><textarea id="new-mission-included" value={included} onChange={e=>setIncluded(e.target.value)} placeholder="Assets/Scripts"/>
   <label htmlFor="new-mission-excluded">Escopo excluído (opcional)</label><textarea id="new-mission-excluded" value={excluded} onChange={e=>setExcluded(e.target.value)}/>
   <button disabled={busy||!objective.trim()||!included.trim()} onClick={()=>void create()}>Criar marco</button>
  </details>
  <button disabled={busy} onClick={()=>void refresh().catch(e=>onError(String(e)))}>Atualizar lista</button>
  {items.map(m=><div className="entry" key={m.missionId}><strong>{m.objective}</strong><p className="meta">{m.state} · revisão {m.revision} · {m.parentMissionId?'submissão':'missão principal'}</p><button disabled={busy} onClick={()=>setSelected(m.missionId)}>Consultar</button> <button disabled={busy||m.state==='archived'} onClick={()=>void preparePrompt(m)}>Preparar prompt de retomada</button></div>)}
  {handoff&&<div className="entry"><strong>Prompt preparado · {handoff.missionId}</strong><p className="meta">Revisão {handoff.missionRevision} · sem autorização de execução</p><textarea readOnly value={handoff.prompt} rows={5} aria-label="Prompt de retomada"/><button disabled={busy} onClick={()=>void copyPrompt()}>Copiar prompt e registrar recibo</button><p role="status">{handoffStatus}</p></div>}
  {cursor&&<button onClick={()=>void refresh(cursor).catch(e=>onError(String(e)))}>Mais missões</button>}
  {details&&details.mission.missionId===selected&&<div className="entry">
   <div className="entry-head"><strong>{details.mission.objective}</strong></div>
   <p className="meta">ID: {details.mission.missionId} · plano v{details.mission.planVersion??0}</p>
   <p className="meta">{details.baselineChanged?'Baseline diferente ou desconhecido: revise antes de executar.':'Baseline observado coincide com o plano.'}</p>
   <p className="meta">Sessões declaradas: {details.bindings.filter(b=>b.state==='active').length} · tarefas bloqueadas: {details.blockingTaskIds.join(', ')||'nenhuma'}</p>
   <button onClick={()=>void load(details.mission.missionId).catch(e=>onError(String(e)))}>Atualizar missão</button>
   {details.mission.plan?.tasks.map(t=><div key={t.id} className="entry"><strong>{t.title}</strong><p className="meta">Peso {Math.round(t.weight*100)}% · dependências: {t.dependsOn.join(', ')||'nenhuma'}</p>{t.criteria.map(c=><p key={c.id} className="meta">{c.type==='human'?'Humano':'Técnico'}: {c.description} · {results.find(r=>r.planVersion===details.mission.planVersion&&r.taskId===t.id&&r.criterionId===c.id)?.accepted===true?'resultado histórico positivo':'sem resultado positivo registrado'}</p>)}</div>)}
   <p className="meta">Resultados históricos não equivalem a validação da missão; promoção bloqueada até revisão independente.</p>
   {details.questions.items.map(q=><DecisionCard key={q.questionId+':'+q.revision} q={q} project={project} token={token} onChange={()=>load(details.mission.missionId)} onError={onError}/>)}
   {details.questions.nextCursor&&<button onClick={async()=>{try{const page=await dashboardApi.missionQuestions(project,token,details.mission.missionId,details.questions.nextCursor!);setDetails(old=>old&&old.mission.missionId===details.mission.missionId?{...old,questions:{items:[...old.questions.items,...page.items],nextCursor:page.nextCursor}}:old)}catch(e){onError(String(e))}}}>Mais consultas</button>}
  </div>}
 </section>
}
