import React from 'react';
import {Notice,Panel} from './components';
import {label,type ProjectMemory} from './model';
const status:Record<string,string>={promoted_to_permanent:'Promovido a permanente',ascension_rolled_back:'Promoção revertida',registered_review_only:'Versão registrada',retired_review_only:'Versão retirada',awaiting_review:'Aguardando revisão',accepted:'Aceito na origem',rejected:'Recusado na origem'};

export function ProjectCollection({memory:m,page}:{memory:ProjectMemory;page:string}){
 if(!m.available)return <Notice kind="warn">Não foi possível conferir o acervo. Verifique a pasta do projeto e atualize a Biblioteca.</Notice>;
 const items=m.items.filter(x=>page==='library'||(page==='guild'?x.kind==='mage':x.kind!=='mage'));
 if(page!=='library'&&!items.length&&!m.conflicts&&!m.invalid&&!m.pending)return null;
 return <Panel title="Memória do projeto">
  <p>{m.enabled?'Sincronização ativa. Inclua as mudanças no próximo commit.':'Gravação automática desativada. Os registros existentes continuam disponíveis.'}</p>
  {!!m.pending&&<Notice kind="warn">{m.pending===1?'Um arquivo novo ainda está fora do Git. Inclua esse arquivo':m.pending+' arquivos novos ainda estão fora do Git. Inclua esses arquivos'} no commit para que cheguem ao outro computador.</Notice>}
  {!!m.recognized&&<p>Especialistas reconhecidos no projeto · {m.recognized}</p>}
  {!!m.conflicts&&<Notice kind="warn">Há versões divergentes do mesmo registro. As duas foram preservadas. Compare os detalhes e mantenha a versão correta no Git.</Notice>}
  {(m.partial||m.invalid>0)&&<Notice kind="warn">Acervo parcial. Confira a pasta e o histórico do Git antes de continuar. Arquivos inválidos foram ignorados.</Notice>}
  {items.length>0&&<details open={m.conflicts>0}>
   <summary>Consultar registros compartilhados ({items.length})</summary>
   <p className="aa-muted">O histórico recebido não autoriza execução ou promoção neste computador.</p>
   {items.map(x=><details key={x.path}>
    <summary>{x.conflict?'Conflito · ':''}{x.kind==='mage'?'Mago':x.kind==='learning'?'Aprendizado':'Histórico'} · {x.title} · v{x.revision}</summary>
    <p>{status[x.state]??(label(x.state)===x.state?'Registro de origem':label(x.state))}</p><p>{x.summary}</p>
    {!!x.competencies.length&&<p>{x.competencies.join(' · ')}</p>}
    {!!x.parents.length&&<p>Origem · {x.parents.join(', ')}</p>}
    <small style={{overflowWrap:'anywhere'}}>{x.path}</small>
   </details>)}
  </details>}
  {m.total>m.items.length&&<p>Use a busca da Biblioteca para consultar os demais registros.</p>}
 </Panel>;
}
