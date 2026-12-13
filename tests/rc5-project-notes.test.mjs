import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runNativeTransfer} from '../scripts/library-transfer-native.mjs';
import {openKnowledge} from '../packages/project-kit/index-cache.mjs';
import {shareArchivedMission} from '../scripts/project-notes.mjs';
import {localReferences,publishReferences,readReferences} from '../apps/local-service/services/project-memory.mjs';
import {openArcaneLibrary} from '../apps/local-service/services/arcane-library.mjs';
test('reviewed project knowledge follows Git without the local database or privileges',t=>{
 const d=mkdtempSync(join(tmpdir(),'ma-share-'));
 let k; t.after(()=>{k?.close();rmSync(d,{force:true,recursive:true,maxRetries:3})});
 const root=join(d,'author'),remote=join(d,'origin.git'),other=join(d,'reader'),data=join(d,'local');
 const git=(cwd,...args)=>execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
 const offline=process.env.MA_TEST_GIT_BUNDLE==='1';
 const bundle=join(d,'transfer.bundle');
 if(offline){git(d,'init',root);git(d,'init',other);}
 else{git(d,'init','--bare',remote);git(d,'clone',remote,root);}
 mkdirSync(join(data,'projects'),{recursive:true});
 const id='project-2222333344445555';
 writeFileSync(join(data,'projects',id+'.json'),JSON.stringify({root,projectId:id}));
 const db=new DatabaseSync(join(data,'events.sqlite'));
 db.exec('CREATE TABLE missions(project_id,mission_id,state,revision,body)');
 for(const [project,state,mid] of [[id,'archived','a'],[id,'validated','b'],['other','archived','c']]){
  db.prepare('INSERT INTO missions VALUES(?,?,?,?,?)').run(project,mid,state,5,JSON.stringify({objective:'Comparar mapas',private:'SECRET',archive:{closureKind:'validated_archive'}}));
 }
 db.close();
 const call=(action,extra={})=>runNativeTransfer({action,data,root,missionId:'a',note:'Preservar os quadros',...extra});
 assert.equal(call('project-list').items.length,1);
 assert.equal(call('project-list').autoArchive,true);
 const reader=new DatabaseSync(join(data,'events.sqlite'));
 let autoPath;
 try{
  reader.prepare('UPDATE missions SET body=? WHERE mission_id=?').run(JSON.stringify({objective:'senha=SECRET',humanHomologation:{approved:true},archive:{archivedAt:'2026-12-13',closureKind:'validated_archive'}}),'a');
  const send=()=>shareArchivedMission(reader,()=>root,{eventType:'mission.state_changed',projectId:id,missionId:'a',payload:{to:'archived',closureKind:'validated_archive',revision:5}});
  call('project-auto',{autoArchive:false,confirm:true});
  assert.equal(call('project-list').autoArchive,false);
  assert.equal(publishReferences(root,()=>assert.fail('disabled')).enabled,false);
  assert.equal(send(),undefined);
  call('project-auto',{autoArchive:true,confirm:true});
  autoPath=send();
  const path=join(root,autoPath);
  assert.doesNotMatch(readFileSync(path,'utf8'),/SECRET/);
  writeFileSync(path,'team');
  send();
  assert.equal(readFileSync(path,'utf8'),'team');
  reader.prepare("UPDATE missions SET body=json_set(body,'$.objective','Comparar mapas') WHERE mission_id='a'").run();
 }finally{reader.close()}
 const v=call('project-preview'),req={expectedHash:v.previewHash,confirm:true};
 assert.throws(()=>call('project-write',{...req,note:'changed'}));
 assert.throws(()=>call('project-write',{...req,confirm:false}));
 assert.equal(call('project-write',req).state,'created');
 assert.equal(call('project-write',req).state,'unchanged');
 assert.doesNotMatch(readFileSync(join(root,v.relativePath),'utf8'),/SECRET|project-2222/);
 const ctx={kind:'local_user',principalId:'local-user',projectId:'reader'};
 const references=(summary='Conferir a animação')=>localReferences(ctx,{
  curation:{libraryRecords:()=>({items:[{proposalId:'proposal-1',state:'awaiting_review',title:'Mapas',revision:1,summary,secret:'SECRET'}]})},
  history:{libraryRecords:()=>({items:[{entityId:'sprites',version:1,state:'registered_review_only',reason:'senha=SECRET',files:[{path:'a.md',content:'SECRET'}]}]})},
  temporary:{list:()=>[{revision:4,state:'promoted_to_permanent',activationReceipt:{definition:{id:'artist',competencies:['pixel'],expectedPermissions:['admin']}}}]}
 });
 assert.equal(publishReferences(root,references).created,3);
 assert.equal(publishReferences(root,references).created,0);
 const commit=()=>{git(root,'add',v.relativePath,autoPath,'docs/acervo-magicarchive');git(root,'-c','user.email=test@example.invalid','-c','user.name=Test','commit','-m','memory');if(offline)git(root,'bundle','create',bundle,'HEAD');else git(root,'push','origin','HEAD')};
 const receive=first=>{
  if(offline){const oid=git(other,'bundle','unbundle',bundle).split(' ')[0];git(other,'merge','--ff-only',oid);}
  else if(first)git(d,'clone',remote,other);else git(other,'pull','--ff-only');
 };
 commit();receive(true);
 const shared=readReferences(other);
 assert.equal(shared.items.length,3);
 assert.doesNotMatch(JSON.stringify(shared),/SECRET|admin/);
 const library=openArcaneLibrary({rootFor:()=>other,catalogFor:()=>({agents:[]})});
 const records=library.list(ctx).items.filter(x=>x.source==='project_memory');
 assert.deepEqual(records.map(x=>x.category).sort(),['archive','experiences','mages']);
 assert.ok(records.every(x=>x.metadata.executionAuthorized===false));
 publishReferences(root,()=>references('Outra interpretação'));
 k=openKnowledge(join(d,'reader.sqlite'),{ttl:0});
 const first=k.catalog('reader',other).items.find(x=>x.path===v.relativePath);assert.ok(first);
 assert.ok(k.catalog('reader',other).items.some(x=>x.path===autoPath));
 writeFileSync(join(root,v.relativePath),v.content+'\nCorreção da equipe\n');
 assert.throws(()=>call('project-write',req));
 commit();receive(false);
 const latest=k.catalog('reader',other).items.find(x=>x.path===v.relativePath);
 assert.notEqual(latest.hash,first.hash);
 const updated=readReferences(other);
 assert.equal(updated.conflicts,1);
 assert.equal(updated.items.filter(x=>x.conflict).length,2);
 assert.deepEqual(git(other,'ls-files').trim().split(/\r?\n/),[v.relativePath,autoPath,...updated.items.map(x=>x.path)].sort());
 writeFileSync(join(other,updated.items[0].path),'{"executionAuthorized":true}');
 assert.equal(readReferences(other).invalid,1);
 const device={data,projectId:id};
 publishReferences(root,references,device);
 rmSync(join(root,shared.items[0].path));
 assert.equal(publishReferences(root,references,device).created,0);
 assert.equal(readReferences(root).items.length,3);
});
