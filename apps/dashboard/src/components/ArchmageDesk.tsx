import React,{useEffect,useState} from 'react';
import {dashboardApi,type MissionView,type MissionResume} from '../api';
import type {SnapshotState} from '../types';
import type {DrawerKind} from './shell/ActionBar';
const statusLabels:Record<string,string>={planning:'Planejamento',executing:'Execução',review:'Revisão',blocked:'Bloqueada',awaiting_creator:'Aguardando criador',validated:'Validada',archived:'Arquivada',implemented:'Implementada',run_finished:'Execução encerrada'};
export function ArchmageDesk({project,token,snapshot,onOpen}:{project:string;token:string;snapshot:SnapshotState;onOpen:(kind:DrawerKind)=>void}){
 const [page,setPage]=useState<{items:MissionView[];nextCursor:string|null}|null>(null),[details,setDetails]=useState<MissionResume|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{const c=new AbortController();setPage(null);setDetails(null);setError('');
  void (async()=>{try{const p=await dashboardApi.missions(project,token,undefined,c.signal);if(c.signal.aborted)return;setPage(p);
   const selected=p.items.find(x=>['blocked','awaiting_creator','review','executing','planning','implemented','run_finished'].includes(x.state))??p.items.find(x=>!['archived','validated'].includes(x.state));
   if(selected){const d=await dashboardApi.resumeMission(project,token,selected.missionId,c.signal);if(!c.signal.aborted)setDetails(d)}
  }catch(e){if(!c.signal.aborted)setError(String(e))}})();
  return()=>c.abort();
 },[project,token,snapshot.cursor,refresh]);
 const g=details?.diagnostics?.closureGates;
 const links:{title:string;detail:string;drawer:DrawerKind}[]=[
  {title:'Missões',detail:'Plano, Oráculo, Conselho, evidências e contratos',drawer:'missions'},
  {title:'Fundação',detail:'Arquitetura, conhecimento e especialização',drawer:'foundation'},
  {title:'Correspondência',detail:'Perguntas e consultas registradas',drawer:'inbox'},
  {title:'Academia',detail:'Aprendizados, candidatas e revisão',drawer:'academy'},
  {title:'Guardiões e Forja',detail:'Verificadores, ferramentas e provas',drawer:'guardians'},
  {title:'Observatório e diagnóstico',detail:'Estado do Core, telemetria e limitações',drawer:'diagnostics'},
  {title:'Grimórios',detail:'Dossiês, decretos e memória do projeto',drawer:'grimoires'},
  {title:'Grande Biblioteca',detail:'Acervo e conhecimento compartilhável',drawer:'global-guild'}
 ];
 return <section aria-label="Mesa do Arquimago" className="viewport-wrap" style={{overflowY:'auto',padding:16,display:'block'}}>
  <div style={{maxWidth:1100,margin:'0 auto'}}>
   <header className="entry-head"><h1 className="folio-title">Mesa do Arquimago</h1><button type="button" onClick={()=>setRefresh(n=>n+1)}>Atualizar mesa</button></header>
   <p className="meta">Estado persistido no Core. Representações da Biblioteca e relatos de agentes não são evidência de execução nativa.</p>
   {error&&<p role="alert">{error}</p>}
   <section className="entry" aria-label="Próximo passo">
    <h2>Próximo passo</h2>
    {!page&&!error&&<p role="status">Consultando missões…</p>}
    {page&&!details&&<><p>{page.items.length?'Consulte as missões registradas.':'Nenhuma missão persistente encontrada nesta página.'}</p><button type="button" onClick={()=>onOpen('missions')}>Abrir missões</button></>}
    {details&&<><p><strong>{details.mission.objective}</strong></p><p>{statusLabels[details.mission.state]??details.mission.state} · plano v{details.mission.planVersion??'—'}</p>
     {details.baselineChanged&&<p role="alert">Baseline não corresponde ao plano atual. Revise antes de executar.</p>}
     {g&&<p className="meta">Ação indicada pelo Core: {g.nextAction} · decisões bloqueantes: {g.blockingDecisions.length} · critérios humanos pendentes: {g.pendingHumanCriteria.length} · técnicos pendentes: {g.pendingTechnicalCriteria.length}</p>}
     <button type="button" onClick={()=>onOpen('missions')}>Abrir missão e decisões</button></>}
    {page?.nextCursor&&<p className="meta">Há outras páginas de missões. A mesa não representa uma contagem integral.</p>}
   </section>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,230px),1fr))',gap:12}}>
   {links.map(link=><article key={link.drawer} className="entry"><h3>{link.title}</h3><p>{link.detail}</p><button type="button" onClick={()=>onOpen(link.drawer)}>Abrir {link.title}</button></article>)}
   </div>
  </div>
 </section>;
}
