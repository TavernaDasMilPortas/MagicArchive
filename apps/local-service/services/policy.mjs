import { ensureV6SchemaGroup } from '../migration-v41.mjs';
import {randomUUID} from 'node:crypto';
import {assertShape,assertRevision,digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,shortText,hashValue} from '../../../packages/domain/missions.mjs';
import {ensureProjectScope} from './scopes.mjs';
import {normalizeSafeRelPath} from '../../../packages/project-kit/safe-path.mjs';

// This policy applies to the operation broker and Core R1-R4 authorization.
// Risk is always computed by Core; client payloads never grant privilege.
const rules=Object.freeze({
 'workspace.inspect':Object.freeze({risk:'R0',effect:'bounded_read',roles:Object.freeze(['local_user','project_agent'])}),
 'operation.reconcile_readonly':Object.freeze({risk:'R1',effect:'discard_interrupted_result',roles:Object.freeze(['local_user'])})
});
const definition={version:1,rules,profile:'cooperative',default:'deny',automaticPromotion:false};
export const policyDigest=digest(definition);
export function authorizeOperation(ctx,kind){
 const rule=Object.hasOwn(rules,kind)?rules[kind]:null;
 if(!rule||!rule.roles.includes(ctx?.kind))fail('POLICY_DENIED','Operation not granted by current broker policy',403);
 return {version:definition.version,digest:policyDigest,risk:rule.risk,effect:rule.effect,profile:definition.profile};
}

export const AUTONOMY_PROFILES=Object.freeze({
 supervised:Object.freeze({autoAllow:['R0'],logOnly:['R1'],requireApproval:['R2','R3','R4']}),
 balanced:Object.freeze({autoAllow:['R0','R1'],logOnly:['R2'],requireApproval:['R3','R4']}),
 expedition:Object.freeze({autoAllow:['R0','R1','R2'],logOnly:[],requireApproval:['R3','R4']}),
 custom:Object.freeze({autoAllow:['R0','R1'],logOnly:['R2'],requireApproval:['R3','R4']})
});

export const EFFICIENCY_PROFILES=Object.freeze(['economic','balanced','expedition','excellence']);

const R4_PATH_RE=/(?:^|\/)(?:apps\/local-service\/(?:services\/(?:policy|acceptance|promotion-gate|http-authority|human-intents|foundation-job-authority|shared-authority|scopes|workspace-inspection|native-execution|managed-worktrees|expedition(?:-contributions|-control)?|forge-(?:execution-fence|trials|mission-use)|arsenal|tool-forge|academy-(?:activation|successors|graduation)|evaluations|learning-workbench|global-guild|entity-history|core-improvements)(?:\.mjs)?|server\.mjs|migration-v\d+\.mjs|migrations\.mjs)|packages\/domain\/(?:authority|lifecycle|commands)(?:\.mjs)?|packages\/mcp-server\/(?:core-client|pilot-app-bridge|schema-validator|definitions)(?:\.mjs)?|packages\/tool-forge\/[^/]+\.mjs|packages\/project-kit\/(?:safe-path\.mjs|academy\/(?:staging|evaluations|promotion-paths)\.mjs)|packages\/adapter-antigravity\/native-handshake\.mjs|scripts\/(?:human-intent-local|service-lock|project-bootstrap|local-consent-broker)\.mjs|installer\/windows\/MagicArchiveSetup\.cs|\.github\/workflows)(?:\/|$)/i;
const R3_PATH_RE=/(?:^|\/)(?:ProjectSettings|Packages|\.agents|\.agent|docs\/magicarchive)(?:\/|$)|\.(?:unity|prefab|asset|asmdef|meta)$/i;
const R4_OPS=new Set(['policy.update','security.override','evaluation.core_change','gate.modify']);
const R3_OPS=new Set(['contract.modify','scope.expand','budget.increase','candidate.promote','candidate.install','entity.materialize','foundation.materialize','worktree.integrate','mission.validate','mission.archive']);
const R2_OPS=new Set(['temporary_mage.spawn','foundation.reorganize','delegation.reserve','task.replan']);
const R1_OPS=new Set(['mission.plan','mission.strategy','context.pack','checker.run','experience.capture']);

