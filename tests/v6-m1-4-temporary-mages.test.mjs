import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../apps/local-service/store.mjs';
import { openTemporaryMages } from '../apps/local-service/services/temporary-mages.mjs';
import { assembleDynamicTeam, buildAgentDefinition } from '../packages/domain/mages.mjs';

test('M1.4: temporary mage enforces bounded scope/budget, preserves experiences after archive, and requires local_user gate for ascension', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-m14-temp-'));
  const data = join(dir, 'data');
  mkdirSync(data, { recursive: true });
  const store = openStore(join(data, 'events.sqlite'));
  const pid = 'project-m14temp00001';
  const userCtx = { kind: 'local_user', principalId: 'local-user', projectId: pid };
  const agentCtx = { kind: 'project_agent', principalId: `agent:${pid}`, projectId: pid };

  try {
    const tempSvc = openTemporaryMages(store.db);

    // Rejects catch-all root
    assert.throws(
      () => tempSvc.spawn(agentCtx, {
        missionId: 'm-1',
        paths: ['Assets'],
        budget: { maxTasks: 2, maxRuns: 1 },
        reason: 'Too broad'
      }),
      err => err.code === 'INVALID_INPUT'
    );

    // Spawn bounded temporary mage with parent genealogy
    const t1 = tempSvc.spawn(agentCtx, {
      temporaryId: 'temp-shader-helper',
      missionId: 'm-1',
      role: 'specialist',
      paths: ['Assets/Shaders/Water'],
      competencies: ['urp-water'],
      budget: { maxTasks: 3, maxRuns: 2, expiresAt: null },
      parentDefinitionId: 'artifice-shaders',
      reason: 'One-off water shader migration'
    });
    assert.equal(t1.state, 'active');
    assert.equal(t1.lifecycleKind, 'temporary');
    assert.equal(t1.promotionAuthorized, false);
    assert.equal(t1.genealogy.parentDefinitionId, 'artifice-shaders');

    // Cannot propose ascension without recorded experience
    assert.throws(
      () => tempSvc.proposeAscension(agentCtx, {
        temporaryId: t1.temporaryId,
        expectedRevision: t1.revision,
        targetPermanentId: 'artifice-water-shader',
        reason: 'No experience yet',
        evidenceRefs: ['ref-1']
      }),
      err => err.code === 'INSUFFICIENT_EVIDENCE'
    );

    // Record experience -> archive WITHOUT promotion -> experience & genealogy survive!
    tempSvc.recordExperience(agentCtx, {
      temporaryId: t1.temporaryId,
      runId: 'run-1',
      summary: 'Isolated HLSL include fix for URP 14',
      evidenceRefs: ['test:water-compile-ok']
    });

    const archived = tempSvc.archive(agentCtx, {
      temporaryId: t1.temporaryId,
      expectedRevision: t1.revision,
      reason: 'Mission complete, no permanent specialist needed'
    });
    assert.equal(archived.state, 'archived');
    assert.equal(archived.lease.state, 'released');
    assert.equal(archived.experiences.length, 1);
    assert.equal(archived.genealogy.parentDefinitionId, 'artifice-shaders');

    // Second temporary mage proposes ascension -> agent cannot self-approve -> local_user approves!
    const t2 = tempSvc.spawn(agentCtx, {
      temporaryId: 'temp-pixel-export',
      missionId: 'm-2',
      paths: ['Assets/Tools/PixelExport'],
      competencies: ['png-export'],
      budget: { maxTasks: 4, maxRuns: 2 },
      reason: 'Reusable pixel exporter'
    });
    tempSvc.recordExperience(agentCtx, {
      temporaryId: t2.temporaryId,
      runId: 'run-2',
      summary: 'Deterministic CRC32 PNG writer verified',
      evidenceRefs: ['roslyn:6-passed']
    });
    const proposed = tempSvc.proposeAscension(agentCtx, {
      temporaryId: t2.temporaryId,
      expectedRevision: t2.revision,
      targetPermanentId: 'artifice-pixel-export',
      reason: 'Repeated need across missions',
      evidenceRefs: ['roslyn:6-passed']
    });
    assert.equal(proposed.state, 'ascension_proposed');
    assert.equal(proposed.promotionAuthorized, false);

    assert.throws(
      () => tempSvc.approveAscension(agentCtx, {
        temporaryId: t2.temporaryId,
        expectedRevision: proposed.revision,
        reason: 'Agent bypass attempt'
      }),
      err => err.code === 'POLICY_DENIED'
    );

    const promoted = tempSvc.approveAscension(userCtx, {
      temporaryId: t2.temporaryId,
      expectedRevision: proposed.revision,
      reason: 'Creator approved permanent ascension'
    });
    assert.equal(promoted.state, 'ascension_approved');
    assert.equal(promoted.promotionAuthorized, false);
    assert.equal(promoted.genealogy.promotedToPermanentId, null);
    assert.equal(promoted.ascensionApproval.targetPermanentId, 'artifice-pixel-export');
    assert.equal(promoted.experiences.length, 1);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test('M1.4: dynamic team assembly justifies specialist reuse, flags competency gaps, and avoids redundant permanent agents', () => {
  const pid = 'project-m14team00001';
  const uiSkill = {
    id: 'artifice-ui',
    scope: 'project',
    projectId: pid,
    version: 2,
    entityKind: 'skill_only',
    executionMode: 'skill_reference_only',
    paths: ['Assets/UI'],
    competencies: ['imgui', 'ui-toolkit']
  };
  uiSkill.definition = buildAgentDefinition(uiSkill, { projectId: pid });

  const team = assembleDynamicTeam({
    projectId: pid,
    catalogEntries: [uiSkill],
    tasks: [
      { taskId: 't1', paths: ['Assets/UI/Panel.cs'], requiredCompetencies: ['imgui'] },
      { taskId: 't2', paths: ['Assets/UI/Toolbar.cs'], requiredCompetencies: ['ui-toolkit'] },
      { taskId: 't3', paths: ['Assets/Networking/Sync.cs'], requiredCompetencies: ['netcode'] }
    ],
    hostCustomAgentsVerified: false
  });

  assert.equal(team.assignments.length, 2);
  assert.equal(team.assignments[0].selectedMode, 'skill_reference_only');
  assert.equal(team.assignments[1].reusedExistingSpecialist, true);
  assert.equal(team.competencyGaps.length, 1);
  assert.equal(team.competencyGaps[0].taskId, 't3');
  assert.equal(team.competencyGaps[0].recommendation, 'spawn_temporary_mage');
  assert.equal(team.noRedundantPermanentCreated, true);
});
