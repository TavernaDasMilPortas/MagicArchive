import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {openAcademyActivation} from '../apps/local-service/services/academy-activation.mjs';
import {hash} from '../packages/domain/index.mjs';
import {installCandidate} from '../packages/project-kit/academy/staging.mjs';
import {workspaceInspection} from '../apps/local-service/services/workspace-inspection.mjs';
test('N7.A.06: Academy activation refuses incomplete, duplicate or missing byte observations',()=>{
 const tmp=mkdtempSync(join(tmpdir(),'ma-activation-')),data=join(tmp,'data'),root=join(tmp,'root'),p='p',candidateId='mage',relativePath='.agents/skills/mage/SKILL.md',content='candidate',sha256=hash(content),priorHash=hash('prior'),snapshotHash='b'.repeat(64),version=2,role='specialist',targetKind='skill';
 try{
  mkdirSync(dirname(join(root,relativePath)),{recursive:true});writeFileSync(join(root,relativePath),'prior');
  const d=join(data,'staging',p,candidateId,'v2'),baseHashes={[relativePath]:priorHash},files=[{relativePath,sha256}];
  mkdirSync(dirname(join(d,'files',relativePath)),{recursive:true});writeFileSync(join(d,'files',relativePath),content);
  const packageHash=hash(JSON.stringify({candidateId,version,role,targetKind,baseHashes:[[relativePath,priorHash]],files}));
  writeFileSync(join(d,'manifest.json'),JSON.stringify({projectId:p,candidateId,version,role,targetKind,baseHashes,files,packageHash}));
  installCandidate(data,p,root,candidateId,{version,expectedHash:packageHash,promotionGate:{snapshotHash,gateHash:'a'.repeat(64),version,packageHash}});
  const ctx={projectId:p,kind:'local_user',principalId:'local-user'},history={read:()=>({snapshotHash,packageHash,files:[{path:relativePath,sha256}]})},real=workspaceInspection(()=>root);
  let mode='complete';const inspection={...real,run:(input,c)=>{const r=real.run(input,c);if(mode==='empty')return {...r,files:[]};if(mode==='duplicate')return {...r,files:[...r.files,...r.files]};if(mode==='partial')return {...r,complete:false};return r}};
  const svc=openAcademyActivation({data,rootFor:()=>root,history,inspection,candidatesFor:()=>[]});
  assert.equal(svc.read(ctx,candidateId).installationVerified,true);
  for(const bad of ['empty','duplicate','partial']){mode=bad;assert.equal(svc.read(ctx,candidateId).installationVerified,false);assert.throws(()=>svc.requireInstalled(ctx,{candidateId,version,packageHash}),{code:'REVISION_CONFLICT'});}
  mode='complete';writeFileSync(join(root,relativePath),'manual edit');assert.equal(svc.read(ctx,candidateId).installationVerified,false);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
