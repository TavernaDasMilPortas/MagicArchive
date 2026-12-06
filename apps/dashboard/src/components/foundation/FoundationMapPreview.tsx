import React,{useMemo,useState} from 'react';
import {buildLibraryWorld} from '../../world/generator';
import type {WorldLayout} from '../../world/model';
import type {CatalogAgent,SnapshotState} from '../../types';
type Proposed={id:string;title?:string;role?:string;family?:string};
type Props={project:string;current:WorldLayout;catalog:CatalogAgent[];snapshot:SnapshotState;proposed:Proposed[]};
const cellsPath=(cells:Array<{x:number;y:number}>)=>cells.map(c=>'M'+c.x+' '+c.y+'h1v1h-1z').join(' ');
export function FoundationMapPreview({project,current,catalog,snapshot,proposed}:Props){
 const [mode,setMode]=useState<'current'|'candidate'>('candidate');
 const [selected,setSelected]=useState('');
 const planned=useMemo(()=>{
   const merged=new Map(catalog.map(a=>[a.id,a]));
   for(const a of proposed)merged.set(a.id,{...merged.get(a.id),id:a.id,title:a.title??a.id,role:a.role??'builder',family:a.family});
   return buildLibraryWorld(project,[...merged.values()],snapshot,current);
 },[project,current,catalog,snapshot,proposed]);
 const layout=mode==='candidate'?planned:current;
 const previous=new Set(current.rooms.map(r=>r.roomId));
 const added=planned.rooms.filter(r=>!previous.has(r.roomId)).length;
 const b=layout.bounds;
 const room=layout.rooms.find(r=>r.roomId===selected);
 return <section className="entry foundation-section" id="foundation-library">
   <div className="entry-head"><strong>Carta da Fundação · prévia procedural</strong><span className="badge">Somente leitura</span></div>
   <p className="meta">Mesma seed e planta existente. A proposta estima expansão usando as definições atuais mais as propostas; nada é salvo ou ativado.</p>
   <div className="entry-actions"><button type="button" aria-pressed={mode==='current'} onClick={()=>setMode('current')}>Biblioteca atual</button><button type="button" aria-pressed={mode==='candidate'} className="btn-gold" onClick={()=>setMode('candidate')}>Biblioteca proposta</button></div>
   <svg role="img" aria-label={mode==='candidate'?'Mapa estimado da biblioteca após expansão':'Mapa atual da biblioteca'} viewBox={[(b.minX-2),(b.minY-2),Math.max(4,b.width+4),Math.max(4,b.height+4)].join(' ')} style={{display:'block',width:'100%',height:'clamp(260px, 42vh, 440px)',background:'#251e2d',border:'1px solid #98754b',borderRadius:6,marginTop:8}}>
    {layout.portals.map(p=><path key={p.portalId} d={cellsPath([...p.corridorCells,...p.cells])} fill="#9b8b68"/>)}
    {layout.rooms.map(r=><g key={r.roomId}><path d={cellsPath(r.cells)} fill={previous.has(r.roomId)?(r.sectorId==='courtyard'?'#567765':'#6e547f'):'#c9a56a'} stroke={selected===r.roomId?"#fff1ba":"#251e2d"} strokeWidth={selected===r.roomId?.18:.06}/><title>{r.title} · {previous.has(r.roomId)?'existente':'novo anexo'}</title></g>)}
    {layout.stations.map(st=><rect key={st.stationId} x={st.x+.2} y={st.y+.2} width={.6} height={.6} fill={st.occupied?'#f1e8c8':'#382d42'}/>)}
   </svg>
   <label>Examinar sala <select value={room?.roomId??''} onChange={e=>setSelected(e.target.value)}><option value="">Escolher sala</option>{layout.rooms.map(r=><option key={r.roomId} value={r.roomId}>{r.title} · {previous.has(r.roomId)?'existente':'proposta'}</option>)}</select></label>
   {room&&<p className="meta">{room.subtitle} · {room.cells.length} células · {layout.stations.filter(s=>s.roomId===room.roomId).length} estações · {room.expansionCause}</p>}
   <p className="meta">Salas {current.rooms.length} → {planned.rooms.length} · {added} novo(s) anexo(s) · estações {current.stations.length} → {planned.stations.length} · seed {planned.seed}</p>
   <p className="meta">Violeta/verde: salas existentes · dourado: anexos propostos · pontos: estações. {planned.connectivityOk?'Conectividade verificada pelo gerador.':'Conectividade requer revisão.'} {planned.pendingDemands.length?'Demandas pendentes: '+planned.pendingDemands.length+'.':''}</p>
 </section>;
}
