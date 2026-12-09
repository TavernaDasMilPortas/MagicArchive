import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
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

test('M3: capture_learning_proposal persists 3 mission experiences, deduplicates, filters by missionId across sessions, and never auto-promotes', { timeout: 60000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m3-academy-'));
  const data = join(dir, 'data');
  const root = join(dir, 'project');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'Assets'), { recursive: true });

  const git = (...args) => {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  git('init');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'Fixture');
  writeFileSync(join(root, 'Assets', 'Tool.cs'), 'public class Tool {}\n');
  git('add', '.');
  git('commit', '-m', 'init');

  const port = await freePort();
  const pid = 'project-3333444455556666';
  const token = 'e'.repeat(64);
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
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
    const callerSession1 = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });

    const m = await callerSession1.call('create_mission', {
      objective: 'Pixel Art Studio M0+M1',
      scope: { included: ['Assets'], excluded: [] },
      idempotencyKey: 'm3-mission'
    });

    // 1. Capture 3 structured experiences (specialist, skill, grimoire)
    const exp1 = await callerSession1.call('capture_learning_proposal', {
      missionId: m.missionId,
      runId: 'run-pas-m1-01',
      sessionId: 'sess-pas-m1-01',
      targetKind: 'specialist',
      epistemicStatus: 'hypothesis',
      title: 'Dedicated artifice-pixel-art-studio specialist',
      summary: 'Evaluate dedicated specialist for Runtime+Editor PixelArtStudio split.',
      attempt: 'Mapped Assets/Tools/PixelArtStudio during M1',
      errorObserved: 'gap:unmapped-impact raised by analyze_impact',
      rootCause: 'New domain outside existing editor tooling OwnershipScope',
      fixApplied: 'Scoped proposal for incremental evolution',
      reproduction: 'Run analyze_impact on Assets/Tools/PixelArtStudio',
      entityIds: ['artifice-editor-visual-tooling'],
      evidenceRefs: ['analyze_impact:gap:unmapped-impact']
    });
    assert.equal(exp1.state, 'awaiting_review');
    assert.equal(exp1.promotionAuthorized, false);
    assert.equal(exp1.autoPromoted, false);
    assert.equal(exp1.behavioralProof, false);
    assert.equal(exp1.duplicate, false);

    const exp2 = await callerSession1.call('capture_learning_proposal', {
      missionId: m.missionId,
      runId: 'run-pas-m1-01',
      sessionId: 'sess-pas-m1-01',
      targetKind: 'skill',
      epistemicStatus: 'fact',
      title: 'Pure C# core vs UnityEditor/IMGUI separation',
      summary: 'Isolate document, command bus and PNG encoder in pure C# assemblies.',
      attempt: 'Standalone Roslyn csc compilation without Unity 2022',
      errorObserved: 'CS0009 when referencing System.IO.Compression.Native.dll',
      rootCause: 'Native runtime shim passed as metadata reference',
      fixApplied: 'Filtered *Native* DLLs and configured net6.0 runtimeconfig',
      reproduction: 'Compile pure C# classes with Roslyn csc.dll + net6.0',
      entityIds: ['artifice-editor-visual-tooling'],
      evidenceRefs: ['standalone-roslyn:9-passed-0-failed']
    });
    assert.equal(exp2.epistemicStatus, 'fact');

    const exp3 = await callerSession1.call('capture_learning_proposal', {
      missionId: m.missionId,
      runId: 'run-pas-m1-01',
      sessionId: 'sess-pas-m1-01',
      targetKind: 'grimoire',
      epistemicStatus: 'fact',
      title: 'Dual-host #if ODIN_INSPECTOR pattern',
      summary: 'Wrap OdinEditorWindow and OnImGUI under conditional compilation with EditorWindow fallback.',
      evidenceRefs: ['Assets/Tool.cs']
    });
    assert.equal(exp3.targetKind, 'grimoire');

    // Duplicate detection on normalized title/rootCause
    const dup = await callerSession1.call('capture_learning_proposal', {
      missionId: m.missionId,
      targetKind: 'grimoire',
      epistemicStatus: 'fact',
      title: '  Dual-host   #if ODIN_INSPECTOR pattern ',
      summary: 'Duplicate submission check',
      evidenceRefs: ['Assets/Tool.cs']
    });
    assert.equal(dup.duplicate, true);
    assert.equal(dup.proposalId, exp3.proposalId);

    // Negative: fact without evidenceRefs rejected; validated_learning rejected by schema/policy
    await assert.rejects(
      callerSession1.call('capture_learning_proposal', {
        missionId: m.missionId,
        targetKind: 'skill',
        epistemicStatus: 'fact',
        title: 'Fact without evidence',
        summary: 'Should fail',
        evidenceRefs: []
      }),
      /INVALID_INPUT/
    );

    await assert.rejects(
      callerSession1.call('capture_learning_proposal', {
        missionId: m.missionId,
        targetKind: 'skill',
        epistemicStatus: 'validated_learning',
        title: 'Spoofed validation',
        summary: 'Should fail',
        evidenceRefs: ['ref-1']
      }),
      /INVALID_INPUT|POLICY_DENIED/
    );

    // 2. Simulate a LATER session querying learnings for this mission
    const callerSession2 = createCoreToolCaller({ projectId: pid, root, token, port, data }, { configPath, skipCwdDiagnosticCheck: true });
    const filtered = await callerSession2.call('list_learning_curation', { missionId: m.missionId });
    assert.equal(filtered.items.length, 3);
    assert.ok(filtered.items.every(i => i.missionId === m.missionId && i.promotionAuthorized === false && i.autoPromoted === false));

    const onlyGrimoire = await callerSession2.call('list_learning_curation', { missionId: m.missionId, targetKind: 'grimoire' });
    assert.equal(onlyGrimoire.items.length, 1);
    assert.equal(onlyGrimoire.items[0].proposalId, exp3.proposalId);

    // 3. Local user reviews one proposal for staging (still NOT promoted or active)
    const revRes = await fetch(`http://127.0.0.1:${port}/api/v1/learning/curation/review?project=${pid}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        proposalId: exp2.proposalId,
        expectedRevision: exp2.revision,
        expectedRecordHash: exp2.recordHash,
        decision: 'accept_for_staging',
        reason: 'Verified standalone Roslyn workflow'
      })
    });
    assert.equal(revRes.status, 200);
    const reviewed = await revRes.json();
    assert.equal(reviewed.state, 'accepted_for_staging');
    assert.equal(reviewed.promotionAuthorized, false);

    // 4. propose_candidate with both string and array alternatives + missionId
    await callerSession2.call('start_run', { sessionId: 'sess-2', runId: 'run-2', agentDefinitionId: 'guild.archmage', title: 'Academy cand' });
    const cand = await callerSession2.call('propose_candidate', {
      sessionId: 'sess-2',
      runId: 'run-2',
      agentDefinitionId: 'guild.archmage',
      candidate: {
        candidateId: 'cand-m3-skill',
        title: 'Pure C# Roslyn pattern skill',
        reason: 'Reproducible verification without Unity 2022',
        alternatives: ['Keep inline in mission notes', 'Create project rule instead'],
        targetKind: 'skill',
        missionId: m.missionId,
        experienceProposalId: exp2.proposalId
      }
    });
    assert.ok(cand.cursor >= 1);
  } finally {
    srv.kill();
    await once(srv, 'close').catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
});
