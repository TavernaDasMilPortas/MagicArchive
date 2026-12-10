import React,{useEffect,useRef,useState} from 'react';
import {apiFetch} from '../api';
type Props={project:string;token:string};
type Remote<T>={data:T|null;loading:boolean;error:string|null};
type QueryState<T>=Remote<T>&{requestKey:string|null};
const initial=<T,>():Remote<T>=>({data:null,loading:false,error:null});
export const url=(path:string,project:string,params:Record<string,string>={})=>path+'?'+new URLSearchParams({project,...params}).toString();
const message=(e:unknown)=>e instanceof Error?e.message:String(e);
export function useRemote<T>(path:string|null,token:string){
 const [revision,setRevision]=useState(0);
 const requestKey=path?JSON.stringify([path,revision]):null;
 const [value,setValue]=useState<QueryState<T>>(()=>({...initial<T>(),requestKey:null}));
 useEffect(()=>{
  if(!path){setValue({...initial<T>(),requestKey:null});return}
  const c=new AbortController();setValue({data:null,loading:true,error:null,requestKey});
  void apiFetch<T>(path,token,undefined,c.signal).then(data=>{if(!c.signal.aborted)setValue({data,loading:false,error:null,requestKey})}).catch(e=>{if(!c.signal.aborted)setValue({data:null,loading:false,error:message(e),requestKey})});
  return()=>c.abort();
 },[path,token,revision]);
 const visible=value.requestKey===requestKey?value:{data:null,loading:!!path,error:null};
 return {...visible,reload:()=>setRevision(n=>n+1)};
}
export function useCommand<T>(token:string){
 const [value,setValue]=useState<Remote<T>>(initial),ref=useRef<AbortController|null>(null);
 useEffect(()=>()=>ref.current?.abort(),[token]);
 function clear(){ref.current?.abort();setValue(initial())}
 async function run(path:string,body:unknown){
  ref.current?.abort();const c=new AbortController();ref.current=c;
  setValue({data:null,loading:true,error:null});
  try{const data=await apiFetch<T>(path,token,body,c.signal);if(!c.signal.aborted)setValue({data,loading:false,error:null})}
  catch(e){if(!c.signal.aborted)setValue({data:null,loading:false,error:message(e)})}
 }
 return {...value,clear,run};
}
export function Feedback({loading,error}:{loading:boolean;error:string|null}){return <>{loading&&<p role="status" className="meta">Consultando o Core…</p>}{error&&<p role="alert" className="meta">Indisponível: {error}</p>}</>}
function Limitations({items}:{items?:string[]}){return items?.length?<details><summary>Limites da evidência</summary><ul>{items.map(s=><li key={s}>{s}</li>)}</ul></details>:null}
type VersionRef={entityId:string;version:number;snapshotHash:string};
type Archive=VersionRef&{kind:string;role:string;reason:string;packageHash:string;parents:VersionRef[];files:{path:string;sha256:string}[];state:string;createdAt:string};
type Restore={previewHash:string;changes:{path:string;currentHash:string|null;archivedHash:string;action:string}[];limitations:string[];executionAuthorized:false};
type Source={path:string;content:string;sha256:string};
const archiveKey=(x:VersionRef)=>JSON.stringify([x.entityId,x.version]);
export function CatacombsPanel({project,token}:Props){
 const records=useRemote<{items:Archive[];limitations:string[]}>(url('/api/v1/entity-history',project),token);
 const [selected,setSelected]=useState(''),[filter,setFilter]=useState(''),[sourcePath,setSourcePath]=useState('');
 const chosen=records.data?.items.find(x=>archiveKey(x)===selected);
 const preview=useCommand<Restore>(token);
 const source=useRemote<Source>(chosen&&sourcePath?url('/api/v1/entity-history/source',project,{entityId:chosen.entityId,version:String(chosen.version),path:sourcePath}):null,token);
 const items=records.data?.items.filter(x=>x.entityId.toLowerCase().includes(filter.toLowerCase()))??[];
 function select(key:string){setSelected(key);setSourcePath('');preview.clear()}
 return <section className="entry"><div className="entry-head"><strong>Catacumbas · versões e genealogia</strong><span className="badge">histórico</span></div>
  <p className="meta">Somente versões explicitamente arquivadas. Nenhuma herança automática de competência ou ativação.</p>
  <button type="button" onClick={()=>{select('');records.reload()}}>Atualizar versões</button>
  <Feedback {...records}/>
  {records.data&&<><label>Buscar entidade <input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
  {!items.length&&<p className="meta">Nenhuma versão arquivada encontrada.</p>}
  <label>Versão <select value={selected} onChange={e=>select(e.target.value)}><option value="">Selecionar versão</option>{items.map(x=><option key={archiveKey(x)} value={archiveKey(x)}>{x.entityId} · v{x.version}</option>)}</select></label>
  <Limitations items={records.data.limitations}/></>}
  {chosen&&<div className="entry"><strong>{chosen.entityId} · v{chosen.version}</strong><p className="meta">{chosen.kind} · {chosen.role} · {chosen.createdAt}</p><p>{chosen.reason}</p>
   <p className="meta">Hash do snapshot: <code>{chosen.snapshotHash}</code></p><p className="meta">Antecessores declarados:</p>
   {chosen.parents.length?<ul>{chosen.parents.map(p=><li key={archiveKey(p)}>{p.entityId} · v{p.version} <code>{p.snapshotHash.slice(0,12)}</code></li>)}</ul>:<p className="meta">Nenhum antecessor declarado.</p>}
   <label>Fonte arquivada <select value={sourcePath} onChange={e=>setSourcePath(e.target.value)}><option value="">Não exibir fonte</option>{chosen.files.map(f=><option key={f.path} value={f.path}>{f.path}</option>)}</select></label>
   <Feedback {...source}/>{source.data&&<pre>{source.data.content}</pre>}
   <div className="btn-row"><button type="button" disabled={preview.loading} onClick={()=>void preview.run(url('/api/v1/entity-history/restore-preview',project),{entityId:chosen.entityId,version:chosen.version,expectedSnapshotHash:chosen.snapshotHash})}>Prévia de restauração (sem alterar arquivos)</button></div>
   <Feedback {...preview}/>{preview.data&&<><p className="meta">Prévia: <code>{preview.data.previewHash}</code> · execução não autorizada</p>{preview.data.changes.map(c=><div key={c.path}><strong>{c.path}</strong><p className="meta">{c.action==='create'?'Arquivo ausente':c.action==='unchanged'?'Idêntico':'Substituição exige revisão'} · atual {c.currentHash?.slice(0,12)??'ausente'} / arquivo {c.archivedHash.slice(0,12)}</p></div>)}<Limitations items={preview.data.limitations}/></>}
  </div>}
 </section>
}
type ToolRef={toolId:string;version:number;packageHash:string};
type ForgeDetail=ToolRef&{disposition:{revision:number;state:string;reason:string|null};manifest:{title:string;purpose:string;runtime:string;risk:string;entrypoint:string;license:string;origin:string;timeoutMs:number;maxMemoryMiB:number;permissions:{readPaths:string[];writePaths:string[];network:boolean};tests:string[];dependencies:{path:string;sha256:string}[]};files:{path:string;sha256:string;bytes:number}[];effectivePermissions:{readPaths:string[];writePaths:string[];network:boolean};limitations:string[];executionAuthorized:false;state:string};
const toolKey=(x:ToolRef)=>JSON.stringify([x.toolId,x.version]);
export function ForgeToolsPanel({project,token}:Props){
 const listing=useRemote<{items:ToolRef[];limitations:string[]}>(url('/api/v1/tool-forge',project),token);
 const [selected,setSelected]=useState(''),[sourcePath,setSourcePath]=useState('');
 const item=listing.data?.items.find(x=>toolKey(x)===selected);
 const params=item?{toolId:item.toolId,version:String(item.version)}:null;
 const detail=useRemote<ForgeDetail>(params?url('/api/v1/tool-forge/version',project,params):null,token);
 const source=useRemote<Source>(params&&sourcePath?url('/api/v1/tool-forge/source',project,{...params,path:sourcePath}):null,token);
 const d=detail.data,m=d?.manifest;
 const [reason,setReason]=useState('');const disposition=useCommand<unknown>(token);
 useEffect(()=>{if(disposition.data){listing.reload();detail.reload()}},[disposition.data]);
 return <section className="entry"><div className="entry-head"><strong>Forja de Engenharia</strong><span className="badge">somente revisão</span></div>
 <p className="meta">Ferramentas de desenvolvimento versionadas, separadas da Forja visual. Ensaios opcionais de ferramentas JSON puras exigem sandbox local elegível e autorização explícita. Windows permanece bloqueado; nenhuma versão recebe execução automática.</p>
 <button type="button" onClick={()=>{setSelected('');setSourcePath('');listing.reload()}}>Atualizar ferramentas</button>
 <Feedback {...listing}/>
 {listing.data&&<><label>Ferramenta e versão <select value={selected} onChange={e=>{setSelected(e.target.value);setSourcePath('');setReason('');disposition.clear()}}><option value="">Selecionar versão</option>{listing.data.items.map(t=><option key={toolKey(t)} value={toolKey(t)}>{t.toolId} · v{t.version}</option>)}</select></label>{!listing.data.items.length&&<p className="meta">Nenhuma ferramenta registrada.</p>}<Limitations items={listing.data.limitations}/></>}
 <Feedback {...detail}/>
 {d&&m&&<div className="entry"><strong>{m.title}</strong><p>{m.purpose}</p><p className="meta">{m.runtime} · risco declarado {m.risk} · licença {m.license} · origem {m.origin}</p>
 <p className="meta">Hash: <code>{d.packageHash}</code></p><p className="meta">Entrypoint: {m.entrypoint} · limites declarados: {m.timeoutMs} ms / {m.maxMemoryMiB} MiB</p>
 <p>Permissões solicitadas: leitura {(m.permissions?.readPaths??[]).join(', ')||'nenhuma'}; escrita {(m.permissions?.writePaths??[]).join(', ')||'nenhuma'}; rede {m.permissions?.network?'solicitada':'não solicitada'}.</p>
 <p>Permissões efetivas: leitura {(d.effectivePermissions?.readPaths??[]).join(', ')||'nenhuma'}; escrita {(d.effectivePermissions?.writePaths??[]).join(', ')||'nenhuma'}; rede {d.effectivePermissions?.network?'permitida':'negada'}.</p>
 <p className="meta">Estado da versão: {d.state} · revisão {d.disposition.revision} · {d.disposition.reason??'sem decisão de quarentena'}</p>
 <Feedback {...disposition}/>{d.state!=='retired'&&<><label>Motivo da decisão<textarea value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)}/></label><div className="btn-row">{d.state!=='quarantined'&&<button disabled={disposition.loading||!reason.trim()} onClick={()=>void disposition.run(url('/api/v1/tool-forge/disposition',project),{toolId:d.toolId,version:d.version,expectedPackageHash:d.packageHash,expectedRevision:d.disposition.revision,action:'quarantine',reason})}>Colocar em quarentena</button>}<button disabled={disposition.loading||!reason.trim()} onClick={()=>void disposition.run(url('/api/v1/tool-forge/disposition',project),{toolId:d.toolId,version:d.version,expectedPackageHash:d.packageHash,expectedRevision:d.disposition.revision,action:'retire',reason})}>Aposentar versão</button></div></>}
 <p className="meta">Testes declarados (não executados): {(m.tests??[]).join(', ')}</p>
 <p className="meta">Dependências locais verificadas por hash: {(m.dependencies??[]).map(x=>x.path).join(', ')||'nenhuma'}</p>
 <label>Fonte candidata <select value={sourcePath} onChange={e=>setSourcePath(e.target.value)}><option value="">Não exibir fonte</option>{d.files.map(f=><option key={f.path} value={f.path}>{f.path}</option>)}</select></label>
 <Feedback {...source}/>{source.data&&<pre>{source.data.content}</pre>}<Limitations items={d.limitations}/>
 </div>}
 </section>
}
type TrialRef={trialId:string;suiteId:string;suiteVersion:number;packageHash:string};
type Trial=TrialRef&{entityId:string;candidateVersion:number;environmentHash:string;cases:{id:string;split:string;critical:boolean;passed:boolean;caseHash:string}[]};
type Comparison={heldoutGain:number;eligibleForHumanReview:boolean;regressions:{id:string;critical:boolean}[];criticalFailed:string[];limitations:string[]};
type Reproduction={reproductionId:string;status:string;before:{passed:boolean};after:{passed:boolean};behaviorVerified:false;causeEstablished:false;limitations:string[]};
export function EvaluationReviewPanel({project,token}:Props){
 const listing=useRemote<{suites:{suiteId:string;version:number;suiteHash:string}[];trials:TrialRef[];limitations:string[]}>(url('/api/v1/evaluations',project),token);
 const [base,setBase]=useState(''),[candidate,setCandidate]=useState(''),[caseId,setCase]=useState('');
 const a=useRemote<Trial>(base?url('/api/v1/evaluations/trial',project,{id:base}):null,token);
 const b=useRemote<Trial>(candidate?url('/api/v1/evaluations/trial',project,{id:candidate}):null,token);
 const comparison=useCommand<Comparison>(token),repro=useCommand<Reproduction>(token),gate=useCommand<unknown>(token);
 const archive=useRemote<{items:Archive[]}>(url('/api/v1/entity-history',project),token);
 const baselineArchive=archive.data?.items.find(x=>x.entityId===a.data?.entityId&&x.version===a.data?.candidateVersion&&x.packageHash===a.data?.packageHash);
 const candidateArchive=archive.data?.items.find(x=>x.entityId===b.data?.entityId&&x.version===b.data?.candidateVersion&&x.packageHash===b.data?.packageHash);
 function reset(){comparison.clear();repro.clear();gate.clear();setCase('')}
 const ready=!!a.data&&!!b.data&&base!==candidate&&a.data.trialId===base&&b.data.trialId===candidate&&a.data.suiteId===b.data.suiteId&&a.data.suiteVersion===b.data.suiteVersion&&a.data.environmentHash===b.data.environmentHash;
 const args={baselineTrialId:base,candidateTrialId:candidate};
 const labels:Record<string,string>={baseline_did_not_reproduce:'O baseline já passava: não reproduziu a falha.',candidate_did_not_correct:'A candidata não corrigiu a falha.',correction_with_regressions_or_critical_failures:'Correção com regressões ou falhas críticas.',static_failure_reproduced_and_corrected:'Falha estática reproduzida e corrigida.'};
 return <section className="entry"><div className="entry-head"><strong>Academia · provas e reprodução</strong><span className="badge">testes estáticos</span></div>
 <p className="meta">Resultados não comprovam comportamento, competência, causalidade ou promoção. Casos reservados visíveis somente ao usuário local autorizado.</p>
 <button type="button" onClick={()=>{setBase('');setCandidate('');reset();listing.reload()}}>Atualizar provas</button><Feedback {...listing}/>
 {listing.data&&<><p className="meta">{listing.data.suites.length} versões de suites · {listing.data.trials.length} trials listados</p>
 <label>Baseline <select value={base} onChange={e=>{setBase(e.target.value);reset()}}><option value="">Selecionar trial</option>{listing.data.trials.map(t=><option key={t.trialId} value={t.trialId}>{t.suiteId} v{t.suiteVersion} · {t.packageHash.slice(0,12)}</option>)}</select></label>
 <label>Candidata <select value={candidate} onChange={e=>{setCandidate(e.target.value);reset()}}><option value="">Selecionar trial</option>{listing.data.trials.map(t=><option key={t.trialId} value={t.trialId}>{t.suiteId} v{t.suiteVersion} · {t.packageHash.slice(0,12)}</option>)}</select></label><Limitations items={listing.data.limitations}/></>}
 <Feedback {...a}/><Feedback {...b}/>
 {a.data&&b.data&&!ready&&<p className="meta">Selecione trials distintos com suite e ambiente correspondentes.</p>}
 {ready&&a.data&&b.data&&<><p className="meta">{a.data.entityId}: v{a.data.candidateVersion} → v{b.data.candidateVersion}</p><ul>{a.data.cases.map(c=><li key={c.id}>{c.id} ({c.split}{c.critical?', crítico':''}): {c.passed?'passou':'falhou'} → {b.data!.cases.find(x=>x.id===c.id)?.passed?'passou':'falhou'}</li>)}</ul>
 <button type="button" disabled={comparison.loading} onClick={()=>void comparison.run(url('/api/v1/evaluations/compare',project),args)}>Comparar trials</button>
 <label>Caso para reprodução <select value={caseId} onChange={e=>{setCase(e.target.value);repro.clear()}}><option value="">Selecionar caso</option>{a.data.cases.map(c=><option key={c.id} value={c.id}>{c.id} · {c.split}</option>)}</select></label>
 <button type="button" disabled={!caseId||repro.loading} onClick={()=>void repro.run(url('/api/v1/evaluations/reproduce',project),{...args,caseId})}>Reexecutar verificação estática e registrar evidência</button></>}
 <Feedback {...comparison}/>{comparison.data&&<><p>Ganho em casos reservados: {comparison.data.heldoutGain} · regressões: {comparison.data.regressions.length} · falhas críticas: {comparison.data.criticalFailed.length}.</p><p className="meta">{comparison.data.eligibleForHumanReview?'Elegível para revisão humana, não aprovado.':'Não elegível para revisão favorável.'}</p><Limitations items={comparison.data.limitations}/></>}
 {ready&&baselineArchive&&candidateArchive&&baselineArchive.version<candidateArchive.version&&baselineArchive.entityId===candidateArchive.entityId&&<button type="button" disabled={gate.loading} onClick={()=>void gate.run(url('/api/v1/promotion-gates',project),{gateId:crypto.randomUUID(),baseline:{entityId:baselineArchive.entityId,version:baselineArchive.version,snapshotHash:baselineArchive.snapshotHash},candidate:{entityId:candidateArchive.entityId,version:candidateArchive.version,snapshotHash:candidateArchive.snapshotHash},baselineTrialId:base,candidateTrialId:candidate})}>Criar gate de revisão estática</button>}
 <Feedback {...gate}/>{gate.data!==null&&<p role="status">Gate registrado. Consulte a lista de gates abaixo; promoção permanece bloqueada.</p>}
 <Feedback {...repro}/>{repro.data&&<><p>{labels[repro.data.status]??repro.data.status}</p><p className="meta">Evidência <code>{repro.data.reproductionId}</code> · comportamento e causa não comprovados.</p><Limitations items={repro.data.limitations}/></>}
 </section>
}
type LearningView={sources:{experienceId:string;evidenceId:string;versionState:string}[];proposals:{proposalId:string;sourceId:string;destination:string;reason:string;required:string[];reviewState:string;path:string}[];nextCursor:number|null;unverifiedCount:number;limitations:string[]};
const destinations:Record<string,string>={grimoire:'Grimório',incident:'Incidente',contract:'Contrato',guardian:'Guardião',forge:'Forja',council:'Conselho'};
export function LearningReviewPanel({project,token}:Props){
 const [cursor,setCursor]=useState(0);
 const result=useRemote<LearningView>(url('/api/v1/learning/classify',project,{cursor:String(cursor),limit:'30'}),token);
 return <section className="entry"><div className="entry-head"><strong>Biblioteca Viva · candidatas de aprendizado</strong><span className="badge">revisão</span></div>
 <p className="meta">Propostas derivadas de recibos; não constituem fatos ou instruções ativas.</p><button type="button" onClick={()=>{setCursor(0);result.reload()}}>Atualizar desde o início</button><Feedback {...result}/>
 {result.data&&<><p className="meta">{result.data.sources.length} fontes nesta página · {result.data.unverifiedCount} não verificadas</p>
 {result.data.proposals.map(p=><div className="entry" key={p.proposalId}><strong>{destinations[p.destination]??p.destination} · {p.path}</strong><p>{p.reason}</p><p className="meta">Fonte: {p.sourceId} · {p.reviewState}</p><p className="meta">Requisitos: {(p.required??[]).join(', ')}</p></div>)}
 {!result.data.proposals.length&&<p className="meta">Nenhuma proposta nesta página.</p>}
 {result.data.nextCursor!==null&&<button type="button" onClick={()=>setCursor(result.data!.nextCursor!)}>Próxima página</button>}<Limitations items={result.data.limitations}/></>}
 </section>
}

