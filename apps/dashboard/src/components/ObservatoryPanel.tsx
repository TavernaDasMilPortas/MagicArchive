import React,{useEffect,useState} from 'react';
import {dashboardApi,apiFetch,type ObservatorySummary} from '../api';
export function ObservatoryPanel({project,token,onError}:{project:string;token:string;onError:(s:string)=>void}){
 const [summary,setSummary]=useState<ObservatorySummary|null>(null),[busy,setBusy]=useState(false),[refreshKey,setRefreshKey]=useState(0);
 useEffect(()=>{const c=new AbortController();setSummary(null);void dashboardApi.observatory(project,token,c.signal).then(v=>{if(!c.signal.aborted)setSummary(v)}).catch(e=>{if(!c.signal.aborted)onError(String(e))});return()=>c.abort()},[project,token]);
 async function action(fn:()=>Promise<unknown>){setBusy(true);try{await fn();setSummary(await dashboardApi.observatory(project,token));setRefreshKey(n=>n+1)}catch(e){onError(String(e))}finally{setBusy(false)}}
 return <section className="entry">
 <HonestMetricsView key={project} project={project} token={token} refreshKey={refreshKey}/>
 <AssistedQuotaPanel key={project} project={project} token={token}/>
 <div className="entry-head"><strong>Observatório — modelos</strong><span className="badge">host não verificado</span></div>
 <p className="meta">Coleta opcional de identificadores de invocação e nomes de modelos fornecidos pelo hook local. Não registra prompts, respostas, argumentos de ferramentas, tokens nem cotas.</p>
 {summary&&<><label><input type="checkbox" checked={summary.enabled} disabled={busy} onChange={e=>void action(()=>dashboardApi.setObservatory(project,token,e.target.checked))}/> Permitir observação de invocações neste projeto</label>
 <p className="meta">{summary.enabled ? <>Invocações identificáveis: {summary.identifiedInvocations} · observações sem ID: {summary.unidentifiedObservations} · conflitos de modelo: {summary.conflictingModelInvocations??'indisponível'}.</> : 'Coleta de invocações desativada; contagens indisponíveis.'}</p>
 {summary.models.map(m=><p className="meta" key={m.modelName??'unknown'}>{m.modelName??'Modelo desconhecido ou conflitante'}: {m.count}</p>)}
 <p className="meta">Consulte o resumo de métricas acima para distinguir registros e alegações não verificadas. Sem atribuição automática de consumo a missões; contagens são descritivas, não avaliação de desempenho.</p>
 <div className="btn-row"><button disabled={busy} onClick={()=>void action(async()=>{})}>Atualizar observações</button><button disabled={busy} onClick={()=>{if(window.confirm('Excluir observações de invocação deste projeto?'))void action(()=>dashboardApi.purgeObservatory(project,token))}}>Excluir observações</button></div></>}
 </section>
}

type HonestCounter={status:string;value:number|null;provenance?:string};
type HonestReport={
 schemaVersion:number;scope:string;telemetryOptIn:boolean|null;invocationOptIn:boolean|null;hostVerified:boolean;
 contextEconomy:Record<string,HonestCounter>;executionAndCorrections:Record<string,HonestCounter>;invocations:Record<string,HonestCounter>;
 tokens:HonestCounter;quota:{status:string;remaining:number|null;unit?:string};
};
const numberFormat=new Intl.NumberFormat('pt-BR');
function counterText(c:HonestCounter|undefined,unit=''){
 if(!c||!Number.isFinite(c.value)||typeof c.value!=='number')return 'Indisponível';
 if(c.status==='observed')return numberFormat.format(c.value)+unit;
 if(c.status==='reported_unverified')return numberFormat.format(c.value)+unit+' (relatado, não verificado)';
 return 'Indisponível';
}
function HonestMetricsView({project,token,refreshKey}:{project:string;token:string;refreshKey:number}){
 const [report,setReport]=useState<HonestReport|null>(null),[state,setState]=useState<'loading'|'legacy'|'ready'|'error'>('loading'),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setReport(null);setState('loading');
  void apiFetch<{observatoryReport?:HonestReport}>(`/api/metrics?project=${encodeURIComponent(project)}`,token,undefined,controller.signal)
   .then(v=>{if(controller.signal.aborted)return;const r=v.observatoryReport;if(r?.schemaVersion===1){setReport(r);setState('ready')}else setState('legacy')})
   .catch(()=>{if(!controller.signal.aborted)setState('error')});
  return()=>controller.abort();
 },[project,token,refreshKey,attempt]);
 return <section className="entry" aria-label="Resumo do Observatório">
  <div className="entry-head"><strong>Observatório — atividade registrada</strong><button disabled={state==='loading'} onClick={()=>setAttempt(n=>n+1)}>Atualizar resumo</button></div>
  <p className="meta">Histórico acumulado do projeto, não custo de uma missão específica. Sem estimar tokens por bytes.</p>
  {state==='loading'&&<p role="status">Carregando métricas…</p>}
  {state==='legacy'&&<p>Resumo V6 indisponível nesta versão do Core. Os controles existentes continuam funcionando.</p>}
  {state==='error'&&<p role="alert">Não foi possível carregar as métricas. Atualize o resumo para tentar novamente.</p>}
  {report&&<>
   <p className="meta">Coleta de métricas: {report.telemetryOptIn===true?'ativa':report.telemetryOptIn===false?'desativada':'indisponível'} · Host: {report.hostVerified?'verificado':'não verificado'}</p>
   <dl>
    <dt>Contexto entregue aos agentes</dt><dd>{counterText(report.contextEconomy?.contextBytesReturned,' bytes')}</dd>
    <dt>Leituras internas do Core</dt><dd>{counterText(report.contextEconomy?.internalCoreBytesRead,' bytes')}</dd>
    <dt>Consultas repetidas registradas</dt><dd>{counterText(report.contextEconomy?.redundantRetrievals)}</dd>
    <dt>Delegações registradas</dt><dd>{counterText(report.executionAndCorrections?.delegationCount)}</dd>
    <dt>Replanejamentos</dt><dd>{counterText(report.executionAndCorrections?.replanCount)}</dd>
    <dt>Correções observáveis</dt><dd>{counterText(report.executionAndCorrections?.correctionsTotal)}</dd>
    <dt>Verificações / falhas</dt><dd>{counterText(report.executionAndCorrections?.checkerRuns)} / {counterText(report.executionAndCorrections?.checkerFailures)}</dd>
    <dt>Invocações identificáveis (hook local)</dt><dd>{counterText(report.invocations?.identifiedInvocations)}</dd>
    <dt>Tokens</dt><dd>{counterText(report.tokens)}</dd>
    <dt>Cota do provedor</dt><dd>{report.quota?.status==='observed'&&typeof report.quota.remaining==='number'?numberFormat.format(report.quota.remaining)+' '+(report.quota.unit??''):'Indisponível; registros assistidos por grupo abaixo'}</dd>
   </dl>
  </>}
 </section>
}

