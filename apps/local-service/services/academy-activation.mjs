import {digest,fail} from '../../../packages/domain/commands.mjs';
import {identifier,hashValue} from '../../../packages/domain/missions.mjs';
import {listAcademyJournal} from '../../../packages/project-kit/academy/staging.mjs';

// Current byte observation, separate from a human discovery report or native
// execution. Never upgrades a legacy report to authenticated host discovery.
export function openAcademyActivation({data,rootFor,history,inspection,candidatesFor}){
 function read(ctx,entityId){
  if(ctx?.kind!=='local_user'||ctx.principalId!=='local-user')fail('POLICY_DENIED','Creator authority required',403);
  const p=identifier(ctx.projectId),id=identifier(entityId);
  const candidate=candidatesFor(p).find(x=>x.candidateId===id);
  const journal=listAcademyJournal(data,p),installs=journal.filter(x=>x.type==='install'&&x.candidateId===id&&!journal.some(y=>y.type==='rollback'&&y.targetOperationId===x.operationId));
  const install=installs.at(-1),rollback=journal.filter(x=>x.type==='rollback'&&x.candidateId===id).at(-1);
  const check=(files,expectedRoot=null)=>{try{
   if(!Array.isArray(files)||!files.length||new Set(files.map(f=>f.relativePath)).size!==files.length)return false;
   const binding=inspection.bind(ctx);
   if(expectedRoot&&binding.rootFingerprint!==expectedRoot)return false;
   for(let i=0;i<files.length;i+=16){
    const batch=files.slice(i,i+16),observed=inspection.run(inspection.validate({paths:batch.map(f=>f.relativePath)}),{...ctx,binding});
    if(observed.complete!==true||observed.files.length!==batch.length||new Set(observed.files.map(f=>f.path)).size!==batch.length||!observed.files.every(f=>batch.find(x=>x.relativePath===f.path)?.sha256===f.sha256))return false;
   }
   return true;
  }catch{return false}};
  let diskVersion=null,diskVerified=false,record=null,restored=null;
  if(install&&install.promotionGate?.snapshotHash){
   const a=history.read(ctx,id,install.version);
   if(a.snapshotHash===install.promotionGate.snapshotHash&&a.packageHash===install.packageHash&&digest(a.files.map(f=>({relativePath:f.path,sha256:f.sha256})).sort((a,b)=>a.relativePath.localeCompare(b.relativePath)))===digest([...install.files].sort((a,b)=>a.relativePath.localeCompare(b.relativePath)))&&check(install.files,install.promotionGate.rootFingerprint)){
    diskVerified=true;diskVersion=install.version;record={operationId:install.operationId,packageHash:install.packageHash,snapshotHash:a.snapshotHash,gateHash:install.promotionGate.gateHash};
   }
  }
  if(rollback?.restoredFiles&&rollback.promotionGate?.baseline){
   const b=rollback.promotionGate.baseline,a=history.read(ctx,id,b.version);
   if(a.snapshotHash===b.snapshotHash&&check(a.files.map(f=>({relativePath:f.path,sha256:f.sha256})),rollback.promotionGate.rootFingerprint))restored={version:a.version,snapshotHash:a.snapshotHash,packageHash:a.packageHash,operationId:rollback.operationId};
  }
  const report=diskVerified&&candidate?.lastActivation?.version===diskVersion&&candidate.lastActivation.packageHash===record.packageHash?candidate.lastActivation:null;
  return {entityId:id,candidateVersion:candidate?.version??null,installedVersion:diskVersion,installationVerified:diskVerified,installation:record,restored,hostReport:report,hostDiscoveryVerified:false,activationVerified:false,activeVersion:null,state:diskVerified?(report?'installed_host_report_unverified':'installed_pending_host_discovery'):restored?'predecessor_bytes_restored':install?'installation_unverified':'not_installed',activationAuthorized:false};
 }
 function requireInstalled(ctx,input){
  const status=read(ctx,input.candidateId);
  if(!status.installationVerified||status.installedVersion!==input.version||status.installation.packageHash!==hashValue(input.packageHash))fail('REVISION_CONFLICT','Current exact installation must be verified before host discovery report',409);
  return status;
 }
 return {read,requireInstalled};
}
