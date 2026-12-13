import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleRc6AuxPaneHydrate } from '../packages/mcp-server/rc6-apps.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.10: full natural mission lifecycle from request through adjustments, homologation, learning capture, archive, and Git sync', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-10-e2e-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
  mkdirSync(join(root, 'src', 'ui'), { recursive: true });
  writeFileSync(join(root, 'src', 'ui', 'panel.ts'), 'export const panel = true;\n');
  writeFileSync(
    join(root, 'docs', 'magicarchive', 'guild-catalog.json'),
    JSON.stringify({
      schemaVersion: 1,
      agents: [
        { id: 'artifice-ui', title: 'Artífice UI', role: 'specialist', state: 'active', paths: ['src/ui'] },
        { id: 'artifice-audio', title: 'Artífice Audio', role: 'specialist', state: 'active', paths: ['src/audio'] }
      ]
    })
  );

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
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

  // 1. User sends a natural request -> Arquimago starts mission automatically (no pre-diagnostic prompts)
  const startRes = await fetch(`${baseUrl}/api/v1/rc6/missions/natural-start?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idempotencyKey: 'e2e-nat-1',
      objective: 'Melhorar contraste e hierarquia visual do painel UI',
      scope: { included: ['src/ui'], excluded: [] },
      tasks: [
        { id: 'design', writeScope: [] },
        { id: 'implement', dependsOn: ['design'], writeScope: ['src/ui'] }
      ],
      isNewProject: true
    })
  });
  assert.equal(startRes.status, 200);
  const started = await startRes.json();
  const missionId = started.mission.missionId;
  assert.ok(missionId);
  assert.equal(started.archmage.preserved, true);
  assert.deepEqual(started.selectedSpecialists.map(s => s.id), ['artifice-ui']);
  assert.equal(started.wavePlan.waves.length, 2);
  assert.equal(started.unityStatus.blockingMissions, false);
  assert.equal(started.gitPolicy.enabled, true);
  assert.equal(started.pendingInteraction.kind, 'mission_approval');
  assert.equal(started.deskProgress.stage, 'awaiting_approval');

  // Verify Aux Pane Mesa do Arquimago reflects the active mission cleanly
  const callCoreApi = async (path, body) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await res.json();
    if (!res.ok) throw Error(j.error?.message || j.error || String(res.status));
    return j;
  };
  const hydrated = await handleRc6AuxPaneHydrate(
    { expectedProjectId: projectId, tab: 'desk' },
    { projectId, projectLabel: 'E2EProj', projects: [{ projectId, label: 'E2EProj' }], callCoreApi }
  );
  assert.equal(hydrated.structuredContent.mission.missionId, missionId);

  // 2. Present homologation Inline Chat card (NIC-01) -> user requests adjustments on SAME mission
  const homo1Res = await fetch(`${baseUrl}/api/v1/rc6/missions/homologation?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missionId,
      idempotencyKey: 'e2e-homo-1',
      summary: 'Alteração aplicada em src/ui/panel.ts',
      verificationEvidence: ['tsc --noEmit exit 0']
    })
  });
  assert.equal(homo1Res.status, 200);
  const homo1 = await homo1Res.json();
  assert.equal(homo1.nic01.mustBeLastToolCall, true);
  assert.equal(homo1.deskProgress.stage, 'awaiting_homologation');

  // User submits adjustment request
  const adjRes = await fetch(`${baseUrl}/api/v1/interactions/${encodeURIComponent(homo1.interaction.interactionId)}/submit?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      decision: 'rejected',
      note: '[Ajustes solicitados] Aumentar contraste do botão primário',
      expectedRevision: 1,
      expectedProposalHash: homo1.interaction.proposalHash,
      source: 'mcp_app_ui'
    })
  });
  assert.equal(adjRes.status, 200);

  // Resume detects adjustments on EXACT same missionId without forcing user to restart context
  const resumeAdjRes = await fetch(`${baseUrl}/api/v1/rc6/missions/resume?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ missionId, interactionId: homo1.interaction.interactionId })
  });
  assert.equal(resumeAdjRes.status, 200);
  const resumeAdj = await resumeAdjRes.json();
  assert.equal(resumeAdj.sameMissionPreserved, true);
  assert.equal(resumeAdj.missionId, missionId);
  assert.equal(resumeAdj.resumeAction, 'apply_adjustments_same_mission');
  assert.match(resumeAdj.adjustmentNote, /Aumentar contraste/);

  // 3. Re-present homologation after adjustment -> user authorizes locally
  const homo2Res = await fetch(`${baseUrl}/api/v1/rc6/missions/homologation?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missionId,
      idempotencyKey: 'e2e-homo-2',
      summary: 'Contraste ajustado conforme pedido na mesma missão.',
      verificationEvidence: ['ui visual verified']
    })
  });
  assert.equal(homo2Res.status, 200);
  const homo2 = await homo2Res.json();

  const authHomoRes = await fetch(`${baseUrl}/api/v1/interactions/${encodeURIComponent(homo2.interaction.interactionId)}/authorize?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      decision: 'approved',
      expectedRevision: 1,
      expectedProposalHash: homo2.interaction.proposalHash
    })
  });
  assert.equal(authHomoRes.status, 200);

  // 4. Archive & capture knowledge + Git library export
  // project_agent blocked from archiving (403)
  const agentArchive = await fetch(`${baseUrl}/api/v1/rc6/missions/archive?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ missionId, interactionId: homo2.interaction.interactionId })
  });
  assert.equal(agentArchive.status, 403);

  // local_user archives cleanly, captures knowledge & experience, and exports portable Git library
  const archiveRes = await fetch(`${baseUrl}/api/v1/rc6/missions/archive?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      missionId,
      interactionId: homo2.interaction.interactionId,
      learnedKnowledge: [{ id: 'k-contrast', topic: 'Design System', rule: 'Contraste >= 4.5:1 no botão primário' }],
      missionExperience: { id: 'exp-' + missionId, outcome: 'homologated_after_adjustment' },
      isNewProject: true
    })
  });
  assert.equal(archiveRes.status, 200);
  const archived = await archiveRes.json();
  assert.equal(archived.archived, true);
  assert.equal(archived.homologationConsumed, true);
  assert.equal(archived.knowledgeCapturedCount, 1);
  assert.equal(archived.gitLibrarySync.exported, true);
  assert.equal(archived.deskProgress.percent, 100);

  const exportedKnowledge = JSON.parse(readFileSync(join(root, 'docs', 'magicarchive', 'library', 'knowledge.json'), 'utf8'));
  assert.equal(exportedKnowledge.items[0].id, 'k-contrast');

  // Replay archive with consumed homologation fails cleanly (409)
  const replayArchive = await fetch(`${baseUrl}/api/v1/rc6/missions/archive?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ missionId, interactionId: homo2.interaction.interactionId })
  });
  assert.equal(replayArchive.status, 409);
});
