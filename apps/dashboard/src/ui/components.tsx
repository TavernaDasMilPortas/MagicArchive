import React,{useEffect,useRef} from 'react';
import {label,type Item,type Section} from './model';
export function Button({children,onClick,primary=false,disabled=false}:{children:React.ReactNode;onClick:()=>void;primary?:boolean;disabled?:boolean}){return <button type="button" className={primary?'aa-primary':''} onClick={onClick} disabled={disabled}>{children}</button>}
export function Panel({title,children,className=''}:{title?:string;children:React.ReactNode;className?:string}){return <section className={'aa-card '+className}>{title&&<h2>{title}</h2>}{children}</section>}
export function Notice({children,kind='info'}:{children:React.ReactNode;kind?:'info'|'warn'|'error'}){return <div className={'aa-notice '+kind} role={kind==='error'?'alert':'status'}>{children}</div>}
export function Metric({name,value,detail}:{name:string;value:number|string|null|undefined;detail?:string}){return <Panel><span className="aa-muted">{name}</span><div className="aa-metric">{value??'—'}</div>{detail&&<small>{detail}</small>}</Panel>}
export function Status({value}:{value?:string|null}){return <span className={'aa-status '+(['blocked','stale','expired','rejected'].includes(value??'')?'warn':'')}>{label(value)}</span>}
export function ItemList({section,onInspect,empty='Nenhum registro nesta consulta.'}:{section:Section|undefined;onInspect:(item:Item)=>void;empty?:string}){if(!section||!section.available)return <Notice kind="warn">Fonte indisponível. Não é possível concluir que não existem registros.</Notice>;return <><div className="aa-stack">{section.items.map(x=><article className="aa-item" key={x.kind+':'+x.id}><div><h3>{x.title}</h3><p className="aa-muted">{x.detail??x.kind} · {x.id}</p></div><Status value={x.state}/><Button onClick={()=>onInspect(x)}>Inspecionar</Button></article>)}</div>{!section.items.length&&<p className="aa-muted">{empty}</p>}{section.truncated&&<p className="aa-muted">Página parcial · outros registros podem existir.</p>}</>}
export function Dialog({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=ref.current;if(!node)return;const before=document.activeElement as HTMLElement|null;node.showModal();return()=>{if(node.open)node.close();before?.focus()}},[]);
 return <dialog ref={ref} className="aa-dialog" aria-labelledby="aa-dialog-title" onCancel={e=>{e.preventDefault();onClose()}}><div className="aa-spread"><h2 id="aa-dialog-title">{title}</h2><Button onClick={onClose}>Fechar</Button></div>{children}</dialog>;
}
