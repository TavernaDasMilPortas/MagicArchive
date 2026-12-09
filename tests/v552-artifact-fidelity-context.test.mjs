import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { startOrResumeFoundation, buildFoundationPreview } from '../packages/project-kit/foundation/ritual.mjs';
import { validateRenderedSkillArtifact } from '../packages/project-kit/academy/templates.mjs';
import { analyzeImpact } from '../packages/project-kit/context/impact.mjs';
import { buildContextPack } from '../packages/project-kit/context/select.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';

function makeUnityMultiSystemWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-m34-'));
  mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
  mkdirSync(join(root, 'Assets/Scripts/Oponentes'), { recursive: true });
  mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
  mkdirSync(join(root, 'ProjectSettings'), { recursive: true });
  mkdirSync(join(root, 'docs/gdd'), { recursive: true });
  writeFileSync(join(root, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: 2022.3.41f1\n');
  writeFileSync(join(root, 'ProjectSettings/MagicArchiveRequiredReferences.json'), '{"rules":[]}');
  writeFileSync(join(root, 'docs/gdd/GDD.md'), '# GDD\nMecânica de retorno temporal ainda em aberto pelo criador.\n');
  writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { [SerializeField] private ManaControl mana; void Awake() {} }');
  writeFileSync(join(root, 'Assets/Scripts/Momo/ManaControl.cs'), 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { public float mana = 100f; }');
  writeFileSync(join(root, 'Assets/Scripts/Oponentes/OponenteCore.cs'), 'using UnityEngine;\nusing UnityEngine.AI;\npublic class OponenteCore : MonoBehaviour { private NavMeshAgent agent; void Awake() { agent = GetComponent<NavMeshAgent>(); } }');
  writeFileSync(join(root, 'Assets/Scripts/Oponentes/HitboxController.cs'), 'using UnityEngine;\npublic class HitboxController : MonoBehaviour { public int dano = 10; }');
  writeFileSync(join(root, 'Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'), 'using UnityEditor;\npublic static class MagicArchiveReferenceValidator { [MenuItem("Tools/Validar")] public static void Run() {} }');
  return root;
}

test('M3/M4: SKILL.md faithfully represents architecturalContext, extensionStrategy, knownPitfalls, grimoireLayers & skillBindings without duplicating universal/tech prose', () => {
  const root = makeUnityMultiSystemWorkspace();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-m34-db-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-m34', root);
    const preview = buildFoundationPreview(root, session);

    for (const sk of session.proposal.proposedSkills) {
      assert.ok(sk.intellectualProfile, `Skill ${sk.id} must have intellectualProfile`);
      assert.ok(sk.intellectualProfile.existingCodeKnowledge.length > 0);
      assert.ok(sk.intellectualProfile.technologyKnowledge.length > 0);
      assert.ok(sk.intellectualProfile.architecturalKnowledge.length > 0);
      assert.ok(sk.intellectualProfile.constructiveCapability.length > 0);
      assert.ok(sk.intellectualProfile.diagnosticCapability.length > 0);
      assert.ok(sk.intellectualProfile.verificationCapability.length > 0);
      assert.equal(sk.intellectualProfile.gameDesignRespect, true);

      let captured = null;
      buildFoundationPreview(root, session, {}, { path: sk.skillPath, capture: txt => { captured = txt; } });
      assert.ok(captured, `Preview must render ${sk.skillPath}`);
      const fidelity = validateRenderedSkillArtifact(sk, captured);
      assert.equal(
        fidelity.valid,
        true,
        `Artifact fidelity failed for ${sk.id}: missingSections=${fidelity.missingSections.join(',')} missingBindings=${fidelity.missingBindings.join(',')} dup=${fidelity.duplicatedCompetencyBodies.join(',')}`
      );
      assert.ok(preview.files.some(f => f.relativePath === sk.skillPath));
    }
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M4: buildContextPack selects mission-pertinent competencies only and measures real transferred bytes without inventing tokens', () => {
  const unityRoot = makeUnityMultiSystemWorkspace();
  const jsRoot = mkdtempSync(join(tmpdir(), 'ma-v552-jsctx-'));
  try {
    mkdirSync(join(jsRoot, 'src/api'), { recursive: true });
    writeFileSync(join(jsRoot, 'package.json'), JSON.stringify({ name: 'api' }));
    writeFileSync(join(jsRoot, 'src/api/server.ts'), 'export function startServer() { return true; }\n');
    writeFileSync(join(jsRoot, 'src/api/routes.ts'), 'export const routes = [];\n');

    const unityReport = discoverProject(unityRoot, { useCache: false });
    const combatImpact = analyzeImpact(unityReport, ['Assets/Scripts/Oponentes/OponenteCore.cs']);
    const combatPack = buildContextPack({
      report: unityReport,
      impact: combatImpact,
      prompt: 'Corrigir NavMeshAgent em OponenteCore e ataque de HitboxController',
      maxBytes: 32000,
      reusedDefinitions: [{ id: 'sentinela-ciclo-vida', title: 'Sentinela Lifecycle', skillPath: '.agents/skills/sentinela-ciclo-vida/SKILL.md', objective: 'Verificar lifecycle' }]
    });

    const editorImpact = analyzeImpact(unityReport, ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs']);
    const editorPack = buildContextPack({
      report: unityReport,
      impact: editorImpact,
      prompt: 'Criar nova ferramenta MenuItem e EditorWindow no Unity Editor para auditar prefabs',
      maxBytes: 32000,
      reusedDefinitions: [{ id: 'sentinela-configuracao', title: 'Sentinela Config', skillPath: '.agents/skills/sentinela-configuracao/SKILL.md', objective: 'Verificar configuracao' }]
    });

    const jsReport = discoverProject(jsRoot, { useCache: false });
    const jsImpact = analyzeImpact(jsReport, ['src/api/server.ts']);
    const jsPack = buildContextPack({
      report: jsReport,
      impact: jsImpact,
      prompt: 'Add new health route in TypeScript API server',
      maxBytes: 32000
    });

    const combatIds = combatPack.contextMetrics.competenciesLoaded.map(c => c.id);
    const editorIds = editorPack.contextMetrics.competenciesLoaded.map(c => c.id);
    const jsIds = jsPack.contextMetrics.competenciesLoaded.map(c => c.id);

    assert.ok(combatIds.includes('domain:unity-combat-ai'));
    assert.ok(!combatIds.includes('tech:unity-editor-tooling'));
    assert.ok(editorIds.includes('tech:unity-editor-tooling'));
    assert.ok(!editorIds.includes('domain:unity-combat-ai'));
    assert.ok(jsIds.includes('tech:typescript'));
    assert.ok(!jsIds.some(id => id.includes('unity') || id === 'tech:csharp'));

    // Real byte accounting & zero invented token telemetry
    for (const pack of [combatPack, editorPack, jsPack]) {
      assert.equal(pack.bytesUsed, Buffer.byteLength(JSON.stringify(pack.selected), 'utf8'));
      assert.equal(pack.contextMetrics.totalBytesUsed, pack.bytesUsed);
      assert.equal(pack.contextMetrics.tokenTelemetry, 'unavailable_no_official_host_counter');
    }
  } finally {
    rmSync(unityRoot, { recursive: true, force: true });
    rmSync(jsRoot, { recursive: true, force: true });
  }
});
