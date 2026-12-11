import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {openEntityHistory} from '../apps/local-service/services/entity-history.mjs';
import {openEntityEvolution} from '../apps/local-service/services/entity-evolution.mjs';
import {openEvaluations} from '../apps/local-service/services/evaluations.mjs';
import {workspaceInspection} from '../apps/local-service/services/workspace-inspection.mjs';
import {prepareCandidate} from '../packages/project-kit/academy/staging.mjs';
test('B05/B07/B09: immutable archived versions, project-local ancestry and hash-bound restore preview',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-entity-history-')),root=join(dir,'project'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 let store=openStore(join(data,'db'));
 const agent={projectId:'p',kind:'project_agent',principalId:'agent:p'},user={projectId:'p',kind:'local_user',principalId:'local-user'};
 const rootFor=()=>root,inspection=workspaceInspection(rootFor,{protectedRoots:[data]});
 const service=()=>openEntityHistory(store.db,data,{rootFor,inspection});
 try{
  let history=service();
  const stage=(id,version,title)=>prepareCandidate(data,'p',root,{candidateId:id,version,title,role:'builder',targetKind:'skill'}).manifest;
  const a=stage('mage',1,'Original'),b=stage('mage',2,'Improved'),other=stage('child',1,'Child');
  const input={entityId:'mage',version:1,expectedLatestVersion:0,expectedHash:a.packageHash,parents:[],reason:'Initial archive'};
  assert.throws(()=>history.register(agent,input),{code:'POLICY_DENIED'});
  const first=history.register(user,input);assert.equal(first.executionAuthorized,false);
  assert.equal(history.register(user,input).snapshotHash,first.snapshotHash);
  const parent={entityId:'mage',version:1,snapshotHash:first.snapshotHash};
  const second={...input,version:2,expectedLatestVersion:1,expectedHash:b.packageHash,parents:[parent],reason:'Revision'};
  assert.throws(()=>history.register(user,{...second,parents:[]}),{code:'INVALID_INPUT'});
  assert.throws(()=>history.register(user,{...second,parents:[{...parent,version:2}]}),{code:'INVALID_INPUT'});
  assert.throws(()=>history.register(user,{...second,parents:[{...parent,snapshotHash:'0'.repeat(64)}]}),{code:'REVISION_CONFLICT'});
  const two=history.register(user,second);assert.equal(two.competenceInherited,false);assert.deepEqual(two.parents,[parent]);
  const child={entityId:'child',version:1,expectedLatestVersion:0,expectedHash:other.packageHash,parents:[parent],reason:'Declared derivation'};
  assert.equal(history.register(user,child).parents[0].entityId,'mage');
  assert.throws(()=>history.register({...user,projectId:'q'},child),{code:'NOT_FOUND'});
  assert.throws(()=>history.list({...agent,projectId:'q'}),{code:'POLICY_DENIED'});
  assert.equal(history.list({...agent,projectId:'q',principalId:'agent:q'}).items.length,0);
  assert.throws(()=>history.read({...agent,principalId:'agent:q'},'mage',1),{code:'POLICY_DENIED'});
  assert.throws(()=>history.source(agent,'mage',1,'.agents/skills/mage/SKILL.md'),{code:'POLICY_DENIED'});
  const path='.agents/skills/mage/SKILL.md';mkdirSync(join(root,'.agents/skills/mage'),{recursive:true});writeFileSync(join(root,path),'Human edited');
  const req={entityId:'mage',version:1,expectedSnapshotHash:first.snapshotHash};
  const preview=history.restorePreview(user,req);assert.equal(preview.changes[0].action,'replace_requires_review');assert.equal(readFileSync(join(root,path),'utf8'),'Human edited');
  writeFileSync(join(root,path),'Another edit');assert.notEqual(history.restorePreview(user,req).previewHash,preview.previewHash);
  writeFileSync(join(data,'staging/p/mage/v1/files',path),'tampered staging');
  store.close();store=openStore(join(data,'db'));history=service();
  assert.equal(history.read(agent,'mage',1).snapshotHash,first.snapshotHash);
  assert.match(history.source(user,'mage',1,path).content,/Original/);
  assert.equal(history.list(agent).items.length,3);
  assert.equal(store.db.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});

test('B06: structural proposals bind exact ancestry, preserve archive and never activate successors',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-evolution-')),root=join(dir,'repo'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 let st=openStore(join(data,'db'));
 const user={kind:'local_user',principalId:'local-user',projectId:'p'},agent={...user,kind:'project_agent',principalId:'agent:p'};
 const open=()=>{const history=openEntityHistory(st.db,data);return {history,evo:openEntityEvolution(st.db,{history,evaluations:openEvaluations(st.db,data)})}};
 try{
  let {history,evo}=open();
  function archive(id,parents=[]){const {manifest}=prepareCandidate(data,'p',root,{candidateId:id,title:id,role:'builder',targetKind:'skill'});return history.register(user,{entityId:id,version:manifest.version,expectedLatestVersion:0,expectedHash:manifest.packageHash,parents,reason:'Archive'})}
  const ref=a=>({entityId:a.entityId,version:a.version,snapshotHash:a.snapshotHash});
  const a=archive('first'),b=archive('second'),c=archive('merged',[ref(a),ref(b)]),wrong=archive('unrelated');
  const req={proposalId:'merge',operation:'merge',predecessors:[ref(a),ref(b)],successors:[ref(c)],necessity:'Overlapping ownership requires review',reuseConsidered:'Compare one specialist versus two'};
  assert.throws(()=>evo.propose(agent,req),{code:'POLICY_DENIED'});
  assert.throws(()=>evo.propose(user,{...req,successors:[ref(wrong)]}),{code:'INVALID_INPUT'});
  const proposed=evo.propose(user,req);assert.equal(proposed.evidence[0].staticTrialCount,0);assert.equal(proposed.activationAuthorized,false);assert.equal(evo.propose(user,req).proposalHash,proposed.proposalHash);
  const reviewed=evo.review(user,{proposalId:'merge',expectedRevision:1,expectedHash:proposed.proposalHash,decision:'recommend',reason:'Review, not activation'});assert.equal(reviewed.state,'reviewed_blocked_pending_gate');assert.equal(reviewed.redirects[0].state,'proposed_not_applied');assert.equal(history.read(user,'first',1).state,'registered_review_only');
  const x=archive('split-one',[ref(c)]),y=archive('split-two',[ref(c)]);
  const split=evo.propose(user,{...req,proposalId:'split',operation:'split',predecessors:[ref(c)],successors:[ref(x),ref(y)]});assert.equal(split.redirects[0].successorCandidates.length,2);
  const retire=evo.propose(user,{...req,proposalId:'retire',operation:'retire',predecessors:[ref(a)],successors:[]});
  const review={proposalId:'retire',expectedRevision:1,expectedHash:retire.proposalHash,decision:'retire_archive',reason:'Archive no longer candidate'};
  const retired=evo.review(user,review);assert.equal(retired.state,'archive_retired');assert.deepEqual(evo.review(user,review),retired);assert.equal(history.read(user,'first',1).state,'retired_review_only');
  assert.match(history.source(user,'first',1,'.agents/skills/first/SKILL.md').content,/first/);
  assert.throws(()=>evo.propose(user,{...req,proposalId:'second-merge'}),{code:'INVALID_TRANSITION'});
  st.close();st=openStore(join(data,'db'));({history,evo}=open());assert.equal(history.read(user,'first',1).state,'retired_review_only');assert.equal(evo.read(user,'retire').proposalHash,retired.proposalHash);assert.throws(()=>evo.read({...user,projectId:'q'},'retire'),{code:'NOT_FOUND'});
 }finally{st.close();rmSync(dir,{recursive:true,force:true})}
});

