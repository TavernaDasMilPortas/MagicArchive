import {spawnSync} from 'node:child_process';
import {realpathSync,lstatSync} from 'node:fs';
import {relative} from 'node:path';
import {createHash} from 'node:crypto';
import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {normalizeSafeRelPath} from '../../../packages/project-kit/safe-path.mjs';
import {ensureProjectScope} from './scopes.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const commit=x=>{if(typeof x!=='string'||! /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x))fail('INVALID_INPUT','Explicit Git commit required');return x};
const branchName=x=>{if(typeof x!=='string'||x.length>100||! /^magicarchive-improvement\/[a-z0-9][a-z0-9-]{0,70}$/.test(x))fail('INVALID_INPUT','Use a dedicated magicarchive-improvement/<slug> branch');return x};
function observeBranch(root,branch,base,tip,runner){
 // Native canonicalization avoids Git for Windows / Node path spelling differences.
 const canonical=realpathSync.native(root);
 const allow=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive']);
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>allow.has(k.toLowerCase()))),GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:''};
 const run=args=>{const r=runner('git',['-c','core.fsmonitor=false','-C',canonical,...args],{env,timeout:15000,maxBuffer:8*1024*1024,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});if(r.status!==0||r.error)fail('CAPABILITY_UNAVAILABLE','Core Git checkout or branch evidence unavailable',422);return Buffer.from(r.stdout)};
 const str=args=>run(args).toString('utf8').trim();
 if(relative(canonical,realpathSync.native(str(['rev-parse','--show-toplevel'])))!=='')fail('SCOPE_DENIED','Core install root must be its own Git checkout',403);
 const branchRef='refs/heads/'+branch;
 if(str(['rev-parse','--verify',branchRef+'^{commit}'])!==tip||str(['rev-parse','--verify',base+'^{commit}'])!==base||base===tip)fail('REVISION_CONFLICT','Branch tip or base differs',409);
 run(['merge-base','--is-ancestor',base,tip]);
 const paths=run(['diff','--name-only','-z','--no-renames','--no-ext-diff','--no-textconv',base,tip,'--']).toString('utf8').split('\0').filter(Boolean).map(p=>normalizeSafeRelPath(p)).sort();
 if(!paths.length||paths.length>200)fail('CAPACITY_EXCEEDED','Require a bounded nonempty Core diff',422);
 const bytes=run(['diff','--binary','--no-renames','--no-ext-diff','--no-textconv',base,tip,'--']);
 if(bytes.length>4*1024*1024)fail('CAPACITY_EXCEEDED','Core diff exceeds review budget',422);
 if(str(['rev-parse','--verify',branchRef+'^{commit}'])!==tip)fail('REVISION_CONFLICT','Branch changed during observation',409);
 const st=lstatSync(canonical,{bigint:true}),securityPaths=paths.filter(p=>/^(?:\.github\/|scripts\/|apps\/local-service\/|packages\/domain\/|packages\/mcp-server\/|plugins\/|tests\/)/i.test(p)||/(?:policy|security|permission|evaluat|sandbox|auth|migration|release|update|lockfile|package\.json)/i.test(p));
 return {branch,baseCommit:base,tipCommit:tip,rootHash:digest({canonical,dev:String(st.dev),ino:String(st.ino)}),diffHash:sha(bytes),diffBytes:bytes.length,paths,securityPaths,source:'local_core_git_committed_diff',requiresIndependentSecurityReview:true,requiredChecks:['full_test_suite_windows','full_test_suite_ubuntu','negative_authority_regressions','independent_security_review','explicit_release_authorization'],testsVerified:false};
}
export function openCoreImprovements(db,{installRoot,scriptorium,runner=spawnSync,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Core improvements require local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function row(p,id){return db.prepare('SELECT * FROM core_improvement_revisions WHERE project_id=? AND proposal_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id))}
 function view(r){if(!r)fail('NOT_FOUND','Core improvement not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.proposalId!==r.proposal_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Core improvement changed',422);return {...b,proposalHash:r.body_hash,mergeAuthorized:false,releaseAuthorized:false,policyMutationAuthorized:false,limitations:['Only committed diff metadata and research references. No checkout, code application, merge or release.','Human review is not independent security certification; reported research remains unverified.']}}
 function insert(b){db.prepare('INSERT INTO core_improvement_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.proposalId,b.revision,JSON.stringify(b),digest(b));return view(row(b.projectId,b.proposalId))}
 function propose(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','researchId','branch','baseCommit','tipCommit','objective','riskReview']);
  const proposalId=identifier(input.proposalId),researchId=identifier(input.researchId),branch=branchName(input.branch),base=commit(input.baseCommit),tip=commit(input.tipCommit),objective=shortText(input.objective,1500),riskReview=shortText(input.riskReview,2000);
  const requestHash=digest(input),prior=row(p,proposalId);if(prior){const b=view(prior);if(b.requestHash===requestHash)return b;fail('IDEMPOTENCY_CONFLICT','Proposal ID reused',409)}
  const research=scriptorium.read(ctx,researchId);if(research.state!=='reported'||!research.sources.length)fail('INVALID_TRANSITION','Reported Scriptorium sources required',422);
  const evidence=observeBranch(installRoot,branch,base,tip,runner);
  return tx(()=>{ensureProjectScope(db,p);if(row(p,proposalId))fail('REVISION_CONFLICT','Proposal created concurrently',409);
   if(db.prepare('SELECT COUNT(DISTINCT proposal_id) AS n FROM core_improvement_revisions WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Proposal archive limit reached',409);
   return insert({projectId:p,proposalId,researchId,researchRevision:research.revision,sourceIds:research.sources.map(s=>s.sourceId),researchVerified:false,objective,riskReview,evidence,requestHash,revision:1,state:'proposed',createdAt:now(),updatedAt:now(),previousHash:null})
  })
 }
 function review(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','expectedRevision','expectedHash','decision','reason']);assertRevision(input.expectedRevision);hashValue(input.expectedHash);
  if(!['recommend_independent_review','reject'].includes(input.decision))fail('POLICY_DENIED','Review cannot authorize Core mutation or release',403);
  const reason=shortText(input.reason,1500),reviewHash=digest(input),old=view(row(p,input.proposalId));
  if(old.revision!==input.expectedRevision||old.proposalHash!==input.expectedHash){if(old.revision===input.expectedRevision+1&&old.reviewHash===reviewHash)return old;fail('REVISION_CONFLICT','Core proposal changed',409)}
  if(old.state!=='proposed')fail('INVALID_TRANSITION','Review terminal',422);
  if(input.decision!=='reject'){const e=old.evidence,fresh=observeBranch(installRoot,e.branch,e.baseCommit,e.tipCommit,runner);if(digest(fresh)!==digest(e))fail('REVISION_CONFLICT','Core branch evidence changed',409)}
  return tx(()=>{const current=row(p,input.proposalId);if(current.body_hash!==old.proposalHash)fail('REVISION_CONFLICT','Core proposal changed during review',409);const b=JSON.parse(current.body);return insert({...b,revision:b.revision+1,previousHash:old.proposalHash,state:input.decision==='reject'?'rejected':'human_reviewed_pending_independent_security',review:{actorRef:'local-user',decision:input.decision,reason,at:now()},reviewHash,updatedAt:now()})})
 }
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM core_improvement_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM core_improvement_revisions b WHERE b.project_id=a.project_id AND b.proposal_id=a.proposal_id) ORDER BY a.proposal_id LIMIT 100').all(p).map(view)}}
 return {propose,review,list,read:(ctx,id)=>view(row(user(ctx),id))};
}
