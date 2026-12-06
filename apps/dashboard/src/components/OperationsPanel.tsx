import React,{useEffect,useRef,useState} from 'react';
import {dashboardApi,type OperationView} from '../api';
export function OperationsPanel({project,token,onError}:{project:string;token:string;onError:(msg:string)=>void}){
 const [items,setItems]=useState<OperationView[]>([]);
 const [cursor,setCursor]=useState<string|null>(null);
 const [paths,setPaths]=useState('');
 const [busy,setBusy]=useState(false);
 const key=useRef<{body:string;id:string}|null>(null);
 const active=useRef(project);active.current=project;
 const refresh=async(next?:string)=>{const page=await dashboardApi.operations(project,token,next);if(active.current!==project)return;setItems(old=>next?[...old,...page.items]:page.items);setCursor(page.nextCursor)};
 const run=async(action:()=>Promise<unknown>)=>{setBusy(true);try{await action();await refresh()}catch(e){onError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 useEffect(()=>{setItems([]);setCursor(null);key.current=null;setPaths('');},[project]);
 return <div className="entry">
  <div className="entry-head"><strong>Santuário — operações persistentes</strong></div>
  <p className="meta">Inspeção de arquivos explícitos, sem alterar o projeto. Hashes não constituem validação independente nem backup.</p>
  <label htmlFor="operation-paths">Arquivos relativos (um por linha, até 32)</label>
  <textarea id="operation-paths" rows={3} value={paths} onChange={e=>setPaths(e.target.value)} placeholder="Assets/Scripts/Player.cs"/>
  <div className="btn-row">
   <button disabled={busy||!paths.trim()} onClick={()=>void run(async()=>{const list=paths.split('\n').map(p=>p.trim()).filter(Boolean);const body=JSON.stringify(list);if(key.current?.body!==body)key.current={body,id:crypto.randomUUID()};await dashboardApi.inspectWorkspace(project,token,list,key.current.id);key.current=null;})}>Enfileirar inspeção</button>
   <button disabled={busy} onClick={()=>void run(async()=>{})}>Atualizar operações</button>
  </div>
  {items.length===0&&<p className="meta">Nenhuma operação carregada. Atualize para consultar o histórico deste projeto.</p>}
  {items.map(op=><div className="entry" key={op.operationId}>
    <strong>{op.kind} · {op.status}</strong>
    <p className="meta">{op.operationId} · revisão {op.revision}</p>
    {op.reason&&<p>{op.reason}</p>}
    {['pending','running'].includes(op.status)&&<button disabled={busy} onClick={()=>void run(()=>dashboardApi.cancelOperation(project,token,op))}>Cancelar</button>}
    {op.status==='recovery_required'&&<button disabled={busy} onClick={()=>{const reason=window.prompt('Motivo para descartar o resultado de leitura interrompido:');if(reason?.trim())void run(()=>dashboardApi.reconcileOperation(project,token,op,reason));}}>Reconciliar leitura interrompida</button>}
    {op.result&&<details><summary>Manifesto ({op.result.files.length} arquivos)</summary><pre>{JSON.stringify(op.result,null,2)}</pre></details>}
  </div>)}
  {cursor&&<button disabled={busy} onClick={()=>{setBusy(true);void refresh(cursor).catch(e=>onError(String(e))).finally(()=>setBusy(false));}}>Carregar mais</button>}
 </div>
}
