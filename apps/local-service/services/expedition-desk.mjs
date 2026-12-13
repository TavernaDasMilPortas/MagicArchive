import {guideMission} from './archmage-guide.mjs';
import {expeditionGuardianContracts} from '../../../packages/project-kit/checkers/expedition-static.mjs';
import {digest,fail} from '../../../packages/domain/commands.mjs';
export function expeditionDesk(ctx,mid,{missions,expedition,contributions,worktrees,portalCapabilities=null,db,brief=false}){
 const m=missions.read(ctx,mid),snap=expedition.inspect(ctx,mid),results=missions.results(ctx,mid),p=ctx.projectId;
 const tasks=(snap.tasks??[]).map(t=>{
  const spec=m.plan.tasks.find(x=>x.id===t.taskId);
  const criteria=spec.criteria.map(c=>{
   const tech=results.find(x=>x.planVersion===m.planVersion&&x.taskId===t.taskId&&x.criterionId===c.id);
   const manual=(m.manualEvidence??[]).filter(x=>x.planVersion===m.planVersion&&x.taskId===t.taskId&&x.criterionId===c.id).at(-1);
   const inherited=t.state==='accepted'?m.plan.carryForward?.find(x=>x.taskId===t.taskId)?.receipt?.evidence?.verified?.find(x=>x.criterionId===c.id):null;
   return {id:c.id,type:c.type,description:c.description,check:c.check??null,status:inherited?'passed':c.type==='technical'?tech?tech.accepted?'passed':'failed':'not_executed':manual?.outcome??'not_reviewed',evidenceIds:inherited?[inherited.evidenceId]:tech?.evidenceIds??(manual?[manual.evidenceId]:[])};
  });
  const reviewable=['review_pending','accepted'].includes(t.state)||t.state==='ready'&&t.work?.mode==='direct';
  let canAccept=false;try{if(reviewable&&t.state!=='accepted'){missions.previewExpeditionDecision(ctx,mid,'expedition.accept',t.taskId);canAccept=true}}catch{}
  return {...t,criteria,reviewable,canAccept};
 });
 const raw=db.prepare("SELECT a.body,a.body_hash FROM managed_worktree_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM managed_worktree_revisions b WHERE b.project_id=a.project_id AND b.resource_id=a.resource_id) AND json_extract(body,'$.missionId')=? ORDER BY resource_id LIMIT 101").all(p,mid);
 const resources=raw.slice(0,100).map(r=>{
  const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==p||b.missionId!==mid)fail('INTEGRITY_FAILED','Worktree projection altered',422);
  const modes=[];
  if(!brief&&b.state==='created'&&m.plan?.hash===b.planHash)for(const mode of ['EditMode','PlayMode','Compile'])try{worktrees.unityPreview(ctx,b.resourceId,mode);modes.push(mode)}catch{}
  let publishAvailable=false;try{if(!brief&&m.state==='validated'&&b.expeditionReceipts){worktrees.previewExpeditionPublication(ctx,b.resourceId);publishAvailable=true}}catch{}
  return {publishAvailable,publishedReviewRef:b.publishedReviewRef??null,resourceId:b.resourceId,taskId:b.taskId??null,state:b.state,revision:b.revision,commit:b.commit,manifestHash:r.body_hash,kind:b.contribution?'contribution':b.expeditionReceipts?'integration':'worktree',unityModes:modes,testHistory:(b.testHistory??[]).slice(-4).map(t=>({mode:t.mode,status:t.result.status,reason:t.result.reason??null,summary:t.result.report?.summary??null})),files:(b.contribution?.files??[]).map(f=>({path:f.path,action:f.action,baseHash:f.baseHash,nextHash:f.nextHash}))};
 });
 const proposed=db.prepare("SELECT body,input_hash FROM operations WHERE scope_id=? AND kind='expedition.contribution.proposal' AND json_extract(body,'$.missionId')=? ORDER BY rowid DESC LIMIT 51").all('project:'+p,mid);
 const proposals=proposed.slice(0,50).map(r=>{const b=JSON.parse(r.body);if(digest(b)!==r.input_hash)fail('INTEGRITY_FAILED','Contribution proposal altered',422);let available=false;try{contributions.preview(ctx,b.proposalId);available=true}catch{}return {proposalId:b.proposalId,taskId:b.taskId,revision:b.revision,available,files:b.files.map(f=>({path:f.path,action:f.action,baseHash:f.baseHash,nextHash:f.nextHash}))};});
 let integration=null;if(tasks.some(t=>t.work?.mode==='contribution'&&['review_pending','accepted'].includes(t.state)))try{integration=contributions.integrationPreview(ctx,mid)}catch{}
 let canValidate=false;if(['review','implemented'].includes(m.state))try{missions.previewExpeditionDecision(ctx,mid,'expedition.validate');canValidate=true}catch{}
 let unityReadiness=null;if(!brief)try{unityReadiness=portalCapabilities?.readiness(ctx)??null}catch{}
 const desk={suggestedTaskIds:snap.suggestedTaskIds??[],unityReadiness,guardianContracts:expeditionGuardianContracts,projectId:p,missionId:mid,objective:m.objective,state:m.state,revision:m.revision,planVersion:m.planVersion,planHash:m.plan?.hash??null,scope:m.scope,snapshotHash:snap.snapshotHash??null,acceptedWeight:snap.acceptedWeight??0,nextAction:snap.nextAction,capacity:snap.capacity??null,tasks,resources,proposals,integration,canValidate,canArchive:m.state==='validated',recoveryResources:snap.recoveryResources??[],truncated:raw.length>100||proposed.length>50,sourceMerged:false};
 const guide=guideMission({...desk,delegatedArchive:missions.canArchiveByDelegation?.(ctx,m)===true});
 return brief?{projectId:p,missionId:mid,guide}:{...desk,guide};
}
