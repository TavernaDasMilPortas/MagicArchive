import React,{useEffect,useRef,useState} from 'react';
import type {PortalTransport} from '../transport/index';
import {unwrap} from './model';
import {Button,Notice,Panel} from './components';
type R=Record<string,any>;
const key=()=> 'evo-ui-'+Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
export function FoundationEvolutionPanel({projectId,transport}:{projectId:string;transport:PortalTransport}){
 const [items,setItems]=useState<R[]>([]),[target,setTarget]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<R|null>(null),[strategy,setStrategy]=useState(''),[preview,setPreview]=useState<R|null>(null),[intent,setIntent]=useState<R|null>(null),[offset,setOffset]=useState(0),[more,setMore]=useState(false);
 const lock=useRef(false);
 const call=(action:string,payload:R={})=>transport.callTool('portal_foundation_action',{expectedProjectId:projectId,action,payload}).then(x=>unwrap<R>(x));
 async function refresh(){const x=await call('evolutionList',{offset,limit:20});if(!Array.isArray(x.items))throw Error('Resposta de evolução inválida');setItems(x.items);setMore(x.nextOffset!=null);if(selected){const fresh=x.items.find((i:R)=>i.evolutionId===selected.evolutionId);if(!fresh||fresh.proposalHash!==selected.proposalHash){setSelected(fresh??null);setPreview(null);}}}
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(String(e))}finally{lock.current=false;setBusy(false)}}
 useEffect(()=>{void run(refresh)},[projectId,transport,offset]);
 function choose(i:R){setSelected(i);setStrategy(i.recommendedStrategy);setPreview(null);setIntent(null)}
 async function decision(op:string){await run(async()=>{if(!selected||!reason.trim())throw Error('Informe proposta e justificativa');const foundationInput:R={expectedHash:selected.proposalHash};if(op==='apply'){if(!preview?.previewHash||preview.proposalHash!==selected.proposalHash||preview.strategy!==strategy)throw Error('Leia a prévia exata');foundationInput.expectedPreviewHash=preview.previewHash;foundationInput.selectedStrategy=strategy;}
 const x=unwrap<R>(await transport.callTool('portal_request_domain_decision',{expectedProjectId:projectId,operationKind:'foundation.evolution.'+op,targetId:selected.evolutionId,targetRevision:selected.revision,reason,idempotencyKey:key(),foundationInput}));setIntent(x)})}
 return <Panel title="Fundação viva — evolução localizada">
 <p>Compare alternativas, revise a prévia e solicite decisão local. A Fundação original permanece como referência histórica.</p>{error&&<Notice>{error}</Notice>}
 <label>Subsistemas específicos (um caminho por linha)<textarea rows={3} value={target} onChange={e=>setTarget(e.target.value)}/></label>
 <label>Justificativa <input maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <div className="aa-actions"><Button disabled={busy||!target.trim()||!reason.trim()} onClick={()=>void run(async()=>{const p=await call('evolutionPropose',{targetPaths:target.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),reason});choose(p);await refresh()})}>Preparar evolução</Button><Button disabled={busy} onClick={()=>void run(refresh)}>Atualizar histórico</Button></div>
 {items.map(i=><div key={i.evolutionId}><Button disabled={busy} onClick={()=>choose(i)}>{i.evolutionId} · {i.state} {i.journalState??''}</Button><p>{(i.targetPaths??[]).join(', ')}</p></div>)}
 <Button disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-20))}>Anterior</Button><Button disabled={busy||!more} onClick={()=>setOffset(offset+20)}>Próxima</Button>
 {selected&&<><h3>{selected.evolutionId}</h3><p>{selected.reason}</p><p>Estado: {selected.state} · journal: {selected.journalState??'sem escrita'}</p>
 <label>Estratégia <select value={strategy} onChange={e=>{setStrategy(e.target.value);setPreview(null)}}>{(selected.alternatives??[]).map((a:R)=><option key={a.strategy} value={a.strategy}>{a.strategy}</option>)}</select></label>
 <details><summary>Alternativas e evidências</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({alternatives:selected.alternatives,investigation:selected.investigation},null,2)}</pre></details>
 <div className="aa-actions"><Button disabled={busy||selected.state!=='proposed'||!strategy} onClick={()=>void run(async()=>setPreview(await call('evolutionPreview',{evolutionId:selected.evolutionId,expectedHash:selected.proposalHash,selectedStrategy:strategy})))}>Prévia de evolução</Button><Button disabled={busy||!preview||!reason.trim()||selected.state!=='proposed'} onClick={()=>void decision('apply')}>Solicitar aplicação</Button><Button disabled={busy||!reason.trim()||selected.state!=='proposed'||!!selected.journalState} onClick={()=>void decision('reject')}>Solicitar rejeição</Button><Button disabled={busy||!reason.trim()||!['applied','prepared','rolling_back','rollback_conflict'].includes(selected.journalState)} onClick={()=>void decision('rollback')}>Solicitar rollback</Button></div>
 {preview&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(preview,null,2)}</pre>}</>}
 {intent&&<><p>Intenção {intent.intentId} · {intent.state} · {intent.dialog?.launched?'janela solicitada':'confirmação local pendente'}</p><Button disabled={busy} onClick={()=>void run(async()=>{setIntent(unwrap<R>(await transport.callTool('portal_get_human_intent',{expectedProjectId:projectId,intentId:intent.intentId})));await refresh()})}>Consultar decisão</Button></>}
 </Panel>
}
