import type {PortalTransport} from '../transport/index.ts';
type IntentState='pending'|'approved'|'declined'|'expired';
export interface IntentSummary {taskId:string;intentId:string;state:IntentState;planVersion:number;currentGrant:boolean|null;approvalId:string|null}
interface IntentView {
 projectId:string; intentId:string; previewHash:string; revision:number; state:IntentState;
 preview:{missionId:string;taskId:string;planVersion:number;planHash:string;reason:string};
 receipt?:{approvalId?:string;approvalHash?:string}|null;
 currentGrant?:boolean;
 dialog?:{launched:boolean;reason?:string};
}
function value(raw:unknown):IntentView{
 const r=raw as {isError?:boolean;structuredContent?:IntentView;content?:Array<{text?:string}>};
 if(r?.isError)throw Error(r.content?.[0]?.text??'Solicitação recusada pelo Core.');
 const v=r?.structuredContent??JSON.parse(r?.content?.[0]?.text??'null');
 if(!v||typeof v.intentId!=='string'||!['pending','approved','declined','expired'].includes(v.state)||!v.preview)throw Error('Resposta de intenção inválida.');
 return v;
}
function key(){return 'ui-intent-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')}
export function mountTaskAuthorityCard({transport,projectId,missionId,taskId,title,initialIntent,stillCurrent}:{transport:PortalTransport;projectId:string;missionId:string;taskId:string;title:string;initialIntent?:IntentSummary|null;stillCurrent:()=>boolean}):HTMLElement{
 const card=document.createElement('section');card.className='mage';
 const heading=document.createElement('strong');heading.textContent='Autoridade · '+title;
 const desc=document.createElement('p');desc.className='muted';desc.textContent='Solicite uma autorização explícita de reserva cooperativa. Nenhuma execução, escrita ou aprovação acontece neste painel.';
 const reason=document.createElement('input');reason.maxLength=500;reason.placeholder='Motivo da solicitação';reason.setAttribute('aria-label','Motivo para autorizar '+title);
 const request=document.createElement('button');request.textContent='Solicitar confirmação local';
 const refresh=document.createElement('button');refresh.textContent='Consultar decisão';
 const reopen=document.createElement('button');reopen.textContent='Reabrir confirmação gráfica';reopen.hidden=true;
 const status=document.createElement('p');status.className='muted';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 card.append(heading,desc,reason,request,refresh,reopen,status);
 let intent:IntentView|null=null,busy=false,requestKey:string|null=null,requestReason='',hydrating=Boolean(initialIntent?.state==='pending'||(initialIntent?.state==='approved'&&initialIntent.currentGrant));
 function update(){request.disabled=busy||hydrating||!reason.value.trim()||intent?.state==='pending'||(intent?.state==='approved'&&intent.currentGrant!==false);reason.disabled=busy||requestKey!==null;refresh.disabled=busy;reopen.disabled=busy}
 reason.addEventListener('input',update);update();
 function render(v:IntentView){
  if(v.projectId!==projectId||v.preview.missionId!==missionId||v.preview.taskId!==taskId)throw Error('Intenção de outro projeto ou tarefa recusada.');
  intent=v;
  refresh.hidden=false;reopen.hidden=v.state!=='pending';
  if(v.state==='approved'&&v.currentGrant===false){requestKey=null;requestReason='';}
  if(v.state==='approved'){
   status.textContent=v.currentGrant===false?'Recibo histórico: a autorização não está mais vigente.':v.receipt?.approvalId?'Autorização registrada no Core · recibo '+v.receipt.approvalId:'Estado aprovado sem recibo disponível; consulte o Core.';
  }else if(v.state==='pending'){
   status.textContent='Aguardando decisão humana · plano v'+v.preview.planVersion+(v.dialog?.launched?' · janela solicitada.':v.dialog?.reason&&v.dialog.reason!=='status_only'?' · janela indisponível ('+v.dialog.reason+').':'')+' O pedido não autoriza a tarefa.';
  }else{status.textContent=v.state==='declined'?'Solicitação recusada.':'Solicitação expirada.';requestKey=null;requestReason=''}
  update();
 }
 async function action(name:string,args:Record<string,unknown>){
  if(busy||!stillCurrent())return;
  busy=true;update();status.textContent='Consultando o Core...';
  try{
   const raw=await transport.callTool(name,{expectedProjectId:projectId,...args});
   if(!stillCurrent()||!card.isConnected)return;
   if(name==='portal_get_current_task_intent'){
    const r=raw as {isError?:boolean;structuredContent?:{intent:IntentView|null};content?:Array<{text?:string}>};
    if(r.isError)throw Error(r.content?.[0]?.text??'Consulta recusada');
    const payload=r.structuredContent??JSON.parse(r.content?.[0]?.text??'null');
    if(!payload||!Object.hasOwn(payload,'intent'))throw Error('Resposta inválida');
    if(!payload.intent){intent=null;requestKey=null;requestReason='';status.textContent='Nenhuma solicitação para este plano.';return;}
    render(payload.intent);
   }else render(value(raw));
  }catch(e){if(stillCurrent()&&card.isConnected){status.textContent=(e instanceof Error?e.message:'Operação indisponível')+' · Consulte ou repita a mesma solicitação, sem aprovar pelo chat.';if(name==='portal_request_task_authority')queueMicrotask(()=>{if(stillCurrent()&&card.isConnected)void action('portal_get_current_task_intent',{missionId,taskId});});}}
  finally{busy=false;hydrating=false;update();if(intent?.state==='pending'&&stillCurrent()&&card.isConnected)schedulePoll();}
 }
 let poll:ReturnType<typeof setTimeout>|null=null;
 function schedulePoll(){if(poll!==null)return;poll=setTimeout(()=>{poll=null;if(card.isConnected&&stillCurrent()&&intent?.state==='pending'&&!busy)void action('portal_get_current_task_intent',{missionId,taskId});},4000);}
 request.addEventListener('click',()=>{
  if(!requestKey){requestKey=key();requestReason=reason.value.trim()}
  void action('portal_request_task_authority',{missionId,taskId,reason:requestReason,idempotencyKey:requestKey});
 });
 refresh.addEventListener('click',()=>void action('portal_get_current_task_intent',{missionId,taskId}));
 reopen.addEventListener('click',()=>{if(intent)void action('portal_open_human_intent',{intentId:intent.intentId})});
 if(initialIntent){
  // The room already carries one bounded Core projection, so reload needs no fan-out.
  if(initialIntent.state==='pending'||(initialIntent.state==='approved'&&initialIntent.currentGrant)){status.textContent='Recuperando decisão do Core...';queueMicrotask(()=>{if(card.isConnected&&stillCurrent())void action('portal_get_current_task_intent',{missionId,taskId});});}
  else if(initialIntent.state==='approved')status.textContent=initialIntent.currentGrant?'Autorização registrada no Core · recibo '+initialIntent.approvalId:'Recibo histórico: a autorização não está mais vigente.';
  else status.textContent=initialIntent.state==='declined'?'Solicitação recusada.':'Solicitação expirada.';
 }
 return card;
}
