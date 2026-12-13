import React,{useEffect,useRef} from 'react';
import {loadForgeAtlases} from '../world/atlasLoader';
import {sprite} from './LibraryAtlas';
import type {PageId} from './model';

export function Study({open}:{open:(p:PageId)=>void}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  let alive=true;
  void loadForgeAtlases().then(a=>{
   const c=ref.current?.getContext('2d');if(!alive||!c)return;
   c.imageSmoothingEnabled=false;
   const rect=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
   rect(0,0,360,130,'#231c30');
   for(let i=0;i<24;i++)for(let j=0;j<5;j++)sprite(c,a,'floor.wood.oak',i*16,62+j*16,16,16);
   for(let x=0;x<360;x+=18)rect(x,0,2,59,'#392c44');
   for(const x of [18,66,246,294])sprite(c,a,'furniture.bookshelf.oak.full',x,3,48,70);
   for(const x of [124,165,206]){
    rect(x-3,0,36,54,'#795975');rect(x,0,30,51,'#413b70');
    rect(x+3,0,24,48,'#7665a0');rect(x+14,0,2,51,'#3e314c');rect(x,26,30,2,'#3e314c');
    for(let j=0;j<7;j++)rect(x+4+(j*13)%22,3+(j*17)%39,1,1,'#ffe9b5');
   }
   rect(99,76,162,48,'#693449');rect(103,80,154,40,'#c09767');rect(105,82,150,36,'#542f46');
   sprite(c,a,'mage.archmage.v1.idle.01',149,16,62,70);
   sprite(c,a,'furniture.desk.scribe',122,58,116,54);
   sprite(c,a,'prop.scroll.roll',188,61,30,21);
  });return()=>{alive=false};
 },[]);
 return <div className="aa-study"><canvas width="360" height="130" ref={ref} aria-hidden="true"/><div>{([['library','Biblioteca'],['missions','Missões'],['guild','Guilda']] as const).map(([id,name])=><button key={id} onClick={()=>open(id)}>{name}</button>)}</div></div>
}
