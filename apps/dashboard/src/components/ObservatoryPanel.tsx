import React,{useEffect,useState} from 'react';
import {dashboardApi,type ObservatorySummary} from '../api';
export function ObservatoryPanel({project,token,onError}:{project:string;token:string;onError:(s:string)=>void}){
 const [summary,setSummary]=useState<ObservatorySummary|null>(null),[busy,setBusy]=useState(false);
 useEffect(()=>{const c=new AbortController();setSummary(null);void dashboardApi.observatory(project,token,c.signal).then(v=>{if(!c.signal.aborted)setSummary(v)}).catch(e=>{if(!c.signal.aborted)onError(String(e))});return()=>c.abort()},[project,token]);
 async function action(fn:()=>Promise<unknown>){setBusy(true);try{await fn();setSummary(await dashboardApi.observatory(project,token))}catch(e){onError(String(e))}finally{setBusy(false)}}
 return <section className="entry">
 <div className="entry-head"><strong>Observatório — modelos</strong><span className="badge">host não verificado</span></div>
 <p className="meta">Coleta opcional de identificadores de invocação e nomes de modelos fornecidos pelo hook local. Não registra prompts, respostas, argumentos de ferramentas, tokens nem cotas.</p>
 {summary&&<><label><input type="checkbox" checked={summary.enabled} disabled={busy} onChange={e=>void action(()=>dashboardApi.setObservatory(project,token,e.target.checked))}/> Permitir observação de invocações neste projeto</label>
 <p className="meta">Invocações identificáveis: {summary.identifiedInvocations} · observações sem ID: {summary.unidentifiedObservations} · conflitos de modelo: {summary.conflictingModelInvocations??0}.</p>
 {summary.models.map(m=><p className="meta" key={m.modelName??'unknown'}>{m.modelName??'Modelo desconhecido ou conflitante'}: {m.count}</p>)}
 <p className="meta">Tokens: indisponíveis. Cota: indisponível. Sem atribuição automática de consumo a missões; contagens são descritivas, não avaliação de desempenho.</p>
 <div className="btn-row"><button disabled={busy} onClick={()=>void action(async()=>{})}>Atualizar observações</button><button disabled={busy} onClick={()=>{if(window.confirm('Excluir observações de invocação deste projeto?'))void action(()=>dashboardApi.purgeObservatory(project,token))}}>Excluir observações</button></div></>}
 </section>
}
