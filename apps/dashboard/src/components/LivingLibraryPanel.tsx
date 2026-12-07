import React,{useEffect,useState} from 'react';
import {apiFetch} from '../api';
type Proposal={proposalId:string;revision:number;recordHash:string;state:string;source:{missionId:string;evidenceId:string};proposal:{destination:string;reason:string;path:string|null;required:string[]};candidate:Record<string,unknown>|null};
type Graph={nodes:Array<{id:string;entityId:string;version:number;depth:number;state:string}>;edges:Array<{parent:string;child:string}>};
export function LivingLibraryPanel({project,token}:{project:string;token:string}){
 const [items,setItems]=useState<Proposal[]>([]),[graph,setGraph]=useState<Graph|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[offset,setOffset]=useState(0),[nextOffset,setNextOffset]=useState<number|null>(null);
 const suffix='?project='+encodeURIComponent(project),path='/api/v1/learning/curation';
 const reload=async(page=offset)=>{
  const [curation,genealogy]=await Promise.allSettled([apiFetch<{items:Proposal[];nextOffset:number|null}>(path+suffix+'&offset='+page,token),apiFetch<Graph>('/api/v1/entity-history/genealogy'+suffix,token)]);
  setError([curation,genealogy].filter(x=>x.status==='rejected').map(x=>x.status==='rejected'?String(x.reason):'').join(' · '));
  if(curation.status==='fulfilled'){setItems(curation.value.items);setOffset(page);setNextOffset(curation.value.nextOffset);}else{setItems([]);setNextOffset(null);}
  setGraph(genealogy.status==='fulfilled'?genealogy.value:null);
 };
 useEffect(()=>{setItems([]);setGraph(null);void reload(0);},[project,token]);
 const review=async(item:Proposal,decision:string)=>{
  const reason=window.prompt('Motivo da curadoria (não autoriza promoção)');
  if(!reason?.trim())return;
  setBusy(true);setError('');
  try{await apiFetch(path+'/review'+suffix,token,{proposalId:item.proposalId,expectedRevision:item.revision,expectedRecordHash:item.recordHash,decision,reason});await reload();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 };
 return <section className="entry" aria-label="Biblioteca Viva">
  <div className="entry-head"><strong>Biblioteca Viva — Curadoria e genealogia</strong><button disabled={busy} onClick={()=>void reload()}>Atualizar</button></div>
  <p className="meta">Propostas baseadas em recibos do Core. Aceitar para staging não instala nem promove conhecimento.</p>
  {error&&<p role="alert">{error}</p>}
  {!items.length&&<p className="meta">Nenhuma proposta nesta página.</p>}
  {items.map(item=><div className="entry" key={item.proposalId}><strong>{item.proposal.destination}</strong> · <span className="badge">{item.state}</span><p>{item.proposal.reason}</p><p className="meta">Missão: {item.source.missionId} · Evidência: {item.source.evidenceId} · {item.proposal.path??'sem caminho'}</p><p className="meta">Verificações necessárias: {item.proposal.required.join(', ')}</p>{item.candidate&&<details><summary>Versão vinculada</summary><pre>{JSON.stringify(item.candidate,null,2)}</pre></details>}{['awaiting_review','deferred'].includes(item.state)&&<div className="btn-row"><button disabled={busy} onClick={()=>void review(item,'accept_for_staging')}>Aceitar para staging</button><button disabled={busy} onClick={()=>void review(item,'defer')}>Adiar</button><button disabled={busy} onClick={()=>void review(item,'reject')}>Rejeitar</button></div>}</div>)}
  <div className="btn-row"><button disabled={busy||offset===0} onClick={()=>void reload(Math.max(0,offset-50))}>Anterior</button><button disabled={busy||nextOffset===null} onClick={()=>nextOffset!==null&&void reload(nextOffset)}>Próxima</button></div>
  {graph&&<details><summary>Genealogia arquivada — {graph.nodes.length} versões</summary><p className="meta">Relações declaradas. Competências não são herdadas automaticamente.</p>{graph.nodes.map(n=><div className="entry" key={n.id}><strong>{n.entityId} v{n.version}</strong> · {n.state}<p className="meta">Ancestrais diretos: {graph.edges.filter(e=>e.child===n.id).map(e=>{const p=graph.nodes.find(x=>x.id===e.parent);return p?p.entityId+' v'+p.version:e.parent;}).join(', ')||'nenhum'}</p></div>)}</details>}
 </section>;
}