type ResearchItem={researchId:string;revision:number;question:string;impact:number;units:number;validUntil:string;state:string;execution:string;knowledgeState:string};
type ResearchSource={sourceId:string;url:string;title:string;version:string|null;license:string|null;publishedAt:string|null;accessedAt:string;compatibility:string;finding:string;trust:string};
type ResearchView={items:ResearchItem[];truncated:boolean;budget:{revision:number;maxReserved:number;reserved:number;configured:boolean;accountQuota:null};limitations:string[]};
export function ScriptoriumPanel({project,token}:Props){
 const queue=useRemote<ResearchView>(url('/api/v1/research',project),token);
 const [selected,setSelected]=useState(''),[max,setMax]=useState(0),[question,setQuestion]=useState(''),[impact,setImpact]=useState(3),[units,setUnits]=useState(1),[expiry,setExpiry]=useState('');
 const [sourceUrl,setSourceUrl]=useState(''),[sourceTitle,setSourceTitle]=useState(''),[finding,setFinding]=useState(''),[compatibility,setCompatibility]=useState(''),[license,setLicense]=useState(''),[version,setVersion]=useState(''),[accessed,setAccessed]=useState('');
 const detail=useRemote<ResearchItem&{sources:ResearchSource[]}>(selected?url('/api/v1/research/'+encodeURIComponent(selected),project):null,token);
 const mutation=useCommand<unknown>(token),b=queue.data?.budget,x=detail.data;
 useEffect(()=>{if(b)setMax(b.maxReserved)},[b?.revision,b?.maxReserved]);
 useEffect(()=>{if(mutation.data){queue.reload();detail.reload()}},[mutation.data]);
 function select(id:string){setSelected(id);setSourceUrl('');setSourceTitle('');setFinding('');setCompatibility('');setLicense('');setVersion('');setAccessed('');mutation.clear()}
 const transition=(action:'reserve'|'cancel'|'report')=>{if(!x)return;void mutation.run(url('/api/v1/research/transition',project),{researchId:x.researchId,expectedRevision:x.revision,action,...(action==='report'?{sources:[{url:sourceUrl,title:sourceTitle,version:version||null,license:license||null,publishedAt:null,accessedAt:new Date(accessed).toISOString(),compatibility,finding}]}:{})})};
 return <section className="entry"><div className="entry-head"><strong>Scriptorium · pesquisa e fontes</strong><span className="badge">revisão humana</span></div>
 <p className="meta">Fila persistente por projeto. Nenhuma pesquisa externa é disparada pelo painel; fontes relatadas são hipóteses não verificadas.</p>
 <button disabled={mutation.loading} onClick={()=>{queue.reload();detail.reload()}}>Atualizar</button><Feedback {...queue}/><Feedback {...mutation}/>
 {b&&<div className="entry"><strong>Reserva local: {b.reserved}/{b.maxReserved}</strong><p className="meta">{b.configured?'Configurada':'Não configurada'} · cota real de provedor desconhecida. Unidades não equivalem a tokens ou dinheiro.</p>
 <label>Limite de unidades simultâneas (0–100)<input type="number" min={b.reserved} max={100} value={max} onChange={e=>setMax(Number(e.target.value))}/></label>
 <button disabled={mutation.loading||!Number.isInteger(max)||max<b.reserved||max>100} onClick={()=>void mutation.run(url('/api/v1/research/budget',project),{expectedRevision:b.revision,maxReserved:max})}>Salvar limite</button></div>}
 <details><summary>Nova solicitação</summary><form onSubmit={e=>{e.preventDefault();void mutation.run(url('/api/v1/research',project),{researchId:crypto.randomUUID(),question,impact,units,validUntil:new Date(expiry).toISOString()})}}>
 <label>Pergunta<textarea required maxLength={1500} value={question} onChange={e=>setQuestion(e.target.value)}/></label><label>Impacto (1–5)<input type="number" min={1} max={5} required value={impact} onChange={e=>setImpact(Number(e.target.value))}/></label><label>Unidades<input type="number" min={1} max={100} required value={units} onChange={e=>setUnits(Number(e.target.value))}/></label><label>Validade local<input type="datetime-local" required value={expiry} onChange={e=>setExpiry(e.target.value)}/></label><button disabled={mutation.loading} type="submit">Enfileirar</button></form></details>
 {queue.data&&<><label>Solicitação<select value={selected} onChange={e=>select(e.target.value)} disabled={mutation.loading}><option value="">Selecionar</option>{queue.data.items.map(item=><option key={item.researchId} value={item.researchId}>{item.state} · {item.question}</option>)}</select></label>{queue.data.truncated&&<p className="meta">Lista limitada a 200 solicitações.</p>}<Limitations items={queue.data.limitations}/></>}
 <Feedback {...detail}/>{x&&<div className="entry"><strong>{x.question}</strong><p className="meta">{x.state} · revisão {x.revision} · impacto {x.impact} · {x.units} unidades · validade {x.validUntil}</p><p className="meta">Execução: não observada. Conhecimento: não validado.</p>
 {x.state==='queued'&&<button disabled={mutation.loading||!b?.configured||b.reserved+x.units>b.maxReserved||Date.parse(x.validUntil)<=Date.now()} onClick={()=>transition('reserve')}>Reservar unidades</button>}
 {['queued','reserved'].includes(x.state)&&<button disabled={mutation.loading} onClick={()=>transition('cancel')}>Cancelar solicitação</button>}
 {x.state==='reserved'&&<details><summary>Relatar fonte consultada (não validada)</summary><form onSubmit={e=>{e.preventDefault();transition('report')}}><label>URL HTTPS<input type="url" required value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)}/></label><label>Título<input required maxLength={200} value={sourceTitle} onChange={e=>setSourceTitle(e.target.value)}/></label><label>Versão, se conhecida<input value={version} onChange={e=>setVersion(e.target.value)}/></label><label>Licença, se conhecida<input value={license} onChange={e=>setLicense(e.target.value)}/></label><label>Data de consulta local<input type="datetime-local" required value={accessed} onChange={e=>setAccessed(e.target.value)}/></label><label>Compatibilidade declarada<input required maxLength={300} value={compatibility} onChange={e=>setCompatibility(e.target.value)}/></label><label>Achado<textarea required maxLength={1500} value={finding} onChange={e=>setFinding(e.target.value)}/></label><button type="submit" disabled={mutation.loading}>Registrar hipótese e liberar reserva</button></form></details>}
 {x.sources.map(s=><article key={s.sourceId} className="entry"><strong>{s.title}</strong><p className="meta">Hipótese não validada · {s.url} · consulta {s.accessedAt}</p><p>{s.finding}</p><p className="meta">Versão: {s.version??'desconhecida'} · licença: {s.license??'desconhecida'} · compatibilidade: {s.compatibility}</p></article>)}
 </div>}
 </section>
}

