import React,{useEffect,useRef,useState} from 'react';
import {loadForgeAtlases,type LoadedForgeAtlases} from '../world/atlasLoader';
import {computeWheelZoomFactor,worldToScreen,screenToWorld,zoomAtScreenPoint,panCameraByScreenDelta} from '../world/camera';
import type {CameraState} from '../world/model';
import {Button,Notice} from './components';
export const rooms=[
 {id:'mages',title:'Guilda dos magos',sprite:'mage.archmage.v1.idle.01',floor:'floor.wood.oak',source:'guild'},
 {id:'skills',title:'Sala de habilidades',sprite:'furniture.bookshelf.oak.full',floor:'floor.wood.herringbone',source:'knowledge'},
 {id:'decrees',title:'Arquivo de decretos',sprite:'prop.scroll.roll',floor:'floor.stone.slate',source:'knowledge'},
 {id:'dossiers',title:'Dossiês dos sistemas',sprite:'furniture.desk.scribe',floor:'floor.wood.oak',source:'knowledge'},
 {id:'contracts',title:'Salão de contratos',sprite:'furniture.desk.council',floor:'floor.stone.mosaic',source:'knowledge'},
 {id:'guardians',title:'Torre dos guardiões',sprite:'mage.guardian.v1.idle.01',floor:'floor.stone.flagstone',source:'guardians'},
 {id:'tools',title:'Arsenal e Forja',sprite:'furniture.workbench.anvil',floor:'floor.stone.inlay',source:'forge'},
 {id:'experiences',title:'Academia',sprite:'furniture.academy_podium',floor:'floor.wood.herringbone',source:'curation'},
 {id:'archive',title:'Genealogia e versões',sprite:'furniture.bookshelf.archive.tall',floor:'floor.stone.slate',source:'archive'},
 {id:'documents',title:'Biblioteca documental',sprite:'furniture.bookshelf.arcane.glow',floor:'floor.wood.oak',source:'knowledge'},
 {id:'grimoires',title:'Grimórios de referência',sprite:'furniture.bookshelf.grimoire.case',floor:'floor.stone.mosaic',source:'grimoire'}
] as const;
const width=720,height=480;
const bounds=(i:number)=>({x:20+(i%4)*176,y:24+Math.floor(i/4)*152,w:152,h:126});
const initial=(w:number,h:number):CameraState=>{const z=Math.max(.25,Math.min(1.3,w/width,h/height));return {centerX:width/2,centerY:height/2,targetCenterX:width/2,targetCenterY:height/2,zoom:z,targetZoom:z};};
const clamp=(c:CameraState)=>{const x=Math.min(width+100,Math.max(-100,c.centerX)),y=Math.min(height+100,Math.max(-100,c.centerY));return {...c,centerX:x,centerY:y,targetCenterX:x,targetCenterY:y,targetZoom:c.zoom};};
export function sprite(ctx:CanvasRenderingContext2D,a:LoadedForgeAtlases|null,id:string,x:number,y:number,w:number,h:number){const e=a?.manifest.sprites[id],img=e?a?.pages[e.page]:null;if(!e||!img)return false;const [sx,sy,sw,sh]=e.rect;ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);return true;}
type Source={source:string;available:boolean;truncated:boolean};
export function LibraryAtlas({counts,sources,selected,onRoom,busy=false}:{counts:Record<string,number>;sources:Source[];selected:string;onRoom:(id:string)=>void;busy?:boolean}){
 const wrap=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),drag=useRef<{x:number;y:number;startX:number;startY:number;moved:boolean;id:number}|null>(null);
 const [size,setSize]=useState({w:720,h:440}),[camera,setCamera]=useState(()=>initial(720,440)),[atlas,setAtlas]=useState<LoadedForgeAtlases|null>(null),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let mounted=true;void loadForgeAtlases().then(a=>{if(mounted){setAtlas(a);setLoaded(true)}});return()=>{mounted=false}},[]);
 useEffect(()=>{if(!wrap.current)return;const el=wrap.current,ro=new ResizeObserver(()=>{const w=Math.max(200,Math.floor(el.clientWidth)),h=Math.max(220,Math.min(480,Math.round(w*.66)));setSize({w,h});setCamera(initial(w,h));});ro.observe(el);return()=>ro.disconnect()},[]);
 const availability=(r:typeof rooms[number])=>{const names=r.id==='mages'?['guild','temporary_mages']:r.id==='skills'?['knowledge','guild','guild_spells']:r.id==='contracts'?['knowledge','boundary_contracts']: [r.source];const selected=sources.filter(x=>names.includes(x.source));return {available:selected.some(x=>x.available),truncated:selected.some(x=>!x.available||x.truncated)||selected.length<names.length};};
 const countLabel=(r:typeof rooms[number])=>{const src=availability(r);return !src.available?'?':String(counts[r.id]??0)+(src.truncated?'+':'')};
 useEffect(()=>{
  const cv=canvas.current,c=cv?.getContext('2d');if(!cv||!c)return;
  const ratio=Math.min(2,window.devicePixelRatio||1);cv.width=size.w*ratio;cv.height=size.h*ratio;c.scale(ratio,ratio);c.imageSmoothingEnabled=false;c.fillStyle='#171321';c.fillRect(0,0,size.w,size.h);
  const origin=worldToScreen(camera,0,0,size.w,size.h);c.save();c.translate(Math.round(origin.sx),Math.round(origin.sy));c.scale(camera.zoom,camera.zoom);
  c.fillStyle='#4b3b51';
  for(const y of [84,236,388])c.fillRect(80,y,536,12);
  for(const x of [90,266,442,618])c.fillRect(x,75,12,318);
  for(let i=0;i<rooms.length;i++){const r=rooms[i],b=bounds(i),src=availability(r);
   // Decorative architecture only; room counts come from the same catalog response.
   c.fillStyle='#342942';c.fillRect(b.x-3,b.y-3,b.w+6,b.h+6);c.fillStyle='#211b2d';c.fillRect(b.x,b.y,b.w,b.h);
   for(let yy=0;yy<5;yy++)for(let xx=0;xx<9;xx++)if(!sprite(c,atlas,r.floor,b.x+4+xx*16,b.y+8+yy*16,16,16)){c.fillStyle=(xx+yy)%2?'#342d43':'#3d344a';c.fillRect(b.x+4+xx*16,b.y+8+yy*16,16,16);}
   c.fillStyle='#241d31';c.fillRect(b.x+4,b.y+5,b.w-8,14);c.fillStyle='#66536f';c.fillRect(b.x+4,b.y+5,b.w-8,3);
   sprite(c,atlas,'furniture.bookshelf.oak.full',b.x+7,b.y+7,29,40);
   sprite(c,atlas,i%2?'furniture.desk.scribe':'furniture.bookshelf.oak.full',b.x+112,b.y+7,32,40);
   c.fillStyle=i%2?'#483042':'#254345';c.fillRect(b.x+37,b.y+50,78,33);
   c.strokeStyle='#ab875a';c.strokeRect(b.x+40,b.y+53,72,27);
   if(src?.available&&(counts[r.id]??0)>0){if(!sprite(c,atlas,r.sprite,b.x+55,b.y+23,42,50)){c.fillStyle='#c4a36c';c.fillRect(b.x+64,b.y+35,24,24)}}
   c.fillStyle='#181421';c.fillRect(b.x+3,b.y+91,b.w-6,32);c.fillStyle='#eee3d5';c.font='11px sans-serif';c.textAlign='center';c.fillText(r.title,b.x+b.w/2,b.y+104,b.w-8);
   c.fillStyle=src?.available?'#dec18c':'#b8a9c9';c.font='10px sans-serif';c.fillText(countLabel(r)+' registros',b.x+b.w/2,b.y+117);
   if(selected===r.id){c.strokeStyle='#e3c58d';c.lineWidth=3;c.strokeRect(b.x-3,b.y-3,b.w+6,b.h+6);}
  }
  c.restore();
 },[atlas,size,camera,counts,sources,selected]);
 useEffect(()=>{const el=canvas.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const rect=el.getBoundingClientRect();setCamera(c=>clamp(zoomAtScreenPoint(c,e.clientX-rect.left,e.clientY-rect.top,size.w,size.h,computeWheelZoomFactor(e.deltaY,e.deltaMode,e.ctrlKey),.25,4)));};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)},[size]);
 const zoom=(factor:number)=>setCamera(c=>clamp(zoomAtScreenPoint(c,size.w/2,size.h/2,size.w,size.h,factor,.25,4)));
 const pan=(dx:number,dy:number)=>setCamera(c=>clamp(panCameraByScreenDelta(c,dx,dy)));
 return <div className="aa-atlas"><div className="aa-spread"><p className="aa-muted">Escolha uma sala ou arraste o mapa para explorar.</p><div className="aa-actions"><Button onClick={()=>zoom(.8)}>− Zoom</Button><Button onClick={()=>zoom(1.25)}>+ Zoom</Button><Button onClick={()=>setCamera(initial(size.w,size.h))}>Centralizar</Button></div></div>
 {loaded&&!atlas&&<Notice kind="warn">As ilustrações não carregaram. Você ainda pode abrir as salas.</Notice>}
 <div className="aa-atlas-view" ref={wrap}><canvas ref={canvas} style={{width:size.w,height:size.h}} role="img" aria-label="Mapa interativo da biblioteca. Use os botões das salas para navegação por teclado."
 onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,id:e.pointerId}}}
 onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.hypot(e.clientX-d.startX,e.clientY-d.startY)>5)d.moved=true;if(d.moved)pan(dx,dy);d.x=e.clientX;d.y=e.clientY}}
 onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}
 onPointerUp={e=>{const d=drag.current;drag.current=null;if(!d||d.moved)return;const rect=e.currentTarget.getBoundingClientRect(),p=screenToWorld(camera,e.clientX-rect.left,e.clientY-rect.top,size.w,size.h),i=rooms.findIndex((_,i)=>{const b=bounds(i);return p.wx>=b.x&&p.wx<=b.x+b.w&&p.wy>=b.y&&p.wy<=b.y+b.h});if(i>=0&&!busy)onRoom(rooms[i].id)}}/></div>
 <details open={size.w<600}><summary>Controles de câmera e lista de salas</summary><div className="aa-actions" aria-label="Mover câmera"><Button onClick={()=>pan(70,0)}>←</Button><Button onClick={()=>pan(0,70)}>↑</Button><Button onClick={()=>pan(0,-70)}>↓</Button><Button onClick={()=>pan(-70,0)}>→</Button></div>
 <div className="aa-learn-tabs" aria-label="Salas do Atlas">{rooms.map(r=><button type="button" key={r.id} aria-pressed={selected===r.id} disabled={busy} onClick={()=>onRoom(r.id)}>{r.title} · {countLabel(r)}</button>)}</div></details></div>;
}
