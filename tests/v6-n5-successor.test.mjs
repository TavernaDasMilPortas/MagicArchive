import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openEntityHistory} from '../apps/local-service/services/entity-history.mjs';
import {openLearningCuration} from '../apps/local-service/services/learning-curation.mjs';
import {openAcademySuccessors} from '../apps/local-service/services/academy-successors.mjs';
import {workspaceInspection} from '../apps/local-service/services/workspace-inspection.mjs';
import {getCandidateDiff} from '../packages/project-kit/academy/staging.mjs';
const creator={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...creator,kind:'project_agent',principalId:'agent:p'};
test('N5.4: exact reviewed successor, retry, genealogy, no workspace write',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-n5-successor-')),root=join(dir,'project'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const st=openStore(join(data,'db')),rootFor=()=>root,inspection=workspaceInspection(rootFor);
 try{
  const history=openEntityHistory(st.db,data,{rootFor,inspection}),curation=openLearningCuration(st.db,{history}),svc=openAcademySuccessors({data,history,curation,rootFor,inspection,catalogFor:()=>[]});
  for(const [kind,entityId,path,targetKind] of [['skill','mage','.agents/skills/mage/SKILL.md','skill'],['dossier','dossier-combat','docs/magicarchive/dossiers/combat.md','dossier']]){
   mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),'Baseline content');
   const req={entityId,kind,role:'builder'},pre=history.baselinePreview(creator,req);
   const baseline=history.captureBaseline(creator,{...req,expectedPreviewHash:pre.previewHash,reason:'Existing baseline',confirm:true});
   const captured=curation.capture(agent,{targetKind,epistemicStatus:'hypothesis',title:'Review '+entityId,summary:'Candidate improvement',entityIds:[entityId],evidenceRefs:[]});
   const reviewed=curation.review(creator,{proposalId:captured.proposalId,expectedRevision:captured.revision,expectedRecordHash:captured.recordHash,decision:'accept_for_staging',reason:'Prepare candidate'});
   const input={proposalId:reviewed.proposalId,expectedRevision:reviewed.revision,expectedRecordHash:reviewed.recordHash,parent:{entityId,version:baseline.version,snapshotHash:baseline.snapshotHash},reason:'Change procedure',impact:'Candidate documentation',risks:'Needs evaluation',files:[{relativePath:path,content:'Improved content'}]};
   assert.throws(()=>svc.preview(agent,input),{code:'POLICY_DENIED'});
   const preview=svc.preview(creator,input);
   assert.throws(()=>svc.prepare(creator,{...input,expectedPreviewHash:'0'.repeat(64)}),{code:'REVISION_CONFLICT'});
   writeFileSync(join(root,path),'External edit');assert.throws(()=>svc.prepare(creator,{...input,expectedPreviewHash:preview.previewHash}),{code:'REVISION_CONFLICT'});writeFileSync(join(root,path),'Baseline content');
   const prepared=svc.prepare(creator,{...input,expectedPreviewHash:preview.previewHash});
   assert.equal(prepared.archive.version,2);assert.equal(prepared.archive.parents[0].snapshotHash,baseline.snapshotHash);assert.equal(prepared.curation.state,'candidate_linked');assert.equal(prepared.activationAuthorized,false);
   assert.equal(readFileSync(join(root,path),'utf8'),'Baseline content');
   assert.equal(getCandidateDiff(data,'p',root,entityId,2).computedHash,preview.packageHash);
   assert.equal(svc.prepare(creator,{...input,expectedPreviewHash:preview.previewHash}).archive.snapshotHash,prepared.archive.snapshotHash);
  }
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});
