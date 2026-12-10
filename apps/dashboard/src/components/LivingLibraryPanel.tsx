import React,{useEffect,useState,useRef} from 'react';
import {apiFetch} from '../api';
type Proposal={proposalId:string;revision:number;recordHash:string;state:string;schemaVersion?:number;title?:string;summary?:string;epistemicStatus?:string;targetKind?:string;evidenceRefs?:string[];source:{missionId?:string|null;evidenceId?:string|null;runId?:string|null;sessionId?:string|null;kind?:string|null};proposal:{destination:string;reason?:string;title?:string;summary?:string;path?:string|null;required?:string[]};candidate:Record<string,unknown>|null};
type Candidate={id:string;version:number;hash:string;state:string};
type Trace={proposalId:string;revision:number;sourceCurrent:boolean;candidate:Candidate|null;recordedGates:Array<{gateId:string;state:string;blockers:string[]}>;observedUses:{successfulUses:number;distinctMissions:number;receipts:Array<{useId:string;missionId:string;useHash:string}>}|null;measuredSavings:null};
type Graph={nodes:Array<{id:string;entityId:string;version:number;depth:number;state:string}>;edges:Array<{parent:string;child:string}>};
export function LivingLibraryPanel({project,token}:{project:string;token:string}){
 const [items,setItems]=useState<Proposal[]>([]),[graph,setGraph]=useState<Graph|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[offset,setOffset]=useState(0),[nextOffset,setNextOffset]=useState<number|null>(null);
 const suffix='?project='+encodeURIComponent(project),path='/api/v1/learning/curation';
 const [choices,setChoices]=useState<Record<string,Candidate[]>>({}),[selected,setSelected]=useState<Record<string,string>>({}),[traces,setTraces]=useState<Record<string,Trace>>({});
 const generation=useRef(0),active=useRef({project,token});active.current={project,token};
 const isCurrent=()=>active.current.project===project&&active.current.token===token;
 const key=(c:Candidate)=>JSON.stringify([c.id,c.version,c.hash]);
 const reload=async(page=offset)=>{
  const request=++generation.current;
  const [curation,genealogy]=await Promise.allSettled([apiFetch<{items:Proposal[];nextOffset:number|null}>(path+suffix+'&offset='+page,token),apiFetch<Graph>('/api/v1/entity-history/genealogy'+suffix,token)]);
  if(!isCurrent()||request!==generation.current)return;
  setChoices({});setSelected({});setTraces({});
  setError([curation,genealogy].filter(x=>x.status==='rejected').map(x=>x.status==='rejected'?String(x.reason):'').join(' · '));
  if(curation.status==='fulfilled'){setItems(curation.value.items);setOffset(page);setNextOffset(curation.value.nextOffset);}else{setItems([]);setNextOffset(null);}
  setGraph(genealogy.status==='fulfilled'?genealogy.value:null);
 };
 useEffect(()=>{setItems([]);setGraph(null);setChoices({});setSelected({});setTraces({});setBusy(false);void reload(0);return ()=>{generation.current++;};},[project,token]);
 const review=async(item:Proposal,decision:string)=>{
  const reason=window.prompt('Motivo da curadoria (não autoriza promoção)');
  if(!reason?.trim())return;
  setBusy(true);setError('');
  try{await apiFetch(path+'/review'+suffix,token,{proposalId:item.proposalId,expectedRevision:item.revision,expectedRecordHash:item.recordHash,decision,reason});if(isCurrent())await reload();}catch(e){if(isCurrent())setError(e instanceof Error?e.message:String(e));}finally{if(isCurrent())setBusy(false);}
 };
 const loadCandidates=async(item:Proposal)=>{setBusy(true);setError('');try{
  const forge=item.proposal.destination==='forge';
  const v=await apiFetch<{items:Array<{toolId?:string;entityId?:string;version:number;packageHash:string;snapshotHash?:string;state:string}>}>((forge?'/api/v1/tool-forge':'/api/v1/entity-history')+suffix,token);
  if(!isCurrent())return;
  const c=v.items.filter(x=>x.state===(forge?'staged_review_only':'registered_review_only')).map(x=>({id:(forge?x.toolId:x.entityId)??'',version:x.version,hash:(forge?x.packageHash:x.snapshotHash)??'',state:x.state})).filter(x=>x.id&&/^[a-f0-9]{64}$/.test(x.hash));
  setChoices(old=>({...old,[item.proposalId]:c}));setSelected(old=>({...old,[item.proposalId]:''}));
 }catch(e){if(isCurrent())setError(e instanceof Error?e.message:String(e));}finally{if(isCurrent())setBusy(false);}};
 const link=async(item:Proposal)=>{const candidate=choices[item.proposalId]?.find(c=>key(c)===selected[item.proposalId]);if(!candidate)return;
 const forge=item.proposal.destination==='forge',reason=forge?window.prompt('Por que esta ferramenta corresponde ao aprendizado?'):null;if(forge&&!reason?.trim())return;
 if(!window.confirm('Vincular '+candidate.id+' v'+candidate.version+' à curadoria? Não instala, executa ou promove.'))return;
 setBusy(true);setError('');try{await apiFetch(path+(forge?'/link-tool':'/link')+suffix,token,{proposalId:item.proposalId,expectedRevision:item.revision,expectedRecordHash:item.recordHash,...(forge?{tool:{toolId:candidate.id,version:candidate.version,packageHash:candidate.hash},reason}:{candidate:{entityId:candidate.id,version:candidate.version,snapshotHash:candidate.hash}})});if(isCurrent())await reload();}catch(e){if(isCurrent())setError(e instanceof Error?e.message:String(e));}finally{if(isCurrent())setBusy(false);}};
 const inspect=async(item:Proposal)=>{setBusy(true);setError('');try{const t=await apiFetch<Trace>(path+'/trace'+suffix+'&proposalId='+encodeURIComponent(item.proposalId),token);if(isCurrent())setTraces(old=>({...old,[item.proposalId]:t}));}catch(e){if(isCurrent())setError(e instanceof Error?e.message:String(e));}finally{if(isCurrent())setBusy(false);}};
 return <section className="entry" aria-label="Biblioteca Viva">
  <div className="entry-head"><strong>Biblioteca Viva — Curadoria e genealogia</strong><button disabled={busy} onClick={()=>void reload()}>Atualizar</button></div>
  <p className="meta">Propostas baseadas em recibos do Core. Aceitar para staging não instala nem promove conhecimento.</p>
  <OperationalSignalsPanel key={project} project={project} token={token}/>
  {error&&<p role="alert">{error}</p>}
  {!items.length&&<p className="meta">Nenhuma proposta nesta página.</p>}
  {items.map(item=>{const destination=item.proposal?.destination??item.targetKind??'grimoire';const title=item.title??item.proposal?.title;const summary=item.proposal?.reason??item.summary??item.proposal?.summary??'';const evidenceId=item.source?.evidenceId??item.evidenceRefs?.[0]??'n/a';const required=item.proposal?.required??[];return <div className="entry" key={item.proposalId}><strong>{destination}{title?` · ${title}`:''}</strong> · <span className="badge">{item.state}</span>{item.epistemicStatus&&<> · <span className="badge">{item.epistemicStatus}</span></>}<p>{summary}</p><p className="meta">Missão: {item.source?.missionId??'—'} · Evidência: {evidenceId} · {item.proposal?.path??'sem caminho'}</p>{required.length>0&&<p className="meta">Verificações necessárias: {required.join(', ')}</p>}{item.candidate&&<details><summary>Versão vinculada</summary><pre>{JSON.stringify(item.candidate,null,2)}</pre><button disabled={busy} onClick={()=>void inspect(item)}>Verificar evidências atuais</button>{traces[item.proposalId]&&<div><p>Classificação atual: {traces[item.proposalId].sourceCurrent?'confirmada':'desatualizada ou indisponível'} · Candidata: {traces[item.proposalId].candidate?.state??'indisponível'}</p>{traces[item.proposalId].observedUses&&<p>Usos observados: {traces[item.proposalId].observedUses!.successfulUses} · Missões distintas: {traces[item.proposalId].observedUses!.distinctMissions}. Não prova ganho causal.</p>}{(traces[item.proposalId].recordedGates??[]).map(g=><p key={g.gateId}>{g.gateId} · {g.state} · {(g.blockers??[]).join(', ')}</p>)}<p className="meta">Economia: não medida. Sem autorização de promoção.</p></div>}</details>}{item.state==='accepted_for_staging'&&['forge','grimoire','guardian'].includes(destination)&&!item.candidate&&<div className="btn-row"><button disabled={busy} onClick={()=>void loadCandidates(item)}>Buscar versões em staging</button>{choices[item.proposalId]&&<><select aria-label="Versão candidata" value={selected[item.proposalId]??''} onChange={e=>setSelected(old=>({...old,[item.proposalId]:e.target.value}))}><option value="">{choices[item.proposalId].length?'Selecione versão exata':'Nenhuma versão elegível'}</option>{choices[item.proposalId].map(c=><option key={key(c)} value={key(c)}>{c.id} v{c.version} · {c.hash.slice(0,12)}</option>)}</select><button disabled={busy||!selected[item.proposalId]} onClick={()=>void link(item)}>Vincular candidata</button></>}</div>}{['awaiting_review','deferred'].includes(item.state)&&<div className="btn-row"><button disabled={busy} onClick={()=>void review(item,'accept_for_staging')}>Aceitar para staging</button><button disabled={busy} onClick={()=>void review(item,'defer')}>Adiar</button><button disabled={busy} onClick={()=>void review(item,'reject')}>Rejeitar</button></div>}</div>;})}
  <div className="btn-row"><button disabled={busy||offset===0} onClick={()=>void reload(Math.max(0,offset-50))}>Anterior</button><button disabled={busy||nextOffset===null} onClick={()=>nextOffset!==null&&void reload(nextOffset)}>Próxima</button></div>
  {graph&&<details><summary>Genealogia arquivada — {graph.nodes.length} versões</summary><p className="meta">Relações declaradas. Competências não são herdadas automaticamente.</p>{graph.nodes.map(n=><div className="entry" key={n.id}><strong>{n.entityId} v{n.version}</strong> · {n.state}<p className="meta">Ancestrais diretos: {graph.edges.filter(e=>e.child===n.id).map(e=>{const p=graph.nodes.find(x=>x.id===e.parent);return p?p.entityId+' v'+p.version:e.parent;}).join(', ')||'nenhum'}</p></div>)}</details>}
 </section>;
}

