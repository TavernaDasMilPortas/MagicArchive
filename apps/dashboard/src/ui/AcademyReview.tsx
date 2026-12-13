import React,{useState} from 'react';
import {Button} from './components';
type R=Record<string,any>;
type Props={gate:R;missions:{id:string;title:string;state:string|null}[];canAct:boolean;send:(step:string,data:R)=>void};
const empty=()=>({scenario:'',expected:'',critical:false});
export function AcademyReview({gate:g,missions,canAct,send}:Props){
 const [mission,setMission]=useState(''),[cases,setCases]=useState([empty(),empty()]);
 const [values,setValues]=useState<Record<string,string>>({});
 const field=(key:string,label:string,max=100)=><label>{label}<textarea rows={max>100?3:1} value={values[key]??''} maxLength={max} onChange={e=>setValues({...values,[key]:e.target.value})}/></label>;
 const submit=(title:string,step:string,data:R,ready=true)=><Button primary disabled={!canAct||!ready} onClick={()=>send(step,data)}>{title}</Button>;
 const variants=g.preparedVariants;
 const ref=(v:R)=>({resourceId:v.resourceId,expectedManifestHash:v.expectedManifestHash});
 const ids:string[]=g.caseIds??[];
 const results=ids.map((id,i)=>{
  const arm=(name:string)=>({passed:values[i+name]==='pass',observation:values[i+name+'note']});
  return {id,baseline:arm('base'),candidate:arm('new')};
 });
 const eligible=missions.filter(m=>!['validated','archived','cancelled'].includes(m.state??''));
 const distinct=new Set(cases.map(c=>c.scenario.trim().toLowerCase())).size===cases.length;
 const state=g.state;
 return <div className="aa-stack">
 {!canAct&&<p>Antes de enviar, registre a justificativa da decisão acima.</p>}
 {state==='review_pending'&&<><p>Confira os resultados dos ensaios antes de preparar as duas cópias de teste.</p>
 {submit('Concluir revisão dos ensaios','review',{decision:'review_static_evidence'})}
 <Button disabled={!canAct} onClick={()=>send('review',{decision:'reject'})}>Rejeitar proposta</Button></>}
 {state==='static_reviewed_behavior_blocked'&&!variants&&<>
 <label>Missão com plano atualizado<select value={mission} onChange={e=>setMission(e.target.value)}><option value="">Escolha a missão</option>{eligible.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
 <p>O projeto precisa de um plano atual para criar as cópias isoladas. A preparação mantém a versão ativa.</p>
 {submit('Preparar duas cópias','variants',{missionId:mission},eligible.some(m=>m.id===mission))}</>}
 {state==='static_reviewed_behavior_blocked'&&variants&&<>
 {field('hostVersion','Versão do Antigravity')}{field('model','Modelo usado nas duas versões')}{field('protocol','Como você vai testar as duas versões?',2000)}
 <p>Descreva pelo menos dois cenários distintos. Marque como crítico o que precisa funcionar para a aprovação.</p>
 {cases.map((c,i)=>{
  const update=(patch:Partial<typeof c>)=>setCases(cases.map((v,j)=>i===j?{...v,...patch}:v));
  return <fieldset key={i}><legend>Cenário {i+1}</legend>
  <label>Situação<textarea maxLength={1000} value={c.scenario} onChange={e=>update({scenario:e.target.value})}/></label>
  <label>Resultado esperado<textarea maxLength={1000} value={c.expected} onChange={e=>update({expected:e.target.value})}/></label>
  <label><input type="checkbox" checked={c.critical} onChange={e=>update({critical:e.target.checked})}/> Crítico</label>
  {cases.length>2&&<Button onClick={()=>setCases(cases.filter((_,j)=>i!==j))}>Remover cenário</Button>}</fieldset>
 })}
 {cases.length<16&&<Button onClick={()=>setCases([...cases,empty()])}>Adicionar cenário</Button>}
 {submit('Revisar plano de testes','protocol',{environment:values,worktrees:{baseline:ref(variants.baseline),candidate:ref(variants.candidate)},cases:cases.map((c,i)=>({...c,id:'case-'+(i+1)}))},
 distinct&&cases.some(c=>c.critical)&&cases.every(c=>c.scenario.trim()&&c.expected.trim())&&['hostVersion','model','protocol'].every(k=>values[k]?.trim()))}</>}
 {state==='behavior_preregistered'&&ids.length>0&&<>
 <p>Execute os cenários registrados nas duas cópias e descreva o que observou pessoalmente.</p>
 {ids.map((id,i)=><fieldset key={id}><legend>Cenário {i+1} · {id}</legend>{['base','new'].map(arm=><div key={arm}>
 <label>{arm==='base'?'Versão de referência':'Versão candidata'}<select value={values[i+arm]??''} onChange={e=>setValues({...values,[i+arm]:e.target.value})}><option value="">Sem avaliação</option><option value="pass">Passou</option><option value="fail">Falhou</option></select></label>
 {field(i+arm+'note','O que aconteceu?',4000)}</div>)}</fieldset>)}
 {submit('Revisar minhas observações','observe',{protocolHash:g.protocolHash,results},ids.every((_,i)=>['base','new'].every(k=>values[i+k]&&values[i+k+'note']?.trim())))}</>}
 {state==='behavior_recorded'&&g.receiptHash&&<><p>Confira as observações antes de liberar a candidata. A instalação será uma etapa separada.</p>
 {submit('Liberar para instalação','final',{receiptHash:g.receiptHash,decision:'accept_for_local_install'})}
 <Button disabled={!canAct} onClick={()=>send('final',{receiptHash:g.receiptHash,decision:'reject'})}>Rejeitar candidata</Button></>}
 </div>
}
