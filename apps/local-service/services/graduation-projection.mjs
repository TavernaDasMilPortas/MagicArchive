import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {assertShape,fail} from '../../../packages/domain/commands.mjs';

// The promotion gate is the single source of review authority. A graduation
// projection is not an installation receipt or a claim about a real host.
export function openGraduationProjection({history,promotionGate}){
 function read(ctx,input){
  if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Local creator review required',403);
  assertShape(input,['gateId','expectedGateHash']);
  const gate=promotionGate.read(ctx,identifier(input.gateId));
  if(gate.gateHash!==hashValue(input.expectedGateHash))fail('REVISION_CONFLICT','Graduation gate changed',409);
  const candidate=history.read(ctx,gate.spec.candidate.entityId,gate.spec.candidate.version),baseline=history.read(ctx,gate.spec.baseline.entityId,gate.spec.baseline.version);
  if(candidate.snapshotHash!==gate.spec.candidate.snapshotHash||baseline.snapshotHash!==gate.spec.baseline.snapshotHash)fail('INTEGRITY_FAILED','Graduation archive mismatch',422);
  let eligible=false,blocker=null;
  if(gate.state==='behavior_reviewed_human_attested'){
   try{promotionGate.requireInstall(ctx,{candidateId:candidate.entityId,packageHash:candidate.packageHash,gateId:gate.gateId,gateHash:gate.gateHash,replacesExisting:true});eligible=true;}
   catch(e){blocker=e.code??'GATE_REVALIDATION_FAILED';}
  }
  return {gateId:gate.gateId,gateHash:gate.gateHash,revision:gate.revision,entityId:candidate.entityId,baseline:{version:baseline.version,snapshotHash:baseline.snapshotHash,packageHash:baseline.packageHash},candidate:{version:candidate.version,snapshotHash:candidate.snapshotHash,packageHash:candidate.packageHash,kind:candidate.kind},state:eligible?'eligible_for_explicit_install':gate.state,eligibleForLocalInstall:eligible,blockers:[...gate.remainingBlockers,...(blocker?[blocker]:[])],staticEvidence:gate.evidence.comparison,behaviorReceiptHash:gate.behavior?.receiptHash??null,reviewAuthority:gate.behavior?.record?.authority??null,independenceVerified:false,hostInvocationVerified:false,graduated:false,activationAuthorized:false,activeVersion:null};
 }
 return {read};
}
