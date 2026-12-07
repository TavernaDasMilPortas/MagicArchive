import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openFoundationGuidance} from '../packages/project-kit/foundation/guidance.mjs';
test('V5 refines named logical scopes without discarding sampled evidence or granting ownership',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v5-refine-')),db=new DatabaseSync(':memory:');
 try{
  applyMigrations(db);
  const dirs=['Combat','UI'];
  for(const dir of dirs)for(const file of ['A','B']){
   const path=join(root,'Assets','GameX','Scripts',dir,file+'.cs');mkdirSync(dirname(path),{recursive:true});writeFileSync(path,'public class '+dir+file+' {}');
  }
  const g=openFoundationGuidance(db),a=g.begin('p',root,{requireGuildPlan:true});
  const group=a.inventory.groups.find(x=>x.rootPath==='Assets/GameX');
  assert(group.subdomainLeads.items.some(x=>x.path.endsWith('/Combat')));assert.equal(group.subdomainLeads.authority,'inventory_metadata_only');
  const submit=(prior,rootScopes,preserveInvestigation=false)=>g.submit('p',root,{guidanceId:prior.guidanceId,expectedGuidanceHash:prior.guidanceHash,inventoryHash:a.inventory.inventoryHash,rootScopes,focusPaths:['Assets/GameX'],maxFiles:100,maxTotalReadBytes:2097152,summary:'Investigate distinct code domains',preserveInvestigation});
  const b=submit(a,[]),sample=g.advanceInvestigation('p',root,{guidanceId:b.guidanceId,expectedGuidanceHash:b.guidanceHash});
  const scopes=dirs.map(name=>({path:'Assets/GameX/Scripts/'+name,classification:'authored_candidate',systemName:name,reason:'Separate responsibilities reviewed by agent',evidenceRefs:['Assets/GameX/Scripts/'+name+'/A.cs']}));
  const c=submit(sample,scopes,true);
  assert.equal(c.investigation.sampleCount,sample.investigation.sampleCount);assert.equal(c.investigation.totalBytes,sample.investigation.totalBytes);assert.deepEqual(c.investigation.rounds,sample.investigation.rounds);
  assert.throws(()=>submit(sample,scopes,true),/changed guidance/i);
  const plan=g.prepareGuild('p',root,{guidanceId:c.guidanceId,expectedGuidanceHash:c.guidanceHash});
  assert.equal(plan.guildPlanning.systems.length,2);assert.equal(plan.guildPlanning.coverage.uniqueFilesRead,4);
  const groups=plan.guildPlanning.systems.map((s,i)=>({id:'artifice-domain-'+i,name:s.name,systemIds:[s.id],justification:'Distinct responsibility in source',evidenceRefs:[s.observedPaths[0]]}));
  const payload={guidanceId:plan.guidanceId,expectedGuidanceHash:plan.guidanceHash,discoveryDigest:plan.guildPlanning.discoveryDigest,groups};
  const dry=g.submitGuild('p',root,{...payload,validateOnly:true});assert.equal(dry.persisted,false);assert.equal(g.get('p').guidanceHash,plan.guidanceHash);
  assert.throws(()=>g.submitGuild('p',root,{...payload,groups:groups.slice(0,1),validateOnly:true}),/unassigned/);
  assert.equal(g.submitGuild('p',root,payload).state,'guild_planned');
  writeFileSync(join(root,'Assets/GameX/Scripts/UI/B.cs'),'public class Modified {}');
  const current=g.get('p');assert.throws(()=>submit(current,scopes,true),/INVESTIGATION_EVIDENCE_CHANGED/);
  assert.equal(g.get('p').guidanceHash,current.guidanceHash);
 }finally{db.close();rmSync(root,{recursive:true,force:true});}
});
