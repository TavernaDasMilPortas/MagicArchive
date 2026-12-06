import {digest} from '../../../packages/domain/commands.mjs';
// Deliberately narrow gate: a Core-owned exact-file comparison can prove
// that exact criterion only. Legacy checker markers, observations, human
// approvals and candidate-controlled tests are not accepted here.
export const gateVersion='file-criterion-v1';
export function evaluateAcceptance({criterion,planHash,planVersion,missionId,taskId,baseline,liveBaseline,receipt,scopeId}){
 const reasons=[];
 if(criterion?.type!=='technical'||criterion.check?.kind!=='file_sha256')reasons.push('CHECKER_NOT_ADMISSIBLE');
 if(baseline?.status!=='observed'||liveBaseline?.status!=='observed'||digest(baseline)!==digest(liveBaseline))reasons.push('STALE_OR_UNKNOWN_BASELINE');
 if(!receipt||receipt.scopeId!==scopeId||receipt.missionId!==missionId||receipt.planVersion!==planVersion||receipt.planHash!==planHash||receipt.taskId!==taskId||receipt.criterionId!==criterion?.id||receipt.criterionHash!==digest(criterion)||receipt.baselineDigest!==digest(baseline))reasons.push('EVIDENCE_BINDING_MISMATCH');
 if(receipt?.issuer!=='core-file-sha256-v1'||receipt?.trustClass!=='deterministic_exact_file'||receipt?.coverage?.complete!==true||receipt?.coverage?.path!==criterion?.check?.path)reasons.push('INSUFFICIENT_COVERAGE_OR_AUTHORITY');
 if(receipt?.observedSha256!==criterion?.check?.sha256||receipt?.status!=='passed')reasons.push('CHECK_FAILED');
 return {accepted:reasons.length===0,reasonCodes:reasons,gateVersion,evidenceIds:receipt?.evidenceId?[receipt.evidenceId]:[]};
}