// Keep the legacy broker digest stable; the V6 decision gate has its own
// fingerprint covering risk rules, profiles and authorization semantics.
export const corePolicyVersion=4;
export const corePolicyDigest=digest({version:corePolicyVersion,profiles:AUTONOMY_PROFILES,efficiency:EFFICIENCY_PROFILES,r4Paths:R4_PATH_RE.source,r3Paths:R3_PATH_RE.source,r4Operations:[...R4_OPS],r3Operations:[...R3_OPS],r2Operations:[...R2_OPS],r1Operations:[...R1_OPS],unknownRisk:'R3',independentReviewRisk:'R4',approvalBinding:'project-mission-plan-target-risk-policy'});
export function computeRiskLevel({operationKind,targetPaths=[],scopeChanged=false,budgetChanged=false}={}){
 let paths;
 try{if(!Array.isArray(targetPaths))return 'R4';paths=targetPaths.map(normalizeSafeRelPath);}catch{return 'R4';}
 if(R4_OPS.has(operationKind)||paths.some(p=>R4_PATH_RE.test(p)))return 'R4';
 if(R3_OPS.has(operationKind)||scopeChanged||budgetChanged||paths.some(p=>R3_PATH_RE.test(p)))return 'R3';
 if(R2_OPS.has(operationKind))return 'R2';
 if(R1_OPS.has(operationKind))return 'R1';
 if(operationKind==='workspace.inspect'||operationKind==='read_only')return 'R0';
 // Unknown operations fail conservative to R3
 return 'R3';
}

export function evaluateAuthorization({
 actor,
 operationKind,
 targetPaths=[],
 scopeChanged=false,
 budgetChanged=false,
 autonomyProfile='balanced',
 efficiencyProfile='balanced',
 customAllow=null,
 targetHash=null,
 planVersion=null,
 missionId=null,
 approval=null,
 independentReviewSatisfied=false,
 clientDeclaredRisk=null
}={}){
 if(!Object.hasOwn(AUTONOMY_PROFILES,autonomyProfile))fail('INVALID_INPUT',`Unknown autonomy profile: ${autonomyProfile}`);
 if(!EFFICIENCY_PROFILES.includes(efficiencyProfile))fail('INVALID_INPUT',`Unknown efficiency profile: ${efficiencyProfile}`);

 const computedRisk=computeRiskLevel({operationKind,targetPaths,scopeChanged,budgetChanged});
 const profileCfg=AUTONOMY_PROFILES[autonomyProfile];
 const authenticated=Boolean(actor?.projectId&&((actor.kind==='local_user'&&actor.principalId==='local-user')||(actor.kind==='project_agent'&&actor.principalId==='agent:'+actor.projectId)));
 const isLocalUser=authenticated&&actor.kind==='local_user';

 // R3 and R4 gates can NEVER be lowered by any autonomy profile or clientDeclaredRisk
 let requiresApproval=profileCfg.requireApproval.includes(computedRisk);
 if(autonomyProfile==='custom'&&Array.isArray(customAllow)&&['R1','R2'].includes(computedRisk)){
  requiresApproval=!customAllow.includes(computedRisk);
 }
 if(['R3','R4'].includes(computedRisk))requiresApproval=true;

 const requiresIndependentReview=computedRisk==='R4';
 const hasValidApproval=Boolean(
  approval&&
  authenticated&&approval.state==='approved'&&approval.grantedBy==='local-user'&&approval.policyDigest===corePolicyDigest&&approval.policyVersion===corePolicyVersion&&
  approval.projectId===actor.projectId&&approval.computedRisk===computedRisk&&
  approval.operationKind===operationKind&&/^[a-f0-9]{64}$/.test(targetHash??'')&&approval.targetHash===targetHash&&
  (approval.missionId??null)===missionId&&(approval.planVersion??null)===planVersion
 );

 let authorized=false;
 let reason='Authorization granted by Core policy';
 const blockers=[];

 if(!authenticated){
  blockers.push('Authenticated project principal required');reason=blockers[0];
 }else if(approval&&!hasValidApproval){
  blockers.push('Supplied approval is revoked, stale or does not bind this operation');reason=blockers[0];
 }else if(!requiresApproval){
  authorized=true;
  reason=`${computedRisk} authorized under autonomy profile "${autonomyProfile}"`;
 }else if(isLocalUser&&(!requiresIndependentReview||independentReviewSatisfied)){
  authorized=true;
  reason=`${computedRisk} authorized directly by local_user`;
 }else if(hasValidApproval&&(!requiresIndependentReview||independentReviewSatisfied)){
  authorized=true;
  reason=`${computedRisk} authorized via versioned local_user approval (${approval.approvalId})`;
 }else{
  if(requiresApproval&&!hasValidApproval&&!isLocalUser){
   blockers.push(`Explicit local_user approval required for ${computedRisk} operation "${operationKind}"`);
  }
  if(requiresIndependentReview&&!independentReviewSatisfied){
   blockers.push('Independent review gate required for R4 security/evaluation change (BL06/A09)');
  }
  reason=blockers.join('; ')||'Authorization denied';
 }

 return {
  authorized,
  policyVersion:corePolicyVersion,
  policyDigest:corePolicyDigest,
  computedRisk,
  clientDeclaredRiskIgnored:clientDeclaredRisk!==null&&clientDeclaredRisk!==undefined&&clientDeclaredRisk!==computedRisk,
  autonomyProfile,
  efficiencyProfile,
  requiresApproval,
  requiresIndependentReview,
  independentReviewSatisfied:Boolean(independentReviewSatisfied),
  approvalValid:hasValidApproval,
  blockers,
  reason,
  impactSummary:{
   operationKind,
   computedRisk,
   targetPaths:Array.isArray(targetPaths)?targetPaths:[],
   scopeChanged:Boolean(scopeChanged),
   budgetChanged:Boolean(budgetChanged)
  }
 };
}

