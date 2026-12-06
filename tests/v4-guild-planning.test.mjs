import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openFoundationGuidance} from '../packages/project-kit/foundation/guidance.mjs';
import {startOrResumeFoundation} from '../packages/project-kit/foundation/ritual.mjs';
test('V4 requires persisted guild ownership, covers over 24 systems with coherent groups and refuses stale source',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v4-guild-')),data=mkdtempSync(join(tmpdir(),'ma-v4-guild-data-')),db=new DatabaseSync(join(data,'events.sqlite'));
 try{
  applyMigrations(db);
  for(let i=0;i<28;i++){const p=join(root,'src','module'+i);mkdirSync(p,{recursive:true});writeFileSync(join(p,'One.ts'),'export class One'+i+' {}');writeFileSync(join(p,'Two.ts'),'export class Two'+i+' {}');}
  const g=openFoundationGuidance(db),first=g.begin('p',root,{requireGuildPlan:true}),scoped=g.submit('p',root,{guidanceId:first.guidanceId,expectedGuidanceHash:first.guidanceHash,inventoryHash:first.inventory.inventoryHash,rootScopes:[],focusPaths:['src'],summary:'Investigate all fixture modules',maxFiles:100,maxTotalReadBytes:2097152});
  assert.throws(()=>g.resolvePlan('p',root,{guidanceId:scoped.guidanceId,guidanceHash:scoped.guidanceHash}),/guild plan/i);
  const prepared=g.prepareGuild('p',root,{guidanceId:scoped.guidanceId,expectedGuidanceHash:scoped.guidanceHash});
  const systems=prepared.guildPlanning.systems;assert.equal(systems.length,28);
  const groups=[systems.slice(0,14),systems.slice(14)].map((members,i)=>({id:'artifice-group-'+i,name:'Fixture group '+i,systemIds:members.map(s=>s.id),justification:'Fixture responsibility group for assignment regression',evidenceRefs:members.map(s=>s.observedPaths[0])}));
  const input={guidanceId:prepared.guidanceId,expectedGuidanceHash:prepared.guidanceHash,discoveryDigest:prepared.guildPlanning.discoveryDigest,groups};
  assert.throws(()=>g.submitGuild('p',root,{...input,groups:groups.slice(0,1)}),/unassigned/);
  const planned=g.submitGuild('p',root,input);assert.equal(planned.state,'guild_planned');
  const opts=g.resolvePlan('p',root,{guidanceId:planned.guidanceId,guidanceHash:planned.guidanceHash}).opts;
  const target=join(root,groups[0].evidenceRefs[0]);const saved=readFileSync(target,'utf8');writeFileSync(target,'export class Changed {}');
  assert.throws(()=>startOrResumeFoundation(db,data,'p',root,opts),/Guild discovery changed|Guild evidence changed/);
  writeFileSync(target,saved);
  const {session}=startOrResumeFoundation(db,data,'p',root,opts);
  assert.equal(session.proposal.proposedSpecialists.length,2);
  assert.equal(session.proposal.omittedSystems.length,0);assert.equal(session.proposal.systemDossiers.length,28);
  assert.equal(session.proposal.proposedSpecialists.flatMap(s=>s.systems).length,28);
 }finally{db.close();rmSync(root,{recursive:true,force:true});rmSync(data,{recursive:true,force:true});}
});
