// Cross-system contracts are reviewable claims, never Inspector bindings or runtime proof.
import {id} from '../../domain/index.mjs';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../safe-path.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import {isSensitiveRelPath} from './discovery.mjs';
const jsonTypes=new Set(['string','number','integer','boolean','array','object','null']);
export const BOUNDARY_CHECKER='boundary-contract-static';
export const BOUNDARY_FILE='docs/magicarchive/boundary-contracts.json';
export const CLAIM_ROLES=['observed_behavior','documented_intent','proposed_invariant','technical_debt','security_risk','obsolete_behavior','hypothesis'];
export const CLAIM_VERIFICATION=['structural_only','behavioral_test_required'];
const nonempty=v=>typeof v==='string'&&v.trim().length>0&&v.length<=4000;
const scoped=(path,system)=>system.files?.includes(path)||system.rootPath==='.'||path.startsWith(system.rootPath.replace(/\/$/,'')+'/')||path===system.rootPath;
export function validateBoundaryContract(c,systems=null){
 id(c.id,'boundary contract id');
 if(!nonempty(c.name)||!nonempty(c.invariant)||!['data_exchange','api_call','shared_model','runtime_integration'].includes(c.kind)||!['observed_static','documented_intent','hypothesis'].includes(c.state))throw Error('Boundary contract needs name, kind, explicit evidence state and invariant');
 if(c.claimRole!==undefined){
  if(!CLAIM_ROLES.includes(c.claimRole)||!nonempty(c.claimRationale))throw Error('Boundary claim requires classification and evidence-based rationale');
  if(!CLAIM_VERIFICATION.includes(c.claimVerification))throw Error('Boundary claim must state structural_only or behavioral_test_required');
  if(['security_risk','technical_debt','obsolete_behavior','hypothesis'].includes(c.claimRole)&&!nonempty(c.riskHandling))throw Error('Risk/debt/obsolete/hypothesis needs explicit handling; never preserve by default');
  if(c.claimRole==='proposed_invariant'&&(c.state==='hypothesis'||c.severity==='security_risk'||c.classification==='security_risk'))throw Error('Hypothesis or security risk cannot be declared a proposed invariant');
 }
 const scope=c.scope??'inter_domain';
 if(!['inter_domain','intra_domain'].includes(scope))throw Error('Boundary contract scope must be inter_domain or intra_domain');
 if(scope==='inter_domain'&&c.producer?.systemId===c.consumer?.systemId)throw Error('Boundary contract requires two distinct systems');
 if(scope==='intra_domain'&&c.producer?.systemId===c.consumer?.systemId&&c.producer?.symbol===c.consumer?.symbol)throw Error('Intra-domain contract requires two distinct symbols/components');
 for(const side of ['producer','consumer']){
   const e=c[side];if(!e||!nonempty(e.symbol))throw Error('Boundary endpoint requires symbol or explicit interface name');
   id(e.systemId,'endpoint systemId');const path=normalizeSafeRelPath(e.path);if(path!==e.path||isSensitiveRelPath(path))throw Error('Unsafe boundary endpoint path');
   if(systems){const sys=systems.find(s=>s.id===e.systemId);if(!sys||!scoped(path,sys)||['external_dependency','example','generated'].includes(sys.classification))throw Error('Boundary endpoint outside active project system: '+e.systemId);}
 }
 if(!Array.isArray(c.evidenceRefs)||!c.evidenceRefs.length||c.evidenceRefs.length>32||new Set(c.evidenceRefs).size!==c.evidenceRefs.length)throw Error('Boundary contract requires 1–32 unique evidence files');
 for(const path of c.evidenceRefs){if(normalizeSafeRelPath(path)!==path||isSensitiveRelPath(path))throw Error('Unsafe boundary evidence path');}
 const v=c.verification;
 if(!v||!['json_fixture_shape','csharp_field_signals','manual_runtime'].includes(v.kind)||!nonempty(v.notes))throw Error('Boundary contract requires verification kind and explicit coverage notes');
 if(v.kind==='manual_runtime'){if(v.fields?.length||v.producerFixture||v.consumerFixture)throw Error('Manual verification cannot contain unused fixture fields');}
 else {
  if(!Array.isArray(v.fields)||!v.fields.length||v.fields.length>64||new Set(v.fields.map(f=>f.name)).size!==v.fields.length)throw Error('Static verification needs 1–64 unique fields');
  for(const f of v.fields){
   if(v.kind==='json_fixture_shape'){if(!/^\/(?:[^~/]|~[01])+(?:\/(?:[^~/]|~[01])+)*$/.test(f.name)||!jsonTypes.has(f.type))throw Error('JSON fixture verification uses required JSON pointers and JSON types');}
   else if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(f.name)||!/^[A-Za-z0-9_.<>,?\[\]]{1,120}$/.test(f.type))throw Error('C# field signal needs identifier and explicit source type');
  }
  if(v.kind==='json_fixture_shape'){
   for(const path of [v.producerFixture,v.consumerFixture]){if(normalizeSafeRelPath(path)!==path||isSensitiveRelPath(path)||!path.endsWith('.json'))throw Error('JSON fixture verification requires two safe .json paths');}
  }else if(v.producerFixture||v.consumerFixture||!c.producer.path.endsWith('.cs')||!c.consumer.path.endsWith('.cs'))throw Error('C# signals require .cs endpoints, not JSON fixtures');
 }
 return c;
}
export function boundaryEvidencePaths(c){return [...new Set([c.producer.path,c.consumer.path,...c.evidenceRefs,...(c.verification.kind==='json_fixture_shape'?[c.verification.producerFixture,c.verification.consumerFixture]:[])])].sort();}
export function bindBoundaryContract(root,c,systems){
 validateBoundaryContract(c,systems);
 return {...c,evidenceHashes:bindRevisionFiles(root,boundaryEvidencePaths(c)),verificationStatus:'not_executed',provenance:'archmage_claim_with_local_file_hashes'};
}
export function applyBoundaryRefinement(model,ref){
 const all=model.boundaryContracts??(model.boundaryContracts=[]);const idx=all.findIndex(c=>c.id===ref.id);
 if(ref.action==='remove'){if(idx<0)throw Error('Unknown boundary contract: '+ref.id);all.splice(idx,1);return;}
 if((ref.action==='add')!==(idx<0))throw Error(ref.action==='add'?'Duplicate boundary contract: '+ref.id:'Unknown boundary contract: '+ref.id);
 const {action,...patch}=ref;const next={...(idx<0?{}:all[idx]),...patch};
 delete next.evidenceHashes;delete next.verificationStatus;delete next.provenance;
 validateBoundaryContract(next,model.systems);
 if(idx<0)all.push(next);else all[idx]=next;
}
export function boundaryStale(root,c,systems){
 try{validateBoundaryContract(c,systems);const current=bindRevisionFiles(root,boundaryEvidencePaths(c));return JSON.stringify(current)!==JSON.stringify(c.evidenceHashes??{});}
 catch{return true;}
}
export function boundaryDescription(c){return (c.claimRole?'Classificação '+c.claimRole+'; '+c.claimRationale+'; '+(c.riskHandling?'Tratamento: '+c.riskHandling+'; ':'')+(c.claimVerification?'Cobertura exigida: '+c.claimVerification+'; ':''):'Classificação não revisada; não presumir invariante. ')+c.name+' ['+c.state+', '+c.kind+'] '+c.producer.systemId+' ('+c.producer.symbol+') → '+c.consumer.systemId+' ('+c.consumer.symbol+'): '+c.invariant+'; verificação '+c.verification.kind+' — '+c.verification.notes;}