type Quota={groupId:string;revision:number;remainingPercent:number;status:string;observedAt:string;expiresAt:string;models:string[];hostVersion:string};
function AssistedQuotaPanel({project,token}:{project:string;token:string}){
 const [items,setItems]=useState<Quota[]|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[group,setGroup]=useState(''),[version,setVersion]=useState(''),[percent,setPercent]=useState(''),[models,setModels]=useState(''),[observed,setObserved]=useState(''),[expiry,setExpiry]=useState('');
 const path='/api/v1/observatory/quota?project='+encodeURIComponent(project);
 useEffect(()=>{const c=new AbortController();void apiFetch<{items:Quota[]}>(path,token,undefined,c.signal).then(v=>{if(!c.signal.aborted)setItems(v.items)}).catch(e=>{if(!c.signal.aborted)setErr(String(e))});return()=>c.abort()},[path,token]);
 async function action(remove=false){setBusy(true);setErr('');try{if(remove){await apiFetch(path,token,undefined,undefined,'DELETE')}else{await apiFetch(path,token,{groupId:group,expectedRevision:items?.find(x=>x.groupId===group)?.revision??0,source:'assisted_ui_observation',hostVersion:version,observedAt:new Date(observed).toISOString(),expiresAt:new Date(expiry).toISOString(),remainingPercent:Number(percent),models:models.split(',').map(x=>x.trim()).filter(Boolean)})}setItems((await apiFetch<{items:Quota[]}>(path,token)).items)}catch(e){setErr(String(e))}finally{setBusy(false)}}
 return <section className="entry"><strong>Cota da conta · registro assistido</strong><p className="meta">Transcreva somente valores efetivamente exibidos na UI do host. Não é consulta à API, nem medição por projeto ou missão.</p>{err&&<p role="alert">{err}</p>}{items&&<>{items.map(q=><p key={q.groupId}>{q.groupId} · {q.status==='expired'?'expirado':q.remainingPercent+'% restantes (relatado)'} · observado {q.observedAt} · expira {q.expiresAt}</p>)}<form onSubmit={e=>{e.preventDefault();void action()}}><label>Grupo <input required value={group} onChange={e=>setGroup(e.target.value)}/></label><label>Versão do host <input required value={version} onChange={e=>setVersion(e.target.value)}/></label><label>Modelos (se conhecidos, separados por vírgula) <input value={models} onChange={e=>setModels(e.target.value)}/></label><label>Percentual restante <input type="number" required min="0" max="100" step="any" value={percent} onChange={e=>setPercent(e.target.value)}/></label><label>Observado em <input type="datetime-local" required value={observed} onChange={e=>setObserved(e.target.value)}/></label><label>Expiração observada <input type="datetime-local" required value={expiry} onChange={e=>setExpiry(e.target.value)}/></label><button disabled={busy} type="submit">Registrar observação</button></form><button disabled={busy} type="button" onClick={()=>{if(window.confirm('Excluir histórico local de cotas deste projeto?'))void action(true)}}>Excluir registros de cota</button></>}</section>
}
