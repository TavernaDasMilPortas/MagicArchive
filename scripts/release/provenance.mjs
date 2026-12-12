import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {LATEST_SCHEMA_VERSION} from '../../apps/local-service/migrations.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
export function readPackageVersion(root,relative){
 try{
  const pkg=JSON.parse(readFileSync(join(root,relative),'utf8'));
  return typeof pkg.version==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.test(pkg.version)?pkg.version:null;
 }catch{return null}
}
export function releaseProvenance(root,{dryRun=false,runner=spawnSync}={}){
 const version=readPackageVersion(root,'package.json');if(!version)throw Error('Invalid Core package version');
 const commit=runner('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8',timeout:3000,windowsHide:true,shell:false});
 const raw=commit?.status===0?String(commit.stdout).trim():null;
 const sourceCommit=raw&&/^[0-9a-f]{40}$/.test(raw)?raw:null;
 const status=sourceCommit?runner('git',['-C',root,'status','--porcelain','--untracked-files=no'],{encoding:'utf8',timeout:3000,windowsHide:true,shell:false}):null;
 const trackedClean=status?.status===0?String(status.stdout).trim()==='':null;
 const companion=readPackageVersion(root,'plugins/antigravity/plugin.json');
 const upm=readPackageVersion(root,'integrations/unity/com.taverna.magicarchive.editor/package.json');
 // This development milestone is not a release authorization. Actual publication
 // requires the final local/independent gates, a separate explicit user decision
 // and a reviewed release workflow. Do not treat a build/test result as consent.
 return {
  schemaVersion:1,version,postPilotRelease:'V6',candidateTrack:'V6-RC2',sourceCommit,trackedClean,createdAt:new Date().toISOString(),
  versions:{core:version,companion,upm,storage:LATEST_SCHEMA_VERSION},
  compatibility:{node:'>=22.13',http:[1],eventRead:[1,2],legacyEventIngress:[1],maintenanceProtocol:1,hostDiscovery:'not_tested',upmEditor:'not_tested'},
  buildMode:dryRun?'dry_run':'candidate',
  channel:version.includes('-')?'experimental':'candidate',
  publication:{state:'blocked',authorization:null,reasonCodes:['CONSAGRACAO_NOT_VERIFIED','HOST_PROOF_PENDING','HUMAN_SECURITY_REVIEW_PENDING','EXPLICIT_PUBLICATION_AUTHORIZATION_PENDING']},
  limitations:['Source commit is Git-observed when available; tracked cleanliness is not an untracked-file check; verified CI candidates use the Git inventory and fresh generated dashboard output.','Integrity manifest is not a cryptographic author signature.']
 };
}
export function assertPublishable(manifest,{tag,commit}={}){
 if(!manifest||manifest.schemaVersion!==1||typeof manifest.version!=='string'||tag!=='v'+manifest.version||manifest.sourceCommit!==commit||manifest.trackedClean!==true)throw Error('Release provenance/tag mismatch');
 if(manifest.buildMode!=='release'||manifest.publication?.state!=='authorized')throw Error('Publication blocked: verified Consagracao and explicit authorization required');
 // Intentionally fail closed until reviewed release gate implements final proof
 // and human authorization verification. A JSON field alone cannot grant it.
 throw Error('Final publication gate not implemented; candidate only');
}
