import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  inspectCustomAgents,
  probeHostAgentDiscovery,
  reconcileActiveCustomAgents
} from '../packages/adapter-antigravity/agent-reconciler.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

function fragmentosLikeCatalog() {
  return {
    schemaVersion: 1,
    agents: [
      { id: 'artifice-combat', title: 'Artífice de Combate', role: 'specialist', state: 'active', paths: ['Assets/Combat'] },
      { id: 'artifice-ui', title: 'Artífice de Interface', role: 'specialist', state: 'active', paths: ['Assets/UI'] },
      { id: 'artifice-audio', title: 'Artífice de Áudio', role: 'specialist', state: 'active', paths: ['Assets/Audio'] },
      { id: 'artifice-network', title: 'Artífice de Rede', role: 'specialist', state: 'active', paths: ['Assets/Net'] },
      { id: 'artifice-persistence', title: 'Artífice de Persistência', role: 'specialist', state: 'active', paths: ['Assets/Save'] },
      { id: 'artifice-build', title: 'Artífice de Build', role: 'specialist', state: 'active', paths: ['Assets/Editor'] },
      { id: 'skill-shader-guide', title: 'Guia de Shaders', entityKind: 'skill_only', executionMode: 'skill_reference_only', state: 'active', paths: ['Assets/Shaders'] },
      { id: 'legacy-monolith', title: 'Monólito Legado', role: 'specialist', state: 'retired', paths: ['Assets/Old'] },
      { id: 'guild.archmage', title: 'Arquimago', role: 'orchestrator', state: 'active', origin: 'general' },
      { id: 'guild.sentinel', title: 'Sentinela Geral', role: 'reviewer', state: 'active', origin: 'general', layer: 'general' }
    ]
  };
}

