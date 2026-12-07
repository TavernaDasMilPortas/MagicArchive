import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,cpSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {prepareCandidate,installCandidate,rollbackCandidate} from '../packages/project-kit/academy/staging.mjs';
test('V5 migrated Academy snapshot is portable and corrupt backups cannot restore',()=>{
 const d=mkdtempSync(join(tmpdir(),'ma-portable-snapshot-'));
 try{
  const old=join(d,'old'),next=join(d,'next'),root=join(d,'workspace'),project='project-0123456789abcdef';
  mkdirSync(old);mkdirSync(root);
  const spec={candidateId:'guardiao-test',role:'checker',targetKind:'skill',title:'Test',description:'Fixture',paths:['Assets']};
  const rel='.agents/skills/guardiao-test/SKILL.md',target=join(root,rel);
  mkdirSync(dirname(target),{recursive:true});writeFileSync(target,'previous skill');
  const {manifest}=prepareCandidate(old,project,root,spec);
  const op=installCandidate(old,project,root,spec.candidateId,{version:1,expectedHash:manifest.packageHash});
  const installed=readFileSync(target,'utf8');
  cpSync(old,next,{recursive:true});rmSync(old,{recursive:true});
  const backup=join(next,'academy-journal',project,'snapshots',op.operationId,rel);
  writeFileSync(backup,'tampered');
  assert.throws(()=>rollbackCandidate(next,project,root,op.operationId),/hash mismatch/);
  assert.equal(readFileSync(target,'utf8'),installed);
  writeFileSync(backup,'previous skill');
  assert.equal(rollbackCandidate(next,project,root,op.operationId).type,'rollback');
  assert.equal(readFileSync(target,'utf8'),'previous skill');
 }finally{rmSync(d,{recursive:true,force:true})}
});