type GlobalCandidate={globalId:string;version:number;globalHash:string;title:string;summary:string;kind:string;role:string;scope:{kind:string;version?:string};competencies:string[];license:string;compatibility:string;contextEligible:false};
type Adaptation={aliasId:string;revision:number;globalId:string;globalVersion:number;localEntityId:string;localVersion:number;currentCompatibility:string;updateAvailable:boolean;latestGlobalVersion:number};
export function GlobalGuildPanel({project,token}:Props){
 const records=useRemote<{items:GlobalCandidate[];adaptations:Adaptation[];observedUnityVersion:string|null;limitations:string[]}>(url('/api/v1/global-guild',project),token);
 const archive=useRemote<{items:Archive[]}>(url('/api/v1/entity-history',project),token);
 const [selected,setSelected]=useState(''),[local,setLocal]=useState(''),[alias,setAlias]=useState(''),[reason,setReason]=useState('');
 const [gid,setGid]=useState(''),[title,setTitle]=useState(''),[summary,setSummary]=useState(''),[competencies,setCompetencies]=useState(''),[scope,setScope]=useState('universal'),[unity,setUnity]=useState(''),[license,setLicense]=useState('CC0-1.0'),[reviewed,setReviewed]=useState(false);
 const action=useCommand<unknown>(token),g=records.data?.items.find(x=>x.globalId===selected),a=archive.data?.items.find(x=>archiveKey(x)===local);
 const existing=records.data?.adaptations.find(x=>x.aliasId===alias);
 useEffect(()=>{if(action.data){records.reload();archive.reload()}},[action.data]);
 return <section className="entry"><div className="entry-head"><strong>Grande Biblioteca · acervo universal e local</strong><span className="badge">candidatas</span></div>
 <p className="meta">Projeto atual: {project}. O acervo abaixo é somente revisão do usuário local; não injeta contexto global, não transfere fontes privadas e não concede competência.</p>
 <button onClick={()=>{records.reload();archive.reload()}} disabled={action.loading}>Atualizar</button><Feedback {...records}/><Feedback {...archive}/><Feedback {...action}/>
 {records.data&&<><p className="meta">Unity declarada pelo projeto: {records.data.observedUnityVersion??'desconhecida'}</p><label>Identidade global <select value={selected} onChange={e=>{setSelected(e.target.value);action.clear()}}><option value="">Selecionar</option>{records.data.items.map(x=><option key={x.globalId} value={x.globalId}>{x.title} · v{x.version} · {x.compatibility}</option>)}</select></label>
 {g&&<article className="entry"><strong>{g.title}</strong><p>{g.summary}</p><p className="meta">{g.scope.kind} {g.scope.version??''} · {g.license} (declarada) · {g.kind} · {g.role}</p><p>Competências propostas: {(g.competencies??[]).join(', ')}</p><p className="meta">Origem: resumo generalizado explícito; aprovação e licença não verificadas. Hash {g.globalHash.slice(0,12)}</p></article>}
 <label>Versão local arquivada <select value={local} onChange={e=>setLocal(e.target.value)}><option value="">Selecionar</option>{archive.data?.items.map(x=><option key={archiveKey(x)} value={archiveKey(x)}>{x.entityId} · v{x.version}</option>)}</select></label>
 {g&&a&&<form onSubmit={e=>{e.preventDefault();void action.run(url('/api/v1/global-guild/adapt',project),{aliasId:alias,expectedRevision:existing?.revision??0,globalId:g.globalId,globalVersion:g.version,expectedGlobalHash:g.globalHash,localEntityId:a.entityId,localVersion:a.version,expectedLocalHash:a.snapshotHash,reason})}}><label>Alias local estável <input required pattern="[a-z][a-z0-9-]{0,63}" value={alias} onChange={e=>setAlias(e.target.value)}/></label><label>Justificativa<textarea required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={action.loading||!g.compatibility.startsWith('compatible')||g.kind!==a.kind||g.role!==a.role} type="submit">Propor adaptação sem alterar arquivos</button></form>}
 <details><summary>Generalizar versão local</summary><form onSubmit={e=>{e.preventDefault();if(!a)return;void action.run(url('/api/v1/global-guild',project),{globalId:gid,expectedVersion:records.data?.items.find(x=>x.globalId===gid)?.version??0,source:{entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash},scope:scope==='universal'?{kind:scope}:{kind:scope,version:unity},title,summary,competencies:competencies.split(',').map(x=>x.trim()).filter(Boolean),license,reviewedGeneralization:reviewed})}}>
 <p className="meta">Selecione acima uma versão local. Escreva um resumo novo, sem código, paths, identificadores privados ou segredos.</p>
 <label>ID global <input required pattern="[a-z][a-z0-9-]{0,63}" value={gid} onChange={e=>setGid(e.target.value)}/></label><label>Título<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Resumo generalizado<textarea required maxLength={2000} value={summary} onChange={e=>setSummary(e.target.value)}/></label><label>Competências separadas por vírgula<input required value={competencies} onChange={e=>setCompetencies(e.target.value)}/></label>
 <label>Escopo<select value={scope} onChange={e=>setScope(e.target.value)}><option value="universal">Universal</option><option value="unity">Unity · versão exata</option></select></label>{scope==='unity'&&<label>Versão Unity<input required placeholder="6000.3.0f1" value={unity} onChange={e=>setUnity(e.target.value)}/></label>}
 <label>Licença declarada<select value={license} onChange={e=>setLicense(e.target.value)}>{['CC0-1.0','CC-BY-4.0','MIT','Apache-2.0','BSD-2-Clause','BSD-3-Clause'].map(x=><option key={x}>{x}</option>)}</select></label><label><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> Revisei a generalização e a licença; não há dados privados intencionais.</label><button type="submit" disabled={action.loading||!a||!reviewed}>Registrar candidata global</button></form></details>
 <strong>Adaptações deste projeto</strong>{records.data.adaptations.map(x=><article key={x.aliasId} className="entry"><strong>{x.aliasId}</strong><p className="meta">{x.localEntityId} v{x.localVersion} → {x.globalId} v{x.globalVersion} · revisão {x.revision} · {x.currentCompatibility}</p>{x.updateAvailable&&<p>Nova versão global v{x.latestGlobalVersion} disponível para revisão; versão local permanece intacta.</p>}</article>)}<Limitations items={records.data.limitations}/></>}
 </section>
}
type EvidenceReview={staticTrialCount:number;distinctSuiteCount:number;distinctEnvironmentCount:number;behavioralSampleCount:number;grade:null;ranking:null;strata:{trialId:string;suiteId:string;suiteVersion:number;caseCount:number;passed:number;heldoutCount:number;heldoutPassed:number;criticalFailures:number}[];unavailable:{trialId:string;reason:string}[];limitations:string[];truncated:boolean};
export function MageEvidencePanel({project,token,entityId}:Props&{entityId:string}){
 const archive=useRemote<{items:Archive[]}>(url('/api/v1/entity-history',project),token);
 const [selected,setSelected]=useState(''),report=useCommand<EvidenceReview>(token);
 const versions=archive.data?.items.filter(x=>x.entityId===entityId)??[],v=versions.find(x=>archiveKey(x)===selected);
 return <section className="folio-card"><strong>Academia · evidências por versão</strong><p className="meta">Sem graduação ou ranking automático; resultados de antecessores não são herdados.</p><Feedback {...archive}/>{archive.data&&!versions.length&&<p className="meta">Nenhuma versão arquivada; competência avaliada indisponível.</p>}
 {!!versions.length&&<label>Versão arquivada<select value={selected} onChange={e=>{setSelected(e.target.value);report.clear()}}><option value="">Selecionar versão</option>{versions.map(x=><option key={archiveKey(x)} value={archiveKey(x)}>v{x.version} · {x.snapshotHash.slice(0,12)}</option>)}</select></label>}
 {v&&<><p className="meta">Genealogia declarada: {(v.parents??[]).map(p=>p.entityId+' v'+p.version).join(', ')||'sem antecessores'}.</p><button disabled={report.loading} onClick={()=>void report.run(url('/api/v1/evaluations/competence',project),{entityId,version:v.version,snapshotHash:v.snapshotHash})}>Rever evidências da versão</button></>}
 <Feedback {...report}/>{report.data&&<><p className="meta">Provas estáticas reexecutadas: {report.data.staticTrialCount} · suites distintas: {report.data.distinctSuiteCount} · ambientes: {report.data.distinctEnvironmentCount}. Amostra comportamental: indisponível. Grau: indisponível.</p>{report.data.strata.map(s=><p key={s.trialId}>{s.suiteId} v{s.suiteVersion} · {s.passed}/{s.caseCount} verificações estáticas · falhas críticas {s.criticalFailures}</p>)}{report.data.unavailable.length>0&&<p role="alert">{report.data.unavailable.length} trials não reproduzíveis ou inconsistentes.</p>}{report.data.truncated&&<p>Listagem limitada a 50 trials.</p>}<Limitations items={report.data.limitations}/></>}
 </section>
}

