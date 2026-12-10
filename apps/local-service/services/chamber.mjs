import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openChamber(db,{missions,worktrees,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Chamber requires local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function latest(p,id){return db.prepare('SELECT * FROM chamber_revisions WHERE project_id=? AND chamber_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id))}
 function view(r){if(!r)fail('NOT_FOUND','Chamber not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.chamberId!==r.chamber_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Chamber history changed',422);return {...b,chamberHash:r.body_hash,executionAuthorized:false,mergeAuthorized:false,limitations:['Separate detached worktrees, not OS isolation. No agents dispatched or write permission granted.','Exact-file checks only. Reports are historical snapshots, not mission acceptance, runtime tests or merge authorization.']}}
 function insert(b){db.prepare('INSERT INTO chamber_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.chamberId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.chamberId))}
 function current(ctx,b){const m=missions.read(ctx,b.missionId);if(!m.plan||m.plan.version!==b.planVersion||m.plan.hash!==b.planHash||m.plan.baseline?.commit!==b.commit||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Current plan differs from chamber',409);return m}
 function prepare(ctx,input){
  const p=user(ctx);assertShape(input,['chamberId','missionId','planVersion','planHash','alternatives','allowDirtySource']);const chamberId=identifier(input.chamberId),missionId=identifier(input.missionId),planHash=hashValue(input.planHash);
  if(!Number.isSafeInteger(input.planVersion)||input.planVersion<1||typeof input.allowDirtySource!=='boolean'||!Array.isArray(input.alternatives)||input.alternatives.length!==2)fail('INVALID_INPUT','Exactly two declared alternatives and explicit baseline policy required');
  const alternatives=input.alternatives.map(a=>{assertShape(a,['id','approach']);const id=identifier(a.id);return {id,approach:shortText(a.approach,1000),resourceId:'chamber-'+digest({p,chamberId,id}).slice(0,40),worktree:null,report:null}});
  if(new Set(alternatives.map(a=>a.id)).size!==2||new Set(alternatives.map(a=>a.approach)).size!==2)fail('INVALID_INPUT','Alternatives must be distinct');
  const requestHash=digest(input),old=latest(p,chamberId);if(old){const b=view(old);if(b.requestHash===requestHash)return b;fail('IDEMPOTENCY_CONFLICT','Chamber ID reused',409)}
  const m=missions.read(ctx,missionId),plan=m.plan;
  if(!plan||plan.version!==input.planVersion||plan.hash!==planHash||plan.baseline?.status!=='observed'||!plan.baseline.commit||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Current observed mission plan required',409);
  return tx(()=>{ensureProjectScope(db,p);if(latest(p,chamberId))fail('REVISION_CONFLICT','Chamber created concurrently',409);
   if(db.prepare('SELECT COUNT(DISTINCT chamber_id) AS n FROM chamber_revisions WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Chamber archive limit reached',409);
   return insert({projectId:p,chamberId,missionId,planVersion:plan.version,planHash,commit:plan.baseline.commit,allowDirtySource:input.allowDirtySource,alternatives,requestHash,revision:1,state:'prepared',comparison:null,previousHash:null,createdAt:now(),updatedAt:now()})
  })
 }
 function action(ctx,input){
  const p=user(ctx);assertShape(input,['chamberId','expectedRevision','action','alternativeId'],['chamberId','expectedRevision','action']);assertRevision(input.expectedRevision);
  if(!['materialize','observe','compare','cancel'].includes(input.action))fail('INVALID_INPUT','Unknown chamber action');
  const alternativeAction=['materialize','observe'].includes(input.action);
  if(alternativeAction)identifier(input.alternativeId);else if(input.alternativeId!==undefined)fail('INVALID_INPUT','Alternative ID not applicable');
  const actionHash=digest({action:input.action,alternativeId:input.alternativeId??null}),old=view(latest(p,input.chamberId));
  if(old.revision!==input.expectedRevision){if(old.revision===input.expectedRevision+1&&old.lastActionHash===actionHash)return old;fail('REVISION_CONFLICT','Chamber changed',409,true)}
  if(['cancelled','compared'].includes(old.state))fail('INVALID_TRANSITION','Chamber is terminal',422);
  if(input.action!=='cancel')current(ctx,old);
  const b=JSON.parse(latest(p,input.chamberId).body),a=alternativeAction?b.alternatives.find(x=>x.id===input.alternativeId):null;
  if(alternativeAction&&!a)fail('NOT_FOUND','Alternative not found',404);
  if(input.action==='materialize'){
   if(a.worktree)fail('INVALID_TRANSITION','Alternative already has a worktree record',422);
   // The resource ID is deterministic. A crash after creation can retry without
   // creating a duplicate, and ambiguous effects remain recovery_required.
   const result=worktrees.create(ctx,{resourceId:a.resourceId,missionId:b.missionId,planVersion:b.planVersion,planHash:b.planHash,allowDirtySource:b.allowDirtySource});
   a.worktree={resourceId:result.resourceId,manifestHash:result.manifestHash,commit:result.commit,state:result.effectiveState};
   b.state=b.alternatives.every(x=>x.worktree?.state==='created')?'ready':result.effectiveState==='recovery_required'?'recovery_required':'materializing';
  }else if(input.action==='observe'){
   if(b.state!=='ready'&&b.state!=='observed')fail('INVALID_TRANSITION','Both worktrees must be created before observation',422);
   if(!a.worktree||a.report)fail('INVALID_TRANSITION','Observation is immutable; create new chamber for another experiment',422);
   const receipt=worktrees.observe(ctx,{resourceId:a.resourceId,expectedManifestHash:a.worktree.manifestHash});
   a.report=receipt;b.state=b.alternatives.every(x=>x.report)?'observed':'ready';
  }else if(input.action==='compare'){
   if(b.state!=='observed'||b.alternatives.some(x=>!x.report))fail('INVALID_TRANSITION','Both alternative reports required',422);
   const [x,y]=b.alternatives.map(a=>a.report);
   if(x.planHash!==b.planHash||y.planHash!==b.planHash||x.commit!==b.commit||y.commit!==b.commit||x.environmentHash!==y.environmentHash||x.criteria.length!==y.criteria.length||x.criteria.some((c,i)=>c.criterionHash!==y.criteria[i].criterionHash))fail('INCOMPARABLE','Alternative contracts or environments differ',422);
   // Reobserve before comparison. Every criterion is retained, including failures.
   for(const a of b.alternatives){const fresh=worktrees.observe(ctx,{resourceId:a.resourceId,expectedManifestHash:a.worktree.manifestHash});if(fresh.observationHash!==a.report.observationHash)fail('STALE_BASELINE','Alternative changed after its report',409)}
   const results=b.alternatives.map(a=>({id:a.id,observationHash:a.report.observationHash,matched:a.report.criteria.filter(c=>c.status==='matched').length,failed:a.report.criteria.filter(c=>c.status==='mismatch').length,unexecuted:a.report.criteria.filter(c=>c.status==='not_executed').length,total:a.report.criteria.length}));
   const comparable=results.every(x=>x.unexecuted===0);
   b.comparison={environmentHash:x.environmentHash,planHash:b.planHash,results,criteriaCoverage:comparable?'all_exact_file_criteria_observed':'incomplete',eligibleForTechnicalReview:comparable?results.filter(x=>x.failed===0&&x.matched===x.total).map(x=>x.id):[],acceptanceAuthorized:false,mergeAuthorized:false};b.state='compared';
  }else b.state='cancelled';
  return tx(()=>{const r=latest(p,input.chamberId);if(r.body_hash!==old.chamberHash)fail('REVISION_CONFLICT','Chamber changed during action',409,true);b.revision++;b.previousHash=old.chamberHash;b.lastActionHash=actionHash;b.updatedAt=now();return insert(b)})
 }
 function recommendChamberChoice(ctx,input){
  const p=user(ctx);assertShape(input,['chamberId','authorPrincipalId','reviewerPrincipalId','preferredAlternativeId','evidenceProvenance'],['chamberId','authorPrincipalId','reviewerPrincipalId','preferredAlternativeId']);
  if(String(input.authorPrincipalId).trim()===String(input.reviewerPrincipalId).trim())fail('INDEPENDENT_REVIEWER_REQUIRED','Author cannot review its own chamber alternatives',403);
  if(input.evidenceProvenance&&['simulated','self_attested','mock','synthetic'].includes(String(input.evidenceProvenance).toLowerCase()))fail('ANTI_SIMULATION_BLOCKED','Simulated chamber verdict is forbidden',422);
  const c=view(latest(p,input.chamberId));
  if(c.state!=='compared'||!c.comparison)fail('INVALID_TRANSITION','Chamber must reach compared state before review',422);
  const eligible=c.comparison.eligibleForTechnicalReview??[];
  current(ctx,c);
  const staticReviewEligible=eligible.includes(input.preferredAlternativeId);
  return {
   chamberId:c.chamberId,
   reviewerPrincipalId:input.reviewerPrincipalId,
   preferredAlternativeId:input.preferredAlternativeId,
   staticReviewEligible,
   independenceVerified:false,
   reviewProvenance:'declared_distinct_principals_unverified',
   recommendedEligible:false,
   acceptanceAuthorized:false,
   mergeAuthorized:false,
   requiresLocalUserApproval:true
  };
 }
 // Reuses the same immutable Chamber ledger for two concrete contribution
 // candidates. Project actors may request observations, never select a winner.
 function compareExpedition(ctx,input){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project required',403);
  const p=identifier(ctx.projectId);assertShape(input,['missionId','firstResourceId','firstManifestHash','secondResourceId','secondManifestHash']);
  const m=missions.read(ctx,identifier(input.missionId));
  if(!m.plan||['archived','validated'].includes(m.state)||input.firstResourceId===input.secondResourceId)fail('INVALID_TRANSITION','Two current distinct alternatives required',422);
  const a=worktrees.observeExpeditionCandidate(p,m,identifier(input.firstResourceId),hashValue(input.firstManifestHash)),b=worktrees.observeExpeditionCandidate(p,m,identifier(input.secondResourceId),hashValue(input.secondManifestHash));
  if(a.taskId!==b.taskId||a.parentCommit!==b.parentCommit||a.environmentHash!==b.environmentHash||a.planHash!==b.planHash||a.criteria.length!==b.criteria.length||a.criteria.some((x,i)=>x.criterionHash!==b.criteria[i].criterionHash))fail('INCOMPARABLE','Alternatives must share task, predecessor baseline, plan and criteria',422);
  // No weighted score can compensate for a failed or missing required check.
  const alternatives=[a,b].map(x=>({id:x.resourceId,resourceId:x.resourceId,approach:'Observed contribution '+x.commit,worktree:{resourceId:x.resourceId,manifestHash:x.manifestHash,commit:x.commit,state:'created'},report:x}));
  const results=alternatives.map(x=>({id:x.id,passed:x.report.criteria.filter(c=>c.status==='passed').length,failed:x.report.criteria.filter(c=>c.status==='failed').length,unexecuted:x.report.criteria.filter(c=>c.status==='not_executed').length,humanPending:x.report.criteria.filter(c=>c.status==='human_review_required').length}));
  const comparison={kind:'expedition_artifact_comparison',results,eligibleForTechnicalReview:results.filter(x=>x.failed===0&&x.unexecuted===0&&x.passed>0).map(x=>x.id),independenceVerified:false,requiresLocalUserApproval:true,acceptanceAuthorized:false,mergeAuthorized:false};
  const requestHash=digest({input,observations:[a.observationHash,b.observationHash]}),chamberId='expc-'+requestHash.slice(0,40);
  return tx(()=>{ensureProjectScope(db,p);const old=latest(p,chamberId);if(old)return view(old);
   if(db.prepare('SELECT COUNT(DISTINCT chamber_id) AS n FROM chamber_revisions WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Chamber archive limit reached',409);
   return insert({projectId:p,chamberId,missionId:m.missionId,planVersion:m.planVersion,planHash:m.plan.hash,commit:m.plan.baseline.commit,alternatives,comparison,requestHash,revision:1,state:'compared',previousHash:null,createdAt:now(),updatedAt:now()});
  });
 }
 function read(ctx,id){return view(latest(user(ctx),id))}
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM chamber_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM chamber_revisions b WHERE b.project_id=a.project_id AND b.chamber_id=a.chamber_id) ORDER BY a.chamber_id LIMIT 100').all(p).map(view)}}
 return {prepare,action,compareExpedition,recommendChamberChoice,read,list};
}
