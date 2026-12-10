import React,{useEffect,useState} from 'react';
import {dashboardApi,type CodexEntry,type CodexView} from '../api';
const initial={preferenceId:'',expectedRevision:0,type:'preference' as CodexEntry['type'],subject:'',text:'',state:'active' as CodexEntry['state']};
export function CreatorCodexPanel({project,token,onError}:{project:string;token:string;onError:(s:string)=>void}){
 const [view,setView]=useState<CodexView|null>(null),[draft,setDraft]=useState(initial),[busy,setBusy]=useState(false);
 useEffect(()=>{const c=new AbortController();setView(null);setDraft(initial);void dashboardApi.codex(project,token,c.signal).then(v=>{if(!c.signal.aborted)setView(v)}).catch(e=>{if(!c.signal.aborted)onError(String(e))});return()=>c.abort()},[project,token]);
 async function action(fn:()=>Promise<unknown>){setBusy(true);try{await fn();setView(await dashboardApi.codex(project,token));setDraft(initial)}catch(e){onError(String(e))}finally{setBusy(false)}}
 function edit(e:CodexEntry){setDraft({preferenceId:e.preferenceId,expectedRevision:e.revision,type:e.type,subject:e.subject,text:e.text,state:e.state})}
 return <section className="entry"><div className="entry-head"><strong>Códice do Criador</strong><span className="badge">escopo local</span></div>
 <p className="meta">Contexto explícito deste projeto. Não concede permissões ao agente nem transfere preferências a outros projetos.</p>
 {view&&<>{view.items.map(e=><div key={e.preferenceId} className="entry"><strong>{e.subject}</strong><p className="meta">{e.type} · R{e.revision} · {e.state}</p><p>{e.text}</p><div className="btn-row"><button disabled={busy} onClick={()=>edit(e)}>Editar</button><button disabled={busy} onClick={()=>{if(window.confirm('Remover o conteúdo e histórico ativo desta entrada? Backups anteriores exigem retenção separada.'))void action(()=>dashboardApi.removeCodex(project,token,e))}}>Remover</button></div></div>)}
 {view.possibleConflicts.map(c=><p key={c.subject} className="meta">Possível conflito em {c.subject}: revisar {(c.preferenceIds??[]).join(', ')}.</p>)}
 {view.truncated&&<p className="meta">Lista limitada; outras entradas não foram exibidas.</p>}
 <form onSubmit={e=>{e.preventDefault();void action(()=>dashboardApi.saveCodex(project,token,draft))}}>
 <label>Identificador <input required maxLength={128} disabled={busy||draft.expectedRevision>0} value={draft.preferenceId} onChange={e=>setDraft({...draft,preferenceId:e.target.value})}/></label>
 <label>Assunto <input required maxLength={128} disabled={busy} value={draft.subject} onChange={e=>setDraft({...draft,subject:e.target.value})}/></label>
 <label>Tipo <select disabled={busy} value={draft.type} onChange={e=>setDraft({...draft,type:e.target.value as CodexEntry['type']})}><option value="preference">Preferência</option><option value="rule">Regra</option><option value="hypothesis">Hipótese</option><option value="context_decision">Decisão contextual</option></select></label>
 <label>Conteúdo <textarea required rows={3} maxLength={1500} disabled={busy} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/></label>
 <label><input type="checkbox" checked={draft.state==='active'} disabled={busy} onChange={e=>setDraft({...draft,state:e.target.checked?'active':'disabled'})}/> Ativa</label>
 <div className="btn-row"><button disabled={busy||!draft.text.trim()} type="submit">{draft.expectedRevision?'Salvar revisão':'Criar entrada'}</button><button disabled={busy} type="button" onClick={()=>setDraft(initial)}>Limpar</button></div>
 </form></>}
 </section>
}
