import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue,shortText} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
export function openControlledExperiments(db,{missions,worktrees,entityHistory,now=()=>new Date().toISOString()}={}){
 function user(ctx){if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Controlled experiments require local user',403);return identifier(ctx.projectId)}
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const latest=(p,id)=>db.prepare('SELECT * FROM controlled_experiment_revisions WHERE project_id=? AND experiment_id=? ORDER BY revision DESC LIMIT 1').get(p,identifier(id));
 function view(r){if(!r)fail('NOT_FOUND','Experiment not found',404);const b=JSON.parse(r.body);if(digest(b)!==r.body_hash||b.projectId!==r.project_id||b.experimentId!==r.experiment_id||b.revision!==r.revision)fail('INTEGRITY_FAILED','Experiment changed',422);return {...b,experimentHash:r.body_hash,executionAuthorized:false,promotionAuthorized:false}}
 function put(b){db.prepare('INSERT INTO controlled_experiment_revisions VALUES(?,?,?,?,?)').run(b.projectId,b.experimentId,b.revision,JSON.stringify(b),digest(b));return view(latest(b.projectId,b.experimentId))}
 function current(ctx,b){const m=missions.read(ctx,b.missionId);if(!m.plan||m.plan.hash!==b.planHash||m.plan.version!==b.planVersion||m.plan.baseline?.commit!==b.commit||['archived','validated'].includes(m.state))fail('REVISION_CONFLICT','Mission plan changed',409);return m.plan}
 function prepare(ctx,input){
  const p=user(ctx);assertShape(input,['experimentId','missionId','planVersion','planHash','kind','skill','objective','protocol','permissionProfile','hostVersion']);
  const id=identifier(input.experimentId),mid=identifier(input.missionId),planHash=hashValue(input.planHash);
  if(!['skill','product'].includes(input.kind)||!Number.isSafeInteger(input.planVersion)||input.planVersion<1)fail('INVALID_INPUT','Invalid experiment kind or plan');
  const plan=missions.read(ctx,mid).plan;
  if(!plan||plan.hash!==planHash||plan.version!==input.planVersion||plan.baseline?.status!=='observed'||!plan.baseline.commit)fail('REVISION_CONFLICT','Observed mission baseline required',409);
  let skill=null;
  if(input.kind==='skill'){
   assertShape(input.skill,['entityId','version','snapshotHash']);const e=entityHistory.read(ctx,input.skill.entityId,input.skill.version);
   if(e.kind!=='skill'||e.state==='retired_review_only'||e.snapshotHash!==hashValue(input.skill.snapshotHash)||e.files.length!==1)fail('INVALID_INPUT','Exact live skill archive required');
   skill={entityId:e.entityId,version:e.version,snapshotHash:e.snapshotHash,path:e.files[0].path,sha256:e.files[0].sha256};
   if(plan.tasks.some(t=>t.criteria.some(c=>c.check?.path===skill.path)))fail('INVALID_INPUT','Skill treatment path cannot be a result criterion');
  }else if(input.skill!==null)fail('INVALID_INPUT','Product experiment has no single skill');
  const spec={experimentId:id,missionId:mid,planVersion:plan.version,planHash,commit:plan.baseline.commit,kind:input.kind,skill,objective:shortText(input.objective,1000),protocol:shortText(input.protocol,2000),permissionProfile:shortText(input.permissionProfile,500),hostVersion:shortText(input.hostVersion,100)};
  const requestHash=digest(spec),arms=['control','treatment'].map(arm=>({arm,resourceId:'controlled-'+digest({p,id,arm}).slice(0,40),worktree:null,start:null,result:null}));
  return tx(()=>{ensureProjectScope(db,p);const r=latest(p,id);if(r){const old=view(r);if(old.requestHash===requestHash)return old;fail('IDEMPOTENCY_CONFLICT','Experiment ID reused',409)}
   if(db.prepare('SELECT COUNT(DISTINCT experiment_id) AS n FROM controlled_experiment_revisions WHERE project_id=?').get(p).n>=100)fail('CAPACITY_EXCEEDED','Experiment capacity',409);
   return put({projectId:p,...spec,requestHash,arms,revision:1,state:'prepared',report:null,previousHash:null,createdAt:now(),updatedAt:now()});
  });
 }
 function observeSession(p,sessionId,start,end){
  if(sessionId===null)return {status:'unobserved',modelName:null,invocations:null,observationHash:null};
  identifier(sessionId);
  const enabled=db.prepare('SELECT enabled FROM invocation_consent WHERE project_id=?').get(p)?.enabled===1;
  if(!enabled)return {status:'consent_unavailable',modelName:null,invocations:null,observationHash:null};
  const rows=db.prepare('SELECT event_id,invocation_num,phase,model_name,occurred_at,received_at,body_hash FROM invocation_observations WHERE project_id=? AND session_id=? ORDER BY received_at,event_id LIMIT 1001').all(p,sessionId);
  if(!rows.length||rows.length>1000||rows.some(x=>Date.parse(x.occurred_at)<Date.parse(start)||Date.parse(x.occurred_at)>Date.parse(end)||Date.parse(x.received_at)>Date.parse(end)))return {status:'outside_window_or_unavailable',modelName:null,invocations:null,observationHash:null};
  const groups=new Map();
  for(const row of rows){if(row.invocation_num===null)continue;const group=groups.get(row.invocation_num)??[];group.push(row);groups.set(row.invocation_num,group)}
  const complete=[...groups.values()].filter(g=>g.some(x=>x.phase==='PreInvocation')&&g.some(x=>x.phase==='PostInvocation'));
  const models=new Set(rows.map(r=>r.model_name).filter(Boolean));
  const fullyObserved=complete.length===groups.size&&groups.size>0&&rows.every(x=>x.invocation_num!==null&&x.model_name!==null)&&models.size===1;
  return {status:fullyObserved?'paired_hook_observations':'incomplete_hook_observations',modelName:fullyObserved?[...models][0]:null,invocations:complete.length,observationHash:digest(rows),provenance:'unverified_local_hook_metadata'};
 }
 function action(ctx,input){
  const p=user(ctx);assertShape(input,['experimentId','expectedRevision','action','arm','sessionId','confirmProtocol'],['experimentId','expectedRevision','action']);assertRevision(input.expectedRevision);
  if(!['materialize','start','record','compare','cancel'].includes(input.action))fail('INVALID_INPUT','Unknown action');
  const armAction=['materialize','start','record'].includes(input.action);
  if(armAction&&!['control','treatment'].includes(input.arm)||!armAction&&input.arm!==undefined)fail('INVALID_INPUT','Arm required only for arm actions');
  if(input.action==='record'&&(input.sessionId!==null&&typeof input.sessionId!=='string'||input.confirmProtocol!==true))fail('INVALID_INPUT','Explicit protocol confirmation and session ID or null required');
  if(input.action!=='record'&&(input.sessionId!==undefined||input.confirmProtocol!==undefined))fail('INVALID_INPUT','Unexpected record fields');
  const row=latest(p,input.experimentId),old=view(row),actionHash=digest(input);
  if(old.revision!==input.expectedRevision){if(old.revision===input.expectedRevision+1&&old.lastActionHash===actionHash)return old;fail('REVISION_CONFLICT','Experiment changed',409)}
  if(['compared','cancelled'].includes(old.state))fail('INVALID_TRANSITION','Experiment terminal',422);
  if(input.action!=='cancel')current(ctx,old);
  const b=JSON.parse(row.body),a=armAction?b.arms.find(x=>x.arm===input.arm):null;
  if(input.action==='materialize'){
   if(a.worktree)fail('INVALID_TRANSITION','Arm already materialized',422);
   const w=worktrees.create(ctx,{resourceId:a.resourceId,missionId:b.missionId,planVersion:b.planVersion,planHash:b.planHash,allowDirtySource:false});
   a.worktree={resourceId:w.resourceId,manifestHash:w.manifestHash,targetRel:w.targetRel,state:w.effectiveState};b.state=b.arms.every(x=>x.worktree?.state==='created')?'ready':'materializing';
  }else if(input.action==='start'){
   if(!b.arms.every(x=>x.worktree?.state==='created')||a.start||b.arms.some(x=>x.start&&!x.result))fail('INVALID_TRANSITION','Both worktrees required and only one active arm at a time',422);
   const condition=worktrees.observeExperimentCondition(ctx,{resourceId:a.resourceId,expectedManifestHash:a.worktree.manifestHash,skill:b.skill,arm:a.arm,initial:true});
   const receipt=worktrees.observe(ctx,{resourceId:a.resourceId,expectedManifestHash:a.worktree.manifestHash});
   a.start={condition,observation:receipt,at:now()};b.state='running';
  }else if(input.action==='record'){
   if(!a.start||a.result)fail('INVALID_TRANSITION','Started unfinished arm required',422);
   if(input.sessionId&&db.prepare("SELECT 1 FROM controlled_experiment_revisions r,json_each(r.body,'$.arms') a WHERE r.project_id=? AND json_extract(a.value,'$.result.sessionId')=? LIMIT 1").get(p,input.sessionId))fail('INVALID_INPUT','Session already attributed to a controlled experiment',422);
   const condition=worktrees.observeExperimentCondition(ctx,{resourceId:a.resourceId,expectedManifestHash:a.worktree.manifestHash,skill:b.skill,arm:a.arm,initial:false});
   const receipt=worktrees.observe(ctx,{resourceId:a.resourceId,expectedManifestHash:a.worktree.manifestHash});
   const at=now(),session=observeSession(p,input.sessionId,a.start.at,at);
   a.result={condition,observation:receipt,at,sessionId:input.sessionId,session,protocolConfirmedBy:'local-user',windowMs:Math.max(0,Date.parse(at)-Date.parse(a.start.at))};
   b.state=b.arms.every(x=>x.result)?'observed':'ready';
  }else if(input.action==='compare'){
   if(b.state!=='observed'||b.arms.some(x=>!x.result))fail('INVALID_TRANSITION','Both arms must be observed',422);
   const [control,treatment]=b.arms;
   for(const arm of b.arms){
    const fresh=worktrees.observe(ctx,{resourceId:arm.resourceId,expectedManifestHash:arm.worktree.manifestHash});
    if(fresh.observationHash!==arm.result.observation.observationHash)fail('STALE_BASELINE','Arm changed after observation',409);
    const c=worktrees.observeExperimentCondition(ctx,{resourceId:arm.resourceId,expectedManifestHash:arm.worktree.manifestHash,skill:b.skill,arm:arm.arm,initial:false});
    if(c.conditionHash!==arm.result.condition.conditionHash)fail('STALE_BASELINE','Treatment condition changed',409);
    const session=observeSession(p,arm.result.sessionId,arm.start.at,arm.result.at);
    if(digest(session)!==digest(arm.result.session))fail('STALE_BASELINE','Host observation changed or consent revoked',409);
   }
   const x=control.result.observation,y=treatment.result.observation;
   if(x.environmentHash!==y.environmentHash||x.planHash!==y.planHash||x.commit!==y.commit||x.criteria.length!==y.criteria.length||x.criteria.some((c,i)=>c.criterionHash!==y.criteria[i].criterionHash))fail('INCOMPARABLE','Different criteria or static environment',422);
   const metrics=b.arms.map(arm=>{const cases=arm.result.observation.criteria;return {arm:arm.arm,total:cases.length,matched:cases.filter(c=>c.status==='matched').length,mismatch:cases.filter(c=>c.status==='mismatch').length,notExecuted:cases.filter(c=>c.status==='not_executed').length,initialMatched:arm.start.observation.criteria.filter(c=>c.status==='matched').length,modelName:arm.result.session.modelName,observedInvocationPairs:arm.result.session.invocations,observationWindowMs:arm.result.windowMs,tokens:null,cost:null}});
   const confounders=['Host treatment/application and protocol are human-declared, not attested.','Worktrees are cooperative, not OS isolation.','Static file criteria do not measure full behavioral quality.','Observation window is not model execution time.'];
   if(!metrics[0].modelName||metrics[0].modelName!==metrics[1].modelName)confounders.push('Model missing or unequal.');
   if(metrics.some(m=>m.notExecuted>0)||!metrics[0].total)confounders.push('Incomplete criterion coverage.');
   if(b.kind==='product')confounders.push('Global Companion disablement in control is not independently verified.');
   b.report={kind:b.kind,samplePairs:1,metrics,confounders,status:'descriptive_inconclusive',causalityEstablished:false,ranking:null,estimatedTokenSavings:null,independentBehaviorVerified:false,promotionAuthorized:false};
   b.state='compared';
  }else b.state='cancelled';
  return tx(()=>{if(latest(p,b.experimentId).body_hash!==old.experimentHash)fail('REVISION_CONFLICT','Experiment changed during action',409);b.revision++;b.previousHash=old.experimentHash;b.lastActionHash=actionHash;b.updatedAt=now();return put(b)});
 }
 return {prepare,action,read:(ctx,id)=>view(latest(user(ctx),id)),list:ctx=>({items:db.prepare('SELECT a.* FROM controlled_experiment_revisions a WHERE a.project_id=? AND a.revision=(SELECT MAX(b.revision) FROM controlled_experiment_revisions b WHERE b.project_id=a.project_id AND b.experiment_id=a.experiment_id) ORDER BY a.experiment_id LIMIT 100').all(user(ctx)).map(view)})};
}
