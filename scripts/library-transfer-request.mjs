import {isAbsolute} from 'node:path';
const ACTIONS=new Set(['export','preview','import','recover-preview','recover','reconcile-preview','reconcile-stage']);
function validPath(p){return typeof p==='string'&&p.length>0&&p.length<=4096&&!p.includes('\0')&&isAbsolute(p)}
export function argumentsFor(input){
 if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).some(k=>!['action','data','bundle','roots','confirm','previewHash','reviewDir','selection'].includes(k))||!ACTIONS.has(input.action)||!validPath(input.data))throw Error('Ação e caminho absoluto da Biblioteca são obrigatórios');
 const {action}=input,recovery=action.startsWith('recover'),mutating=['export','import','recover','reconcile-stage'].includes(action);
 if(mutating&&input.confirm!==true)throw Error('Confirmação explícita obrigatória');
 if(!recovery&&!validPath(input.bundle))throw Error('Informe um caminho absoluto para o pacote');
 if(['import','recover','reconcile-stage'].includes(action)&&! /^[a-f0-9]{64}$/.test(input.previewHash??''))throw Error('Prévia válida obrigatória');
 const roots=input.roots??{};
 if(!roots||Array.isArray(roots)||typeof roots!=='object'||Object.keys(roots).length>200||Object.entries(roots).some(([id,path])=>!/^project-[a-f0-9]{16}$/.test(id)||!validPath(path)))throw Error('Mapeamento de projetos inválido');
 const reconciling=action==='reconcile-stage';
 if(reconciling&&(!validPath(input.reviewDir)||!Array.isArray(input.selection)||input.selection.length<1||input.selection.length>200||new Set(input.selection).size!==input.selection.length||input.selection.some(id=>typeof id!=='string'||id.length>4096)))throw Error('Seleção explícita e pasta nova de revisão obrigatórias');
 if(!reconciling&&(input.reviewDir!==undefined||input.selection!==undefined))throw Error('Parâmetros de reconciliação fora da ação permitida');
 return {argv:[action,'--data',input.data,...(recovery?[]:['--bundle',input.bundle]),...(['import','recover','reconcile-stage'].includes(action)?['--expected-preview-hash',input.previewHash]:[])],rootOverrides:roots,...(reconciling?{reviewDir:input.reviewDir,selection:input.selection}:{})};
}
