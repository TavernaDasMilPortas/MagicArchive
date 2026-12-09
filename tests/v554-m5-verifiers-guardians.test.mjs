import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';
import { registerExternalRunner } from '../packages/project-kit/checkers/runner.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('M5: sugerir_verificadores produces recommendedScope strictly compatible with executar_verificador, 6-state verdicts, and distinct guild.guardian vs guardiao-*', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m5-verifiers-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor'), { recursive: true });
  mkdirSync(join(root, 'docs'), { recursive: true });
  mkdirSync(join(root, '.agents', 'skills', 'guardiao-unity-contratos'), { recursive: true });

  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'PixelArtStudioWindow.cs'), 'public class PixelArtStudioWindow {}\n');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'PixelArtStudioWindow.cs.meta'), 'fileFormatVersion: 2\nguid: 11112222333344445555666677778888\n');
  writeFileSync(join(root, '.agents', 'skills', 'guardiao-unity-contratos', 'SKILL.md'), '# Guardiao\n');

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
  const pid = 'project-5555666677778888';
  const token = 'a'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: configPath, MAGICARCHIVE_UPDATE_BOOT: '' };
  const srv = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 100 && !out.includes('http://'); i++) await delay(50);
    assert.ok(out.includes('http://'), out);
    const caller = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });

    // 1. Suggest checkers for PixelArtStudio path with closing:true
    const suggestions = await caller.call('sugerir_verificadores', {
      paths: ['Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs'],
      detailed: true,
      closing: true
    });
    assert.ok(Array.isArray(suggestions) && suggestions.length >= 6);

    for (const rec of suggestions) {
      assert.ok(Array.isArray(rec.allowedRoots));
      assert.ok(Array.isArray(rec.recommendedScope));
      assert.ok(Array.isArray(rec.prerequisites));
      assert.ok(typeof rec.knownLimitations === 'string' && rec.knownLimitations.length > 0);
      assert.ok(typeof rec.evidenceKind === 'string' && rec.evidenceKind.length > 0);
      assert.ok(rec.executionConstraints?.readOnly === true);
      assert.ok(['applicable', 'not_applicable', 'prerequisite_missing'].includes(rec.applicabilityStatus));

      // Executing EVERY suggested checker with its recommendedScope MUST NEVER produce SCOPE_OUTSIDE_ALLOWED_ROOTS
      const res = await caller.call('executar_verificador', {
        id: rec.checkerId,
        scope: rec.recommendedScope
      });
      assert.equal(
        res.findings?.some(f => f.code === 'SCOPE_OUTSIDE_ALLOWED_ROOTS'),
        false,
        `${rec.checkerId} failed SCOPE_OUTSIDE_ALLOWED_ROOTS with recommendedScope ${JSON.stringify(rec.recommendedScope)}`
      );
      assert.ok(['passed', 'failed', 'not_executed', 'not_applicable', 'blocked_by_dependency', 'partial_coverage'].includes(res.verdict));

      if (rec.checkerId === 'regression-incidents' || rec.checkerId === 'unity-contract-json') {
        assert.equal(rec.applicabilityStatus, 'not_applicable');
        assert.equal(res.status, 'not_executed');
        assert.equal(res.verdict, 'not_applicable');
      }
    }

    // 2. Verify partial_coverage & blocked_by_dependency verdicts via runner directly
    const { runChecker } = await import('../packages/project-kit/checkers/runner.mjs');
    registerExternalRunner('node:test-partial', () => ({ status: 'passed', partialCoverage: true, findings: [], limitations: ['Partial scan'] }));
    const { registerChecker } = await import('../packages/project-kit/checkers/registry.mjs');
    registerChecker({ checkerId: 'test-partial', version: 1, description: 'test', category: 'test', applicability: ['docs'], inputSchema: {}, allowedRoots: ['docs'], defaultScope: ['docs'], prerequisites: [], knownLimitations: '', evidenceKind: 'test', runner: 'node:test-partial', timeoutMs: 1000, sideEffects: 'read-only', requiredCapabilities: ['node'], outputSchema: 'magicarchive.checker.result.v1' });
    const partialRes = await runChecker(root, 'test-partial', { scope: ['docs'] });
    assert.equal(partialRes.verdict, 'partial_coverage');

    const unityBlocked = await runChecker(root, 'unity-editor-compile', { scope: ['Assets'] });
    assert.equal(unityBlocked.status, 'not_executed');
    assert.equal(unityBlocked.verdict, 'blocked_by_dependency');

    // 3. Seed a foundation session with guild.guardian (universal) + guardiao-unity-contratos (materialized skill)
    const { openStore } = await import('../apps/local-service/store.mjs');
    const st = openStore(join(data, 'events.sqlite'));
    try {
      const session = {
        stage: 'completed',
        proposal: {
          proposalVersion: 1,
          proposalHash: 'a'.repeat(64),
          universalCore: [{ id: 'guild.guardian', role: 'checker', executionMode: 'service_checker_role', hostAvailability: 'local_service_allowlisted' }],
          proposedSpecialists: [{ id: 'guardiao-unity-contratos', role: 'checker', executionMode: 'skill_reference_only' }]
        },
        approval: { approvedSpecialists: ['guardiao-unity-contratos'] },
        materialization: { materializedDefinitions: [{ id: 'guardiao-unity-contratos', version: 1, packageHash: 'b'.repeat(64), targetKind: 'skill' }] },
        activation: { confirmations: [{ id: 'guardiao-unity-contratos', confirmedVersion: 1, confirmedHash: 'b'.repeat(64), hostType: 'skill', skillConfirmedInHost: true }] }
      };
      st.db.prepare('INSERT OR REPLACE INTO foundation_sessions(project_id, stage, body, updated_at) VALUES(?,?,?,?)')
        .run(pid, 'completed', JSON.stringify(session), new Date().toISOString());
    } finally {
      st.close();
    }

    const snap = await caller.call('get_mission', {});
    const guildGuardian = snap.entityEvidence.find(e => e.entityId === 'guild.guardian');
    const projectGuardian = snap.entityEvidence.find(e => e.entityId === 'guardiao-unity-contratos');
    assert.ok(guildGuardian, 'guild.guardian missing in entityEvidence');
    assert.ok(projectGuardian, 'guardiao-unity-contratos missing in entityEvidence');
    assert.equal(guildGuardian.entityRole, 'universal_service_protocol');
    assert.equal(guildGuardian.discoveryMechanism, 'local_service_allowlisted');
    assert.equal(guildGuardian.hostDiscovered.confirmed, null);
    assert.equal(guildGuardian.hostDiscovered.status, 'not_applicable_built_in_protocol');

    assert.equal(projectGuardian.entityRole, 'project_guardian_skill');
    assert.equal(projectGuardian.discoveryMechanism, 'host_skill_manifest');
    assert.equal(projectGuardian.hostDiscovered.confirmed, true);
    assert.deepEqual(projectGuardian.relatedProtocols, ['guild.guardian']);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
