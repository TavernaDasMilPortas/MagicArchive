import React,{useEffect,useState} from 'react';
import {apiFetch,type MissionView} from '../api';
type Planning={planVersion:number|null;planHash:string|null;adaptive:{topology:string;reasoning:string;risk:string;degradedReason:string|null;flow:string};modelRecommendations?:{taskId:string;tier:string;reasoning:string;modelId:string|null;selectionMode:string;selectionAuthorized:boolean}[];governor:{concurrency:{active:number;maxAllowed:number};paused:boolean;pauseReason:string|null};team:{assignments:{taskId:string;agentId:string;selectedMode:string}[];competencyGaps:{taskId:string;reason:string}[];unknownTaskIds:string[]};hostCapabilitiesVerified:boolean;executionAuthorized:boolean};
const tiers:Record<string,string>={economic:'Modelo rápido / leve',balanced:'Modelo equilibrado',strategic:'Modelo de raciocínio avançado'};
const topology:Record<string,string>={single:'Agente principal',specialist_sequential:'Especialistas em sequência',parallel_independent:'Paralelo independente',council_review:'Revisão pelo Conselho'};
export function MissionOraclePanel({project,token,mission,refreshKey}:{project:string;token:string;mission:MissionView;refreshKey?:string}){
 const [data,setData]=useState<Planning|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{const c=new AbortController();setData(null);setError('');setLoading(true);
  void apiFetch<{planning:Planning}>('/api/v1/orchestration?project='+encodeURIComponent(project)+'&missionId='+encodeURIComponent(mission.missionId),token,undefined,c.signal)
   .then(v=>{if(!c.signal.aborted){if(!v.planning)throw Error('Core não fornece projeção V6');setData(v.planning)}})
   .catch(e=>{if(!c.signal.aborted)setError(String(e))}).finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return()=>c.abort();
 },[project,token,mission.missionId,mission.revision,refresh,refreshKey]);
 const current=data&&data.planVersion===mission.planVersion&&data.planHash===(mission.plan?.hash??null)?data:null;
 return <section className="entry" aria-label="Oráculo de execução">
  <div className="entry-head"><strong>Oráculo e modelos</strong><button disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Atualizar recomendação</button></div>
  {loading&&<p role="status">Consultando o plano no Core…</p>}{error&&<p role="alert">{error}</p>}
  {data&&!current&&<p role="alert">Plano alterado. Atualize a missão.</p>}
  {current&&<><p><strong>{topology[current.adaptive.topology]??current.adaptive.topology}</strong> · risco {current.adaptive.risk}</p>
  <p className="meta">Plano v{current.planVersion??'—'} · {current.adaptive.reasoning} · {current.adaptive.flow}</p>
  {current.adaptive.degradedReason&&<p className="meta">{current.adaptive.degradedReason}</p>}
  <p>Reservas duráveis: {current.governor.concurrency.active}/{current.governor.concurrency.maxAllowed}</p>
  {current.governor.paused&&<p role="status">Recomendação de pausa: {current.governor.pauseReason}</p>}
  {!!current.modelRecommendations?.length&&<details><summary>Modelos recomendados por tarefa</summary><p className="meta">Perfis de modelo independentes dos magos. Selecione um modelo disponível no host; nenhuma troca automática é declarada.</p>{current.modelRecommendations.map(m=><p key={m.taskId}>{m.taskId}: {tiers[m.tier]??m.tier} · {m.reasoning}{m.modelId?' · '+m.modelId:''}</p>)}</details>}
  {current.team.assignments.map(a=><p key={a.taskId}>{a.taskId}: {a.agentId} · {a.selectedMode==='skill_reference_only'?'referência de conhecimento':a.selectedMode}</p>)}
  {current.team.competencyGaps.map(g=><p key={g.taskId}>Lacuna: {g.taskId} · {g.reason}</p>)}
  {!!current.team.unknownTaskIds.length&&<p className="meta">Tarefas sem caminho técnico declarado: {current.team.unknownTaskIds.join(', ')}</p>}
  <p className="meta">Recomendação, não despacho. A contagem de reservas não mede a concorrência do host. Nenhuma execução ou gasto adicional autorizado.</p></>}
 </section>;
}