test('V5 capture exact existing baseline without editing workspace or trusting stale preview',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-existing-base-')),root=join(dir,'project'),data=join(dir,'data');mkdirSync(root);mkdirSync(data);
 const store=openStore(join(data,'db')),user={projectId:'p',kind:'local_user',principalId:'local-user'},agent={...user,kind:'project_agent',principalId:'agent:p'};
 try{
  const history=openEntityHistory(store.db,data,{rootFor:()=>root,inspection:workspaceInspection(()=>root)}),path='.agents/skills/mage/SKILL.md';
  mkdirSync(join(root,'.agents/skills/mage'),{recursive:true});writeFileSync(join(root,path),'original exact bytes');
  const req={entityId:'mage',kind:'skill',role:'builder'};
  assert.throws(()=>history.baselinePreview(agent,req),{code:'POLICY_DENIED'});
  const a=history.baselinePreview(user,req);
  writeFileSync(join(root,path),'new bytes');
  assert.throws(()=>history.captureBaseline(user,{...req,expectedPreviewHash:a.previewHash,reason:'Old preview',confirm:true}),{code:'REVISION_CONFLICT'});
  const b=history.baselinePreview(user,req),archive=history.captureBaseline(user,{...req,expectedPreviewHash:b.previewHash,reason:'Actual observed baseline',confirm:true});
  assert.equal(archive.version,1);assert.equal(history.source(user,'mage',1,path).content,'new bytes');assert.equal(readFileSync(join(root,path),'utf8'),'new bytes');assert.equal(archive.executionAuthorized,false);
  assert.throws(()=>history.baselinePreview(user,req),{code:'REVISION_CONFLICT'});
  assert.throws(()=>history.baselinePreview(user,{...req,entityId:'risk',kind:'decree'}),{code:'POLICY_DENIED'});
 }finally{store.close();rmSync(dir,{recursive:true,force:true})}
});
