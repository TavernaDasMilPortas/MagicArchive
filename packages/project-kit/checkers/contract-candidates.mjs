import {assertShape,digest,fail} from '../../domain/commands.mjs';
import {identifier,shortText} from '../../domain/missions.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {validateContractDocument} from './contract-schema.mjs';
const types=new Set(['required_reference','collection_non_empty','required_elements','valid_value','conditional_requirement']);
const property=v=>{if(typeof v!=='string'||! /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(v)||v.length>200||v.split('.').some(p=>['__proto__','prototype','constructor'].includes(p)))fail('INVALID_INPUT','Invalid property path');return v};
const scalar=v=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=500;
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const component=v=>{if(typeof v!=='string'||v.length>200||! /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(v))fail('INVALID_INPUT','Invalid component name');return v};
// A strict supported subset of canonical Unity v2. Reject unsupported fields
// rather than silently weakening a contract; do not overwrite existing documents.
export function normalizeCandidate(document){
 assertShape(document,['schemaVersion','contracts']);
 if(document.schemaVersion!==2||!Array.isArray(document.contracts)||document.contracts.length<1||document.contracts.length>16)fail('INVALID_INPUT','Canonical v2 contract array required');
 const seen=new Set();
 const contracts=document.contracts.map(c=>{
  assertShape(c,['id','component','assetPath','severity','invariants']);
  const id=identifier(c.id);if(seen.has(id))fail('INVALID_INPUT','Duplicate contract ID');seen.add(id);
  let assetPath;try{assetPath=normalizeSafeRelPath(c.assetPath)}catch{fail('INVALID_INPUT','Invalid asset path')}
  if(!assetPath.startsWith('Assets/')||! /\.(prefab|unity)$/.test(assetPath)||!['error','warning'].includes(c.severity)||!Array.isArray(c.invariants)||c.invariants.length<1||c.invariants.length>24)fail('INVALID_INPUT','Explicit Unity asset and bounded invariants required');
  const props=new Set();
  const invariants=c.invariants.map(v=>{
   assertShape(v,['kind','property','bindingMode','reason','minLength','allowNullElements','allowedValues','minValue','maxValue','hasMinValue','hasMaxValue','whenProperty','whenEquals'],['kind','property','bindingMode','reason']);
   const kind=v.kind,p=property(v.property);
   if(!types.has(kind)||v.bindingMode!=='inspector_required'||props.has(p))fail('INVALID_INPUT','Unsupported invariant, binding mode or duplicate property');props.add(p);
   const base={kind,property:p,bindingMode:'inspector_required',reason:shortText(v.reason,500)};
   const extra=Object.keys(v).filter(k=>!['kind','property','bindingMode','reason'].includes(k));
   if(['collection_non_empty','required_elements'].includes(kind)){
    if(extra.some(k=>!['minLength','allowNullElements'].includes(k))||!integer(v.minLength,1,10000)||typeof v.allowNullElements!=='boolean')fail('INVALID_INPUT','Explicit collection bounds required');
    return {...base,minLength:v.minLength,allowNullElements:v.allowNullElements};
   }
   if(kind==='conditional_requirement'){
    if(extra.some(k=>!['whenProperty','whenEquals'].includes(k))||typeof v.whenEquals!=='string'||!v.whenEquals||v.whenEquals.length>200||property(v.whenProperty)===p)fail('INVALID_INPUT','Explicit conditional property/value required');
    return {...base,whenProperty:v.whenProperty,whenEquals:v.whenEquals};
   }
   if(kind==='valid_value'){
    if(extra.some(k=>!['allowedValues','minValue','maxValue','hasMinValue','hasMaxValue'].includes(k)))fail('INVALID_INPUT','Unsupported scalar constraints');
    const allowed=v.allowedValues??[],lo=v.minValue,hi=v.maxValue;
    if(!Array.isArray(allowed)||allowed.length>30||allowed.some(x=>typeof x!=='string'||x.length>200)||v.hasMinValue!==true&&lo!==undefined||v.hasMaxValue!==true&&hi!==undefined||v.hasMinValue===true&&!Number.isFinite(lo)||v.hasMaxValue===true&&!Number.isFinite(hi)||v.hasMinValue===true&&v.hasMaxValue===true&&lo>hi||!allowed.length&&v.hasMinValue!==true&&v.hasMaxValue!==true)fail('INVALID_INPUT','Explicit allowed values or numeric bounds required');
    if(allowed.length&&(v.hasMinValue===true||v.hasMaxValue===true))fail('INVALID_INPUT','Choose enum/string values or numeric bounds');
    return {...base,allowedValues:[...new Set(allowed)].sort(),hasMinValue:v.hasMinValue===true,hasMaxValue:v.hasMaxValue===true,...(v.hasMinValue===true?{minValue:lo}:{}),...(v.hasMaxValue===true?{maxValue:hi}:{})};
   }
   if(extra.length)fail('INVALID_INPUT','Unexpected required-reference parameters');
   return base;
  });
  return {id,component:component(c.component),assetPath,severity:c.severity,invariants};
 });
 const normalized={schemaVersion:2,contracts};
 if(validateContractDocument(normalized,'candidate').length)fail('INVALID_INPUT','Contract document validation failed');
 return normalized;
}
function observation(v){
 assertShape(v,['kind','value','assigned','elements'],['kind']);
 if(v.kind==='reference'){assertShape(v,['kind','assigned']);if(typeof v.assigned!=='boolean')fail('INVALID_INPUT','Explicit reference state required');return v}
 if(v.kind==='scalar'){assertShape(v,['kind','value']);if(!scalar(v.value))fail('INVALID_INPUT','Invalid scalar');return v}
 if(v.kind==='collection'){assertShape(v,['kind','elements']);if(!Array.isArray(v.elements)||v.elements.length>1000||v.elements.some(x=>typeof x!=='boolean'))fail('INVALID_INPUT','Collection requires explicit reference assignment flags');return v}
 fail('INVALID_INPUT','Unknown fixture observation kind');
}
function evaluate(inv,properties){
 const v=properties[inv.property];
 if(inv.kind==='conditional_requirement'){
  const cond=properties[inv.whenProperty];
  if(!cond||cond.kind!=='scalar'||cond.value===null)return 'unknown';
  if(String(cond.value)!==inv.whenEquals)return 'not_applicable';
 }
 if(!v)return 'unknown';
 if(inv.kind==='required_reference'||inv.kind==='conditional_requirement')return v.kind!=='reference'?'unknown':v.assigned?'pass':'fail';
 if(inv.kind==='collection_non_empty'||inv.kind==='required_elements')return v.kind!=='collection'?'unknown':v.elements.length>=inv.minLength&&(inv.allowNullElements||v.elements.every(Boolean))?'pass':'fail';
 if(v.kind!=='scalar')return 'unknown';
 if(inv.allowedValues.length)return typeof v.value==='string'?(inv.allowedValues.includes(v.value)?'pass':'fail'):'unknown';
 if(typeof v.value!=='number')return 'unknown';
 return (!inv.hasMinValue||v.value>=inv.minValue)&&(!inv.hasMaxValue||v.value<=inv.maxValue)?'pass':'fail';
}
export function evaluateContractFixtures(document,cases){
 if(!Array.isArray(cases)||cases.length<2||cases.length>128)fail('INVALID_INPUT','Require bounded positive and negative cases');
 const byId=new Map(document.contracts.map(c=>[c.id,c])),coverage=new Map(),ids=new Set();
 const normalizedCases=cases.map(c=>{
  assertShape(c,['id','contractId','property','expected','properties']);
  const id=identifier(c.id),contract=byId.get(identifier(c.contractId)),p=property(c.property);
  const inv=contract?.invariants.find(v=>v.property===p);
  if(!inv||ids.has(id)||!['pass','fail','not_applicable'].includes(c.expected)||!c.properties||Array.isArray(c.properties)||Object.getPrototypeOf(c.properties)!==Object.prototype||Object.keys(c.properties).length>30)fail('INVALID_INPUT','Invalid fixture binding or duplicate case');
  ids.add(id);const props=Object.fromEntries(Object.entries(c.properties).map(([k,v])=>[property(k),observation(v)]));
  const actual=evaluate(inv,props),matches=actual===c.expected;
  const key=contract.id+':'+p,g=coverage.get(key)??new Set();if(matches)g.add(actual);coverage.set(key,g);
  return {id,contractId:contract.id,property:p,expected:c.expected,properties:props,actual,matches};
 });
 const missing=[];
 for(const c of document.contracts)for(const inv of c.invariants){const key=c.id+':'+inv.property,g=coverage.get(key)??new Set();for(const expected of ['pass','fail',...(inv.kind==='conditional_requirement'?['not_applicable']:[])])if(!g.has(expected))missing.push({contractId:c.id,property:inv.property,expected})}
 return {schemaVersion:1,fixtureHash:digest(normalizedCases.map(({actual,matches,...c})=>c)),cases:normalizedCases,missingCoverage:missing,fixturePass:missing.length===0&&normalizedCases.every(c=>c.matches),unityVerified:false,activationAuthorized:false,authority:'deterministic_declared_fixture_only',limitations:['Fixtures are user-declared observations, not Unity SerializedObject receipts.','Strict subset; no type-resolution, scene coverage, runtime initialization or activation proof.']};
}