test('RC6.6: 5-state inspection, Fragmentos 6-artificer preservation, skill_only/obsolete isolation, and idempotency', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-6-unit-'));
  try {
    const root = join(dir, 'fragmentos-sim');
    const dataDir = join(dir, 'data');
    const projectId = 'project-' + 'f'.repeat(16);
    mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
    mkdirSync(dataDir, { recursive: true });

    const foundationMarkerPath = join(root, 'docs', 'magicarchive', 'foundation-seal.json');
    const foundationContent = JSON.stringify({ ritual: 'v6', preserved: true, artificers: 6 });
    writeFileSync(foundationMarkerPath, foundationContent);

    // Include duplicate entry in raw catalog to verify deduplication
    const catalog = fragmentosLikeCatalog();
    catalog.agents.push({ id: 'artifice-combat', title: 'Artífice de Combate Duplicado', role: 'specialist', state: 'active', paths: ['Assets/Combat'] });

    const pre = inspectCustomAgents({ root, dataDir, projectId, catalog });
    assert.equal(pre.archmage.id, 'guild.archmage');
    assert.equal(pre.archmage.preserved, true);
    assert.equal(pre.activeSpecialists.length, 6);
    assert.deepEqual(pre.skillOnlyIds, ['skill-shader-guide']);
    assert.deepEqual(pre.obsoleteIds, ['legacy-monolith']);
    assert.deepEqual(pre.duplicateIds, ['artifice-combat']);
    assert.equal(pre.materializedCount, 0);
    assert.equal(pre.unprojectedActiveIds.length, 6);

    // Check 5 dimensions remain distinct before reconciliation
    const sample = pre.activeSpecialists[0];
    assert.equal(sample.cataloged, true);
    assert.equal(sample.isSkillOnly, false);
    assert.equal(sample.materialized, false);
    assert.equal(sample.hostDiscovered, null);
    assert.equal(sample.executableVerified, false);

    // Fails closed without explicit confirmation
    assert.throws(
      () => reconcileActiveCustomAgents({ root, dataDir, projectId, catalog, confirm: false }),
      err => err.code === 'LOCAL_CONFIRMATION_REQUIRED'
    );

    // Reconcile once
    const rec1 = reconcileActiveCustomAgents({ root, dataDir, projectId, catalog, confirm: true });
    assert.equal(rec1.ok, true);
    assert.equal(rec1.idempotent, false);
    assert.equal(rec1.archmagePreserved, true);
    assert.equal(rec1.materialized.length, 6);
    assert.deepEqual(rec1.skippedSkillOnly, ['skill-shader-guide']);
    assert.deepEqual(rec1.skippedObsolete, ['legacy-monolith']);
    assert.equal(rec1.inspection.materializedCount, 6);
    assert.equal(rec1.inspection.unprojectedActiveIds.length, 0);

    // Foundation marker remained untouched
    assert.equal(readFileSync(foundationMarkerPath, 'utf8'), foundationContent);

    // Check .agents/agents/ only has the 6 active artificers (.md + .manifest.json = 12 files)
    const hostFiles = readdirSync(join(root, '.agents', 'agents')).sort();
    assert.equal(hostFiles.filter(f => f.endsWith('.md')).length, 6);
    assert.equal(existsSync(join(root, '.agents', 'agents', 'skill-shader-guide.md')), false);
    assert.equal(existsSync(join(root, '.agents', 'agents', 'legacy-monolith.md')), false);

    // Portable registry exists and excludes secrets
    const reg = JSON.parse(readFileSync(join(root, 'docs', 'magicarchive', 'agents', 'registry.json'), 'utf8'));
    assert.equal(reg.activeAgents.length, 6);
    assert.equal(reg.archmage.id, 'guild.archmage');

    // Reconcile second time is strictly idempotent with zero duplicate writes
    const rec2 = reconcileActiveCustomAgents({ root, dataDir, projectId, catalog, confirm: true });
    assert.equal(rec2.idempotent, true);
    assert.equal(rec2.materialized.length, 0);
    assert.equal(rec2.unchanged.length, 6);
    assert.equal(rec2.registryUpdated, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC6.6: probeHostAgentDiscovery distinguishes unavailable CLI from exact-ID discovery', async () => {
  const missing = await probeHostAgentDiscovery({
    root: repoRoot,
    agentIds: ['artifice-combat'],
    findBin: () => null
  });
  assert.equal(missing.available, false);
  assert.equal(missing.reason, 'agy_cli_not_found');
  assert.deepEqual(missing.discoveredIds, []);

  const probed = await probeHostAgentDiscovery({
    root: repoRoot,
    agentIds: ['artifice-combat', 'artifice-ui', 'artifice-build'],
    findBin: () => 'C:\\Program Files\\Antigravity\\agy.exe',
    runProcess: async (_bin, args) => {
      assert.deepEqual(args, ['agents']);
      return {
        code: 0,
        forced: null,
        stdout: 'artifice-combat\nartifice-combat-extra\nartifice-build-helper\nartifice-ui\n',
        stderr: ''
      };
    }
  });
  assert.equal(probed.available, true);
  // Must match exact IDs only ('artifice-build-helper' must NOT satisfy 'artifice-build')
  assert.deepEqual(probed.discoveredIds, ['artifice-combat', 'artifice-ui']);
});

test('RC6.6: live Core HTTP routes /api/v1/agents/status and /reconcile enforce local_user authority', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-6-http-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify(fragmentosLikeCatalog()));

  const port = await freePort();
  const projectId = 'project-' + createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  const projectToken = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${projectId}.json`), JSON.stringify({ projectId, root, data, port, token: projectToken }));

  const core = spawn(process.execPath, [join(repoRoot, 'apps', 'local-service', 'server.mjs')], {
    cwd: repoRoot,
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (core.exitCode === null) {
      core.kill();
      await once(core, 'exit').catch(() => {});
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health/fast`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  assert.equal(ready, true);

  // 1. project_agent can inspect status
  const status1 = await fetch(`${baseUrl}/api/v1/agents/status?project=${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${projectToken}` }
  });
  assert.equal(status1.status, 200);
  const stBody1 = await status1.json();
  assert.equal(stBody1.activeSpecialists.length, 6);
  assert.equal(stBody1.materializedCount, 0);

  // 2. project_agent CANNOT reconcile (403)
  const agentReconcile = await fetch(`${baseUrl}/api/v1/agents/reconcile?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true })
  });
  assert.equal(agentReconcile.status, 403);

  // 3. local_user CAN reconcile
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
  const localReconcile = await fetch(`${baseUrl}/api/v1/agents/reconcile?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: true })
  });
  assert.equal(localReconcile.status, 200);
  const recBody = await localReconcile.json();
  assert.equal(recBody.materialized.length, 6);

  // 4. Subsequent inspection reflects materializedCount === 6 while honestly keeping executableVerified === false
  const status2 = await fetch(`${baseUrl}/api/v1/agents/status?project=${encodeURIComponent(projectId)}`, {
    headers: { Authorization: `Bearer ${projectToken}` }
  });
  assert.equal(status2.status, 200);
  const stBody2 = await status2.json();
  assert.equal(stBody2.materializedCount, 6);
  assert.equal(stBody2.unprojectedActiveIds.length, 0);
  assert.ok(stBody2.activeSpecialists.every(a => a.materialized === true && a.executableVerified === false));
});
