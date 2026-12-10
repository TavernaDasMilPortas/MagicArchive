import {createHash} from 'node:crypto';
import {lstatSync,readdirSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {digest,fail} from '../../domain/commands.mjs';
import {resolveSafeProjectPath} from '../safe-path.mjs';
const definitions=[
 {checkerId:'unity-meta-pairing',version:1,scope:['Assets'],coverage:'all_visible_asset_entries_and_meta_guids'},
 {checkerId:'unity-asmdef-local-cycles',version:1,scope:['Assets'],coverage:'local_named_and_resolvable_guid_assembly_cycles'}
];
export const expeditionGuardianContracts=Object.freeze(definitions.map(x=>Object.freeze({...x,suiteHash:digest(x)})));
export function guardianContract(check){const x=expeditionGuardianContracts.find(x=>x.checkerId===check?.checkerId&&x.suiteHash===check?.suiteHash);return x??null;}
const hash=b=>createHash('sha256').update(b).digest('hex');
function inventory(root){
 const entries=[],texts=new Map(),seen=new Set(),start=Date.now();let bytes=0;
 const walk=rel=>{
  const full=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath;
  for(const d of readdirSync(full,{withFileTypes:true})){
   if(Date.now()-start>15000||entries.length>=50000)fail('CHECKER_COVERAGE_INCOMPLETE','Guardian inventory budget exceeded',422);
   if(d.name.startsWith('.')||d.name.endsWith('~')||d.name.toLowerCase().endsWith('.tmp'))continue;
   const path=rel+'/'+d.name,canonical=path.toLowerCase();
   if(seen.has(canonical)||d.isSymbolicLink()||!d.isDirectory()&&!d.isFile())fail('CHECKER_COVERAGE_INCOMPLETE','Unsafe or duplicate asset path',422);
   seen.add(canonical);const file=resolveSafeProjectPath(root,path,{allowMissingLeaf:false}).fullPath,st=lstatSync(file);
   if(d.isDirectory()){entries.push({path,type:'directory',sha256:null});walk(path);continue;}
   let sha256=null;
   if(/\.(?:meta|asmdef)$/i.test(path)){
    if(!st.isFile()||st.nlink!==1||st.size>1024*1024||bytes+st.size>32*1024*1024)fail('CHECKER_COVERAGE_INCOMPLETE','Guardian input exceeds safe byte budget',422);
    const b=readFileSync(file);bytes+=b.length;sha256=hash(b);texts.set(path,new TextDecoder('utf-8',{fatal:true}).decode(b));
   }
   entries.push({path,type:'file',sha256});
  }
 };
 if(!existsSync(join(root,'Assets')))fail('CHECKER_NOT_APPLICABLE','Assets directory absent',422);
 walk('Assets');entries.sort((a,b)=>a.path.localeCompare(b.path));
 return {entries,texts,inputHash:digest(entries)};
}
export function observeExpeditionGuardian(root,check,{cache=new Map()}={}){
 const contract=guardianContract(check);if(!contract)fail('CAPABILITY_UNAVAILABLE','Unrecognized deterministic guardian contract',422);
 const before=inventory(root),key=digest({suiteHash:contract.suiteHash,scope:contract.scope,inputHash:before.inputHash});
 const cached=cache.get(key);if(cached){if(cached.reportHash!==digest(cached.report)||cached.report.inputHash!==before.inputHash||cached.report.suiteHash!==contract.suiteHash||digest(cached.report.scope)!==digest(contract.scope))fail('INTEGRITY_FAILED','Guardian cache changed',422);if(inventory(root).inputHash!==before.inputHash)fail('STALE_BASELINE','Guardian inputs changed during cache lookup',409);return cached;}
 const paths=new Set(before.entries.map(e=>e.path)),guids=new Map(),errors=[];
 const add=(code,path)=>{errors.push({code,path});};
 for(const [path,text] of before.texts)if(path.endsWith('.meta')){
  const matches=[...text.matchAll(/^guid:\s*([a-f0-9]{32})\s*$/gmi)];
  if(matches.length!==1){if(contract.checkerId==='unity-meta-pairing')add('INVALID_GUID',path);continue;}
  const g=matches[0][1].toLowerCase(),prior=guids.get(g);
  if(prior){add('DUPLICATE_GUID',path);continue;}guids.set(g,path.slice(0,-5));
 }
 if(contract.checkerId==='unity-meta-pairing'){
  for(const e of before.entries){if(e.path.endsWith('.meta')){if(!paths.has(e.path.slice(0,-5)))add('ORPHAN_META',e.path);}else if(!paths.has(e.path+'.meta'))add('MISSING_META',e.path);}
 }else{
  const byName=new Map(),byPath=new Map(),graph=new Map();
  for(const [path,text] of before.texts)if(path.endsWith('.asmdef')){
   try{const x=JSON.parse(text.replace(/^\uFEFF/,''));if(typeof x.name!=='string'||!x.name.trim()||x.references!==undefined&&(!Array.isArray(x.references)||x.references.some(r=>typeof r!=='string')))throw Error();if(byName.has(x.name)){add('DUPLICATE_ASSEMBLY_NAME',path);continue;}byName.set(x.name,path);byPath.set(path,x.name);graph.set(x.name,x.references??[]);}catch{add('INVALID_ASMDEF',path);}
  }
  if(!graph.size&&!errors.length)fail('CHECKER_NOT_APPLICABLE','No local assembly definitions',422);
  const done=new Set(),active=new Set();
  function visit(n,depth=0){if(depth>256)fail('CHECKER_COVERAGE_INCOMPLETE','Assembly graph depth exceeded',422);if(active.has(n)){add('ASSEMBLY_CYCLE',byName.get(n));return;}if(done.has(n))return;active.add(n);
   for(const r of graph.get(n)??[]){const next=r.startsWith('GUID:')?byPath.get(guids.get(r.slice(5).toLowerCase())):r;if(graph.has(next))visit(next,depth+1);}
   active.delete(n);done.add(n);
  }
  for(const n of graph.keys())visit(n);
 }
 if(inventory(root).inputHash!==before.inputHash)fail('STALE_BASELINE','Guardian inputs changed during inspection',409);
 const report={checkerId:contract.checkerId,version:contract.version,suiteHash:contract.suiteHash,scope:contract.scope,inputHash:before.inputHash,coverage:{complete:true,kind:contract.coverage,entries:before.entries.length},status:errors.length?'failed':'passed',totalFindings:errors.length,findings:errors.slice(0,100),limitations:['Static contract only; no Unity runtime, external package assemblies or full compiler verification.']};
 const result={report,reportHash:digest(report)};
 if(cache.size>=128)cache.delete(cache.keys().next().value);cache.set(key,result);
 return result;
}