// Production boundary: arguments are assembled by Core from validated state.
// Never pass client-provided profile, risk, grants or independent-review flags.
export function requireCoreAction(ctx,{operationKind,targetPaths=[],targetHash=null,missionId=null,planVersion=null}={}){
 const decision=evaluateAuthorization({actor:ctx,operationKind,targetPaths,targetHash,missionId,planVersion,autonomyProfile:'balanced',efficiencyProfile:'balanced',independentReviewSatisfied:false});
 if(!decision.authorized)fail('POLICY_DENIED',decision.reason,403);
 return {policyDigest:corePolicyDigest,policyVersion:corePolicyVersion,computedRisk:decision.computedRisk,authority:ctx.principalId,requiresApproval:decision.requiresApproval,requiresIndependentReview:decision.requiresIndependentReview,targetHash,missionId,planVersion};
}

export function openPolicyApprovals(db,{now=()=>new Date().toISOString()}={}){
 ensureV6SchemaGroup(db, 'policyApprovals');

 function projectOf(ctx){
  if(!ctx||!['local_user','project_agent'].includes(ctx.kind)||ctx.principalId!==(ctx.kind==='local_user'?'local-user':'agent:'+ctx.projectId)){
   fail('POLICY_DENIED','Authenticated project actor required',403);
  }
  return identifier(ctx.projectId);
 }
 function userOf(ctx){
  const p=projectOf(ctx);
  if(ctx.kind!=='local_user')fail('POLICY_DENIED','Only local_user can grant or revoke policy approvals',403);
  return p;
 }
 function tx(fn){
  // Savepoint composes with the human-intent atomic commit; outside a
  // transaction it is itself an atomic transaction. All callers are synchronous.
  db.exec('SAVEPOINT policy_approval_write');
  try{const v=fn();db.exec('RELEASE policy_approval_write');return v;}catch(e){db.exec('ROLLBACK TO policy_approval_write; RELEASE policy_approval_write');throw e;}
 }
 function view(row){
  if(!row)fail('NOT_FOUND','Policy approval not found',404);
  const b=JSON.parse(row.body);
  if(digest(b)!==row.body_hash||b.projectId!==row.project_id||b.approvalId!==row.approval_id||b.state!==row.state||b.revision!==row.revision||b.operationKind!==row.operation_kind||b.targetHash!==row.target_hash||(b.planVersion??null)!==(row.plan_version??null))fail('INTEGRITY_FAILED','Policy approval tampered',422);
  return {...b,approvalHash:row.body_hash};
 }

 function grant(ctx,{operationKind,targetHash,planVersion=null,missionId=null,reason,computedRisk,expectedCurrentApprovalId=undefined,taskBindingRecord=null}){
  const p=userOf(ctx);
  if(!['R1','R2','R3','R4'].includes(computedRisk))fail('INVALID_INPUT','Valid computedRisk (R1..R4) required');
  hashValue(targetHash);
  if(planVersion!==null&&(!Number.isSafeInteger(planVersion)||planVersion<1))fail('INVALID_INPUT','Invalid planVersion');
  if((missionId===null)!==(planVersion===null))fail('INVALID_INPUT','Mission and plan version must be bound together');
  const cleanReason=shortText(reason,500);
  const approvalId=`apr-${randomUUID().replace(/-/g,'').slice(0,16)}`;
  const at=now();
  return tx(()=>{
   ensureProjectScope(db,p);
   if(expectedCurrentApprovalId!==undefined){
    const latest=taskBindingRecord?latestTaskGrant(p,taskBindingRecord):latestApproval(p,operationKind,targetHash,missionId,planVersion);
    if((latest?.approvalId??null)!==expectedCurrentApprovalId||(latest?.state==='approved'&&latest.targetHash===targetHash))fail('REVISION_CONFLICT','Current approval changed or remains active; revoke before regranting',409);
   }
   const body={schemaVersion:1,policyVersion:corePolicyVersion,policyDigest:corePolicyDigest,projectId:p,approvalId,operationKind:shortText(operationKind,100),targetHash,planVersion,missionId:missionId?identifier(missionId):null,computedRisk,...(taskBindingRecord?{taskBinding:taskBindingRecord}:{}),state:'approved',revision:1,grantedBy:'local-user',reason:cleanReason,revokedAt:null,revokeReason:null,createdAt:at,updatedAt:at};
   db.prepare('INSERT INTO policy_approvals VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(p,approvalId,body.operationKind,targetHash,planVersion,1,'approved',JSON.stringify(body),digest(body),at,at);
   return view(db.prepare('SELECT * FROM policy_approvals WHERE project_id=? AND approval_id=?').get(p,approvalId));
  });
 }

 function revoke(ctx,{approvalId,expectedRevision,reason}){
  const p=userOf(ctx);
  assertRevision(expectedRevision);
  const cleanReason=shortText(reason,500);
  const at=now();
  return tx(()=>{
   const row=db.prepare('SELECT * FROM policy_approvals WHERE project_id=? AND approval_id=?').get(p,identifier(approvalId));
   const cur=view(row);
   if(cur.revision!==expectedRevision)fail('REVISION_CONFLICT','Approval revision changed',409);
   if(cur.state==='revoked')return cur;
   const next={...cur,state:'revoked',revision:cur.revision+1,revokedAt:at,revokeReason:cleanReason,updatedAt:at};
   delete next.approvalHash;
   db.prepare('UPDATE policy_approvals SET revision=?, state=?, body=?, body_hash=?, updated_at=? WHERE project_id=? AND approval_id=?').run(next.revision,'revoked',JSON.stringify(next),digest(next),at,p,cur.approvalId);
   return view(db.prepare('SELECT * FROM policy_approvals WHERE project_id=? AND approval_id=?').get(p,cur.approvalId));
  });
 }

 function latestApproval(p,operationKind,targetHash,missionId,planVersion){
  const row=db.prepare('SELECT * FROM policy_approvals WHERE project_id=? AND operation_kind=? AND target_hash=? AND plan_version IS ? ORDER BY rowid DESC LIMIT 1').get(p,operationKind,targetHash,planVersion);
  if(!row)return null;
  const a=view(row);
  if((a.missionId??null)!==missionId)fail('INTEGRITY_FAILED','Approval mission binding mismatch',422);
  return a;
 }
 function taskBinding(ctx,{missionId,planVersion,planHash,taskId}){
  const projectId=projectOf(ctx);
  if(!Number.isSafeInteger(planVersion)||planVersion<1)fail('INVALID_INPUT','Current plan version required');
  const binding={projectId,missionId:identifier(missionId),planVersion,planHash:hashValue(planHash),taskId:identifier(taskId)};
  return {...binding,targetHash:digest({kind:'cooperative_task_authority_v1',...binding})};
 }
 function latestTaskGrant(p,b){
  const rows=db.prepare("SELECT * FROM policy_approvals WHERE project_id=? AND operation_kind='delegation.reserve' AND json_extract(body,'$.taskBinding.missionId')=? AND json_extract(body,'$.taskBinding.taskId')=? ORDER BY rowid DESC LIMIT 1").all(p,b.missionId,b.taskId);
  if(!rows.length)return latestApproval(p,'delegation.reserve',b.targetHash,b.missionId,b.planVersion); // compatibility for pre-binding records
  const a=view(rows[0]),x=a.taskBinding;
  if(!x||x.projectId!==p||x.missionId!==b.missionId||x.taskId!==b.taskId||x.planVersion!==a.planVersion||x.missionId!==a.missionId||taskBinding({projectId:p,kind:'local_user',principalId:'local-user'},x).targetHash!==a.targetHash||x.targetHash!==a.targetHash)fail('INTEGRITY_FAILED','Task approval binding integrity failed',422);
  return a;
 }
 function taskAuthority(ctx,input){
  const b=taskBinding(ctx,input),a=latestTaskGrant(b.projectId,b);
  if(!a)return {mode:'balanced_default',approvalId:null,approvalHash:null,targetHash:b.targetHash,authorized:true};
  const decision=evaluateAuthorization({actor:ctx,operationKind:'delegation.reserve',targetHash:b.targetHash,missionId:b.missionId,planVersion:b.planVersion,approval:a});
  return {mode:'explicit_task_authority',approvalId:a.approvalId,approvalHash:a.approvalHash,targetHash:b.targetHash,authorized:decision.authorized,state:a.targetHash===b.targetHash?a.state:'stale_plan_requires_creator',revision:a.revision};
 }
 function grantTask(ctx,input){
  userOf(ctx);
  const b=taskBinding(ctx,input);
  if(input.expectedCurrentApprovalId!==null&&typeof input.expectedCurrentApprovalId!=='string')fail('INVALID_INPUT','Exact prior approval ID or null required');
  return grant(ctx,{operationKind:'delegation.reserve',targetHash:b.targetHash,missionId:b.missionId,planVersion:b.planVersion,computedRisk:'R2',reason:input.reason,expectedCurrentApprovalId:input.expectedCurrentApprovalId,taskBindingRecord:b});
 }
 function guardTaskAuthority(ctx,input,prior=null){
  const current=taskAuthority(ctx,input);
  if(!current.authorized)fail('POLICY_DENIED','Task authority revoked or stale',403);
  // Legacy leases had no explicit grant. They cannot acquire a new grant by replay.
  if(prior!==null&&(!prior||prior.targetHash!==current.targetHash||prior.approvalId!==current.approvalId||prior.approvalHash!==current.approvalHash))fail('POLICY_DENIED','Task authority changed; release and reserve again',403);
  return current;
 }
 function read(ctx,approvalId){
  return view(db.prepare('SELECT * FROM policy_approvals WHERE project_id=? AND approval_id=?').get(projectOf(ctx),identifier(approvalId)));
 }

 // Production consumers load the live approval by ID, never a client-supplied record.
 function evaluate(ctx,request,{approvalId=null,independentReviewSatisfied=false}={}){
  projectOf(ctx);
  return evaluateAuthorization({...request,actor:ctx,approval:approvalId?read(ctx,approvalId):null,independentReviewSatisfied});
 }
 return {grant,revoke,read,evaluate,taskAuthority,grantTask,guardTaskAuthority};
}
