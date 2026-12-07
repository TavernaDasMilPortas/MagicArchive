import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openStore} from '../apps/local-service/store.mjs';
import {withPilotContinuity} from '../scripts/pilot-continuity.mjs';
test('offline pilot transfer copies curated rows and artifacts; credentials stay behind',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-continuity-')),data=join(base,'old'),dest=join(base,'new');
 mkdirSync(data);mkdirSync(dest);
 const p='project-test',previous={data,projectId:p,package:{sourceCommit:'a'.repeat(40)}};
 try{
  const st=openStore(join(data,'events.sqlite'));st.db.prepare('INSERT INTO learning_curation_revisions VALUES(?,?,?,?,?)').run(p,'proposal',1,'hash','historic');st.close();
  mkdirSync(join(data,'artifacts'));writeFileSync(join(data,'artifacts','receipt.txt'),'proof');
  writeFileSync(join(data,'token'),'never copy');writeFileSync(join(data,'unknown.txt'),'retain');
  const report=withPilotContinuity(previous,dest,p,r=>r);
  assert.equal(report.complete,false);assert(report.excluded.includes('unknown.txt'));
  assert.equal(readFileSync(join(dest,'artifacts','receipt.txt'),'utf8'),'proof');
  assert(!existsSync(join(dest,'token')));assert(!existsSync(join(data,'service.lock')));
  assert.equal(readFileSync(join(data,'unknown.txt'),'utf8'),'retain');
  const next=openStore(join(dest,'events.sqlite'));try{assert.equal(next.db.prepare('SELECT body FROM learning_curation_revisions').get().body,'historic');}finally{next.close();}
  assert.throws(()=>withPilotContinuity(previous,dest,'other',()=>assert.fail()),/PROJECT_MISMATCH/);
 }finally{rmSync(base,{recursive:true,force:true});}
});
test('unsettled Foundation approval prevents transfer and never invokes activation',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-continuity-block-')),data=join(base,'old'),dest=join(base,'new');mkdirSync(data);mkdirSync(dest);
 try{const st=openStore(join(data,'events.sqlite'));st.db.prepare('INSERT INTO foundation_sessions VALUES(?,?,?,?)').run('p','approval','{}','now');st.close();
 assert.throws(()=>withPilotContinuity({data,projectId:'p',package:{sourceCommit:'a'.repeat(40)}},dest,'p',()=>assert.fail()),/UNSETTLED_APPROVAL/);
 assert(!existsSync(join(dest,'events.sqlite')));assert(!existsSync(join(data,'service.lock')));
 }finally{rmSync(base,{recursive:true,force:true});}
});

test('legacy Foundation is retained but cannot inherit approval eligibility',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-continuity-legacy-')),data=join(base,'old'),dest=join(base,'new');mkdirSync(data);mkdirSync(dest);
 try{const st=openStore(join(data,'events.sqlite'));const body={stage:'composition',proposal:{proposalHash:'old'},qualityReport:{foundationSummary:{eligibleForApproval:true}}};st.db.prepare('INSERT INTO foundation_sessions VALUES(?,?,?,?)').run('p','composition',JSON.stringify(body),'now');st.close();
 const report=withPilotContinuity({data,projectId:'p',package:{sourceCommit:'a'.repeat(40)}},dest,'p',r=>r);assert(report.requiresV5Recomposition);
 const next=openStore(join(dest,'events.sqlite'));try{const n=JSON.parse(next.db.prepare('SELECT body FROM foundation_sessions').get().body);assert(n.requiresV5Recomposition);assert.equal(n.proposal.proposalHash,'old');assert.equal(n.qualityReport.foundationSummary.eligibleForApproval,false);}finally{next.close();}
 }finally{rmSync(base,{recursive:true,force:true});}
});

test('continuity rejects learning records belonging to a different project even without a projects registration row',()=>{
 const base=mkdtempSync(join(tmpdir(),'ma-continuity-foreign-')),data=join(base,'old'),dest=join(base,'new');mkdirSync(data);mkdirSync(dest);
 try{const st=openStore(join(data,'events.sqlite'));st.db.prepare('INSERT INTO learning_curation_revisions VALUES(?,?,?,?,?)').run('q','proposal',1,'hash','private');st.close();
 assert.throws(()=>withPilotContinuity({data,projectId:'p',package:{sourceCommit:'a'.repeat(40)}},dest,'p',()=>assert.fail()),/CONTINUITY_OTHER_PROJECT/);
 assert(!existsSync(join(dest,'events.sqlite')));assert(!existsSync(join(data,'service.lock')));
 }finally{rmSync(base,{recursive:true,force:true})}
});
