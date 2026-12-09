import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hash } from '../packages/domain/index.mjs';
import {
  ALL_COMPETENCIES,
  getCompetency,
  readCompetency,
  searchCompetencies,
  verifyCompetencyBinding,
  selectCompetenciesForSpecialist
} from '../packages/project-kit/grimoires/registry.mjs';
import { validateCompetencyRecord } from '../packages/project-kit/grimoires/schema.mjs';
import { resolveSkillBindings } from '../packages/project-kit/foundation/model/entity-composition.mjs';
import { applyModelRevision, buildUnifiedKnowledgeModel } from '../packages/project-kit/foundation/knowledge-model.mjs';
import { openKnowledge } from '../packages/project-kit/index-cache.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';

test('M1/M2: all 3-layer grimoire competencies have real content, stable ID, version, matching SHA-256 contentHash and provenance', () => {
  const expectedIds = [
    'universal:knowledge-and-verification',
    'universal:software-engineering-architecture',
    'tech:csharp',
    'tech:unity',
    'tech:unity-lifecycle',
    'tech:unity-editor-tooling',
    'tech:javascript',
    'tech:typescript',
    'tech:python',
    'domain:unity-gameplay-abilities',
    'domain:unity-combat-ai',
    'domain:unity-inventory-ui-session',
    'domain:module-maintenance-and-extension'
  ];
  for (const id of expectedIds) {
    const comp = getCompetency(id);
    assert.ok(comp, `Expected competency ${id} in registry`);
    const validation = validateCompetencyRecord(comp);
    assert.equal(validation.valid, true, `Competency ${id} failed validation: ${validation.errors.join(', ')}`);
    assert.ok(comp.markdown.includes('## Modelo Mental e Fundamentos'));
    assert.ok(comp.markdown.includes('## Antipadrões'));
    assert.ok(comp.markdown.includes('## Referências Técnicas Confiáveis'));
    assert.equal(comp.resolution.mcpTool, 'ler_conhecimento');
    assert.equal(comp.reuseStrategy.noDuplicationInSkillMd, true);
  }
  assert.ok(ALL_COMPETENCIES.length >= expectedIds.length);
});

test('M1: verifyCompetencyBinding rejects ID-only hash without content and unresolvable bindings', () => {
  const fakeHashBinding = {
    skillId: 'universal:knowledge-and-verification',
    layer: 'universal',
    version: '1.0.0',
    contentHash: hash('universal:knowledge-and-verification:v1'),
    sourcePath: null
  };
  const fakeRes = verifyCompetencyBinding(fakeHashBinding);
  assert.equal(fakeRes.valid, false);
  assert.equal(fakeRes.reason, 'hash_without_content');

  const missingBinding = {
    skillId: 'tech:invented-nonexistent',
    layer: 'technology',
    version: '1.0.0',
    contentHash: hash('anything'),
    sourcePath: null
  };
  const missingRes = verifyCompetencyBinding(missingBinding);
  assert.equal(missingRes.valid, false);
  assert.equal(missingRes.reason, 'unresolvable_competency_id');

  const realComp = getCompetency('tech:csharp');
  const validBinding = {
    skillId: realComp.id,
    layer: realComp.layer,
    version: realComp.version,
    contentHash: realComp.contentHash,
    provenance: realComp.provenance,
    resolution: realComp.resolution
  };
  assert.equal(verifyCompetencyBinding(validBinding).valid, true);
});

