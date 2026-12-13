// Administrative closure only. The human approval and its evidence stay immutable.
export function archivePermission(ctx,record,mission,now=Date.now()){
 const approval=mission?.humanHomologation;
 if(approval?.approved!==true||approval.actor!=='local-user'||approval.planVersion!==mission.planVersion||
    !mission.plan?.hash||approval.planHash!==mission.plan.hash||approval.missionRevision!==mission.revision)return null;
 if(ctx?.kind!=='project_agent'||ctx.principalId!=='agent:'+ctx.projectId||record?.projectId!==ctx.projectId||
    record?.actor!=='local-user'||record.origin!=='local_user_revision'||!record.recordHash||
    mission.state!=='validated'||!mission.humanHomologation||!['autonomous','custom'].includes(record.settings.autonomy))return null;
 const {archiveUntil}=record.settings;
 if(!Number.isSafeInteger(archiveUntil)||archiveUntil<=now||!(archiveUntil<=Date.parse(record.at)+7*86400000))return null;
 return {operation:'archive_validated',projectId:ctx.projectId,issuedBy:record.actor,revision:record.revision,recordHash:record.recordHash,expiresAt:archiveUntil};
}
