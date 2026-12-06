import React,{useEffect,useRef} from 'react';
interface DrawerProps {open:boolean;title:string;onClose:()=>void;children:React.ReactNode;wide?:boolean;}
export const Drawer:React.FC<DrawerProps>=({open,title,onClose,children,wide=false})=>{
 const panel=useRef<HTMLElement|null>(null),close=useRef<HTMLButtonElement|null>(null),callback=useRef(onClose);
 callback.current=onClose;
 useEffect(()=>{
  if(!open)return;
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
  close.current?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();callback.current();return;}
   if(e.key!=='Tab')return;
   const items=[...(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],summary,[tabindex="0"]')??[])].filter(el=>el.getClientRects().length>0&&!el.closest('[inert]'));
   if(!items.length){e.preventDefault();close.current?.focus();return;}
   const first=items[0],last=items[items.length-1],active=document.activeElement;
   if(e.shiftKey&&(active===first||!panel.current?.contains(active))){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&(active===last||!panel.current?.contains(active))){e.preventDefault();first.focus();}
  };
  window.addEventListener('keydown',key);
  return ()=>{window.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus();};
 },[open]);
 if(!open)return null;
 return <div className={'drawer-backdrop'+(wide?' workspace-backdrop':'')} role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
  <section ref={panel} className={'drawer-panel'+(wide?' drawer-wide':'')} onClick={e=>e.stopPropagation()}>
   <div className="drawer-head"><h2>{title}</h2><button ref={close} type="button" onClick={onClose} aria-label="Fechar painel">Fechar</button></div>
   <div className="drawer-content">{children}</div>
  </section>
 </div>;
};
