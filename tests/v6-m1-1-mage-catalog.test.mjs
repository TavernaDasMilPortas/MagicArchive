import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalog } from '../packages/project-kit/importer.mjs';
import {
  buildAgentDefinition,
  buildAgentProjection,
  createAgentInstance,
  detectCatalogCollisions,
  selectContextualMages
} from '../packages/domain/mages.mjs';

test('M1.1: isolates two projects with identical specialist IDs and preserves legacy IDs/versions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m11-iso-'));
  try {
    const rootA = join(dir, 'projA');
    const rootB = join(dir, 'projB');
    mkdirSync(join(rootA, 'docs', 'magicarchive'), { recursive: true });
    mkdirSync(join(rootB, 'docs', 'magicarchive'), { recursive: true });

    writeFileSync(join(rootA, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
      version: 1,
      agents: [{
        id: 'artifice-ui',
        family: 'construtora',
        version: '1.2.0',
        paths: ['Assets/ProjectA/UI'],
        competencies: ['ui-toolkit']
      }]
    }));
    writeFileSync(join(rootB, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
      version: 1,
      agents: [{
        id: 'artifice-ui',
        family: 'construtora',
        version: 3,
        paths: ['src/components/ui'],
        competencies: ['react-ui']
      }]
    }));

    const catA = loadCatalog(rootA, { projectId: 'project-aaaaaaaaaaaaaaaa' });
    const catB = loadCatalog(rootB, { projectId: 'project-bbbbbbbbbbbbbbbb' });

    const selA = selectContextualMages({
      projectId: 'project-aaaaaaaaaaaaaaaa',
      catalogEntries: [...catA.agents, ...catB.agents],
      targetPaths: ['Assets/ProjectA/UI/Hud.cs']
    });
    assert.equal(selA.all[0].projectId, 'project-aaaaaaaaaaaaaaaa');
    assert.equal(selA.all[0].version, '1.2.0');
    assert.ok(!selA.all.some(x => x.projectId === 'project-bbbbbbbbbbbbbbbb'));

    const selB = selectContextualMages({
      projectId: 'project-bbbbbbbbbbbbbbbb',
      catalogEntries: [...catA.agents, ...catB.agents],
      targetPaths: ['src/components/ui/Button.tsx']
    });
    assert.equal(selB.all[0].projectId, 'project-bbbbbbbbbbbbbbbb');
    assert.equal(selB.all[0].version, 3);
    assert.ok(!selB.all.some(x => x.projectId === 'project-aaaaaaaaaaaaaaaa'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('M1.1: separates AgentDefinition, AgentProjection and AgentInstance and prevents SKILL.md from spoofing executable mage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m11-skill-'));
  try {
    mkdirSync(join(dir, 'docs', 'magicarchive'), { recursive: true });
    mkdirSync(join(dir, '.agents', 'skills', 'artifice-pixel-art-studio'), { recursive: true });
    writeFileSync(join(dir, '.agents', 'skills', 'artifice-pixel-art-studio', 'SKILL.md'), '# Skill only\n');

    writeFileSync(join(dir, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
      version: 1,
      agents: [
        {
          id: 'artifice-pixel-art-studio',
          family: 'construtora',
          entityKind: 'skill_only',
          executionMode: 'skill_reference_only',
          paths: ['Assets/Tools/PixelArt'],
          competencies: ['pixel-art']
        },
        {
          id: 'artifice-claimed-subagent',
          family: 'construtora',
          entityKind: 'skill_only',
          executionMode: 'native_subagent',
          paths: ['Assets/Other'],
          competencies: ['other']
        }
      ]
    }));

    const cat = loadCatalog(dir, { projectId: 'project-1111111111111111' });
    const skillEntry = cat.agents.find(a => a.id === 'artifice-pixel-art-studio');
    assert.equal(skillEntry.definition.artifactKind, 'skill_only');
    assert.equal(skillEntry.definition.executableMage, false);
    assert.equal(skillEntry.projection.hostSurface, 'skill_manifest');
    assert.equal(skillEntry.projection.hostDiscoveryStatus, 'materialized_only');
    assert.equal(skillEntry.projection.executableInHost, false);

    // SKILL.md alone does NOT produce executableMages in contextual selection
    const sel = selectContextualMages({
      projectId: 'project-1111111111111111',
      catalogEntries: cat.agents,
      targetPaths: ['Assets/Tools/PixelArt/Core.cs'],
      requireExecutableMage: true
    });
    assert.equal(sel.executableMages.length, 0);

    const selAll = selectContextualMages({
      projectId: 'project-1111111111111111',
      catalogEntries: cat.agents,
      targetPaths: ['Assets/Tools/PixelArt/Core.cs']
    });
    assert.equal(selAll.referenceSkills.length, 1);
    assert.equal(selAll.referenceSkills[0].id, 'artifice-pixel-art-studio');

    // Invalid claim (skill_only + native_subagent) flagged in conflicts
    assert.ok(cat.conflicts.some(c => c.type === 'skill_cannot_claim_native_subagent' && c.agentId === 'artifice-claimed-subagent'));

    // Instance creation keeps observedModel nullable and binds mission/run
    const def = buildAgentDefinition({ id: 'artifice-runtime', version: '2.0.0', executionMode: 'agent_definition', paths: ['Assets/Runtime'] }, { projectId: 'project-1111111111111111' });
    const proj = buildAgentProjection(def, { agentPath: '.agents/agents/artifice-runtime.md' }, { diskAgentExists: true, hostDiscovered: false });
    const inst = createAgentInstance({ definition: def, projection: proj, missionId: 'm-1', taskId: 't-1', runId: 'r-1' });
    assert.equal(inst.observedModel, null);
    assert.equal(inst.definitionId, 'artifice-runtime');
    assert.equal(inst.projectionHash, proj.projectionHash);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('M1.1: detects ownership collisions and resolves global vs local and version precedence', () => {
  const globalEntry = {
    id: 'artifice-shader',
    scope: 'global',
    version: 2,
    paths: ['Assets/Shaders'],
    competencies: ['hlsl'],
    executionMode: 'specialist_definition'
  };
  const localV1 = {
    id: 'artifice-shader',
    scope: 'project',
    projectId: 'project-cccccccccccccccc',
    version: '1.0.0',
    paths: ['Assets/Shaders/Custom'],
    competencies: ['urp-shader'],
    executionMode: 'specialist_definition'
  };
  const localV2 = {
    id: 'artifice-shader',
    scope: 'project',
    projectId: 'project-cccccccccccccccc',
    version: '2.1.0',
    paths: ['Assets/Shaders/Custom'],
    competencies: ['urp-shader', 'compute'],
    executionMode: 'specialist_definition'
  };
  const overlappingOwner = {
    id: 'artifice-renderer',
    scope: 'project',
    projectId: 'project-cccccccccccccccc',
    version: 1,
    paths: ['Assets/Shaders/Custom/Lit.shader'],
    competencies: ['urp'],
    executionMode: 'specialist_definition'
  };

  const collisions = detectCatalogCollisions([
    { ...localV1, definition: buildAgentDefinition(localV1, { projectId: 'project-cccccccccccccccc' }) },
    { ...overlappingOwner, definition: buildAgentDefinition(overlappingOwner, { projectId: 'project-cccccccccccccccc' }) }
  ]);
  assert.ok(collisions.some(c => c.type === 'ownership_collision'));

  const selected = selectContextualMages({
    projectId: 'project-cccccccccccccccc',
    globalEntries: [globalEntry],
    catalogEntries: [localV1, localV2],
    targetPaths: ['Assets/Shaders/Custom/Lit.shader'],
    requiredCompetencies: ['compute']
  });
  assert.equal(selected.all.length, 1);
  assert.equal(selected.all[0].scope, 'local');
  assert.equal(selected.all[0].version, '2.1.0');
});

test('N7.A.03: project catalog cannot claim global scope, external manifest, ambiguous alias or second coordinator',()=>{
 const root=mkdtempSync(join(tmpdir(),'ma-catalog-fence-'));try{
 const dir=join(root,'docs','magicarchive');mkdirSync(dir,{recursive:true});
 const entries=[{id:'bad-scope',scope:'global',paths:['Assets']},{id:'bad-path',agentPath:'../outside.md',paths:['Assets']},{id:'first',aliases:['shared'],paths:['Assets']},{id:'second',aliases:['SHARED'],paths:['Assets']}];
 writeFileSync(join(dir,'guild-catalog.json'),JSON.stringify({agents:entries}));
 writeFileSync(join(dir,'guild-extensions.json'),JSON.stringify({agents:[{id:'coordinator-a',role:'coordinator'},{id:'coordinator-b',role:'coordinator'}]}));
 const projectId='project-1111111111111111',cat=loadCatalog(root,{projectId,hostDiscoveries:new Set(['bad-path'])});
 for(const x of entries){const e=cat.agents.find(a=>a.id===x.id);assert.equal(e.routingEligible,false,x.id);assert.equal(e.definition.projectId,projectId);}
 assert.equal(cat.agents.find(a=>a.id==='bad-path').projection.executableInHost,false);
 assert.equal(cat.agents.filter(a=>a.role==='coordinator').length,1);
 assert(cat.conflicts.some(c=>c.type==='ambiguous_identity'));
 assert.equal(selectContextualMages({projectId,catalogEntries:cat.agents,targetPaths:['Assets/F.cs']}).all.length,0);
 }finally{rmSync(root,{recursive:true,force:true})}
});
