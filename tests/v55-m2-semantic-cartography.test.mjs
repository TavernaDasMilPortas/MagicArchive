import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import { analyzeCSharpUnityFile } from '../packages/project-kit/foundation/adapters/csharp-unity.mjs';
import { classifyArtifactPath } from '../packages/project-kit/foundation/model/artifact-classifier.mjs';
import { buildSemanticGraph } from '../packages/project-kit/foundation/model/semantic-graph.mjs';
import { createUnityRegressionFixture, createNonUnityFixture } from './helpers/v55-fixtures.mjs';

test('M2/P28: C# adapter distinguishes real event subscriptions and UnityEvent.AddListener from arithmetic +=', () => {
  const code = `
using System;
using UnityEngine;
using UnityEngine.Events;
namespace Game.Combat {
  public class CombatController : MonoBehaviour {
    public event Action<int> OnHit;
    public UnityEvent OnDeath;
    private float hp = 100f;
    private float timer = 0f;
    public void ApplyHit(int dmg) {
      hp += -dmg;
      timer += Time.deltaTime;
      OnHit?.Invoke(dmg);
    }
    public void Start() {
      OnHit += HandleHit;
      OnDeath?.AddListener(HandleDeath);
    }
    private void HandleHit(int v) {}
    private void HandleDeath() {}
  }
}`;
  const res = analyzeCSharpUnityFile('Assets/Scripts/Combat/CombatController.cs', code, 'combat');
  assert.equal(res.runtimeInits.length, 2, `Expected exactly 2 event subscriptions, got ${JSON.stringify(res.runtimeInits)}`);
  assert.deepEqual(
    res.runtimeInits.map(r => r.eventName).sort(),
    ['OnDeath', 'OnHit']
  );
  assert.equal(res.scopeKind, 'runtime');
});

test('M2/P29/P39/P20/P30: Unity regression fixture disambiguates homonyms, separates nested Editor, classifies root hygiene and exposes subdomainLeads', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-m2-unity-'));
  try {
    createUnityRegressionFixture(root);

    // 1. inventoryOnly exposes subdomainLeads at both top-level and group level (P20)
    const inv = discoverProject(root, { inventoryOnly: true, useCache: false });
    assert.equal(inv.subdomainLeads.available, true);
    assert(inv.subdomainLeads.items.some(x => x.path.includes('Assets/Scripts/Combat')));

    // 2. Full discovery resolves homonymous DTOs, separates nested Editor, classifies root hygiene, separates readingState (P19, P29, P30, P39)
    const full = discoverProject(root, { useCache: false, maxTotalReadBytes: 1_500_000 });
    assert(full.workspaceHygieneFiles.includes('README.md'));
    assert(full.workspaceHygieneFiles.includes('.gitignore'));
    assert(full.workspaceHygieneFiles.includes('Directory.Build.props'));

    // Nested Combat/Editor is separated from runtime Combat and linked via editor_tooling_for
    const combatRuntime = full.systems.find(s => s.rootPath === 'Assets/Scripts/Combat');
    const combatEditor = full.systems.find(s => s.rootPath === 'Assets/Scripts/Combat/Editor');
    assert(combatRuntime, 'Expected runtime Combat system');
    assert(combatEditor, 'Expected separated Combat/Editor subsystem');
    assert.equal(combatEditor.scopeKind, 'editor_tooling');
    assert(
      full.dependencyGraph.edges.some(e => e.from === combatEditor.id && e.to === combatRuntime.id && e.kind === 'editor_tooling_for'),
      'Expected explicit editor_tooling_for edge from Combat/Editor to Combat'
    );

    // Homonymous ItemDto: Game.Core uses Game.Inventory; resolveSymbolReference disambiguates via using+asmdef!
    const coreDir = join(root, 'Assets/Scripts/Core');
    writeFileSync(join(coreDir, 'InventoryReader.cs'), [
      'using Game.Inventory;',
      'namespace Game.Core {',
      '  public class InventoryReader {',
      '    public ItemDto CurrentItem;',
      '  }',
      '}'
    ].join('\n'));
    const fullWithUsing = discoverProject(root, { useCache: false, maxTotalReadBytes: 1_500_000 });
    const coreEdgeToInv = fullWithUsing.dependencyGraph.edges.find(
      e => e.from === 'core' && e.to === 'inventory' && e.symbolTo === 'Game.Inventory.ItemDto'
    );
    assert(coreEdgeToInv, 'Expected homonymous ItemDto in Game.Core to resolve to Game.Inventory.ItemDto via using directive');
    assert.equal(combatRuntime.coverageAxes.readingState, 'fully_read');
    assert.equal(combatRuntime.coverageAxes.behavioralValidation, 'not_executed');

    // Semantic graph builder produces typed nodes/edges
    const graph = buildSemanticGraph({
      systems: full.systems,
      symbols: full.evidenceIndex.symbols,
      evidences: full.evidenceIndex.evidences,
      edges: full.dependencyGraph.edges
    });
    assert(graph.nodeCount > 0);
    assert(graph.edgeCount > 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M2/P21: non-Unity fixture without GDD works and not_analyzed systems generate focusedInvestigationTasks', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-m2-nonunity-'));
  try {
    createNonUnityFixture(root);
    // Add an extra system that won't be read under tight maxTotalReadBytes budget
    mkdirSync(join(root, 'packages/billing/src'), { recursive: true });
    writeFileSync(join(root, 'packages/billing/src/invoice.ts'), '// ' + 'X'.repeat(4000) + '\nexport function bill() { return 1; }\n');

    const tight = discoverProject(root, { useCache: false, maxTotalReadBytes: 256, maxBytesPerFile: 256 });
    assert.equal(tight.stack.engines.some(e => e.name === 'unity'), false);
    assert(tight.focusedInvestigationTasks.length >= 1, 'Expected focusedInvestigationTasks for unread/partial systems');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M2: artifact classifier separates magicarchive_infra, legacy/temp hints, generated, external, and workspace_hygiene', () => {
  assert.equal(classifyArtifactPath('.gitignore').classification, 'workspace_hygiene');
  assert.equal(classifyArtifactPath('.agents/plugins/magicarchive/mcp_config.json').classification, 'magicarchive_infra');
  assert.equal(classifyArtifactPath('Assets/Generated/Auto.g.cs').classification, 'generated');
  const legacy = classifyArtifactPath('Assets/Legacy/OldCombat.cs');
  assert.equal(legacy.classification, 'legacy');
  assert.equal(legacy.requiresReview, true);
  assert.equal(classifyArtifactPath('Assets/Scripts/Combat/Editor/Win.cs').scopeKind, 'editor_tooling');
});