type OperationalSignal={signalKind:string;path?:string;targetDir?:string|null;signalHash?:string;proposalEligible?:boolean;distinctBaselineCount?:number;count?:number;evidenceRefs:string[]};
type SignalProposal={evolutionId:string;proposalHash:string;state:string;replayed:boolean;autoApplied:false;requiresHumanApproval:true};
function RecurrenceProposalForm({project,token,signal}:{project:string;token:string;signal:OperationalSignal}){
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[prepared,setPrepared]=useState<SignalProposal|null>(null);
 const inFlight=useRef(false);
 const active=useRef(true);
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[]);
 const prepare=async()=>{
  if(inFlight.current||!reason.trim()||!signal.signalHash||!signal.proposalEligible)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const result=await apiFetch<SignalProposal>('/api/v1/learning/continuous-signals/propose?project='+encodeURIComponent(project),token,{signalHash:signal.signalHash,reason:reason.trim()});
   if(active.current)setPrepared(result);
  }catch(e){if(active.current)setError(e instanceof Error?e.message:String(e))}
  finally{inFlight.current=false;if(active.current)setBusy(false)}
 };
 if(!signal.proposalEligible||!signal.signalHash||!signal.targetDir)return <p className="meta">O sinal não delimita um subsistema específico; consulte a Fundação antes de propor alterações.</p>;
 return <div>
  <p className="meta">Escopo da proposta: <code>{signal.targetDir}</code>. O Core deriva os recibos e o caminho do sinal atual. Nenhum arquivo será materializado por esta ação.</p>
  {prepared?<div role="status"><strong>{prepared.replayed?'Proposta já registrada':'Proposta preparada'}</strong><p>{prepared.evolutionId} · {prepared.state}</p><p className="meta">Abra a Fundação e revise a proposta, alternativas e hash antes de decidir. Esta ação não autoriza aplicação.</p></div>:<form onSubmit={e=>{e.preventDefault();void prepare()}}>
   <label>Motivo da revisão<textarea value={reason} maxLength={1000} required disabled={busy} onChange={e=>setReason(e.target.value)} /></label>
   <button type="submit" disabled={busy||!reason.trim()}>{busy?'Preparando…':'Preparar proposta na Fundação'}</button>
  </form>}
  {error&&<p role="alert">{error} Atualize os sinais caso o registro tenha mudado.</p>}
 </div>;
}
type OperationalSignals={projectId:string;totalSignals:number;recurrenceSignals:OperationalSignal[];compensationSignals:OperationalSignal[];unverifiedCompensations:number;autoApplied:false;requiresHumanApproval:true};
function OperationalSignalsPanel({project,token}:{project:string;token:string}){
 const [result,setResult]=useState<OperationalSignals|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(true),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  let active=true;setResult(null);setError(false);setBusy(true);
  void apiFetch<OperationalSignals>('/api/v1/learning/continuous-signals?project='+encodeURIComponent(project),token)
   .then(value=>{if(active){if(value.projectId!==project)throw new Error('Project mismatch');setResult(value);}})
   .catch(()=>{if(active)setError(true);}).finally(()=>{if(active)setBusy(false);});
  return ()=>{active=false;};
 },[project,token,refresh]);
 return <section className="entry" aria-label="Sinais de melhoria contínua">
  <div className="entry-head"><strong>Sinais de melhoria contínua</strong><button disabled={busy} onClick={()=>setRefresh(v=>v+1)}>Atualizar sinais</button></div>
  <p className="meta">Evidências operacionais para revisão da Fundação e da Academia. Não são diagnóstico causal nem autorização de promoção.</p>
  {busy&&<p role="status">Consultando registros do projeto…</p>}
  {error&&<p role="status">Sinais indisponíveis neste Core. Nenhuma conclusão sobre o projeto.</p>}
  {result&&result.projectId===project&&<>
   <p>{result.totalSignals} sinais elegíveis para revisão · {result.unverifiedCompensations} registros de compensação não verificados e excluídos.</p>
   {result.totalSignals===0&&<p className="meta">Nenhum sinal elegível nos registros consultados. Isso não comprova ausência de problemas.</p>}
   {result.recurrenceSignals.map((s,i)=><details key={s.signalHash??'rec-'+i}><summary>Falha recorrente · {s.path??'caminho não informado'}</summary><p>Baselines distintos: {s.distinctBaselineCount??'indisponível'}</p><p className="meta">Recibos: {s.evidenceRefs.join(', ')}</p><RecurrenceProposalForm key={s.signalHash??'rec-'+i} project={project} token={token} signal={s}/></details>)}
   {result.compensationSignals.map((s,i)=><details key={'comp-'+i}><summary>Compensações DAG · {s.count??'indisponível'} recibos</summary><p className="meta">Registros do Core, não prova independente de execução no host: {s.evidenceRefs.join(', ')}</p></details>)}
   <p className="meta">Revisão humana necessária. Nenhuma alteração foi aplicada por este painel.</p>
  </>}
 </section>;
}
