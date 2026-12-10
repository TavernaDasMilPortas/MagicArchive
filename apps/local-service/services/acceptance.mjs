import {guardianContract} from '../../../packages/project-kit/checkers/expedition-static.mjs';
import {digest} from '../../../packages/domain/commands.mjs';
// Deliberately narrow gate: a Core-owned exact-file comparison can prove
// that exact criterion only. Legacy checker markers, observations, human
// approvals and candidate-controlled tests are not accepted here.
export const gateVersion='file-criterion-v1';
export function evaluateAcceptance({criterion,planHash,planVersion,missionId,taskId,baseline,liveBaseline,receipt,scopeId}){
 const reasons=[];
 const compile=criterion?.check?.kind==='unity_compile',unity=compile||criterion?.check?.kind==='unity_test',guardian=criterion?.check?.kind==='pending_checker'&&guardianContract(criterion.check);
 if(criterion?.type!=='technical'||!['file_sha256','unity_test','unity_compile'].includes(criterion.check?.kind)&&!guardian)reasons.push('CHECKER_NOT_ADMISSIBLE');
 if(baseline?.status!=='observed'||liveBaseline?.status!=='observed'||digest(baseline)!==digest(liveBaseline))reasons.push('STALE_OR_UNKNOWN_BASELINE');
 if(!receipt||receipt.scopeId!==scopeId||receipt.missionId!==missionId||receipt.planVersion!==planVersion||receipt.planHash!==planHash||receipt.taskId!==taskId||receipt.criterionId!==criterion?.id||receipt.criterionHash!==digest(criterion)||receipt.baselineDigest!==digest(baseline))reasons.push('EVIDENCE_BINDING_MISMATCH');
 if(unity){
  const u=receipt?.unity;
  if(receipt?.issuer!==(compile?'core-unity-compile-v1':'core-unity-nunit-v1')||receipt?.trustClass!=='observed_authorized_unity_cli'||receipt?.coverage?.complete!==true||!receipt?.artifact||u?.mode!==(compile?'Compile':criterion.check.mode)||u?.commit!==receipt.artifact.commit||u?.planHash!==planHash||u?.resourceId!==receipt.artifact.resourceId||u?.authority!=='local_user_authorized_cli_observation')reasons.push('INSUFFICIENT_COVERAGE_OR_AUTHORITY');
  if(compile){if(receipt?.status!=='passed'||receipt?.observedSha256!==u?.reportHash||u?.coverage!=='observed_upm_batch_compile_only'||!u?.unityVersion)reasons.push('CHECK_FAILED');}
  else if(receipt?.status!=='passed'||receipt?.observedSha256!==u?.reportHash||!Number.isSafeInteger(u?.summary?.total)||u.summary.total<criterion.check.minimumTests||u.summary.passed!==u.summary.total||u.summary.failed!==0||u.summary.skipped!==0||u.summary.inconclusive!==0||u.summary.verdict!=='Passed')reasons.push('CHECK_FAILED');
 }else if(guardian){
  const g=receipt?.guardian;
  if(receipt?.issuer!=='core-static-guardian-v1'||receipt?.trustClass!=='deterministic_scoped_guardian'||!receipt?.artifact||receipt?.coverage?.complete!==true||!g||g.checkerId!==guardian.checkerId||g.version!==guardian.version||g.suiteHash!==guardian.suiteHash||digest(g.scope??null)!==digest(guardian.scope)||g.coverage?.complete!==true||g.coverage?.kind!==guardian.coverage)reasons.push('INSUFFICIENT_COVERAGE_OR_AUTHORITY');
  if(receipt?.status!=='passed'||!g||g.status!=='passed'||g.totalFindings!==0||receipt.observedSha256!==digest(g))reasons.push('CHECK_FAILED');
 }else{
  if(receipt?.issuer!=='core-file-sha256-v1'||receipt?.trustClass!=='deterministic_exact_file'||receipt?.coverage?.complete!==true||receipt?.coverage?.path!==criterion?.check?.path)reasons.push('INSUFFICIENT_COVERAGE_OR_AUTHORITY');
  if(receipt?.observedSha256!==criterion?.check?.sha256||receipt?.status!=='passed')reasons.push('CHECK_FAILED');
 }
 return {accepted:reasons.length===0,reasonCodes:reasons,gateVersion,evidenceIds:receipt?.evidenceId?[receipt.evidenceId]:[]};
}
