import React,{useEffect,useRef,useState} from 'react';
import type {PortalTransport} from '../transport/index';
import {unwrap,type Item} from './model';
import {Button,Notice} from './components';
type View={projectId:string;intentId:string;state:string;preview:{operationKind:string;targetId:string;control?:{taskId?:string;criterionId?:string}};receipt?:{kind:string;state:string}|null;effect?:{state:string;hostExecutionVerified?:boolean;receipt?:{response?:string};code?:string}|null;dialog?:{launched:boolean;reason?:string}};
const makeKey=()=> 'ui-domain-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export function DomainDecision({item,projectId,transport,onChanged}:{item:Item;projectId:string;transport:PortalTransport;onChanged:()=>void}){
 const [reason,setReason]=useState(''),[decision,setDecision]=useState(''),[outcome,setOutcome]=useState('blocked_insufficient_evidence'),[refs,setRefs]=useState(''),[criteria,setCriteria]=useState(''),[status,setStatus]=useState(''),[view,setView]=useState<View|null>(null),[busy,setBusy]=useState(false);
 const [reviewRequestId,setReviewRequestId]=useState(''),[reviewRevision,setReviewRevision]=useState(''),[modelId,setModelId]=useState(''),[effort,setEffort]=useState('');
 const key=useRef(makeKey()),request=useRef<Record<string,unknown>|null>(null),mounted=useRef(true),inFlight=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const action=item.decisionAction,council=action?.operationKind==='council.resolve',review=action?.operationKind==='council.review.attest',native=action?.operationKind==='native.run',intentId=view?.intentId??(item.domainIntent?item.id:null);
 async function invoke(name:string,args:Record<string,unknown>){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);
  try{
   const v=unwrap<View>(await transport.callTool(name,{expectedProjectId:projectId,...args}));
   if(v.projectId!==projectId||!v.intentId||(action&&(v.preview.targetId!==(action.targetId??item.id)||v.preview.operationKind!==action.operationKind||(action.taskId&&v.preview.control?.taskId!==action.taskId)||(action.criterionId&&v.preview.control?.criterionId!==action.criterionId)))||(item.domainIntent&&v.intentId!==item.id))throw Error('Intenção divergente');
   if(!mounted.current)return;
   setView(v);setStatus(v.state==='pending'?'Aguardando confirmação local'+(v.dialog?.reason&&!v.dialog.launched?' · '+v.dialog.reason:''):v.state==='approved'?'Decisão registrada · '+(v.receipt?.state??'consulte o recibo'):v.state==='declined'?'Recusada':v.state==='expired'?'Expirada':v.state);
   if(v.state!=='pending'&&!['dispatch_intent','running','cancel_intent','testing','approved_not_applied'].includes(v.effect?.state??''))onChanged();
  }catch(e){if(mounted.current)setStatus(String(e)+' · Consulte o registro ou repita a mesma solicitação.');}
  finally{inFlight.current=false;if(mounted.current)setBusy(false)}
 }
 useEffect(()=>{if(item.domainIntent)void invoke('portal_get_human_intent',{intentId:item.id});},[item.id]);
 useEffect(()=>{if(!intentId||(view?.state!=='pending'&&!['dispatch_intent','running','cancel_intent','testing','approved_not_applied'].includes(view?.effect?.state??'')))return;const t=setInterval(()=>void invoke('portal_get_human_intent',{intentId}),5000);return()=>clearInterval(t)},[intentId,view?.state,view?.effect?.state]);
 function submit(){
  if(!action)return;
  if(!request.current)request.current={operationKind:action.operationKind,targetId:action.targetId??item.id,targetRevision:action.targetRevision,...(action.taskId?{taskId:action.taskId}:{}),...(action.criterionId?{criterionId:action.criterionId}:{}),reason:reason.trim()||(routine?'Solicitado na Biblioteca Arcana para este projeto.':''),idempotencyKey:key.current,...(native?{...(modelId.trim()?{modelId:modelId.trim()}:{}),...(effort?{effort}:{}),...(reviewRequestId.trim()?{reviewRequestId:reviewRequestId.trim(),reviewRevision:Number(reviewRevision),evidenceRefs:refs.split('\n').map(x=>x.trim()).filter(Boolean)}:{})}:{}),...(council||review?{decision:decision.trim(),evidenceRefs:refs.split('\n').map(x=>x.trim()).filter(Boolean),...(council?{outcome,criteriaUsed:criteria.split('\n').map(x=>x.trim()).filter(Boolean)}:{})}:{})};
  void invoke('portal_request_domain_decision',request.current);
 }
 const routine=action?.operationKind==='mage.projection.install'||action?.operationKind==='expedition.archive';
 const locked=busy||request.current!==null||view!==null;
 return <section aria-label="Decisão humana"><h3>{review?"Atestar parecer humano":action?.operationKind==="mage.projection.install"?"Instalar mago no Antigravity":action?.operationKind==="mage.projection.rollback"?"Reverter projeção":"Confirmação local"}</h3><p className="aa-muted">O pedido não executa, materializa ou homologa. A decisão é registrada exclusivamente na janela local confiável.</p>
 {action&&!view&&<><label>{routine?'Observação opcional':'Motivo'} <textarea value={reason} maxLength={500} disabled={locked} onChange={e=>setReason(e.target.value)}/></label>
 {native&&<><p className="aa-muted">Execução isolada, somente leitura. Os arquivos exatos e a transferência de contexto serão apresentados na confirmação local.</p><label>Modelo explícito (opcional)<input value={modelId} maxLength={100} disabled={locked} onChange={e=>setModelId(e.target.value)} placeholder="Padrão do host"/></label><label>Esforço<select value={effort} disabled={locked} onChange={e=>setEffort(e.target.value)}>{['','low','medium','high','xhigh','max'].map(x=><option key={x} value={x}>{x||'Padrão do host'}</option>)}</select></label><label>ID do Conselho (opcional)<input value={reviewRequestId} disabled={locked} onChange={e=>setReviewRequestId(e.target.value)}/></label>{reviewRequestId.trim()&&<><label>Revisão do Conselho<input type="number" min={1} value={reviewRevision} disabled={locked} onChange={e=>setReviewRevision(e.target.value)}/></label><label>IDs de evidências<textarea value={refs} maxLength={6000} disabled={locked} onChange={e=>setRefs(e.target.value)}/></label></>}</>}
 {(council||review)&&<>{council&&<label>Resultado <select value={outcome} disabled={locked} onChange={e=>setOutcome(e.target.value)}><option value="blocked_insufficient_evidence">Bloquear por falta de evidência</option><option value="blocked_non_bypassable_gate">Bloquear por gate obrigatório</option><option value="escalated_to_supreme">Escalar ao Supremo</option><option value="resolved">Resolver</option></select></label>}<label>Decisão ou parecer <textarea value={decision} maxLength={1000} disabled={locked} onChange={e=>setDecision(e.target.value)}/></label>{council&&<label>Critérios (um por linha)<textarea value={criteria} maxLength={4000} disabled={locked} onChange={e=>setCriteria(e.target.value)}/></label>}<label>IDs de evidências (um por linha)<textarea value={refs} maxLength={6000} disabled={locked} onChange={e=>setRefs(e.target.value)}/></label></>}
 <Button disabled={busy||(!routine&&!reason.trim())||Boolean(native&&reviewRequestId.trim()&&(!Number.isSafeInteger(Number(reviewRevision))||Number(reviewRevision)<1||!refs.trim()))||Boolean((council||review)&&(!decision.trim()||((review||outcome==='resolved')&&!refs.trim())))} onClick={submit}>Solicitar confirmação local</Button></>}
 {intentId&&<><Button disabled={busy} onClick={()=>void invoke('portal_get_human_intent',{intentId})}>Consultar recibo</Button>{view?.state==='pending'&&<Button disabled={busy} onClick={()=>void invoke('portal_open_human_intent',{intentId})}>Reabrir janela local</Button>}</>}
 {status&&<Notice>{status}</Notice>}{view?.effect&&<p role="status">Efeito: {view.effect.state}{view.effect.hostExecutionVerified?' · processo CLI observado':''}</p>}
 </section>
}
