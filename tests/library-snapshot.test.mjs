import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {createLibrarySnapshot} from '../scripts/library-snapshot.mjs';
import {acquireServiceLock} from '../scripts/service-lock.mjs';
test('T-F06/F09: capture offline SQLite, staged artifacts, queue, learned files; preserve unknown sources',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ma-library-snapshot-'));try{
  const data=join(dir,'data'),project=join(dir,'project');mkdirSync(join(data,'projects'),{recursive:true});mkdirSync(join(data,'queue'));mkdirSync(join(data,'staging','p'),{recursive:true});mkdirSync(join(project,'.agents','skills','mage'),{recursive:true});
  const pid='project-1234567890abcdef';
  writeFileSync(join(data,'projects',pid+'.json'),JSON.stringify({projectId:pid,root:project,token:'not-exported-token'}));
  writeFileSync(join(data,'token'),'not-exported-token');writeFileSync(join(data,'unknown.txt'),'keep unknown');
  writeFileSync(join(data,'queue','pending.json'),'{"eventId":"pending"}');writeFileSync(join(data,'staging','p','candidate.md'),'candidate');
  const learned=join(project,'.agents','skills','mage','SKILL.md');writeFileSync(learned,'Do not lose prior learning');
  const st=openStore(join(data,'events.sqlite'));st.append({eventType:'run.started',eventId:'e',projectId:pid,source:'agent'});st.db.exec("CREATE TABLE unknown_private(x TEXT); INSERT INTO unknown_private VALUES('keep')");st.close();
  const target=join(dir,'snapshot');const lock=acquireServiceLock(data,{port:1234});
  assert.throws(()=>createLibrarySnapshot({dataDir:data,targetDir:target}),/service is running/);lock.release();
  const snap=createLibrarySnapshot({dataDir:data,targetDir:target});
  assert.equal(snap.manifest.complete,false);assert.equal(snap.manifest.databases[0].cursor,1);
  assert(snap.manifest.databases[0].tables.some(t=>t.name==='unknown_private'&&t.classification==='preserve'));
  assert.equal(readFileSync(join(target,'local','queue','pending.json'),'utf8'),'{"eventId":"pending"}');
  assert.equal(readFileSync(join(target,'projects',pid,'.agents','skills','mage','SKILL.md'),'utf8'),'Do not lose prior learning');
  assert.equal(existsSync(join(target,'token')),false);
  assert(!JSON.stringify(snap.manifest).includes('not-exported-token'));
  assert(snap.manifest.excluded.some(e=>e.path==='unknown.txt'));assert.equal(readFileSync(join(data,'unknown.txt'),'utf8'),'keep unknown');
  assert.throws(()=>createLibrarySnapshot({dataDir:data,targetDir:join(dir,'unstable'),_beforeVerify:()=>writeFileSync(learned,'human edit')}),/changed/);
  assert.equal(existsSync(join(dir,'unstable')),false);assert.equal(readFileSync(learned,'utf8'),'human edit');
  assert(!readdirSync(dir).some(n=>n.startsWith('unstable.partial')));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
