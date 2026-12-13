import React,{useState} from 'react';
import type {PortalTransport} from '../transport/index';
import {unwrap,type Item} from './model';
import {Button,Panel} from './components';

const labels:Record<string,string>={
 received:'Arquivos reconhecidos no projeto. A execução depende do Antigravity local.',
 installed:'Instalado · reconhecimento pelo Antigravity pendente de verificação',
 from_skill:'Criar agente de consulta usando a habilidade existente',
 outdated:'Atualizar arquivos do mago',missing:'Preparar instalação',
 customized:'Edição local preservada. Compare os arquivos antes de atualizar.',
 blocked:'Revise a identidade ou disponibilidade no catálogo.',
 recover:'Instalação interrompida. Abra o registro para recuperar.',
 reference:'Somente referência · revise o cadastro para habilitar o agente'
};
export function GuildSetup({items,projectId,transport,refresh}:{items:Item[];projectId:string;transport:PortalTransport;refresh:()=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[skip,setSkip]=useState<string[]>([]);
 const rows=items.filter(i=>i.sync),selected=rows.filter(i=>i.decisionAction?.operationKind==='mage.projection.install'&&!skip.includes(i.id)).slice(0,20);
 if(!rows.length)return null;
 async function prepare(){
  setBusy(true);let first='',count=0;
  try{
   for(const i of selected){
    const v=unwrap<any>(await transport.callTool('portal_request_domain_decision',{expectedProjectId:projectId,operationKind:'mage.projection.install',targetRevision:1,targetId:i.id,deferWindow:true,reason:'Disponibilizar este mago no Antigravity para consultas no projeto.',idempotencyKey:'guild-'+crypto.randomUUID()}));
    if(v.projectId!==projectId||v.preview?.targetId!==i.id||v.state!=='pending'||!v.intentId)throw Error();
    first ||= v.intentId;count++;
   }
   const status=unwrap<any>(await transport.callTool('portal_open_human_intent',{expectedProjectId:projectId,intentId:first}));
   setMessage(status.dialog?.launched?'Confira os magos na janela local. Para revisar juntos, marque a opção de incluir os outros pedidos. No modo supervisionado, abra cada pedido nas pendências.':'Abra os pedidos nas pendências para confirmar.');
  }catch{setMessage(count+' pedidos preparados. Confira as pendências e as alterações nos arquivos antes de tentar de novo.')}
  finally{setBusy(false);refresh()}
 }
 return <Panel title="Magos no Antigravity"><p>Escolha quem poderá consultar o projeto. A instalação preserva as habilidades existentes. A execução depende do reconhecimento pelo Antigravity.</p>
 {rows.map(i=><label key={i.id} className="aa-mage-line">{i.decisionAction?.operationKind==='mage.projection.install'&&<input type="checkbox" disabled={busy} checked={selected.includes(i)} onChange={()=>setSkip(skip.includes(i.id)?skip.filter(x=>x!==i.id):[...skip,i.id])}/>}<span><strong>{i.title}</strong><br/>{labels[i.sync!]}</span></label>)}
 <div className="aa-actions">{selected.length>0&&<Button disabled={busy} onClick={()=>void prepare()}>{busy?'Preparando pedidos…':'Revisar instalação ('+selected.length+')'}</Button>}<Button disabled={busy} onClick={refresh}>Verificar instalação</Button></div>
 <p role="status">{message}</p></Panel>
}
