import {validateSchema, semanticReviewSchema} from './revision-schema.mjs';
import { existsSync,readFileSync,lstatSync } from 'node:fs';
import {createHash} from 'node:crypto';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import {isSensitiveRelPath} from './discovery.mjs';
function reviewTargets(proposal){
 const targets=new Map((proposal?.proposedSpecialists??[]).map(s=>[s.id,{...s,entityKind:'specialist'}]));
 if(proposal?.semanticReviewPolicy!=='guided_entities_v1')return targets;
 const add=(key,kind,paths,evidenceIds=[])=>targets.set(key,{id:key,entityKind:kind,paths,evidenceIds});
 for(const sk of proposal.proposedSkills??[])add('skill:'+sk.id,'skill',sk.allowedScope?.paths??[],sk.evidenceIds);
 for(const d of proposal.systemDossiers??[])add('dossier:'+d.systemId,'dossier',d.paths??[],d.evidenceIds);
 for(const d of proposal.proposedDecrees??[])add('decree:'+d.id,'decree',d.id==='decree-verify-before-close'&&d.trigger==='always_on'?['.']:d.paths?.length?d.paths:['.'],d.evidenceIds);
 for(const c of proposal.proposedContracts??[])if(c.status!=='rejected')add('contract:'+c.id,'unity_contract',c.path?[c.path]:['.'],c.evidenceIds);
 for(const c of proposal.proposedBoundaryContracts??[])add('boundary:'+c.id,'boundary_contract',[c.producer.path,c.consumer.path,...c.evidenceRefs,...(c.verification.kind==='json_fixture_shape'?[c.verification.producerFixture,c.verification.consumerFixture]:[])]);
 for(const v of proposal.selectedGuardians??[])add('verifier:'+v.checkerId,'verifier',['.']);
 return targets;
}
export function validateSemanticReviews(root,proposal,discovery,records=[]){
 const specs=reviewTargets(proposal);
 const evidence=new Map((discovery?.evidenceIndex?.evidences??[]).map(e=>[e.id,e]));
 const out=[];const seen=new Set();
 for(const record of records){
   const errors=validateSchema(record,semanticReviewSchema);
   if(errors.length) throw Error('Invalid semantic review: '+errors.map(e=>e.path+': '+e.code).join('; '));
   const spec=specs.get(record?.entityId);
   if(!spec||seen.has(record.entityId))throw Error('Unknown or duplicate reviewed entity');
   seen.add(record.entityId);
   const status=record.status;
   const summary=String(record.summary??'').trim();
   const scenarios=Array.isArray(record.scenarios)?record.scenarios.map(String).filter(x=>x.trim()):[];
   const gaps=Array.isArray(record.gaps)?record.gaps.map(String).filter(x=>x.trim()):[];
   const refs=Array.isArray(record.evidenceRefs)?[...new Set(record.evidenceRefs.map(String).filter(Boolean))]:[];
   // A truly empty eligible inventory cannot supply a source file for project-wide preventive policy.
   // This narrow exception is only a limited review, never proof of existing implementation.
   const emptyPolicyGap=discovery?.isEmptyProject===true&&discovery?.completeness?.eligibleFiles===0&&!discovery?.completeness?.truncated&&status==='limited'&&(spec.id==='decree:decree-verify-before-close'||spec.entityKind==='verifier');
   if(!['reviewed','limited'].includes(status)||!summary||!scenarios.length||(!refs.length&&(status==='reviewed'||proposal.semanticReviewPolicy==='guided_entities_v1'&&!emptyPolicyGap))||(status==='limited'&&!gaps.length))throw Error('Review needs status reviewed|limited, summary, scenarios, and evidenceRefs (reviewed) or gaps (limited): '+record.entityId);
   const evidenceHashes={};
   for(const ref of refs){
     const ev=evidence.get(ref);
     const rel=ev?.path??ref;
     if(isSensitiveRelPath(rel))throw Error('Sensitive review evidence denied: '+rel);
     let exists=false;
     try{exists=existsSync(resolveSafeProjectPath(root,rel).fullPath);}catch{}
     if(!exists)throw Error('Unresolved review evidence: '+ref);
     const full=resolveSafeProjectPath(root,rel).fullPath;const stat=lstatSync(full);
     if(!stat.isFile()||stat.nlink!==1||stat.size>2*1024*1024)throw Error('Review evidence must be a bounded regular file: '+ref);
     evidenceHashes[rel]=createHash('sha256').update(readFileSync(full)).digest('hex');
     if(!(spec.paths??[]).some(p=>rel===p||rel.startsWith(p.replace(/\/$/,'')+'/')||p==='.')&&!(spec.evidenceIds??[]).includes(ref))throw Error('Evidence outside reviewed entity scope: '+record.entityId+' / '+ref);
   }
   out.push({entityId:record.entityId,status,summary,scenarios,gaps,evidenceRefs:refs,evidenceHashes});
 }
 return out;
}
export function semanticReviewCoverage(proposal){
 const targets=reviewTargets(proposal);
 const required=[...targets.keys()];
 const records=proposal?.semanticReviewRecords??[];
 const reviewed=new Set(records.map(r=>r.entityId));
 const missing=required.filter(id=>!reviewed.has(id));
 return {complete:missing.length===0,requiredCount:required.length,reviewedCount:required.length-missing.length,missing,requiredEntities:[...targets.values()].map(t=>({entityId:t.id,entityKind:t.entityKind,paths:t.paths??[]})),limited:records.filter(r=>r.status==='limited').map(r=>r.entityId)};
}

export function staleSemanticReviews(root,proposal){
 const stale=[];
 for(const record of proposal.semanticReviewRecords??[]){
   if(record.status==='reviewed'&&!Object.keys(record.evidenceHashes??{}).length){stale.push(record.entityId);continue;}
   for(const [path,expected]of Object.entries(record.evidenceHashes??{})){
     try{const full=resolveSafeProjectPath(root,path,{allowMissingLeaf:false}).fullPath;const st=lstatSync(full);if(!st.isFile()||st.nlink!==1||st.size>2*1024*1024||createHash('sha256').update(readFileSync(full)).digest('hex')!==expected){stale.push(record.entityId);break;}}
     catch{stale.push(record.entityId);break;}
   }
 }
 return [...new Set(stale)];
}
