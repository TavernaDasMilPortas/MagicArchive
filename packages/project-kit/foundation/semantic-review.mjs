import {validateSchema, semanticReviewSchema} from './revision-schema.mjs';
import { existsSync } from 'node:fs';
import { resolveSafeProjectPath } from '../safe-path.mjs';
export function validateSemanticReviews(root,proposal,discovery,records=[]){
 const specs=new Map((proposal.proposedSpecialists??[]).map(s=>[s.id,s]));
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
   if(!['reviewed','limited'].includes(status)||!summary||!scenarios.length||(!refs.length&&status==='reviewed')||(status==='limited'&&!gaps.length))throw Error('Review needs status reviewed|limited, summary, scenarios, and evidenceRefs (reviewed) or gaps (limited): '+record.entityId);
   for(const ref of refs){
     const ev=evidence.get(ref);
     const rel=ev?.path??ref;
     let exists=false;
     try{exists=existsSync(resolveSafeProjectPath(root,rel).fullPath);}catch{}
     if(!exists)throw Error('Unresolved review evidence: '+ref);
     if(!(spec.paths??[]).some(p=>rel===p||rel.startsWith(p.replace(/\/$/,'')+'/')||p==='.')&&!(spec.evidenceIds??[]).includes(ref))throw Error('Evidence outside reviewed entity scope: '+ref);
   }
   out.push({entityId:record.entityId,status,summary,scenarios,gaps,evidenceRefs:refs});
 }
 return out;
}
export function semanticReviewCoverage(proposal){
 const required=(proposal?.proposedSpecialists??[]).map(s=>s.id);
 const records=proposal?.semanticReviewRecords??[];
 const reviewed=new Set(records.map(r=>r.entityId));
 const missing=required.filter(id=>!reviewed.has(id));
 return {complete:missing.length===0,requiredCount:required.length,reviewedCount:required.length-missing.length,missing,limited:records.filter(r=>r.status==='limited').map(r=>r.entityId)};
}
