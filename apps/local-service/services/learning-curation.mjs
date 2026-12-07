import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
export function openLearningCuration(db,{learning,history,forge,forgeUses,promotionGate,now=()=>new Date().toISOString()}={}){
 function project(ctx){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId))fail('POLICY_DENIED','Authenticated project actor required',403);
  return identifier(ctx.projectId);
 }
 function user(ctx){const p=project(ctx);if(ctx.kind!=='local_user')fail('POLICY_DENIED','Independent local review required',403);return p;}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}
 const latest=(p,id)=>db.prepare('SELECT * FROM learning_curation_revisions WHERE project_id=? AND proposal_id=? ORDER BY revision DESC LIMIT 1').get(p,hashValue(id));
 function decode(row){
  if(!row)fail('NOT_FOUND','Curation item not found',404);
  const b=JSON.parse(row.body);
  if(digest(b)!==row.body_hash||b.projectId!==row.project_id||b.proposalId!==row.proposal_id||b.revision!==row.revision)fail('INTEGRITY_FAILED','Curation history changed',422);
  return b;
 }
 const view=row=>({...decode(row),recordHash:row.body_hash,promotionAuthorized:false,executionAuthorized:false});
 function put(b){db.prepare('INSERT INTO learning_curation_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.proposalId,b.revision,digest(b),JSON.stringify(b));return view(latest(b.projectId,b.proposalId));}
 function capture(ctx,input){
  const p=project(ctx);assertShape(input,['sourceId','sourceHash','proposalId']);identifier(input.sourceId);hashValue(input.sourceHash);hashValue(input.proposalId);
  return tx(()=>{
   const old=latest(p,input.proposalId);
   if(old){const b=decode(old);if(b.source.sourceId!==input.sourceId||b.source.sourceHash!==input.sourceHash)fail('REVISION_CONFLICT','Existing item has different source',409);return view(old);}
   const {proposal,observation}=learning.resolveProposal(ctx,input);
   const count=db.prepare('SELECT COUNT(*) AS n FROM learning_curation_revisions WHERE project_id=? AND revision=1').get(p).n;
   if(count>=2000)fail('CAPACITY_EXCEEDED','Review curation capacity',409);
   return put({schemaVersion:1,projectId:p,proposalId:proposal.proposalId,revision:1,state:'awaiting_review',source:{sourceId:observation.experienceId,sourceHash:observation.sourceHash,evidenceId:observation.evidenceId,missionId:observation.missionId,planVersion:observation.planVersion,baselineDigest:observation.baselineDigest},proposal,proposalHash:digest(proposal),capturedAt:now(),capturedBy:ctx.kind,decision:null,candidate:null});
  });
 }
 function current(ctx,b){const live=learning.resolveProposal(ctx,{sourceId:b.source.sourceId,sourceHash:b.source.sourceHash,proposalId:b.proposalId});if(digest(live.proposal)!==b.proposalHash)fail('REVISION_CONFLICT','Classification changed; re-evaluate before staging',409);return live;}
 function review(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','expectedRevision','expectedRecordHash','decision','reason']);assertRevision(input.expectedRevision);hashValue(input.expectedRecordHash);const reason=shortText(input.reason,1000);
  if(!['accept_for_staging','reject','defer'].includes(input.decision))fail('INVALID_INPUT','Unknown curation decision');
  return tx(()=>{
   const row=latest(p,input.proposalId),b=decode(row);
   if(row.revision!==input.expectedRevision||row.body_hash!==input.expectedRecordHash)fail('REVISION_CONFLICT','Curation revision changed',409);
   if(!['awaiting_review','deferred'].includes(b.state))fail('POLICY_DENIED','Curation already decided',409);
   if(input.decision==='accept_for_staging')current(ctx,b);
   const state={accept_for_staging:'accepted_for_staging',reject:'rejected',defer:'deferred'}[input.decision];
   return put({...b,revision:b.revision+1,state,decision:{kind:input.decision,reason,at:now(),actor:'local-user'}});
  });
 }
 function linkCandidate(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','expectedRevision','expectedRecordHash','candidate']);assertRevision(input.expectedRevision);hashValue(input.expectedRecordHash);
  assertShape(input.candidate,['entityId','version','snapshotHash']);const ref=input.candidate;
  return tx(()=>{
   const row=latest(p,input.proposalId),b=decode(row);
   if(row.revision!==input.expectedRevision||row.body_hash!==input.expectedRecordHash)fail('REVISION_CONFLICT','Curation revision changed',409);
   if(b.state!=='accepted_for_staging'||b.candidate)fail('POLICY_DENIED','Only accepted unlinked curation items can link a candidate',409);
   current(ctx,b);
   // The Academy still owns evaluation, independent review and activation.
   if(!['grimoire','guardian'].includes(b.proposal.destination))fail('POLICY_DENIED','Destination requires its own artifact workflow',403);
   const a=history.read(ctx,identifier(ref.entityId),ref.version);
   if(a.snapshotHash!==hashValue(ref.snapshotHash)||a.state!=='registered_review_only')fail('REVISION_CONFLICT','Exact unretired archived candidate required',409);
   return put({...b,revision:b.revision+1,state:'candidate_linked',candidate:{entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash,packageHash:a.packageHash,linkedAt:now()}});
  });
 }
 function linkTool(ctx,input){
  const p=user(ctx);assertShape(input,['proposalId','expectedRevision','expectedRecordHash','tool','reason']);assertRevision(input.expectedRevision);hashValue(input.expectedRecordHash);const reason=shortText(input.reason,1000);
  assertShape(input.tool,['toolId','version','packageHash']);
  return tx(()=>{
   const row=latest(p,input.proposalId),b=decode(row);
   if(row.revision!==input.expectedRevision||row.body_hash!==input.expectedRecordHash)fail('REVISION_CONFLICT','Curation revision changed',409);
   if(b.state!=='accepted_for_staging'||b.proposal.destination!=='forge'||b.candidate)fail('POLICY_DENIED','Accepted unlinked Forge proposal required',409);
   current(ctx,b);
   const t=forge.read(ctx,identifier(input.tool.toolId),input.tool.version);
   if(t.packageHash!==hashValue(input.tool.packageHash)||t.state!=='staged_review_only')fail('REVISION_CONFLICT','Exact staged tool package required',409);
   return put({...b,revision:b.revision+1,state:'tool_linked',candidate:{kind:'forge_tool',toolId:t.toolId,version:t.version,packageHash:t.packageHash,reason,linkedAt:now(),requiredMeasurements:['manual_baseline','verified_tool_cost','negative_tests','independent_review'],measuredSavings:null}});
  });
 }
 function list(ctx,{limit=50,offset=0}={}){
  const p=project(ctx);if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(offset)||offset<0||offset>2000)fail('INVALID_INPUT','Invalid curation page');
  const rows=db.prepare('SELECT a.* FROM learning_curation_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM learning_curation_revisions b WHERE b.project_id=a.project_id AND b.proposal_id=a.proposal_id) ORDER BY a.proposal_id LIMIT ? OFFSET ?').all(p,limit+1,offset);
  return {items:rows.slice(0,limit).map(view),nextOffset:rows.length>limit?offset+limit:null,limitations:['Recorded review proposals, not active rules.','Source classifications may change; acceptance and linking revalidate current evidence.','Candidate links confer no execution, installation or promotion authority.']};
 }
 function trace(ctx,id){
  const p=user(ctx),b=decode(latest(p,id));
  let sourceCurrent=false;try{current(ctx,b);sourceCurrent=true;}catch{/* stale/unavailable source is not proof of a current classification */}
  const result={proposalId:b.proposalId,revision:b.revision,state:b.state,sourceCurrent,sourceMissionId:b.source.missionId,candidate:null,recordedGates:[],observedUses:null,measuredSavings:null,promotionAuthorized:false,executionAuthorized:false,limitations:['Exact-version links are provenance only.','Observed reuse is not causal improvement or host activation.','Recorded gates are historical; their authority is not extended by this view.']};
  if(!b.candidate)return result;
  const c=b.candidate;
  try{
   if(c.kind==='forge_tool'){
    const t=forge.read(ctx,c.toolId,c.version);if(t.packageHash!==c.packageHash)throw Error('stale');
    result.candidate={kind:'forge_tool',id:t.toolId,version:t.version,hash:t.packageHash,state:t.state};
    if(forgeUses){const use=forgeUses.reuse(ctx,t.toolId,t.version,t.packageHash);result.observedUses={successfulUses:use.successfulUses,distinctMissions:use.distinctMissions,receipts:use.receipts.map(x=>({useId:x.useId,missionId:x.missionId,useHash:x.useHash})),hostInvocationVerified:false};}
   }else{
    const a=history.read(ctx,c.entityId,c.version);if(a.snapshotHash!==c.snapshotHash||a.packageHash!==c.packageHash)throw Error('stale');
    result.candidate={kind:'archived_entity',id:a.entityId,version:a.version,hash:a.snapshotHash,state:a.state};
    if(promotionGate)result.recordedGates=promotionGate.list(ctx).items.filter(g=>g.spec?.candidate?.entityId===a.entityId&&g.spec.candidate.version===a.version&&g.spec.candidate.snapshotHash===a.snapshotHash).map(g=>({gateId:g.gateId,gateHash:g.gateHash,state:g.state,blockers:g.evidence?.blockers??[]}));
   }
  }catch{result.candidate={kind:c.kind??'archived_entity',id:c.toolId??c.entityId,version:c.version,state:'verification_unavailable'};result.recordedGates=[];result.observedUses=null;}
  return result;
 }
 return {capture,review,linkCandidate,linkTool,list,trace,read:(ctx,id)=>view(latest(project(ctx),id))};
}
