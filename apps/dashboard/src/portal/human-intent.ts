import type {PortalTransport} from '../transport/index.ts';
type IntentState='pending'|'approved'|'declined'|'expired';
interface IntentView {
 projectId:string; intentId:string; previewHash:string; revision:number; state:IntentState;
 preview:{missionId:string;taskId:string;planVersion:number;planHash:string;reason:string};
 receipt?:{approvalId?:string;approvalHash?:string}|null;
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
export function mountTaskAuthorityCard({transport,projectId,missionId,taskId,title,stillCurrent}:{transport:PortalTransport;projectId:string;missionId:string;taskId:string;title:string;stillCurrent:()=>boolean}):HTMLElement{
 const card=document.createElement('section');card.className='mage';
 const heading=document.createElement('strong');heading.textContent='Autoridade · '+title;
 const desc=document.createElement('p');desc.className='muted';desc.textContent='Solicite uma autorização explícita de reserva cooperativa. Nenhuma execução, escrita ou aprovação acontece neste painel.';
 const reason=document.createElement('input');reason.maxLength=500;reason.placeholder='Motivo da solicitação';reason.setAttribute('aria-label','Motivo para autorizar '+title);
 const request=document.createElement('button');request.textContent='Solicitar confirmação local';
 const refresh=document.createElement('button');refresh.textContent='Consultar decisão';refresh.hidden=true;
 const reopen=document.createElement('button');reopen.textContent='Reabrir confirmação gráfica';reopen.hidden=true;
 const status=document.createElement('p');status.className='muted';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 card.append(heading,desc,reason,request,refresh,reopen,status);
 let intent:IntentView|null=null,busy=false,requestKey:string|null=null,requestReason='';
 function update(){request.disabled=busy||!reason.value.trim()||intent?.state==='pending'||intent?.state==='approved';reason.disabled=busy||requestKey!==null;refresh.disabled=busy;reopen.disabled=busy}
 reason.addEventListener('input',update);update();
 function render(v:IntentView){
  if(v.projectId!==projectId||v.preview.missionId!==missionId||v.preview.taskId!==taskId)throw Error('Intenção de outro projeto ou tarefa recusada.');
  intent=v;
  refresh.hidden=false;reopen.hidden=v.state!=='pending';
  if(v.state==='approved'){
   status.textContent=v.receipt?.approvalId?'Autorização registrada no Core · recibo '+v.receipt.approvalId:'Estado aprovado sem recibo disponível; consulte o Core.';
  }else if(v.state==='pending'){
   status.textContent='Aguardando decisão humana · plano v'+v.preview.planVersion+(v.dialog?.launched?' · janela solicitada.':v.dialog?.reason&&v.dialog.reason!=='status_only'?' · janela indisponível ('+v.dialog.reason+').':'')+' O pedido não autoriza a tarefa.';
  }else{status.textContent=v.state==='declined'?'Solicitação recusada.':'Solicitação expirada.';requestKey=null;requestReason=''}
  update();
 }
 async function action(name:string,args:Record<string,unknown>){
  if(busy||!stillCurrent())return;
  busy=true;update();status.textContent='Consultando o Core...';
  try{
   const v=value(await transport.callTool(name,{expectedProjectId:projectId,...args}));
   if(stillCurrent()&&card.isConnected)render(v);
  }catch(e){if(stillCurrent()&&card.isConnected)status.textContent=(e instanceof Error?e.message:'Operação indisponível')+' · Consulte ou repita a mesma solicitação, sem aprovar pelo chat.'}
  finally{busy=false;update()}
 }
 request.addEventListener('click',()=>{
  if(!requestKey){requestKey=key();requestReason=reason.value.trim()}
  void action('portal_request_task_authority',{missionId,taskId,reason:requestReason,idempotencyKey:requestKey});
 });
 refresh.addEventListener('click',()=>{if(intent)void action('portal_get_human_intent',{intentId:intent.intentId})});
 reopen.addEventListener('click',()=>{if(intent)void action('portal_open_human_intent',{intentId:intent.intentId})});
 return card;
}
