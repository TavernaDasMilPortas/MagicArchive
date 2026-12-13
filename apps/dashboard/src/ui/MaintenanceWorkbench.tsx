import React,{useRef,useState} from 'react';
import type {PortalTransport} from '../transport/index';
import {unwrap} from './model';
import {Button,Panel,Notice} from './components';
type Receipt={projectId:string;launched:boolean;reason:string;operationPerformed:boolean};
export function MaintenanceWorkbench({projectId,transport,section='maintenance'}:{projectId:string;transport:PortalTransport;section?:'maintenance'|'transfer'|'advanced'}){
 const lock=useRef(false),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState<Receipt|null>(null),[error,setError]=useState('');
 async function launch(){if(lock.current)return;lock.current=true;setBusy(true);setError('');setReceipt(null);try{const v=unwrap<Receipt>(await transport.callTool('portal_open_maintenance',{expectedProjectId:projectId,section}));if(v.projectId!==projectId||v.operationPerformed!==false)throw Error('Recibo inválido');setReceipt(v)}catch(e){setError(String(e))}finally{lock.current=false;setBusy(false)}}
 if(section==='transfer')return <div className="aa-actions">
 <Button disabled={busy} onClick={()=>void launch()}>{busy?'Abrindo…':'Sincronizar biblioteca'}</Button>
 <small>Ao arquivar uma missão homologada, o resumo fica pronto para o próximo commit. Para desativar, abra Memória automática no Git.</small>
 {receipt&&<Notice>{receipt.launched?'Escolha Memória automática no Git para ajustar o projeto. Para transferir a base completa, use Salvar cópia ou Puxar biblioteca.':'Abra o instalador e escolha Sincronizar biblioteca.'}</Notice>}
 {error&&<Notice kind="error">Não foi possível abrir a janela. Use Sincronizar biblioteca no instalador.</Notice>}</div>;
 return <Panel title={section==='advanced'?'Operações reservadas ao criador':'Central de instalação e manutenção'}><p>{section==='advanced'?'Abra a janela local para atos administrativos de Codex, Guilda Global, experimentos, contratos, worktrees, dispositivos e evidências. O Core mantém as permissões e nenhuma ação é autorizada por abrir a janela.':'Instalação, atualização e reparo são operações globais da máquina. A janela local do Setup apresenta o diagnóstico e exige uma ação humana; abrir a janela não instala nem repara nada.'}</p>{<Button disabled={busy} onClick={()=>void launch()}>{busy?'Solicitando janela…':section==='advanced'?'Abrir operações locais':'Abrir central local'}</Button>}{receipt&&<Notice>{receipt.launched?'Janela solicitada. Consulte o resultado no Setup; nenhuma operação foi confirmada.':'Janela indisponível ('+receipt.reason+'). Abra o Setup pelo menu Iniciar.'}</Notice>}{error&&<Notice kind="error">{error}. Nenhuma operação deve ser presumida.</Notice>}</Panel>
}
