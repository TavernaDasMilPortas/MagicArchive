import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openAgentProjections} from '../apps/local-service/services/agent-projections.mjs';
test('legacy skill can be reviewed as a read-only agent; the original stays a reference',t=>{
 const root=mkdtempSync(join(tmpdir(),'guild-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const projectId='project-2222333344445555',ctx={projectId,kind:'project_agent',principalId:'agent:'+projectId};
 const a={id:'artist',scope:'project',projectId,definition:{artifactKind:'skill_only',scope:'local',projectId},skillPath:'.agents/skills/artist/SKILL.md',competencies:['art'],hash:'abc'};
 const entries=[a],service=openAgentProjections({rootFor:()=>root,catalogFor:()=>entries,dataDir:join(root,'data')});
 mkdirSync(join(root,'.agents/skills/artist'),{recursive:true});const path=join(root,a.skillPath);
 writeFileSync(path,'original');const first=service.prepare(ctx,a.id).binding;
 assert.equal(first.fromSkill,true);assert.equal(service.inspect(ctx,{agents:entries}).agents[0].sync,'from_skill');
 writeFileSync(path,'edited');assert.notEqual(service.prepare(ctx,a.id).binding.definitionHash,first.definitionHash);
 assert.equal(a.definition.artifactKind,'skill_only');entries.push({...a,id:'ARTIST'});assert.throws(()=>service.prepare(ctx,a.id));
});
