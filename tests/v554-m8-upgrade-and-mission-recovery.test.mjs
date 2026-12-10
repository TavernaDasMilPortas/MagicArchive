import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../apps/local-service/store.mjs';
import { LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { V6_SCHEMA_TABLES } from '../apps/local-service/migration-v41.mjs';
import { ensureProjectScope } from '../apps/local-service/services/scopes.mjs';
import { createBackup } from '../scripts/backup.mjs';
import { restoreBackup } from '../scripts/restore.mjs';
import { createCoreToolCaller } from '../packages/mcp-server/core-client.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));
const sha256 = s => createHash('sha256').update(s).digest('hex');

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('M8: safely upgrades simulated V5.5.3 (schema v39) DB to current schema, supports verified backup/rollback, and recovers Mission 1 without fabricating history', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m8-upgrade-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  const backupDir = join(dir, 'backup-v39');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime'), { recursive: true });
  mkdirSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor'), { recursive: true });
  mkdirSync(join(root, '.agents', 'skills', 'artifice-editor-visual-tooling'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive', 'dossiers'), { recursive: true });

  const pixelContent = 'public class PixelArtStudioWindow {}\n';
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'PixelArtStudioWindow.cs'), pixelContent);
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Editor', 'Fragmentos.PixelArtStudio.Editor.asmdef'), '{"name":"Fragmentos.PixelArtStudio.Editor"}');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime', 'PixelBufferData.cs'), 'public class PixelBufferData {}\n');
  writeFileSync(join(root, 'Assets', 'Fragmentos', 'Tools', 'PixelArtStudio', 'Runtime', 'Fragmentos.PixelArtStudio.Runtime.asmdef'), '{"name":"Fragmentos.PixelArtStudio.Runtime"}');
  writeFileSync(join(root, '.agents', 'skills', 'artifice-editor-visual-tooling', 'SKILL.md'), '# Existing Editor Tooling\n');
  writeFileSync(join(root, 'docs', 'magicarchive', 'guild-catalog.json'), JSON.stringify({
    schemaVersion: 1,
    agents: [{ id: 'artifice-editor-visual-tooling', title: 'Editor Tooling', role: 'builder', family: 'artifice', paths: ['Assets/Fragmentos/Tools/Editor'], skillPath: '.agents/skills/artifice-editor-visual-tooling/SKILL.md', lifecycleState: 'active' }]
  }, null, 2) + '\n');

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-m', 'pilot-m1-end');

  const port = await freePort();
  const pid = 'project-34b9e9b4209d80f0';
  const mid = '9ed436a8-3560-428b-9cb4-db44109e8e59';
  const sid = 'sess-pas-m1-01';
  const rid = 'run-pas-m1-01';
  const token = 'e'.repeat(64);
  const configPath = join(data, 'projects', `${pid}.json`);
  writeFileSync(configPath, JSON.stringify({ projectId: pid, root, token, port, data }));

  // 1. Seed isolated SQLite database at exact V5.5.3 schema v39 state
  {
    const st = openStore(join(data, 'events.sqlite'));
    st.db.exec('DROP TABLE IF EXISTS learning_experience_proposals; DROP TABLE IF EXISTS foundation_incremental_proposals;');
    for(const table of V6_SCHEMA_TABLES)st.db.exec('DROP TABLE IF EXISTS '+table);
    st.db.prepare('DELETE FROM schema_migrations WHERE version > 39').run();
    st.db.exec('PRAGMA user_version = 39');
    ensureProjectScope(st.db, pid);
    st.db.prepare("INSERT OR IGNORE INTO scopes(scope_id, kind, parent_scope_id) VALUES(?, 'mission', ?)").run(`mission:${mid}`, `project:${pid}`);
    st.db.prepare('INSERT INTO foundation_sessions(project_id, stage, body, updated_at) VALUES(?,?,?,?)').run(
      pid,
      'completed',
      JSON.stringify({
        stage: 'completed',
        proposal: {
          proposalVersion: 6,
          proposalHash: 'b8b26a84e68b16676674455f88c8a883d14ce6244d791a06a391cefe7f70bf2a',
          proposedSpecialists: [{ id: 'artifice-editor-visual-tooling', role: 'builder', paths: ['Assets/Fragmentos/Tools/Editor'] }]
        },
        materialization: {
          materializedDefinitions: [{ id: 'artifice-editor-visual-tooling', version: 1, packageHash: 'c'.repeat(64), targetKind: 'skill' }]
        }
      }),
      '2026-12-08T10:00:00.000Z'
    );
    st.db.prepare("INSERT INTO project_activations(project_id, root_path, status, updated_at) VALUES(?, ?, 'consented_active', ?)").run(pid, root, '2026-12-08T09:00:00.000Z');
    st.db.prepare("INSERT INTO missions(project_id, mission_id, scope_id, parent_id, state, revision, current_plan_version, body) VALUES(?, ?, ?, NULL, 'blocked', 2, NULL, ?)").run(
      pid,
      mid,
      `mission:${mid}`,
      JSON.stringify({
        objective: 'Pixel Art Studio (Fatia M0 + M1)',
        scope: { included: ['Assets/Fragmentos/Tools/PixelArtStudio'], excluded: [] },
        initialBaseline: { status: 'observed', commit: 'a'.repeat(40), dirtyDigest: 'b'.repeat(64) },
        resumeState: 'preparing',
        createdAt: '2026-12-08T10:05:00.000Z',
        updatedAt: '2026-12-08T11:00:00.000Z'
      })
    );
    st.db.prepare("INSERT INTO session_bindings(project_id, session_id, binding_version, mission_id, is_primary, state) VALUES(?, ?, 1, ?, 1, 'active')").run(pid, sid, mid);
    st.db.prepare("INSERT INTO mission_run_links(project_id, session_id, run_id, mission_id, attribution) VALUES(?, ?, ?, ?, 'explicit')").run(pid, sid, rid, mid);
    st.db.prepare('INSERT INTO events(project, scope_id, event_id, body) VALUES(?,?,?,?)').run(
      pid,
      `mission:${mid}`,
      'evt-hist-1',
      JSON.stringify({ schemaVersion: 2, eventId: 'evt-hist-1', eventType: 'mission.created', projectId: pid, missionId: mid, occurredAt: '2026-12-08T10:05:00.000Z', receivedAt: '2026-12-08T10:05:00.000Z', payload: { revision: 0 } })
    );
    st.close();
  }

  // 2. Create verified V5.5.3 backup BEFORE upgrading to the current schema
  const backup = createBackup({ dataDir: data, targetDir: backupDir });
  assert.equal(backup.manifest.files.find(f => f.name === 'events.sqlite').schemaVersion, 39);

  // 3. Upgrade DB to the current schema and verify preservation without fabricating history
  {
    const upgraded = openStore(join(data, 'events.sqlite'));
    assert.equal(upgraded.schemaVersion(), LATEST_SCHEMA_VERSION);
    const fsRow = upgraded.db.prepare('SELECT stage, body FROM foundation_sessions WHERE project_id=?').get(pid);
    assert.equal(fsRow.stage, 'completed');
    assert.equal(JSON.parse(fsRow.body).proposal.proposalVersion, 6);
    const mRow = upgraded.db.prepare('SELECT state, revision, current_plan_version FROM missions WHERE project_id=? AND mission_id=?').get(pid, mid);
    assert.equal(mRow.state, 'blocked');
    assert.equal(mRow.revision, 2);
    assert.equal(mRow.current_plan_version, null);
    upgraded.close();
  }

  // 4. Verify rollback restores exact v39 state on an isolated copy
  const rollbackTarget = join(dir, 'rollback-data');
  mkdirSync(rollbackTarget, { recursive: true });
  const dryRestore = restoreBackup({ backupDir, dataDir: rollbackTarget, confirm: false });
  assert.equal(dryRestore.dryRun, true);
  const appliedRestore = restoreBackup({ backupDir, dataDir: rollbackTarget, confirm: true });
  assert.equal(appliedRestore.restored, true);
  const rbDb = new DatabaseSync(join(rollbackTarget, 'events.sqlite'), { readOnly: true });
  assert.equal(Number(rbDb.prepare('PRAGMA user_version').get().user_version), 39);
  rbDb.close();

  // 5. Boot Core on the upgraded DB and execute full Mission 1 recovery via public MCP/HTTP interfaces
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

    // Step A: Diagnose via resume_mission
    const resumed = await caller.call('resume_mission', { missionId: mid });
    assert.equal(resumed.mission.state, 'blocked');
    assert.equal(resumed.mission.planVersion, null);
    assert.ok(resumed.diagnostics.inconsistencies.some(i => i.code === 'missing_plan_version'));
    assert.ok(resumed.diagnostics.inconsistencies.some(i => i.code === 'mission_blocked'));

    // Step B: Unblock & register retrospective plan (preserving absence of pre-registration)
    let m = await caller.call('transition_mission', {
      missionId: mid,
      expectedRevision: resumed.mission.revision,
      targetState: 'preparing',
      reason: 'Resuming blocked Mission 1 after V5.5.4 upgrade',
      idempotencyKey: 'm8-unblock'
    });
    m = await caller.call('revise_mission_plan', {
      missionId: mid,
      expectedRevision: m.revision,
      expectedVersion: 0,
      reason: 'Retrospective registration of Pixel Art Studio M0+M1 plan',
      retrospective: true,
      idempotencyKey: 'm8-retro-plan',
      plan: {
        tasks: [{
          id: 'pixel-art-m0-m1',
          title: 'Pixel Art Studio M0+M1 Editor & Runtime',
          weight: 1,
          dependsOn: [],
          criteria: [
            { id: 'c-window', description: 'PixelArtStudioWindow.cs present', type: 'technical', check: { kind: 'file_sha256', path: 'Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs', sha256: sha256(pixelContent) } },
            { id: 'c-unity', description: 'Manual Unity 2022.3.41f1 + Odin homologation', type: 'human' }
          ]
        }]
      }
    });
    assert.equal(m.planVersion, 1);
    assert.equal(m.plan.provenance.kind, 'retrospective_recovery');
    assert.equal(m.plan.provenance.preRegistered, false);

    // Step C: Execute, review, verify exact file criterion, mark implemented
    m = await caller.call('transition_mission', { missionId: mid, expectedRevision: m.revision, targetState: 'executing', reason: 'Verify recovered artifacts', idempotencyKey: 'm8-exec' });
    m = await caller.call('transition_mission', { missionId: mid, expectedRevision: m.revision, targetState: 'review', reason: 'Run criterion check', idempotencyKey: 'm8-rev' });
    const chk = await caller.call('check_mission_criterion', { missionId: mid, expectedRevision: m.revision, planVersion: 1, taskId: 'pixel-art-m0-m1', criterionId: 'c-window', idempotencyKey: 'm8-chk' });
    assert.equal(chk.accepted, true);
    m = await caller.call('transition_mission', { missionId: mid, expectedRevision: m.revision, targetState: 'implemented', reason: 'M0+M1 implementation verified, awaiting manual Unity homologation', idempotencyKey: 'm8-impl' });

    // Step D: Submit the 3 candidate learnings from Report B
    for (const [idx, exp] of [
      { targetKind: 'specialist', epistemicStatus: 'hypothesis', title: 'Dedicated artifice-pixel-art-studio specialist', summary: 'Evaluate dedicated specialist for PixelArtStudio Runtime/Editor split.', evidenceRefs: ['analyze_impact:gap:unmapped-impact'] },
      { targetKind: 'skill', epistemicStatus: 'fact', title: 'Pure C# core vs UnityEditor/IMGUI separation', summary: 'Isolate pure C# logic for Roslyn standalone testing.', evidenceRefs: ['standalone-roslyn:9-passed'] },
      { targetKind: 'grimoire', epistemicStatus: 'fact', title: 'Dual-host #if ODIN_INSPECTOR pattern', summary: 'Conditional OdinEditorWindow with native EditorWindow fallback.', evidenceRefs: ['Assets/Fragmentos/Tools/PixelArtStudio/Editor/PixelArtStudioWindow.cs'] }
    ].entries()) {
      const res = await caller.call('capture_learning_proposal', { missionId: mid, runId: rid, sessionId: sid, ...exp, idempotencyKey: `m8-exp-${idx}` });
      assert.equal(res.state, 'awaiting_review');
    }
    const learnings = await caller.call('list_learning_curation', { missionId: mid });
    assert.equal(learnings.items.length, 3);

    // Step E: Propose incremental evolution for PixelArtStudio domain
    const evo = await caller.call('propose_incremental_evolution', {
      targetPaths: ['Assets/Fragmentos/Tools/PixelArtStudio'],
      missionId: mid,
      reason: 'Evaluate PixelArtStudio specialization gap after Mission 1'
    });
    assert.equal(evo.recommendedStrategy, 'create_dedicated_specialist');
    assert.equal(evo.requiresUserApproval, true);

    // Step F: Incorporate manual Unity homologation evidence -> validate -> archive (local_user)
    const manual = await fetch(`http://127.0.0.1:${port}/api/v1/missions/${mid}/manual-evidence?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'm8-manual' },
      body: JSON.stringify({ expectedRevision: m.revision, planVersion: 1, taskId: 'pixel-art-m0-m1', criterionId: 'c-unity', outcome: 'passed', notes: 'Unity 2022.3.41f1 EditMode tests and visual window verified', evidenceRefs: ['unity-2022-manual-qa'] })
    });
    assert.equal(manual.status, 201);
    const manualBody = await manual.json();

    const val = await fetch(`http://127.0.0.1:${port}/api/v1/missions/${mid}/validate?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'm8-val' },
      body: JSON.stringify({ expectedRevision: manualBody.mission.revision, reason: 'Manual Unity homologation completed', evidenceRefs: ['unity-2022-manual-qa'] })
    });
    assert.equal(val.status, 200);
    const validated = await val.json();
    assert.equal(validated.state, 'validated');

    const arch = await fetch(`http://127.0.0.1:${port}/api/v1/missions/${mid}/transitions?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': 'm8-arch' },
      body: JSON.stringify({ expectedRevision: validated.revision, targetState: 'archived', reason: 'Mission 1 closed cleanly' })
    });
    assert.equal(arch.status, 200);
    assert.equal((await arch.json()).state, 'archived');
    assert.equal(existsSync(join(root, '.agents', 'skills', 'artifice-editor-visual-tooling', 'SKILL.md')), true);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
