import {digest,fail} from '../../domain/commands.mjs';
// Graph of immutable archived versions. Parent links describe provenance,
// not active definitions, semantic derivation, or inherited competence.
export function buildGenealogy(items){
 if(!Array.isArray(items)||items.length>200)fail('CAPACITY_EXCEEDED','Archive graph exceeds supported bound',409);
 const key=r=>JSON.stringify([r.entityId,r.version]),map=new Map(),edges=[];
 for(const item of items){
  const k=key(item);
  if(map.has(k)||typeof item.entityId!=='string'||!Number.isSafeInteger(item.version)||item.version<1||!Array.isArray(item.parents)||!/^[a-f0-9]{64}$/.test(item.snapshotHash??''))fail('INTEGRITY_FAILED','Invalid archive node',422);
  map.set(k,item);
 }
 const parents=new Map();
 for(const [k,item] of map){
  const links=[];
  for(const parent of item.parents){
   const p=key(parent),actual=map.get(p);
   if(!actual||actual.snapshotHash!==parent.snapshotHash||links.includes(p)||p===k||(parent.entityId===item.entityId&&parent.version>=item.version))fail('INTEGRITY_FAILED','Missing, duplicate or invalid ancestry',422);
   links.push(p);edges.push({parent:p,child:k,kind:'declared_parent'});
  }
  parents.set(k,links);
 }
 const visiting=new Set(),done=new Set(),depths=new Map();
 function visit(k){
  if(visiting.has(k))fail('INTEGRITY_FAILED','Genealogy cycle',422);
  if(done.has(k))return depths.get(k);
  visiting.add(k);const ps=parents.get(k);const depth=ps.length?1+Math.max(...ps.map(visit)):0;visiting.delete(k);done.add(k);depths.set(k,depth);return depth;
 }
 for(const k of map.keys())visit(k);
 const nodes=[...map].map(([k,v])=>({id:k,entityId:v.entityId,version:v.version,snapshotHash:v.snapshotHash,kind:v.kind,role:v.role,state:v.state,depth:depths.get(k),competenceInherited:false})).sort((a,b)=>a.depth-b.depth||a.id.localeCompare(b.id));
 edges.sort((a,b)=>a.parent.localeCompare(b.parent)||a.child.localeCompare(b.child));
 return {nodes,edges,graphHash:digest({nodes,edges}),authority:'immutable_archive_declared_ancestry',promotionAuthorized:false,limitations:['Ancestry is declared provenance, not verified behavior.','No ancestor metrics are inherited; request exact-version competence evidence independently.']};
}
