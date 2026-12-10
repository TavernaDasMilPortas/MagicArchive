import React,{useEffect,useRef,useState} from 'react';
import {apiFetch,dashboardApi,type MissionView,type MissionResume,type MissionQuestionView,type CriterionResult} from '../api';
import {MissionCouncilPanel} from './MissionCouncilPanel';
import {MissionOraclePanel} from './MissionOraclePanel';
import {TemporaryMagesPanel} from './TemporaryMagesPanel';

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
function TaskAcceptanceForm({taskId,mission,project,token,onChange}:{taskId:string;mission:MissionView;project:string;token:string;onChange:()=>Promise<void>}){
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false),retry=useRef<{body:string;key:string}|null>(null);
 const submit=async()=>{
  if(lock.current||!reason.trim()||!mission.plan||mission.planVersion===null)return;
  const input={expectedRevision:mission.revision,expectedPlanVersion:mission.planVersion,expectedPlanHash:mission.plan.hash,taskId,reason:reason.trim()};
  const body=JSON.stringify(input);if(retry.current?.body!==body)retry.current={body,key:crypto.randomUUID()};
  lock.current=true;setBusy(true);setError('');
  try{await dashboardApi.acceptTask(project,token,mission.missionId,input,retry.current.key);retry.current=null;setReason('');await onChange();}catch(e){setError(String(e));}finally{lock.current=false;setBusy(false)}
 };
 return <details><summary>Homologar esta tarefa</summary><p className="meta">O Core revalida todos os recibos desta tarefa. Libera dependências do plano atual, não autoriza escrita nem homologa a missão inteira.</p><label>Motivo da homologação<textarea value={reason} maxLength={1000} disabled={busy} onChange={e=>setReason(e.target.value)}/></label><button className="btn-gold" disabled={busy||!reason.trim()} onClick={()=>void submit()}>Confirmar aceite da tarefa</button>{error&&<p role="alert">{error}</p>}</details>;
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
  {details&&details.mission.missionId===selected&&(()=>{
   const baselineMatches=details.diagnostics?.baselineMatches??!details.baselineChanged;
   const gates=details.diagnostics?.closureGates;
   const canValidate=gates?.canValidate??(['implemented','review'].includes(details.mission.state)&&!(details.blockingTaskIds??[]).length);
   const canArchive=gates?.canArchive??(details.mission.state!=='archived'&&details.mission.state!=='executing');
   const pendingHumanCount=gates?.pendingHumanCriteria?.length??0;
   const recordManual=async(taskId:string,criterionId:string,outcome:'passed'|'failed')=>{
    const notes=window.prompt(`Observação da validação manual (${outcome==='passed'?'passou':'falhou'})`);
    if(!notes?.trim())return;
    const ref=window.prompt('Referência de evidência (opcional)');
    setBusy(true);
    try{
     await dashboardApi.recordManualEvidence(project,token,details.mission.missionId,{
      expectedRevision:details.mission.revision,
      planVersion:details.mission.planVersion??0,
      taskId,
      criterionId,
      outcome,
      notes:notes.trim(),
      evidenceRefs:ref?.trim()?[ref.trim()]:[]
     },crypto.randomUUID());
     await Promise.all([load(details.mission.missionId),refresh()]);
    }catch(e){onError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}
   };
   const validateMission=async(acceptAllHumanCriteria=false)=>{
    const reason=window.prompt(acceptAllHumanCriteria?'Motivo da homologação humana e aceite dos critérios humanos pendentes':'Motivo da homologação humana da missão');
    if(!reason?.trim())return;
    const ref=window.prompt('Referência de evidência (opcional)');
    setBusy(true);
    try{
     await dashboardApi.validateMission(project,token,details.mission.missionId,{
      expectedRevision:details.mission.revision,
      ...(details.mission.planVersion!==null?{expectedPlanVersion:details.mission.planVersion}:{}),
      ...(details.mission.plan?.hash?{expectedPlanHash:details.mission.plan.hash}:{}),
      ...(acceptAllHumanCriteria?{acceptAllHumanCriteria:true}:{}),
      reason:reason.trim(),
      evidenceRefs:ref?.trim()?[ref.trim()]:[]
     },crypto.randomUUID());
     await Promise.all([load(details.mission.missionId),refresh()]);
    }catch(e){onError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}
   };
   const archiveMission=async()=>{
    const reason=window.prompt('Motivo para arquivar esta missão');
    if(!reason?.trim())return;
    setBusy(true);
    try{
     await dashboardApi.transitionMission(project,token,details.mission.missionId,{
      expectedRevision:details.mission.revision,
      targetState:'archived',
      reason:reason.trim()
     },crypto.randomUUID());
     await Promise.all([load(details.mission.missionId),refresh()]);
    }catch(e){onError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}
   };
   return <div className="entry">
    <div className="entry-head"><strong>{details.mission.objective}</strong><span className="badge">{details.mission.state}</span></div>
    <p className="meta">ID: {details.mission.missionId} · revisão {details.mission.revision} · plano v{details.mission.planVersion??0}</p>
    <p className="meta">{baselineMatches?'Baseline observado coincide com o plano.':'Baseline diferente ou desconhecido: revise antes de executar.'} ({details.liveBaseline.status}{details.liveBaseline.commit?' · '+details.liveBaseline.commit.slice(0,12):''}{details.liveBaseline.reason?' · '+details.liveBaseline.reason:''})</p>
    <p className="meta">Sessões declaradas: {details.bindings.filter(b=>b.state==='active').length} · tarefas bloqueadas: {(details.blockingTaskIds??[]).join(', ')||'nenhuma'}</p>
    {gates&&<p className="meta">Gates de encerramento: run {gates.runFinished?'encerrado':'em aberto'} · pendentes humanos {gates.pendingHumanCriteria?.length??0} · pendentes técnicos {gates.pendingTechnicalCriteria?.length??0} · falhos {(gates.failedHumanCriteria?.length??0)+(gates.failedTechnicalCriteria?.length??0)} · próxima ação: {gates.nextAction}</p>}
    <MissionOraclePanel project={project} token={token} mission={details.mission} refreshKey={JSON.stringify([details.blockingTaskIds,details.acceptedTaskIds,details.baselineChanged])}/>
    <TemporaryMagesPanel key={details.mission.missionId} project={project} token={token} mission={details.mission}/>
    {details.mission.humanHomologation?.approved&&<p className="meta">Homologação humana: aprovada por {details.mission.humanHomologation.actor} ({details.mission.humanHomologation.reason})</p>}
    {details.mission.archive&&<p className="meta">Arquivo oficial: {details.mission.archive.closureKind} (origem: {details.mission.archive.archivedFromState})</p>}
    <div className="btn-row">
     <button disabled={busy} onClick={()=>void load(details.mission.missionId).catch(e=>onError(String(e)))}>Atualizar missão</button>
     {canValidate&&pendingHumanCount===0&&<button disabled={busy} className="btn-gold" onClick={()=>void validateMission(false)}>Validar missão (Homologação humana)</button>}
     {canValidate&&pendingHumanCount>0&&<button disabled={busy} onClick={()=>void validateMission(true)}>Homologar + aceitar {pendingHumanCount} critério(s) humano(s)</button>}
     {canArchive&&<button disabled={busy} onClick={()=>void archiveMission()}>Arquivar missão</button>}
    </div>
    {details.mission.plan?.tasks.map(t=>{
     const accepted=(details.acceptedTaskIds??[]).includes(t.id),blocked=(details.blockingTaskIds??[]).includes(t.id),predecessorsReady=t.dependsOn.every(d=>(details.acceptedTaskIds??[]).includes(d));
     const criteriaReady=t.criteria.every(c=>c.type==='technical'?results.find(r=>r.planVersion===details.mission.planVersion&&r.taskId===t.id&&r.criterionId===c.id)?.accepted===true:(details.mission.manualEvidence??[]).filter(m=>m.planVersion===details.mission.planVersion&&m.taskId===t.id&&m.criterionId===c.id).at(-1)?.outcome==='passed');
     const canAccept=baselineMatches&&!accepted&&!blocked&&predecessorsReady&&criteriaReady&&['review','implemented'].includes(details.mission.state);
     return <div key={t.id} className="entry"><strong>{t.title}</strong><p className="meta">Peso {Math.round(t.weight*100)}% · dependências: {(t.dependsOn??[]).join(', ')||'nenhuma'}</p><p className="meta">{accepted?'Aceite atual verificado pelo Core':blocked?'Bloqueada por decisão pendente':!predecessorsReady?'Aguardando aceite das predecessoras':criteriaReady?'Critérios registrados; aguarda aceite do criador':'Aguardando evidências dos critérios'}</p>{t.criteria.map(c=>{
     const tech=results.find(r=>r.planVersion===details.mission.planVersion&&r.taskId===t.id&&r.criterionId===c.id);
     const manual=(details.mission.manualEvidence??[]).filter(m=>m.planVersion===details.mission.planVersion&&m.taskId===t.id&&m.criterionId===c.id);
     const lastManual=manual.at(-1);
     const techLabel=tech?(tech.accepted?'resultado técnico positivo':'resultado técnico negativo'):'sem resultado técnico';
     const manualLabel=lastManual?`evidência manual: ${lastManual.outcome==='passed'?'passou':'falhou'} (${lastManual.notes})`:'sem evidência manual';
     return <div key={c.id} style={{marginTop:6}}>
      <p className="meta">{c.type==='human'?'Humano':'Técnico'}: {c.description} · {techLabel} · {manualLabel}</p>
      {c.type==='human'&&baselineMatches&&!['archived','validated'].includes(details.mission.state)&&details.mission.planVersion!==null&&(
       <div className="btn-row">
        <button disabled={busy} onClick={()=>void recordManual(t.id,c.id,'passed')}>Validar critério manual (Passou)</button>
        <button disabled={busy} onClick={()=>void recordManual(t.id,c.id,'failed')}>Registrar falha manual</button>
       </div>
      )}
     </div>;
    })}{canAccept&&<TaskAcceptanceForm taskId={t.id} mission={details.mission} project={project} token={token} onChange={async()=>{await Promise.all([load(details.mission.missionId),refresh()])}}/>}</div>})}
    <p className="meta">Resultados históricos não equivalem a validação da missão; promoção bloqueada até revisão independente.</p>
    <MissionCouncilPanel key={details.mission.missionId+':'+(details.mission.planVersion??0)} project={project} token={token} mission={details.mission} onMissionChange={()=>{void load(details.mission.missionId).catch(e=>onError(String(e)))}}/>
    {details.questions.items.map(q=><DecisionCard key={q.questionId+':'+q.revision} q={q} project={project} token={token} onChange={()=>load(details.mission.missionId)} onError={onError}/>)}
    {details.questions.nextCursor&&<button onClick={async()=>{try{const page=await dashboardApi.missionQuestions(project,token,details.mission.missionId,details.questions.nextCursor!);setDetails(old=>old&&old.mission.missionId===details.mission.missionId?{...old,questions:{items:[...old.questions.items,...page.items],nextCursor:page.nextCursor}}:old)}catch(e){onError(String(e))}}}>Mais consultas</button>}
   </div>;
  })()}
 </section>
}
