import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {resolveSafeProjectPath} from '../safe-path.mjs';
import {isSensitiveRelPath} from '../foundation/discovery.mjs';
import {BOUNDARY_FILE,validateBoundaryContract} from '../foundation/boundary-contracts.mjs';
import {analyzeCSharpUnityFile} from '../foundation/adapters/csharp-unity.mjs';
function bounded(root,path,max=1024*1024){if(isSensitiveRelPath(path))throw Error('Sensitive path denied');const full=resolveSafeProjectPath(root,path,{allowMissingLeaf:false}).fullPath,st=lstatSync(full);if(!st.isFile()||st.nlink!==1||st.size>max)throw Error('Unbounded/unsafe contract input: '+path);return readFileSync(full,'utf8');}
function pointer(value,path){for(const key of path.slice(1).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~'))){if(value===null||typeof value!=='object'||!Object.hasOwn(value,key))return {exists:false};value=value[key];}return {exists:true,value};}
function typeOf(value){return value===null?'null':Array.isArray(value)?'array':Number.isInteger(value)?'integer':typeof value;}
export function runBoundaryStatic(root,deadline){
 const limitations=['Static declarations and explicit JSON fixtures only; no actual serializer, network, authentication, runtime or Unity execution. Planned/hypothetical contracts remain unverified. C# parser recognizes fields, not every property, record or generated member.'];
 const full=resolveSafeProjectPath(root,BOUNDARY_FILE).fullPath;
 if(!existsSync(full))return {status:'not_executed',findings:[],limitations:[...limitations,'No materialized boundary contract document']};
 const doc=JSON.parse(bounded(root,BOUNDARY_FILE));if(doc.schemaVersion!==1||!Array.isArray(doc.contracts)||doc.contracts.length>128)throw Error('Invalid boundary contract document');
 const findings=[];let checked=0,skipped=0,partial=0;const ids=new Set();
 for(const c of doc.contracts){
  if(Date.now()>deadline)throw Object.assign(Error('Boundary checker timed out'),{code:'CHECKER_TIMEOUT'});
  validateBoundaryContract(c);if(ids.has(c.id))throw Error('Duplicate boundary contract ID');ids.add(c.id);
  if(c.state!=='observed_static'||c.verification.kind==='manual_runtime'){skipped++;continue;}
  for(const side of ['producer','consumer']){
   if(Date.now()>deadline)throw Object.assign(Error('Boundary checker timed out'),{code:'CHECKER_TIMEOUT'});
   const e=c[side],v=c.verification;
   const path=v.kind==='json_fixture_shape'?v[side+'Fixture']:e.path;
   try{
    const raw=bounded(root,path);
    if(v.kind==='json_fixture_shape'){
     const parsed=JSON.parse(raw);
     for(const f of v.fields){const observed=pointer(parsed,f.name),type=observed.exists?typeOf(observed.value):'missing';
      if(type!==f.type&&!(f.type==='number'&&type==='integer'))findings.push({code:'BOUNDARY_JSON_SHAPE_MISMATCH',severity:'error',path,expected:c.id+' '+f.name+' '+f.type,observed:type,suggestion:'Compare producer/consumer wire fixture and serializer contract before changing it'});}
    }else{
     const symbols=analyzeCSharpUnityFile(path,raw,e.systemId).symbols.filter(s=>s.qualifiedName===e.symbol||s.name===e.symbol);
     if(symbols.length!==1){partial++;findings.push({code:'BOUNDARY_SYMBOL_NOT_CONFIRMED',severity:'warning',path,expected:e.symbol,observed:'missing or ambiguous static signal',suggestion:'Inspect actual declaration and compile separately'});continue;}
     for(const f of v.fields){const field=symbols[0].declaredFields?.find(x=>x.name===f.name);if(!field){partial++;findings.push({code:'BOUNDARY_FIELD_NOT_CONFIRMED',severity:'warning',path,expected:f.type+' '+f.name,observed:'not detected by field parser',suggestion:'Check properties, generated members and actual serialization'});}
      else if(field.type!==f.type)findings.push({code:'BOUNDARY_FIELD_TYPE_MISMATCH',severity:'error',path,expected:f.type+' '+f.name,observed:field.type,suggestion:'Verify producer and consumer agree on declared field types'});}
    }
    checked++;
   }catch(err){findings.push({code:'BOUNDARY_INPUT_UNAVAILABLE',severity:'error',path,expected:'Readable declared endpoint/fixture',observed:String(err.message).slice(0,250),suggestion:'Restore or update the explicit contract evidence'});}
  }
 }
 return {status:findings.some(f=>f.severity==='error')?'failed':partial||!checked?'not_executed':'passed',findings,limitations,coverage:{contractCount:doc.contracts.length,checkedEndpoints:checked,skippedContracts:skipped,unconfirmedSignals:partial,runtimeVerified:false,complete:skipped===0&&partial===0&&checked===doc.contracts.length*2}};
}
