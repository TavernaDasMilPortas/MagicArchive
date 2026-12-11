import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isDiscoveryProbe} from './test-support/traceability-reporter.mjs';
const docs='docs/grand-consecration/';
const unique=xs=>[...new Set(xs)];
export const groupKeys=['requirements','decisions','v6Decisions','proofs','close','crossCutting','corrections','blockers','journeys','regressions'];
export function loadIndex(root=process.cwd()){
 const read=p=>JSON.parse(readFileSync(resolve(root,docs+p),'utf8'));
 const matrix=read('V6_N7_A01_NORMATIVE_MATRIX.json');
 const links=read('V6_N7_A14_EVIDENCE_LINKS.json');
 const prior=read('V6_N7_A01_A05_TEST_EVIDENCE.json');
 const git=spawnSync('git',['-C',root,'ls-files','--stage','-z'],{encoding:'utf8',maxBuffer:16*1024*1024});
 if(git.status!==0)throw Error('Cannot inventory tracked evidence files');
 const blobs=new Map();
 for(const entry of git.stdout.split('\0').filter(Boolean)){
  const m=/^\d+ ([a-f0-9]{40}) 0\t(.+)$/.exec(entry);
  if(!m)throw Error('Unexpected Git index entry');
  blobs.set(m[2],m[1]);
 }
 return {matrix,links,prior,blobs};
}
export function parseReceipt(text,{commit,runId}={}){
 const rows=text.trim().split(/\r?\n/).filter(Boolean).map(l=>JSON.parse(l));
 const header=rows[0],summary=rows.at(-1);
 if(header?.type!=='header'||header.schemaVersion!==1||!['win32','linux'].includes(header.os)||!/^[a-f0-9]{40}$/.test(header.sourceCommit??'')||String(header.runId??'')===''||commit&&header.sourceCommit!==commit||runId&&header.runId!==String(runId))throw Error('Receipt identity mismatch');
 if(summary?.type!=='summary'||summary.success!==true||summary.counts?.failed!==0||summary.counts?.cancelled!==0||summary.counts?.todo!==0||!Number.isInteger(summary.counts?.passed)||summary.counts.passed<1)throw Error('Full suite summary is not successful');
 const events=rows.slice(1,-1);
 if(events.some(x=>typeof x.name!=='string'||!(x.type==='test'&&typeof x.file==='string'&&/^tests\//.test(x.file)&&!x.file.includes('/../')&&['pass','skip'].includes(x.status)||x.type==='file_probe'&&isDiscoveryProbe(x.file,x.name)&&x.status==='pass')))throw Error('Invalid, unclassified or failing test receipt');
 const probes=events.filter(x=>x.type==='file_probe');
 if(probes.length>1)throw Error('Duplicate module-load probe in test receipt');
 const passed=events.filter(x=>x.status==='pass').length,skipped=events.filter(x=>x.status==='skip').length;
 if(passed!==summary.counts.passed||skipped!==summary.counts.skipped||(summary.counts.tests!==undefined&&summary.counts.tests!==events.length))throw Error(`Receipt counts do not match test events: observed pass=${passed} skip=${skipped} total=${events.length}; summary pass=${summary.counts.passed} skip=${summary.counts.skipped} total=${summary.counts.tests??'unavailable'}`);
 return {header,summary,events};
}
function linkedText(text,known){
 const refs=[],outside=[];
 for(const m of String(text??'').matchAll(/([A-Z]+)(\d{2,3})(?:[–-]([A-Z]+)(\d{2,3}))?/g)){
  const [_,prefix,n,p2,n2]=m;
  const expanded=p2===prefix?Array.from({length:Math.max(0,Number(n2)-Number(n)+1)},(_,i)=>prefix+String(Number(n)+i).padStart(n.length,'0')):[prefix+n,...(p2?[p2+n2]:[])];
  for(const id of expanded)(known.has(id)?refs:outside).push(id);
 }
 return {ids:unique(refs),external:unique(outside)};
}
export function buildTraceability({matrix,links,prior,blobs},receipt=null){
 const known=new Set(matrix.requirements.map(x=>x.id)),priorRows=new Map(prior.requirements.map(x=>[x.id,x]));
 const eventsByFile=new Map();
 for(const event of receipt?.events??[]){if(event.type!=='test')continue;const a=eventsByFile.get(event.file)??[];a.push(event);eventsByFile.set(event.file,a);}
 const requireBlob=path=>{const sha=blobs.get(path);if(!sha)throw Error('Untracked evidence reference: '+path);return sha;};
 const discoveryProbes=(receipt?.events??[]).filter(x=>x.type==='file_probe').map(x=>({path:x.file,blob:requireBlob(x.file),status:x.status,scope:'module_load_only_not_behavioral_evidence'}));
 const rows=matrix.requirements.map(row=>{
  const historical=priorRows.get(row.id);
  const sourceRefs=unique([...row.historicalSourceReferences,...row.auditSourceReferences??[],...historical?.sourceReferences??[]]);
  const testRefs=unique([...row.historicalTestReferences,...row.auditTestReferences??[],...historical?.testReferences??[],...links.supplementalTestReferences[row.id]??[]]);
  if(!sourceRefs.length||!testRefs.length||!row.technicalOwner.length||!row.proofIds.length)throw Error('Incomplete evidence index '+row.id);
  const tests=testRefs.map(path=>{
   const events=eventsByFile.get(path)??[];
   return {path,blob:requireBlob(path),state:events.some(x=>x.status==='pass')?'associated_test_pass_observed':events.length?'associated_tests_skipped':path.endsWith('.ps1')?'separate_ci_step':'not_observed',events:events.map(({name,line,status})=>({name,line,status}))};
  });
  const hasPass=tests.some(x=>x.state==='associated_test_pass_observed');
  if(receipt&&!hasPass)throw Error('No executed associated regression for '+row.id);
  return {id:row.id,requirement:row.requirement,acceptance:row.acceptance,owners:row.technicalOwner,proofIds:row.proofIds,scopeException:row.scopeException??null,sources:sourceRefs.map(path=>({path,blob:requireBlob(path)})),tests,evidenceState:hasPass?'associated_regression_observed':'index_only',criterionAcceptance:'not_certified_by_file_association',hostAcceptance:'pending_phase_B'};
 });
 const groups={requirements:rows};
 for(const key of groupKeys.filter(k=>k!=='requirements')){
  groups[key]=matrix[key].map(row=>{
   const parsed=linkedText(key==='proofs'||key==='corrections'?row.requirements:'',known);
   const related=unique([...row.relatedRequirements??[],...links.requirementLinks[row.id]??[],...parsed.ids]);
   if(!related.length||related.some(id=>!known.has(id)))throw Error('Unlinked normative row '+row.id);
   const exception=row.id==='BL03'||row.id==='C23';
   return {id:row.id,canonical:row,requirementIds:related,externalNormativeReferences:parsed.external,acceptance:exception?'provider_quota_only_excluded':key==='proofs'||key==='blockers'||key==='journeys'?'phase_B_required':'associated_evidence_not_full_acceptance'};
  });
 }
 const allIds=Object.values(groups).flatMap(x=>x.map(r=>r.id));
 if(new Set(allIds).size!==allIds.length)throw Error('Duplicate normative ID');
 return {schemaVersion:1,sourceCommit:receipt?.header.sourceCommit??null,runId:receipt?.header.runId??null,os:receipt?.header.os??null,summary:receipt?.summary.counts??null,discoveryProbes,counts:Object.fromEntries(groupKeys.map(k=>[k,groups[k].length])),requirementsWithObservedTest:rows.filter(r=>r.evidenceState==='associated_regression_observed').length,scope:'structural_and_associated_test_evidence_not_full_semantic_or_host_acceptance',priorEvidence:{sourceCommit:prior.codeSha,workflow:prior.workflow,scope:prior.scope},groups};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const flag=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
 const receiptPath=flag('--receipt'),out=flag('--out');
 if(!receiptPath&&!process.argv.includes('--validate-index'))throw Error('Specify --receipt or --validate-index');
 const receipt=receiptPath?parseReceipt(readFileSync(receiptPath,'utf8'),{commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID}):null;
 const result=buildTraceability(loadIndex(),receipt);
 if(out)writeFileSync(out,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({counts:result.counts,requirementsWithObservedTest:result.requirementsWithObservedTest,scope:result.scope}));
}
