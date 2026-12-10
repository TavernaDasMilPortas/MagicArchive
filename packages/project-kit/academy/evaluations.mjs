import {digest,assertShape,fail} from '../../domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../domain/missions.mjs';
import {normalizeSafeRelPath} from '../safe-path.mjs';
import {compareEvals} from '../../../scripts/compare-evals.mjs';
export const evaluatorVersion='staged-text-v1';
export function normalizeSuite(spec){
 assertShape(spec,['suiteId','entityId','description','cases']);
 const suiteId=identifier(spec.suiteId),entityId=identifier(spec.entityId),description=shortText(spec.description,1000);
 if(!Array.isArray(spec.cases)||spec.cases.length<2||spec.cases.length>64)fail('INVALID_INPUT','Suite requires 2–64 cases');
 const cases=spec.cases.map(c=>{
  assertShape(c,['id','split','critical','path','check','expected'],['id','split','critical','path','check']);
  if(!['development','heldout'].includes(c.split)||typeof c.critical!=='boolean'||!['contains','not_contains','sha256','exists','absent'].includes(c.check))fail('INVALID_INPUT','Invalid case');
  let path;try{path=normalizeSafeRelPath(c.path)}catch{fail('INVALID_INPUT','Invalid artifact path')}
  const expected=c.check==='sha256'?hashValue(c.expected):['contains','not_contains'].includes(c.check)?shortText(c.expected,500):null;
  return {id:identifier(c.id),split:c.split,critical:c.critical,path,check:c.check,expected};
 });
 if(new Set(cases.map(c=>digest({path:c.path,check:c.check,expected:c.expected}))).size!==cases.length)fail('INVALID_INPUT','Duplicate static check cannot count as independent reserved coverage');
 if(new Set(cases.map(c=>c.id)).size!==cases.length||!cases.some(c=>c.split==='heldout')||!cases.some(c=>c.split==='development')||!cases.some(c=>c.check==='not_contains'||c.check==='absent'))fail('INVALID_INPUT','Require distinct IDs, development, heldout and negative case');
 return {suiteId,entityId,description,cases,evaluatorVersion};
}
export function runSuite(suite,staged){
 const files=new Map(staged.files.map(f=>[f.relativePath,f]));
 const cases=suite.cases.map(c=>{
  const file=files.get(c.path),exists=!!file;
  // Missing file cannot satisfy not_contains: absence has its own explicit test.
  const passed=c.check==='exists'?exists:c.check==='absent'?!exists:exists&&(c.check==='contains'?file.content.includes(c.expected):c.check==='not_contains'?!file.content.includes(c.expected):file.actualSha256===c.expected);
  return {id:c.id,split:c.split,critical:c.critical,passed:Boolean(passed),observedHash:file?.actualSha256??null,contextBytes:0,caseHash:digest(c)};
 });
 return cases;
}
export function compareTrials(b,c){
 if(b.suiteHash!==c.suiteHash||b.environmentHash!==c.environmentHash||b.evaluatorVersion!==c.evaluatorVersion)fail('INCOMPARABLE','Suite or environment differs',422);
 const caseHashes=new Map(b.cases.map(x=>[x.id,x.caseHash]));
 if(c.cases.length!==caseHashes.size||c.cases.some(x=>caseHashes.get(x.id)!==x.caseHash))fail('INCOMPARABLE','Immutable case definitions differ',422);
 const convert=t=>({entityId:t.entityId,entityHash:t.packageHash,environment:t.environmentHash,cases:t.cases.map(c=>({...c,evidenceRefs:[t.trialId+':'+c.id]}))});
 const result=compareEvals(convert(b),convert(c));
 return {...result,authority:'core_static_artifact_checks',eligibleForHumanReview:result.eligibleForHumanReview,promotion:'blocked_pending_independent_review',limitations:['Static content checks do not prove behavioral or semantic quality.','No OS isolation proof, heldout confidentiality is API-only.','No model executed or token usage measured.']};
}
