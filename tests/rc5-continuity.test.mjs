import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {verifyArchiveIntegrity} from '../packages/project-kit/portability/archive-integrity.mjs';
import {inspectIdentities} from '../scripts/project-identity.mjs';
import {mkdtempSync,realpathSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
test('archived journal conflicts with a regressed projection',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE missions(project_id,mission_id,state,body,revision); CREATE TABLE events(project,body); INSERT INTO missions VALUES('a','b','validated','{}',2)");
 db.prepare("INSERT INTO events VALUES('a',?)").run(JSON.stringify({eventType:'mission.state_changed',missionId:'b',provenance:'core_mission_journal',payload:{to:'archived',revision:3}}));
 assert.throws(()=>verifyArchiveIntegrity(db),/ARCHIVE_HISTORY_MISMATCH/);
 db.exec("UPDATE missions SET state='archived',revision=3");verifyArchiveIntegrity(db);
 }finally{db.close()}
});
test('identity selection blocks an alias with its own history',t=>{
 const db=new DatabaseSync(':memory:'),root=realpathSync.native(mkdtempSync(join(tmpdir(),'identity-')));
 t.after(()=>{db.close();rmSync(root,{recursive:true,force:true})});
 const a='project-1111111111111111',b='project-2222222222222222';
 mkdirSync(join(root,'projects'));writeFileSync(join(root,'projects',a+'.json'),JSON.stringify({projectId:a,root}));
 db.exec('CREATE TABLE project_activations(project_id,root_path);CREATE TABLE events(project)');
 for(const id of [a,b])db.prepare('INSERT INTO project_activations VALUES(?,?)').run(id,root);
 assert.equal(inspectIdentities(db,root,root).canonical,a);
 db.prepare('INSERT INTO events VALUES(?)').run(b);
 assert.equal(inspectIdentities(db,root,root).canonical,null);
});
