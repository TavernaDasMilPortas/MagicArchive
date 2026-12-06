import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
const key=r=>JSON.stringify([r.entityId,r.version,r.snapshotHash]);
export function openEntityEvolution(db,{history,evaluations,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Structural evolution requires local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 function latest(p,id){return db.prepare('SELECT * FROM entity_evolution_revisions WHERE project_id=? AND proposal_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id))}
 function view(r){if(!r)fail('NOT_FOUND','Evolution proposal not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.proposalId!==r.proposal_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Evolution history changed',422);return {...b,proposalHash:r.body_hash,competenceInherited:false,activationAuthorized:false,limitations:['Structural proposals reference archived candidates, not active host definitions. No alias redirect or automatic promotion.','Retirement affects archive review eligibility only; installed definitions, files and historical evidence remain intact.']}}
 function insert(b){db.prepare('INSERT INTO entity_evolution_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.proposalId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.proposalId))}
 function ref(ctx,r){
  assertShape(r,['entityId','version','snapshotHash']);identifier(r.entityId);hashValue(r.snapshotHash);
  if(!Number.isSafeInteger(r.version)||r.version<1)fail('INVALID_INPUT','Exact version required');
  const a=history.read(ctx,r.entityId,r.version);
  if(a.snapshotHash!==r.snapshotHash)fail('REVISION_CONFLICT','Archive hash changed',409);
  if(a.state==='retired_review_only')fail('INVALID_TRANSITION','Retired archived version is not a new candidate',422);
  return a;
 }
 function verifyLatest(p,r){if(db.prepare('SELECT MAX(version) AS v FROM academy_entity_versions WHERE project_id=? AND entity_id=?').get(p,r.entityId).v!==r.version)fail('REVISION_CONFLICT','Archive version no longer latest; replan',409)}
 function propose(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','operation','predecessors','successors','necessity','reuseConsidered']);
  const proposalId=identifier(input.proposalId),operation=input.operation;
  if(!['create','merge','split','retire'].includes(operation)||!Array.isArray(input.predecessors)||!Array.isArray(input.successors)||input.predecessors.length>8||input.successors.length>8)fail('INVALID_INPUT','Unsupported structural proposal');
  const shape={create:[0,1],merge:[2,1],split:[1,2],retire:[1,0]}[operation],count=[input.predecessors.length,input.successors.length];
  if((operation==='merge'?count[0]<shape[0]:count[0]!==shape[0])||(operation==='split'?count[1]<shape[1]:count[1]!==shape[1]))fail('INVALID_INPUT','Invalid predecessor/successor cardinality');
  const necessity=shortText(input.necessity,1500),reuseConsidered=shortText(input.reuseConsidered,1500);
  const requestHash=digest(input),old=latest(p,proposalId);if(old){const b=view(old);if(b.requestHash===requestHash)return b;fail('IDEMPOTENCY_CONFLICT','Proposal ID reused',409)}
  const predecessors=input.predecessors.map(r=>ref(ctx,r)),successors=input.successors.map(r=>ref(ctx,r));
  if(new Set([...predecessors,...successors].map(r=>r.entityId)).size!==predecessors.length+successors.length)fail('INVALID_INPUT','Distinct entity identities required; version-only changes use archive registration');
  for(const a of [...predecessors,...successors])verifyLatest(p,a);
  if(successors.some(a=>a.parents.filter(r=>predecessors.some(x=>key(x)===key(r))).length!==predecessors.length))fail('INVALID_INPUT','Successors must declare exact predecessor snapshots');
  const evidence=successors.map(a=>{const e=evaluations.competenceEvidence(ctx,{entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash});return {entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash,staticTrialCount:e.staticTrialCount,distinctSuiteCount:e.distinctSuiteCount,behavioralSampleCount:e.behavioralSampleCount,graduationAuthorized:false}});
  const refs=arr=>arr.map(a=>({entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash}));
  const redirects=predecessors.map(a=>({alias:a.entityId,successorCandidates:successors.map(x=>x.entityId),state:'proposed_not_applied'}));
  return tx(()=>{ensureProjectScope(db,p);if(latest(p,proposalId))fail('REVISION_CONFLICT','Proposal created concurrently',409);
   for(const a of [...predecessors,...successors])verifyLatest(p,a);
   if(db.prepare('SELECT COUNT(DISTINCT proposal_id) AS n FROM entity_evolution_revisions WHERE project_id=?').get(p).n>=200)fail('CAPACITY_EXCEEDED','Evolution archive limit reached',409);
   return insert({projectId:p,proposalId,operation,predecessors:refs(predecessors),successors:refs(successors),necessity,reuseConsidered,evidence,redirects,requestHash,revision:1,state:'proposed',previousHash:null,createdAt:now(),updatedAt:now()})
  })
 }
 function review(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','expectedRevision','expectedHash','decision','reason']);assertRevision(input.expectedRevision);hashValue(input.expectedHash);
  if(!['reject','recommend','retire_archive'].includes(input.decision))fail('INVALID_INPUT','Unknown review decision');
  const reason=shortText(input.reason,1000),reviewHash=digest(input);
  return tx(()=>{const row=latest(p,input.proposalId),old=view(row);
   if(old.revision!==input.expectedRevision||old.proposalHash!==input.expectedHash){if(old.revision===input.expectedRevision+1&&old.reviewHash===reviewHash)return old;fail('REVISION_CONFLICT','Evolution proposal changed',409)}
   if(old.state!=='proposed')fail('INVALID_TRANSITION','Review is terminal',422);
   const b=JSON.parse(row.body);
   if(input.decision!=='reject')for(const a of [...b.predecessors,...b.successors]){ref(ctx,a);verifyLatest(p,a)}
   if(input.decision==='retire_archive'){
    if(b.operation!=='retire')fail('INVALID_TRANSITION','Only explicit archive retirement may be applied',422);
    const a=b.predecessors[0],body={projectId:p,entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash,proposalId:b.proposalId,reason,actorRef:'local-user',at:now(),state:'retired_review_only'};
    db.prepare('INSERT INTO entity_archive_retirements VALUES(?,?,?,?,?,?)').run(p,a.entityId,a.version,a.snapshotHash,JSON.stringify(body),digest(body));
    b.state='archive_retired';
   }else b.state=input.decision==='reject'?'rejected':'reviewed_blocked_pending_gate';
   b.revision++;b.previousHash=old.proposalHash;b.reviewHash=reviewHash;b.review={decision:input.decision,reason,actorRef:'local-user',at:now()};b.updatedAt=now();return insert(b)
  })
 }
 function list(ctx){const p=user(ctx);return {items:db.prepare('SELECT a.* FROM entity_evolution_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM entity_evolution_revisions b WHERE b.project_id=a.project_id AND b.proposal_id=a.proposal_id) ORDER BY a.proposal_id LIMIT 200').all(p).map(view)}}
 return {propose,review,list,read:(ctx,id)=>view(latest(user(ctx),id))};
}
