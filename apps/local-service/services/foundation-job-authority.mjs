// Core-only authorization for protected queued Foundation operations.
import {digest,fail} from '../../../packages/domain/commands.mjs';
import {requireCoreAction,corePolicyDigest,corePolicyVersion} from './policy.mjs';
export function foundationJobProtection(input,session,{legacy=false}={}){
 const payload=legacy?input?.revision:input?.payload??{};
 const kind=legacy?'revision':input?.jobKind;
 const dryRun=input?.dryRun===true||payload?.dryRun===true;
 const recovery=kind==='recovery'&&(payload?.allowMaterialized===true||payload?.invalidateApproval===true||Object.hasOwn(payload??{},'historicalProjectIds'));
 const revision=kind==='revision'&&!dryRun&&(Boolean(session?.approval)||session?.stage==='approval');
 return {required:recovery||revision||kind==='materialization',expected:input?.expectedProposalHash??payload?.baseProposalHash??payload?.expectedProposalHash??null,kind,dryRun};
}
function binding(input,options){
 const payload=options.legacy?input.revision:input.payload??{};
 return digest({kind:options.legacy?'revision':input.jobKind,payload,dryRun:input.dryRun===true||payload.dryRun===true,expectedProposalHash:input.expectedProposalHash??payload.baseProposalHash??payload.expectedProposalHash??null,expectedGuidanceHash:input.expectedGuidanceHash??payload.expectedGuidanceHash??payload.guidanceHash??null});
}
export function authorizeFoundationJob(ctx,input,session,options={}){
 const {required,expected,kind}=foundationJobProtection(input,session,options);
 if(!required)return null;
 if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Local creator authority required for protected Foundation job',403);
 if(!session?.proposal?.proposalHash||expected!==session.proposal.proposalHash)fail('REVISION_CONFLICT','Protected Foundation job requires exact current proposal hash',409);
 const policy=requireCoreAction(ctx,{operationKind:kind==='materialization'?'foundation.materialize':'foundation.recover_protected',targetHash:expected});
 const receipt={projectId:ctx.projectId,kind,proposalHash:expected,sessionStateHash:digest(session),inputDigest:binding(input,options),policy};
 return {...receipt,receiptHash:digest(receipt)};
}
export function verifyFoundationJobAuthority(projectId,input,session,receipt,options={}){
 const protection=foundationJobProtection(input,session,options);
 if(!protection.required&&!receipt)return;
 if(!receipt)fail('POLICY_DENIED','Protected Foundation job lacks a persisted Core authorization',403);
 const {receiptHash,...body}=receipt;
 if(digest(body)!==receiptHash||body.projectId!==projectId||body.kind!==protection.kind||body.proposalHash!==protection.expected||body.proposalHash!==session?.proposal?.proposalHash||body.sessionStateHash!==digest(session)||body.inputDigest!==binding(input,options)||body.policy?.policyVersion!==corePolicyVersion||body.policy?.policyDigest!==corePolicyDigest||body.policy?.authority!=='local-user'||body.policy?.targetHash!==body.proposalHash)fail('REVISION_CONFLICT','Foundation job authority or reviewed session changed',409);
}
