import {readFileSync,existsSync} from 'node:fs';import {join} from 'node:path';import {safe} from './knowledge.mjs';import {id} from '../domain/index.mjs';
const generic=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8'));
const families={rainha:'Arquimago',mestra:'Conselho',construtora:'Artífice',relatora:'Arauto',escriva:'Escrivã'};
const genericRoles={rainha:'coordinator',mestra:'discipline',construtora:'builder',relatora:'reporter'};
const title=a=>a.id==='abelha-rainha'?'Arquimago':a.id==='abelha-relatora'?'Arauto':a.id==='escriva-cronista'?'Cronista':a.id==='escriva-cartografa'?'Cartógrafa':(families[a.family]??a.family)+' · '+a.id.replace(/^[^-]+-/,'').replaceAll('-',' ');
export function loadCatalog(root){const path='docs/colmeia/catalogo.json';if(!root||!existsSync(join(root,path)))return {origin:'general',version:1,agents:generic,spells:[],dossiers:[],warnings:[]};
 const doc=JSON.parse(readFileSync(safe(root,path),'utf8'));if(!Array.isArray(doc.agents))throw Error('Invalid imported catalog');const seen=new Set(),roles=new Set(),warnings=[];const agents=doc.agents.map(a=>{id(a.id);if(seen.has(a.id))throw Error('Duplicate imported agent ID');seen.add(a.id);if(genericRoles[a.family])roles.add(genericRoles[a.family]);if(a.id==='escriva-cronista')roles.add('walkthrough');if(a.id==='escriva-cartografa')roles.add('gdd');return {...a,title:title(a),origin:path,scope:'project'}});
 const spells=(doc.combatentes??[]).map(x=>({id:id(x),title:x,type:'spell',scope:'project',origin:path}));if(spells.length)roles.add('checker');
 const dossiers=agents.filter(a=>a.dossier).map(a=>({id:a.id,path:a.dossier,paths:a.paths??[],reviewedCommit:a.reviewed_commit}));
 for(const d of dossiers)try{safe(root,d.path)}catch{warnings.push('Missing dossier '+d.path)}
 return {origin:path,version:doc.version,agents:[...agents,...generic.filter(a=>!roles.has(a.role)&&!seen.has(a.id)).map(a=>({...a,scope:'general'}))],spells,dossiers,warnings};
}