type GateRecord={gateId:string;revision:number;gateHash:string;state:string;spec:{baseline:VersionRef;candidate:VersionRef};evidence:{risk:string;staticEligible:boolean;blockers:string[];comparison:{heldoutGain:number;heldoutPassed:number;heldoutCount:number;criticalFailed:string[];regressions:{id:string}[]}}};
export function PromotionGatePanel({project,token}:Props){
 const records=useRemote<{items:GateRecord[]}>(url('/api/v1/promotion-gates',project),token);
 const [selected,setSelected]=useState(''),[reason,setReason]=useState('');
 const command=useCommand<GateRecord>(token),g=records.data?.items.find(x=>x.gateId===selected);
 useEffect(()=>{if(command.data){records.reload();setReason('')}},[command.data]);
 function review(decision:'reject'|'review_static_evidence'){if(!g)return;void command.run(url('/api/v1/promotion-gates/review',project),{gateId:g.gateId,expectedRevision:g.revision,expectedGateHash:g.gateHash,decision,reason})}
 return <section className="entry"><div className="entry-head"><strong>Academia · gates de revisão</strong></div><p className="meta">Revisão estática não autoriza promoção ou ativação. O Core reexecuta as provas antes de aceitar uma decisão.</p>
 <button disabled={command.loading} onClick={records.reload}>Atualizar gates</button><Feedback {...records}/><Feedback {...command}/>
 <label>Gate<select value={selected} onChange={e=>{setSelected(e.target.value);setReason('');command.clear()}} disabled={command.loading}><option value="">Selecionar</option>{records.data?.items.map(x=><option key={x.gateId} value={x.gateId}>{x.spec.candidate.entityId} v{x.spec.candidate.version} · {x.state}</option>)}</select></label>
 {g&&<article className="entry"><strong>{g.spec.baseline.entityId} · v{g.spec.baseline.version} → v{g.spec.candidate.version}</strong><p className="meta">{g.state} · {g.evidence.risk} · revisão {g.revision}</p><p>Casos reservados: {g.evidence.comparison.heldoutPassed}/{g.evidence.comparison.heldoutCount} · ganho {g.evidence.comparison.heldoutGain} · regressões {g.evidence.comparison.regressions.length} · falhas críticas {g.evidence.comparison.criticalFailed.length}.</p><ul>{g.evidence.blockers.map(b=><li key={b}>{b}</li>)}</ul>
 {g.state==='review_pending'&&<><label>Justificativa<textarea required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label><div className="btn-row"><button disabled={command.loading||!reason.trim()} onClick={()=>review('reject')}>Rejeitar</button><button disabled={command.loading||!reason.trim()||!g.evidence.staticEligible} onClick={()=>review('review_static_evidence')}>Registrar revisão estática</button></div></>}</article>}
 </section>
}
type SandboxTrial={trialId:string;toolId:string;toolVersion:number;status:string;allCasesPassed?:boolean;trialHash:string;cases:{caseId:string;split:string;critical:boolean;passed:boolean;status:string}[]};
type SandboxSuite={suiteId:string;version:number;suiteHash:string;caseCount:number};
type SandboxResult={status:string;reason?:string;trialHash?:string};
export function ForgeTrialsPanel({project,token}:Props){
 const tools=useRemote<{items:ToolRef[]}>(url('/api/v1/tool-forge',project),token),records=useRemote<{items:SandboxTrial[]}>(url('/api/v1/tool-forge/trials',project),token);
 const [selected,setSelected]=useState(''),[cases,setCases]=useState(''),[parseError,setParseError]=useState(''),[confirmed,setConfirmed]=useState(false);
 const suite=useCommand<SandboxSuite>(token),trial=useCommand<SandboxResult>(token),t=tools.data?.items.find(x=>toolKey(x)===selected);
 useEffect(()=>{if(trial.data)records.reload()},[trial.data]);
 function prepare(){if(!t)return;try{const parsed:unknown=JSON.parse(cases);if(!Array.isArray(parsed))throw Error('Informe uma lista JSON de casos.');setParseError('');setConfirmed(false);trial.clear();void suite.run(url('/api/v1/tool-forge/reserved-suite',project),{suiteId:crypto.randomUUID(),expectedVersion:0,toolId:t.toolId,toolVersion:t.version,expectedPackageHash:t.packageHash,cases:parsed})}catch(e){setParseError(message(e))}}
 return <section className="entry"><div className="entry-head"><strong>Forja · ensaios reservados</strong></div><p className="meta">Apenas usuário local. Não inclua segredos nos casos; entradas são enviadas ao sandbox. Linux rootless opcional, Windows indisponível. Ensaios não concedem promoção.</p><button disabled={trial.loading||suite.loading} onClick={()=>{tools.reload();records.reload()}}>Atualizar</button><Feedback {...tools}/><Feedback {...records}/>
 <label>Versão candidata<select value={selected} disabled={suite.loading||trial.loading} onChange={e=>{setSelected(e.target.value);setConfirmed(false);suite.clear();trial.clear()}}><option value="">Selecionar</option>{tools.data?.items.map(t=><option key={toolKey(t)} value={toolKey(t)}>{t.toolId} · v{t.version}</option>)}</select></label>
 <label>Casos privados (JSON)<textarea value={cases} maxLength={100000} onChange={e=>{setCases(e.target.value);suite.clear();trial.clear();setConfirmed(false)}} disabled={suite.loading||trial.loading} placeholder={'[{"id":"dev","split":"development","critical":false,"input":{},"expected":{}},{"id":"held","split":"heldout","critical":true,"input":{},"expected":{}}]'}/></label>
 {parseError&&<p role="alert">{parseError}</p>}<button disabled={!t||!cases.trim()||suite.loading||trial.loading} onClick={prepare}>Fixar suite privada</button><Feedback {...suite}/>
 {suite.data&&<><p className="meta">Suite v{suite.data.version} · {suite.data.caseCount} casos · {suite.data.suiteHash.slice(0,16)}</p><label><input type="checkbox" checked={confirmed} disabled={trial.loading} onChange={e=>setConfirmed(e.target.checked)}/> Autorizo um ensaio local desta suite no sandbox, se elegível.</label><button disabled={!confirmed||trial.loading} onClick={()=>{const x=suite.data;if(x){setConfirmed(false);void trial.run(url('/api/v1/tool-forge/trial',project),{trialId:crypto.randomUUID(),suiteId:x.suiteId,suiteVersion:x.version,expectedSuiteHash:x.suiteHash,confirmLocalSandbox:true})}}}>Executar ensaio</button></>}
 <Feedback {...trial}/>{trial.data&&<p role="status">Resultado: {trial.data.status} {trial.data.reason??''}</p>}
 {records.data?.items.map(x=><article className="entry" key={x.trialId}><strong>{x.toolId} v{x.toolVersion}</strong><p className="meta">{x.status} · {x.allCasesPassed?'todos os casos passaram':'prova incompleta ou não aprovada'}</p><ul>{x.cases.map(c=><li key={c.caseId}>{c.caseId} · {c.split}{c.critical?' · crítico':''} · {c.passed?'passou':c.status}</li>)}</ul></article>)}
 </section>
}
