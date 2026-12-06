import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {applyMigrations} from '../apps/local-service/migrations.mjs';
import {openFoundationGuidance} from '../packages/project-kit/foundation/guidance.mjs';
import {discoverProject} from '../packages/project-kit/foundation/discovery.mjs';
test('cumulative discovery advances without repeating source paths and refuses changed source',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-v4-cumulative-')),db=new DatabaseSync(':memory:');
 try{
 applyMigrations(db);
 mkdirSync(join(root,'src','combat'),{recursive:true});
 for(let i=0;i<4;i++)writeFileSync(join(root,'src','combat','File'+i+'.ts'),'export class File'+i+' {}\n'+' '.repeat(100));
 const g=openFoundationGuidance(db),a=g.begin('p',root,{requireGuildPlan:true});
 const b=g.submit('p',root,{guidanceId:a.guidanceId,expectedGuidanceHash:a.guidanceHash,inventoryHash:a.inventory.inventoryHash,rootScopes:[],focusPaths:['src'],maxFiles:2,maxTotalReadBytes:1024,summary:'Fixture cumulative scan'});
 const advance=x=>g.advanceInvestigation('p',root,{guidanceId:x.guidanceId,expectedGuidanceHash:x.guidanceHash});
 const c=advance(b),d=advance(c);assert.equal(c.investigation.sampleCount,2);assert.equal(d.investigation.sampleCount,4);assert.equal(d.investigation.rounds.length,2);assert.equal(d.investigation.remainingSources,0);
 assert.throws(()=>advance(c),/Reload/);assert.throws(()=>advance(d),/no further round/);
 const prepare=x=>g.prepareGuild('p',root,{guidanceId:x.guidanceId,expectedGuidanceHash:x.guidanceHash});
 const ready=prepare(d);assert.equal(ready.guildPlanning.coverage.completeFiles,4);assert.equal(ready.guildPlanning.systems[0].observedPaths.length,4);
 writeFileSync(join(root,'src','combat','File0.ts'),'export class Changed {}\n'+' '.repeat(100));
 assert.throws(()=>prepare(ready),/INVESTIGATION_EVIDENCE_CHANGED/);
 }finally{db.close();rmSync(root,{recursive:true,force:true});}
});
