import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { captureMissionBaseline } from '../apps/local-service/services/mission-baseline.mjs';
import { openMissions } from '../apps/local-service/services/missions.mjs';
import { proposeIncrementalEvolution } from '../packages/project-kit/foundation/incremental-evolution.mjs';

function initGitRepo(dir) {
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@magicarchive.local'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'MagicArchive Test'], { cwd: dir, stdio: 'ignore' });
  writeFileSync(join(dir, 'README.md'), '# Repo\n', 'utf8');
  execFileSync('git', ['add', 'README.md'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
}

test('Baseline: scales beyond 200 untracked files with scoped content-hashing, detects unauthorized edits, and fails closed with diagnostics', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v554-baseline-'));
  try {
    initGitRepo(dir);
    mkdirSync(join(dir, 'Assets/Unrelated'), { recursive: true });
    mkdirSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor'), { recursive: true });
    mkdirSync(join(dir, 'Packages'), { recursive: true });

    // 225 untracked files outside mission scope (exceeds legacy 200 cap)
    for (let i = 0; i < 225; i++) {
      writeFileSync(join(dir, `Assets/Unrelated/asset_${i}.txt`), `user-untracked-${i}\n`, 'utf8');
    }
    // 2 untracked files inside mission scope + 1 external dependency
    writeFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/Window.cs'), 'public class Window {}\n', 'utf8');
    writeFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/Canvas.cs'), 'public class Canvas {}\n', 'utf8');
    writeFileSync(join(dir, 'Packages/manifest.json'), '{"dependencies":{}}\n', 'utf8');

    const scope = {
      included: ['Assets/Fragmentos/Tools/PixelArtStudio'],
      excluded: ['Assets/Unrelated']
    };
    const externalDependencies = ['Packages/manifest.json'];

    // 1. Positive: tiered baseline observes cleanly without modifying git or user files
    const b1 = captureMissionBaseline(dir, { scope, externalDependencies });
    assert.equal(b1.status, 'observed');
    assert.equal(b1.mode, 'tiered_untracked');
    assert.equal(b1.summary.totalUntracked, 228);
    assert.equal(b1.summary.inScopeUntrackedCount, 3);
    assert.equal(b1.summary.outsideScopeUntrackedCount, 225);
    assert.equal(b1.summary.contentHashedCount, 3);
    assert.equal(b1.summary.statFingerprintedCount, 225);
    // Zero auto-commits: HEAD still has only 1 commit
    const commitCount = execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    assert.equal(commitCount, '1');

    // 2. Regression/security: modifying an in-scope untracked file changes both dirtyDigest and scopedDigest
    appendFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/Window.cs'), '// edit\n', 'utf8');
    const b2 = captureMissionBaseline(dir, { scope, externalDependencies });
    assert.equal(b2.status, 'observed');
    assert.notEqual(b2.dirtyDigest, b1.dirtyDigest);
    assert.notEqual(b2.scopedDigest, b1.scopedDigest);

    // 3. Regression/security: modifying an out-of-scope untracked file STILL changes global dirtyDigest
    appendFileSync(join(dir, 'Assets/Unrelated/asset_0.txt'), 'unauthorized-external-change\n', 'utf8');
    const b3 = captureMissionBaseline(dir, { scope, externalDependencies });
    assert.equal(b3.status, 'observed');
    assert.notEqual(b3.dirtyDigest, b2.dirtyDigest);
    assert.equal(b3.scopedDigest, b2.scopedDigest);

    // 4. Negative: fail closed with explicit diagnostics when in-scope untracked exceeds contentLimitFiles
    const failScoped = captureMissionBaseline(dir, { scope, externalDependencies, contentLimitFiles: 2 });
    assert.equal(failScoped.status, 'unknown');
    assert.equal(failScoped.reason, 'scoped_untracked_limit');
    assert.match(failScoped.diagnostics?.hint ?? '', /Authorized mission scope has 3 untracked files/);

    // 5. Negative: fail closed with explicit diagnostics when total untracked exceeds hard inventory ceiling
    const failCeiling = captureMissionBaseline(dir, { scope, maxUntrackedInventory: 100 });
    assert.equal(failCeiling.status, 'unknown');
    assert.equal(failCeiling.reason, 'untracked_inventory_limit');
    assert.match(failCeiling.diagnostics?.hint ?? '', /exceeds hard safety ceiling 100/);

    // 6. Mission service integration with >200 untracked files: create -> plan -> executing succeeds
    const db = new DatabaseSync(':memory:');
    applyMigrations(db);
    const projectId = 'project-abcdef0123456789';
    db.prepare("INSERT INTO scopes(scope_id,kind,parent_scope_id) VALUES(?,'project',NULL)").run('project:' + projectId);
    const missions = openMissions(db, {
      baselineFor: (_pid, opts) => captureMissionBaseline(dir, opts),
      inspectFile: () => null
    });
    const ctx = { projectId, kind: 'local_user', principalId: 'local-user' };
    const created = missions.create(ctx, { objective: 'Test >200 untracked', scope }, 'k-create');
    assert.equal(created.initialBaseline.status, 'observed');
    const revised = missions.revise(ctx, created.missionId, {
      expectedRevision: 0,
      expectedVersion: 0,
      reason: 'initial plan',
      plan: {
        tasks: [{
          id: 't1',
          title: 'Task 1',
          weight: 1,
          dependsOn: [],
          criteria: [{ id: 'c1', description: 'Window file', type: 'technical', check: { kind: 'file_sha256', path: 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/Window.cs', sha256: 'a'.repeat(64) } }]
        }]
      }
    }, 'k-plan');
    assert.equal(revised.plan.baseline.status, 'observed');
    const execd = missions.transition(ctx, created.missionId, {
      expectedRevision: revised.revision,
      targetState: 'executing',
      reason: 'start'
    }, 'k-exec');
    assert.equal(execd.state, 'executing');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Incremental Evolution: eliminates generic Assets/ prefix inflation and ranks related specialists above unrelated ones', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v554-affinity-'));
  try {
    mkdirSync(join(dir, 'docs/magicarchive'), { recursive: true });
    mkdirSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Runtime'), { recursive: true });
    mkdirSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor'), { recursive: true });
    writeFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Runtime/Fragmentos.PixelArtStudio.Runtime.asmdef'), '{"name":"Fragmentos.PixelArtStudio.Runtime"}', 'utf8');
    writeFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/Fragmentos.PixelArtStudio.Editor.asmdef'), '{"name":"Fragmentos.PixelArtStudio.Editor"}', 'utf8');
    writeFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Runtime/PixelArtDocument.cs'), 'public class PixelArtDocument {}', 'utf8');
    writeFileSync(join(dir, 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs'), 'public class PixelArtStudioWindow {}', 'utf8');

    // Catalog mirroring Fragmentos: artifice-combat-vitals has 12 Assets/Fragmentos/* paths (previously scored 60+)
    writeFileSync(join(dir, 'docs/magicarchive/guild-catalog.json'), JSON.stringify({
      version: 1,
      agents: [
        {
          id: 'artifice-combat-vitals',
          title: 'Combat & Vitals',
          role: 'builder',
          description: 'Health, stamina, damage calculation, hitboxes and combat state machines',
          paths: [
            'Assets/Fragmentos/Combat/Damage',
            'Assets/Fragmentos/Combat/Hitboxes',
            'Assets/Fragmentos/Combat/Melee',
            'Assets/Fragmentos/Combat/Ranged',
            'Assets/Fragmentos/Combat/Parry',
            'Assets/Fragmentos/Combat/StatusEffects',
            'Assets/Fragmentos/Vitals/Health',
            'Assets/Fragmentos/Vitals/Stamina',
            'Assets/Fragmentos/Vitals/Mana',
            'Assets/Fragmentos/Vitals/Regen',
            'Assets/Fragmentos/Vitals/Shields',
            'Assets/Fragmentos/Vitals/Death'
          ]
        },
        {
          id: 'artifice-audio-fx',
          title: 'Audio & VFX',
          role: 'builder',
          description: 'Sound banks, spatial audio mixers and particle effects',
          paths: ['Assets/Fragmentos/Audio/Banks', 'Assets/Fragmentos/Audio/Mixers', 'Assets/Fragmentos/VFX/Particles']
        },
        {
          id: 'artifice-editor-visual-tooling',
          title: 'Editor Visual Tooling',
          role: 'builder',
          description: 'Unity EditorWindow tools, custom inspectors, IMGUI/Odin visual tooling and authoring windows',
          paths: ['Assets/Fragmentos/Tools/Inspectors', 'Assets/Fragmentos/Editor/Visual']
        }
      ]
    }, null, 2), 'utf8');

    const db = new DatabaseSync(':memory:');
    applyMigrations(db);
    const projectId = 'project-1111222233334444';
    // No projects row required for proposeIncrementalEvolution

    const proposal = proposeIncrementalEvolution(db, projectId, dir, {
      targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'],
      reason: 'Evaluate PixelArtStudio specialist affinity'
    });

    const ranked = proposal.investigation.scoredSpecialists;
    const editorTooling = ranked.find(s => s.id === 'artifice-editor-visual-tooling');
    const combatVitals = ranked.find(s => s.id === 'artifice-combat-vitals');
    const audioFx = ranked.find(s => s.id === 'artifice-audio-fx');

    assert.ok(editorTooling && combatVitals && audioFx);
    assert.equal(ranked[0].id, 'artifice-editor-visual-tooling', 'Related editor tooling specialist must rank #1');
    assert.ok(editorTooling.score > combatVitals.score, `Expected editor tooling (${editorTooling.score}) > combat vitals (${combatVitals.score})`);
    assert.equal(combatVitals.affinityBreakdown.pathScore, 0, 'Generic Assets/Fragmentos prefixes must not award pathScore');
    assert.equal(combatVitals.score, 0, 'Unrelated runtime combat specialist must score 0 for editor studio');
    assert.equal(audioFx.score, 0, 'Unrelated audio specialist must score 0 for editor studio');
    assert.equal(proposal.alternatives.find(a => a.strategy === 'expand_existing_specialist')?.targetSpecialistId, 'artifice-editor-visual-tooling');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Incremental Evolution: generalizes semantic affinity to non-Unity TypeScript/Node repositories', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-v554-affinity-node-'));
  try {
    mkdirSync(join(dir, 'docs/magicarchive'), { recursive: true });
    mkdirSync(join(dir, 'src/tools/schema-studio'), { recursive: true });
    writeFileSync(join(dir, 'src/tools/schema-studio/SchemaInspectorWindow.ts'), 'export class SchemaInspectorWindow {}', 'utf8');
    writeFileSync(join(dir, 'src/tools/schema-studio/StudioCli.ts'), 'export class StudioCli {}', 'utf8');

    writeFileSync(join(dir, 'docs/magicarchive/guild-catalog.json'), JSON.stringify({
      version: 1,
      agents: [
        {
          id: 'artifice-billing-ledger',
          title: 'Billing & Ledger',
          role: 'builder',
          description: 'Invoices, tax calculation, payment gateways and ledger reconciliation',
          paths: ['src/billing/invoices', 'src/billing/taxes', 'src/billing/stripe', 'src/billing/ledger', 'src/billing/refunds']
        },
        {
          id: 'artifice-dev-tooling',
          title: 'Developer Tooling',
          role: 'builder',
          description: 'CLI tools, schema inspectors and developer studio utilities',
          paths: ['src/tools/cli']
        }
      ]
    }, null, 2), 'utf8');

    const db = new DatabaseSync(':memory:');
    applyMigrations(db);
    const projectId = 'project-5555666677778888';
    // No projects row required for proposeIncrementalEvolution

    const proposal = proposeIncrementalEvolution(db, projectId, dir, {
      targetPaths: ['src/tools/schema-studio'],
      reason: 'Evaluate non-Unity tooling affinity'
    });

    assert.equal(proposal.investigation.scoredSpecialists[0].id, 'artifice-dev-tooling');
    assert.ok(proposal.investigation.scoredSpecialists[0].score > proposal.investigation.scoredSpecialists[1].score);
    assert.equal(proposal.investigation.scoredSpecialists.find(s => s.id === 'artifice-billing-ledger').score, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
