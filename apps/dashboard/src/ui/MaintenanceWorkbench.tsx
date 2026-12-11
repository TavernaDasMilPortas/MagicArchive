import React,{useRef,useState} from 'react';
import type {PortalTransport} from '../transport/index';
import {unwrap} from './model';
import {Button,Panel,Notice} from './components';
type Receipt={projectId:string;launched:boolean;reason:string;operationPerformed:boolean};
export function MaintenanceWorkbench({projectId,transport}:{projectId:string;transport:PortalTransport}){
 const lock=useRef(false),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState<Receipt|null>(null),[error,setError]=useState('');
 async function launch(){if(lock.current)return;lock.current=true;setBusy(true);setError('');setReceipt(null);try{const v=unwrap<Receipt>(await transport.callTool('portal_open_maintenance',{expectedProjectId:projectId}));if(v.projectId!==projectId||v.operationPerformed!==false)throw Error('Recibo inválido');setReceipt(v)}catch(e){setError(String(e))}finally{lock.current=false;setBusy(false)}}
 return <Panel title="Central de instalação e manutenção"><p>Instalação, atualização e reparo são operações globais da máquina. A janela local do Setup apresenta o diagnóstico e exige uma ação humana; abrir a janela não instala nem repara nada.</p>{transport.mode==='mcp_app'?<Button disabled={busy} onClick={()=>void launch()}>{busy?'Solicitando janela…':'Abrir central local'}</Button>:<Notice>Contingência HTTP: abra MagicArchive-Setup.exe pelo menu Iniciar. Nenhum navegador ou PowerShell é necessário.</Notice>}{receipt&&<Notice>{receipt.launched?'Janela solicitada. Consulte o resultado no Setup; nenhuma operação foi confirmada.':'Janela indisponível ('+receipt.reason+'). Abra o Setup pelo menu Iniciar.'}</Notice>}{error&&<Notice kind="error">{error}. Nenhuma operação deve ser presumida.</Notice>}</Panel>
}