test('M1/M2: Unity editor specialist receives real grimoireLayers and skillBindings (both on discovery and revision add/update)', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-editor-'));
  try {
    mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
    mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
    mkdirSync(join(root, 'ProjectSettings'), { recursive: true });
    writeFileSync(join(root, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: 2022.3.41f1\n');
    writeFileSync(join(root, 'ProjectSettings/MagicArchiveRequiredReferences.json'), '{"rules":[]}');
    writeFileSync(join(root, 'Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'), 'using UnityEditor;\npublic class MagicArchiveReferenceValidator {}');
    writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { void Awake() {} }');
    writeFileSync(join(root, 'Assets/Scripts/Momo/ManaControl.cs'), 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { void Update() {} }');

    const discovery = discoverProject(root, { useCache: false });
    const model = buildUnifiedKnowledgeModel(discovery, { agents: [], skills: [], dossiers: [] });

    const editorSpec = model.specialists.find(s => s.id === 'artifice-assets-editor' || (s.paths ?? []).some(p => p.includes('Editor')));
    assert.ok(editorSpec, 'Expected editor specialist');
    assert.ok(editorSpec.grimoireLayers.universal.includes('universal:knowledge-and-verification'));
    assert.ok(editorSpec.grimoireLayers.technology.includes('tech:unity-editor-tooling'));
    assert.ok(editorSpec.grimoireLayers.technology.includes('tech:csharp'));
    assert.ok(editorSpec.skillBindings.length >= 4);
    for (const b of editorSpec.skillBindings) {
      assert.equal(verifyCompetencyBinding(b, { proposedSkills: model.skills }).valid, true, `Binding ${b.skillId} must verify`);
    }

    // Also test adding a new specialist via applyModelRevision (the exact V5.5.1 path where artifice-ferramentas-editor lost bindings!)
    const revised = applyModelRevision(model, {
      specialistOverrides: [{
        id: 'artifice-ferramentas-editor',
        action: 'add',
        title: 'Artífice · Ferramentas Editor Unity',
        systems: ['assets-editor'],
        paths: ['Assets/Editor/MagicArchive', 'ProjectSettings/MagicArchiveRequiredReferences.json'],
        competencies: ['unity', 'csharp', 'editor-tooling'],
        justification: 'Especialista dedicado para ferramentas de Editor Unity.',
        evidence: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs']
      }]
    });
    const addedSpec = revised.specialists.find(s => s.id === 'artifice-ferramentas-editor');
    const addedSkill = revised.skills.find(sk => sk.id === 'artifice-ferramentas-editor');
    assert.ok(addedSpec.grimoireLayers);
    assert.ok(addedSpec.grimoireLayers.technology.includes('tech:unity-editor-tooling'));
    assert.ok(addedSpec.skillBindings.length >= 4);
    assert.deepEqual(addedSkill.grimoireLayers, addedSpec.grimoireLayers);
    assert.deepEqual(addedSkill.skillBindings, addedSpec.skillBindings);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M2: non-Unity JS/TS project never receives Unity or C# competencies', () => {
  const selected = selectCompetenciesForSpecialist(
    { id: 'artifice-api', paths: ['src/api'], competencies: ['typescript'] },
    [{ id: 'src-api', name: 'API', rootPath: 'src/api', files: ['src/api/server.ts', 'src/api/routes.ts'] }],
    { languages: ['typescript', 'javascript'], engines: [] }
  );
  const ids = selected.map(c => c.id);
  assert.ok(ids.includes('universal:knowledge-and-verification'));
  assert.ok(ids.includes('tech:typescript'));
  assert.ok(!ids.some(id => id.includes('unity') || id === 'tech:csharp'), `Unity/C# leaked into TS project: ${ids.join(', ')}`);
});

test('M1/M4: buscar_conhecimento & ler_conhecimento retrieve Grimoire competencies on demand with sectioning and byte budget', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-know-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-kdb-'));
  let k = null;
  try {
    mkdirSync(join(root, 'docs/magicarchive'), { recursive: true });
    k = openKnowledge(join(dataDir, 'knowledge.sqlite'));
    const hits = k.search('p1', root, 'csharp unity lifecycle', 10);
    assert.ok(hits.some(h => h.id === 'tech:csharp'));
    assert.ok(hits.some(h => h.id === 'tech:unity-lifecycle'));

    const doc = k.read('p1', root, 'tech:unity-lifecycle', undefined, { section: 'Antipadrões', maxBytes: 4096 });
    assert.equal(doc.id, 'tech:unity-lifecycle');
    assert.equal(doc.contentHash, getCompetency('tech:unity-lifecycle').contentHash);
    assert.match(doc.content, /Awake/);
    assert.ok(doc.bytesReturned <= 4096);
    assert.ok(searchCompetencies('AssetDatabase', 5).some(c => c.id === 'tech:unity-editor-tooling'));
    assert.ok(readCompetency('tech:unity-editor-tooling').bytesReturned > 500);
  } finally {
    k?.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});
