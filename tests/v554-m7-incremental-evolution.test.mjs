import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('M7: incremental evolution detects gap:unmapped-impact, compares expand vs dedicated specialist, requires user approval, and preserves unaffected entities', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m7-evo-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, '.agents', 'skills', 'artifice-editor-visual-tooling'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive', 'dossiers'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'EditorVisual'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'SmallHelper'), { recursive: true });

  const untouchedSkillContent = '# Artifice Editor Visual Tooling\nCustom author notes preserved.\n';
  writeFileSync(join(root, '.agents', 'skills', 'artifice-editor-visual-tooling', 'SKILL.md'), untouchedSkillContent);
  writeFileSync(join(root, 'docs', 'magicarchive', 'dossiers', 'editor-visual.md'), '# Editor Visual\n');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'EditorVisual', 'VisualTool.cs'), 'public class VisualTool {}\n');
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
    schemaVersion: 1,
    agents: [
      {
        id: 'artifice-editor-visual-tooling',
        title: 'Editor Visual Tooling',
        role: 'builder',
        family: 'artifice',
        paths: ['Assets/Fragmentos/Tools/EditorVisual'],
        systems: ['editor-visual'],
        dossier: 'docs/magicarchive/dossiers/editor-visual.md',
        skillPath: '.agents/skills/artifice-editor-visual-tooling/SKILL.md',
        lifecycleState: 'active'
      }
    ]
  }, null, 2) + '\n');

  // Newly added PixelArtStudio domain (Runtime + Editor + .asmdef split)
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime', 'Fragmentos.PixelArtStudio.Runtime.asmdef'), '{"name":"Fragmentos.PixelArtStudio.Runtime"}');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime', 'PixelBufferData.cs'), 'public class PixelBufferData {}\n');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime', 'PixelArtDocument.cs'), 'public class PixelArtDocument {}\n');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'Fragmentos.PixelArtStudio.Editor.asmdef'), '{"name":"Fragmentos.PixelArtStudio.Editor","references":["Fragmentos.PixelArtStudio.Runtime"]}');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'PixelArtStudioWindow.cs'), 'using UnityEditor; public class PixelArtStudioWindow : EditorWindow {}\n');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'CommandBus.cs'), 'public class CommandBus {}\n');

  // Trivial 1-file addition
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'SmallHelper', 'Helper.cs'), 'public static class Helper {}\n');

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-7777888899990000';
  const token = 'c'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  // Seed a materialized foundation session covering ONLY EditorVisual
  const { openStore } = await import('../apps/local-service/store.mjs');
  const st = openStore(join(data, 'events.sqlite'));
  try {
    st.db.prepare('INSERT INTO foundation_sessions(project_id, stage, body, updated_at) VALUES(?,?,?,?)').run(
      pid,
      'completed',
      JSON.stringify({
        stage: 'completed',
        discovery: {
          systems: [{ id: 'editor-visual', rootPath: 'Assets/Fragmentos/Tools/EditorVisual', files: ['Assets/Fragmentos/Tools/EditorVisual/VisualTool.cs'], dependencies: [] }],
          dependencyGraph: { edges: [] },
          completeness: { truncated: false },
          evidenceIndex: { investigationState: 'complete' }
        },
        proposal: {
          proposalVersion: 1,
          proposalHash: 'a'.repeat(64),
          proposedSpecialists: [{ id: 'artifice-editor-visual-tooling', role: 'builder', paths: ['Assets/Fragmentos/Tools/EditorVisual'] }]
        },
        materialization: {
          materializedDefinitions: [{ id: 'artifice-editor-visual-tooling', version: 1, packageHash: 'b'.repeat(64), targetKind: 'skill' }]
        }
      }),
      new Date().toISOString()
    );
  } finally {
    st.close();
  }

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert.ok(out.includes('http://'), out);
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
    const caller = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });

    // 1. Trivial 1-file domain recommends expanding existing specialist (never auto-creates per folder)
    const trivialEvo = await caller.call('propose_incremental_evolution', {
      targetPaths: ['Assets/Fragmentos/Tools/SmallHelper'],
      reason: 'Evaluate 1-file helper folder'
    });
    assert.equal(trivialEvo.recommendedStrategy, 'expand_existing_specialist');
    assert.equal(trivialEvo.requiresUserApproval, true);
    assert.equal(trivialEvo.autoMaterialized, false);

    // 2. PixelArtStudio Runtime+Editor domain recommends dedicated specialist with comparative alternatives
    const pixelEvo = await caller.call('propose_incremental_evolution', {
      targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'],
      reason: 'New Runtime + Editor Pixel Art Studio domain detected via gap:unmapped-impact'
    });
    assert.equal(pixelEvo.recommendedStrategy, 'create_dedicated_specialist');
    assert.equal(pixelEvo.alternatives.length, 2);
    assert.equal(pixelEvo.investigation.hasRuntimeEditorSplit, true);
    assert.ok(pixelEvo.investigation.asmdefs.length >= 2);
    assert.equal(pixelEvo.investigation.closestExistingSpecialist.id, 'artifice-editor-visual-tooling');
    assert.equal(existsSync(join(root, '.agents', 'skills', 'artifice-pixel-art-studio', 'SKILL.md')), false);

    const listed = await caller.call('list_incremental_evolutions', { state: 'proposed' });
    assert.equal(listed.items.length, 2);

    // 3. Agent cannot self-approve/apply incremental evolution
    const agentApply = await fetch(`http://127.0.0.1:${port}/api/foundation/evolution/apply?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ evolutionId: pixelEvo.evolutionId, expectedHash: pixelEvo.proposalHash })
    });
    assert.equal(agentApply.status, 403);

    // 4. Local user approves & applies ONLY the localized delta
    const userApply = await fetch(`http://127.0.0.1:${port}/api/foundation/evolution/apply?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ evolutionId: pixelEvo.evolutionId, expectedHash: pixelEvo.proposalHash })
    });
    assert.equal(userApply.status, 200);
    const applied = await userApply.json();
    assert.equal(applied.state, 'applied');
    assert.ok(existsSync(join(root, '.agents', 'skills', 'artifice-pixel-art-studio', 'SKILL.md')));
    assert.ok(existsSync(join(root, 'docs', 'magicarchive', 'dossiers', 'pixel-art-studio.md')));

    // Unaffected existing specialist preserved byte-for-byte!
    assert.equal(readFileSync(join(root, '.agents', 'skills', 'artifice-editor-visual-tooling', 'SKILL.md'), 'utf8'), untouchedSkillContent);

    // Catalog now lists both specialists
    const catalog = await caller.call('get_catalog', {});
    assert.ok(catalog.agents.some(a => a.id === 'artifice-editor-visual-tooling'));
    assert.ok(catalog.agents.some(a => a.id === 'artifice-pixel-art-studio'));

    // Oracle impact no longer flags gap:unmapped-impact for PixelArtStudio
    const impactAfter = await caller.call('analyze_impact', { paths: ['Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs'] });
    assert.equal(impactAfter.impact.gaps.some(g => g.id === 'gap:unmapped-impact'), false);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
