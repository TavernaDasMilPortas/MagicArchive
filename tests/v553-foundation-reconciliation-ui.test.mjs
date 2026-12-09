import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  startOrResumeFoundation,
  buildFoundationPreview,
  readFoundationPreviewArtifact,
  approveFoundationProposal,
  materializeFoundation,
  reviseFoundationProposal,
  getFoundationStatus
} from '../packages/project-kit/foundation/ritual.mjs';
import { rollbackFoundationJournal } from '../packages/project-kit/foundation/journal.mjs';
import { rollbackCandidate } from '../packages/project-kit/academy/staging.mjs';
import { hash } from '../packages/domain/index.mjs';
import {
  emptyReconciliationDecisions,
  evaluateApprovalEligibility,
  evaluateMaterializationEligibility,
  invalidateIncompatibleDecisions,
  summarizeReconciliationConsequences
} from '../apps/dashboard/src/components/foundation/reconciliationModel.ts';

const delay = ms => new Promise(r => setTimeout(r, ms));

function makeCleanWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'ma-v553-clean-'));
  mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
  mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
  writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { void Awake() {} }\n');
  writeFileSync(join(root, 'Assets/Scripts/Momo/ManaControl.cs'), 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { public float mana = 10f; }\n');
  writeFileSync(join(root, 'Assets/Editor/MagicArchive/Validator.cs'), 'using UnityEditor;\npublic class Validator { [MenuItem("Tools/V")] public static void Run() {} }\n');
  return root;
}

function makeConflictWorkspace() {
  const root = makeCleanWorkspace();
  mkdirSync(join(root, '.agents/skills/artifice-jogador-habilidades'), { recursive: true });
  mkdirSync(join(root, '.agents/rules'), { recursive: true });
  mkdirSync(join(root, 'docs/magicarchive'), { recursive: true });

  const legacySkillContent = '# Legacy Skill: artifice-jogador-habilidades\nHuman notes preserved here.\n';
  writeFileSync(join(root, '.agents/skills/artifice-jogador-habilidades/SKILL.md'), legacySkillContent);
  writeFileSync(join(root, '.agents/rules/decree-verify-before-close.md'), '# Custom existing decree\n');
  writeFileSync(join(root, 'AGENTS.md'), '# Human Rules\nNever break GUIDs.\n');
  writeFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), JSON.stringify({
    schemaVersion: 1,
    agents: [
      { id: 'artifice-jogador-habilidades', role: 'builder', title: 'Legacy Momo', paths: ['Assets/Scripts/Momo'], lifecycleState: 'active', skillPath: '.agents/skills/artifice-jogador-habilidades/SKILL.md' }
    ]
  }, null, 2));
  writeFileSync(join(root, 'docs/magicarchive/architecture-map.json'), JSON.stringify({
    customArchitectureNote: 'keep-me-human',
    systems: []
  }, null, 2));
  return { root, legacySkillContent };
}

function completeReviewsAndSupersession(db, projectId, root, { withSuperseded = false } = {}) {
  const started = startOrResumeFoundation(db, join(root, '.tmp-data-unused'), projectId, root);
  let session = started.session;
  const reviewEntries = session.proposal.proposedSpecialists.map(sp => ({
    entityId: sp.id,
    status: 'reviewed',
    summary: 'Reviewed with observed evidence',
    scenarios: ['Scenario 1'],
    evidenceRefs: [sp.paths[0].includes('Editor') ? 'Assets/Editor/MagicArchive/Validator.cs' : 'Assets/Scripts/Momo/PlayerCore.cs']
  }));
  session = reviseFoundationProposal(db, projectId, root, {
    baseProposalHash: session.proposal.proposalHash,
    summary: 'Complete semantic reviews',
    evidenceRefs: ['Assets/Scripts/Momo/PlayerCore.cs', 'Assets/Editor/MagicArchive/Validator.cs'],
    semanticReviews: reviewEntries
  });
  if (withSuperseded) {
    const momoSpec = session.proposal.proposedSpecialists.find(s => (s.paths ?? []).some(p => p.includes('Momo'))) ?? session.proposal.proposedSpecialists[0];
    session.proposal.reusedDefinitions = [
      ...(session.proposal.reusedDefinitions ?? []).filter(r => r.id !== 'artifice-jogador-habilidades'),
      {
        id: 'artifice-jogador-habilidades',
        role: 'builder',
        lifecycleState: 'superseded',
        supersededBy: momoSpec.id,
        supersessionRelation: '1:1',
        skillPath: '.agents/skills/artifice-jogador-habilidades/SKILL.md',
        paths: ['Assets/Scripts/Momo']
      }
    ];
    db.prepare('UPDATE foundation_sessions SET body = ? WHERE project_id = ?').run(JSON.stringify(session), projectId);
  }
  return session;
}

test('1. Fundação sem conflitos: exige confirmação das consequências e aprova/materializa separadamente', () => {
  const root = makeCleanWorkspace();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v553-clean-db-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const session = completeReviewsAndSupersession(db, 'proj-clean', root);
    const preview = buildFoundationPreview(root, session);
    assert.equal(preview.hasConflicts, false);

    const decisions = emptyReconciliationDecisions();
    const blockedWithoutConfirm = evaluateApprovalEligibility({
      readOnly: false,
      busy: null,
      jobActive: false,
      guidancePending: false,
      session,
      proposal: session.proposal,
      preview,
      decisions,
      consequencesConfirmed: false
    });
    assert.equal(blockedWithoutConfirm.allowed, false);

    const allowedWithConfirm = evaluateApprovalEligibility({
      readOnly: false,
      busy: null,
      jobActive: false,
      guidancePending: false,
      session,
      proposal: session.proposal,
      preview,
      decisions,
      consequencesConfirmed: true
    });
    assert.equal(allowedWithConfirm.allowed, true);

    const approved = approveFoundationProposal(db, 'proj-clean', {
      projectRoot: root,
      expectedProposalHash: session.proposal.proposalHash,
      expectedVersion: session.proposal.proposalVersion,
      expectedPreviewHash: preview.previewHash,
      reconciliationDecisions: decisions
    });
    assert.equal(approved.stage, 'approval');

    const matBlocked = evaluateMaterializationEligibility({
      readOnly: false,
      busy: null,
      jobActive: false,
      guidancePending: false,
      session: approved,
      proposal: approved.proposal,
      preview,
      materializeConfirmed: false
    });
    assert.equal(matBlocked.allowed, false);

    const matAllowed = evaluateMaterializationEligibility({
      readOnly: false,
      busy: null,
      jobActive: false,
      guidancePending: false,
      session: approved,
      proposal: approved.proposal,
      preview,
      materializeConfirmed: true
    });
    assert.equal(matAllowed.allowed, true);

    const materialized = materializeFoundation(db, dataDir, 'proj-clean', root);
    assert.ok(materialized.materialization.journalOperationId);
    assert.equal(existsSync(join(root, 'docs/magicarchive/guild-catalog.json')), true);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('2 & 5 & 6 & 7 & 9. Conflitos parciais, mudança de hashes, preservação humana, arquivamento reversível e falha/rollback na materialização', () => {
  const { root, legacySkillContent } = makeConflictWorkspace();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v553-recon-db-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const session = completeReviewsAndSupersession(db, 'proj-recon', root, { withSuperseded: true });
    const rawPreview = buildFoundationPreview(root, session);
    assert.equal(rawPreview.hasConflicts, true);
    assert.ok(rawPreview.conflicts.some(c => c.relativePath === 'docs/magicarchive/architecture-map.json'));
    assert.ok(rawPreview.conflicts.some(c => c.relativePath === 'docs/magicarchive/guild-catalog.json'));

    // Partial resolution: only architecture-map.json resolved -> still blocked!
    const partialDecisions = {
      ...emptyReconciliationDecisions(),
      fileDecisions: { 'docs/magicarchive/architecture-map.json': 'preserve_existing' }
    };
    const partialPreview = buildFoundationPreview(root, session, { reconciliationDecisions: partialDecisions });
    assert.equal(partialPreview.hasConflicts, true);
    const partialEligibility = evaluateApprovalEligibility({
      readOnly: false,
      busy: null,
      jobActive: false,
      guidancePending: false,
      session,
      proposal: session.proposal,
      preview: partialPreview,
      decisions: partialDecisions,
      consequencesConfirmed: true
    });
    assert.equal(partialEligibility.allowed, false);
    assert.ok(partialEligibility.reasons.some(r => r.includes('conflito')));

    // Full resolution (non-destructive AGENTS.md kept intact first)
    const fullDecisions = {
      fileDecisions: {
        'docs/magicarchive/architecture-map.json': 'preserve_existing',
        'docs/magicarchive/guild-catalog.json': 'apply_proposed'
      },
      applyAgentsMd: false,
      archiveSupersededSkills: ['artifice-jogador-habilidades'],
      upgradeSkillIds: [],
      upgradeRuleIds: []
    };
    const resolvedPreview = buildFoundationPreview(root, session, { reconciliationDecisions: fullDecisions });
    assert.equal(resolvedPreview.hasConflicts, false);

    // Hash change on disk after reconciliation -> invalidateIncompatibleDecisions removes only changed file
    writeFileSync(join(root, 'docs/magicarchive/architecture-map.json'), JSON.stringify({
      customArchitectureNote: 'keep-me-human-v2',
      systems: []
    }, null, 2));
    const afterDiskChangePreview = buildFoundationPreview(root, session);
    const invDisk = invalidateIncompatibleDecisions(fullDecisions, resolvedPreview, afterDiskChangePreview);
    assert.equal(invDisk.invalidated, true);
    assert.equal(invDisk.reason, 'base_hash_changed');
    assert.deepEqual(invDisk.invalidatedPaths, ['docs/magicarchive/architecture-map.json']);
    assert.equal(invDisk.decisions.fileDecisions['docs/magicarchive/architecture-map.json'], undefined);
    assert.equal(invDisk.decisions.fileDecisions['docs/magicarchive/guild-catalog.json'], 'apply_proposed');

    // Re-confirm with updated disk hash and enable AGENTS.md managed reconciliation (preserving human lines)
    const finalDecisions = {
      ...fullDecisions,
      applyAgentsMd: true,
      upgradeRuleIds: ['decree-verify-before-close']
    };
    const finalPreview = buildFoundationPreview(root, session, { reconciliationDecisions: finalDecisions });
    assert.equal(finalPreview.hasConflicts, false);

    // Approve with finalPreview.previewHash
    const approved = approveFoundationProposal(db, 'proj-recon', {
      projectRoot: root,
      expectedProposalHash: session.proposal.proposalHash,
      expectedVersion: session.proposal.proposalVersion,
      expectedPreviewHash: finalPreview.previewHash,
      reconciliationDecisions: finalDecisions
    });

    // Simulate failure mid-materialization -> safe automatic rollback via journal
    assert.throws(
      () => materializeFoundation(db, dataDir, 'proj-recon', root, {
        _afterWriteFile: (relPath) => {
          if (relPath === 'AGENTS.md') {
            throw new Error('SIMULATED_DISK_FAILURE');
          }
        }
      }),
      /SIMULATED_DISK_FAILURE/
    );
    // After simulated failure, AGENTS.md and guild-catalog.json must remain restored to pre-materialization content
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), '# Human Rules\nNever break GUIDs.\n');
    const catalogBeforeMat = JSON.parse(readFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), 'utf8'));
    assert.equal(catalogBeforeMat.agents[0].id, 'artifice-jogador-habilidades');
    const stAfterFail = getFoundationStatus(db, 'proj-recon');
    assert.equal(stAfterFail.stage, 'rolled_back');

    // Re-approve after safe rollback and materialize cleanly
    const reapproved = approveFoundationProposal(db, 'proj-recon', {
      projectRoot: root,
      expectedProposalHash: session.proposal.proposalHash,
      expectedVersion: session.proposal.proposalVersion,
      expectedPreviewHash: finalPreview.previewHash,
      reconciliationDecisions: finalDecisions
    });
    const mat = materializeFoundation(db, dataDir, 'proj-recon', root);

    // Human content preserved: AGENTS.md keeps '# Human Rules\nNever break GUIDs.' + managed block; architecture-map keeps custom note
    const finalAgents = readFileSync(join(root, 'AGENTS.md'), 'utf8');
    assert.ok(finalAgents.includes('# Human Rules\nNever break GUIDs.'));
    assert.ok(finalAgents.includes('# MagicArchive — Guia Operacional da Guilda'));
    assert.equal(JSON.parse(readFileSync(join(root, 'docs/magicarchive/architecture-map.json'), 'utf8')).customArchitectureNote, 'keep-me-human-v2');
    assert.ok(!readFileSync(join(root, '.agents/rules/decree-verify-before-close.md'), 'utf8').includes('Custom existing decree'));

    // Reversible archiving verified + rollback restores original SKILL.md and AGENTS.md
    assert.equal(existsSync(join(root, '.agents/skills/artifice-jogador-habilidades/SKILL.md')), false);
    const archivedSkill = join(root, 'docs/magicarchive/archived-skills/artifice-jogador-habilidades/SKILL.md');
    const archivedMeta = join(root, 'docs/magicarchive/archived-skills/artifice-jogador-habilidades/metadata.json');
    assert.equal(readFileSync(archivedSkill, 'utf8'), legacySkillContent);
    assert.equal(JSON.parse(readFileSync(archivedMeta, 'utf8')).contentHash, hash(legacySkillContent));
    assert.equal(mat.materialization.archivedLegacySkills.length, 1);

    const rb = rollbackFoundationJournal(dataDir, 'proj-recon', root, mat.materialization.journalOperationId, {
      rollbackAcademyOp: opId => rollbackCandidate(dataDir, 'proj-recon', root, opId, { reason: 'V553 reversible verify', force: false })
    });
    assert.equal(rb.completed, true);
    assert.equal(readFileSync(join(root, '.agents/skills/artifice-jogador-habilidades/SKILL.md'), 'utf8'), legacySkillContent);
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), '# Human Rules\nNever break GUIDs.\n');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('3 & 4 & 8 & 10. Fluxo completo pela interface HTTP nativa do Antigravity, alteração concorrente e fronteira MCP', { timeout: 60000 }, async () => {
  const data = mkdtempSync(join(tmpdir(), 'ma-v553-http-'));
  const { root } = makeConflictWorkspace();
  mkdirSync(join(data, 'projects'), { recursive: true });
  const project = 'project-5530000000000001';
  const agentToken = 'a'.repeat(64);

  const net = createServer();
  net.listen(0, '127.0.0.1');
  await once(net, 'listening');
  const port = net.address().port;
  await new Promise(r => net.close(r));

  writeFileSync(join(data, 'projects', `${project}.json`), JSON.stringify({ data, root, projectId: project, token: agentToken, port }));

  // Seed DB session before launching server (simulating an eligible V5.5.2 proposal ready for approval)
  const seedDb = new DatabaseSync(join(data, 'events.sqlite'));
  applyMigrations(seedDb);
  const seeded = completeReviewsAndSupersession(seedDb, project, root, { withSuperseded: true });
  seedDb.close();

  const proc = spawn(process.execPath, ['apps/local-service/server.mjs'], {
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  proc.stdout.on('data', d => { out += d; });
  proc.stderr.on('data', d => { out += d; });

  try {
    for (let i = 0; i < 150 && !out.includes('http://'); i++) {
      if (proc.exitCode !== null) break;
      await delay(50);
    }
    assert.ok(out.includes('http://'), out);
    const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
    const api = async (path, key, payload) => {
      const sep = path.includes('?') ? '&' : '?';
      const res = await fetch(`http://127.0.0.1:${port}${path}${sep}project=${encodeURIComponent(project)}`, {
        method: payload === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {})
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: AbortSignal.timeout(15000)
      });
      return { status: res.status, body: await res.json() };
    };

    // Boundary check: MCP does not expose approve or materialize
    const mcpSource = readFileSync('packages/mcp-server/index.mjs', 'utf8');
    assert.equal(/approve_foundation|materialize_foundation|\/api\/foundation\/approve|\/api\/foundation\/materialize/.test(mcpSource), false);

    // Non-admin (project agent) token cannot approve or materialize
    assert.equal((await api('/api/foundation/approve', agentToken, { expectedProposalHash: seeded.proposal.proposalHash })).status, 403);
    assert.equal((await api('/api/foundation/materialize', agentToken, {})).status, 403);

    // 1. Native UI loads status + initial preview -> hasConflicts true
    const st1 = await api('/api/foundation/status', adminToken);
    assert.equal(st1.status, 200);
    assert.equal(st1.body.session.qualityReport.foundationSummary.eligibleForApproval, true);

    const prev1 = await api('/api/foundation/preview', adminToken);
    assert.equal(prev1.status, 200);
    assert.equal(prev1.body.hasConflicts, true);

    // Read AGENTS.md full advisory artifact via paginated endpoint even before applyAgentsMd is true
    const agentsPage = await api(
      `/api/foundation/preview/artifact?path=AGENTS.md&expectedProposalHash=${prev1.body.proposalHash}&expectedPreviewHash=${prev1.body.previewHash}&offset=0&limit=80`,
      adminToken
    );
    assert.equal(agentsPage.status, 200);
    assert.ok(agentsPage.body.content.includes('# Human Rules'));

    // 2. User reconciles all conflicts via POST /api/foundation/preview
    const decisions = {
      fileDecisions: {
        'docs/magicarchive/architecture-map.json': 'preserve_existing',
        'docs/magicarchive/guild-catalog.json': 'apply_proposed'
      },
      applyAgentsMd: true,
      archiveSupersededSkills: ['artifice-jogador-habilidades'],
      upgradeSkillIds: [],
      upgradeRuleIds: []
    };
    const prevResolved = await api('/api/foundation/preview', adminToken, { reconciliationDecisions: decisions });
    assert.equal(prevResolved.status, 200);
    assert.equal(prevResolved.body.hasConflicts, false);

    const consequences = summarizeReconciliationConsequences(prevResolved.body, decisions);
    assert.equal(consequences.blockingConflicts.length, 0);
    assert.equal(consequences.agentsMdStatus, 'reconcile_preserving_human');
    assert.equal(consequences.archivedSupersededCount, 1);
    assert.ok(prevResolved.body.files.some(f => f.action === 'archive_superseded_skill'));

    // Read paginated proposed guild-catalog.json bound to the reconciled previewHash
    const catPage1 = await api('/api/foundation/preview/artifact', adminToken, {
      path: 'docs/magicarchive/guild-catalog.json',
      expectedProposalHash: prevResolved.body.proposalHash,
      expectedPreviewHash: prevResolved.body.previewHash,
      offset: 0,
      limit: 60,
      reconciliationDecisions: decisions
    });
    assert.equal(catPage1.status, 200);
    assert.ok(catPage1.body.totalCharacters > 60);
    assert.ok(catPage1.body.nextOffset === 60);

    // 3. Concurrent proposal revision -> invalidates prior decisions and rejects stale hashes on approve
    const revRes = await api('/api/foundation/revise', adminToken, {
      baseProposalHash: prevResolved.body.proposalHash,
      summary: 'Concurrent proposal revision during reconciliation',
      evidenceRefs: ['Assets/Scripts/Momo/PlayerCore.cs', 'Assets/Editor/MagicArchive/Validator.cs'],
      semanticReviews: st1.body.session.proposal.proposedSpecialists.map(sp => ({
        entityId: sp.id,
        status: 'reviewed',
        summary: 'Re-reviewed',
        scenarios: ['Scenario 1'],
        evidenceRefs: [sp.paths[0].includes('Editor') ? 'Assets/Editor/MagicArchive/Validator.cs' : 'Assets/Scripts/Momo/PlayerCore.cs']
      }))
    });
    assert.equal(revRes.status, 200, JSON.stringify(revRes.body));

    const staleApprove = await api('/api/foundation/approve', adminToken, {
      expectedProposalHash: prevResolved.body.proposalHash,
      expectedVersion: prevResolved.body.proposalVersion,
      expectedPreviewHash: prevResolved.body.previewHash,
      reconciliationDecisions: decisions
    });
    assert.notEqual(staleApprove.status, 200);

    const prevV2 = await api('/api/foundation/preview', adminToken);
    assert.notEqual(prevV2.body.proposalHash, prevResolved.body.proposalHash);
    const invProp = invalidateIncompatibleDecisions(decisions, prevResolved.body, prevV2.body);
    assert.equal(invProp.invalidated, true);
    assert.equal(invProp.reason, 'proposal_changed');

    // 4. Reconcile on v2, approve separately, verify no files written yet, then materialize separately
    const prevV2Resolved = await api('/api/foundation/preview', adminToken, { reconciliationDecisions: decisions });
    assert.equal(prevV2Resolved.status, 200);
    assert.equal(prevV2Resolved.body.hasConflicts, false);

    const approveV2 = await api('/api/foundation/approve', adminToken, {
      expectedProposalHash: prevV2Resolved.body.proposalHash,
      expectedVersion: prevV2Resolved.body.proposalVersion,
      expectedPreviewHash: prevV2Resolved.body.previewHash,
      reconciliationDecisions: decisions,
      note: 'Approved via native dashboard contract'
    });
    assert.equal(approveV2.status, 200);
    assert.equal(approveV2.body.stage, 'approval');
    // Still untouched on disk before separate materialization!
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), '# Human Rules\nNever break GUIDs.\n');

    // GET /api/foundation/preview during approval stage reflects the approved previewHash
    const reloadPreviewInApproval = await api('/api/foundation/preview', adminToken);
    assert.equal(reloadPreviewInApproval.status, 200);
    assert.equal(reloadPreviewInApproval.body.previewHash, prevV2Resolved.body.previewHash);

    // Separate materialization
    const matRes = await api('/api/foundation/materialize', adminToken, { reconciliationDecisions: decisions });
    assert.equal(matRes.status, 200);
    assert.ok(matRes.body.materialization.journalOperationId);
    assert.ok(readFileSync(join(root, 'AGENTS.md'), 'utf8').includes('# Human Rules\nNever break GUIDs.'));
    assert.ok(readFileSync(join(root, 'AGENTS.md'), 'utf8').includes('# MagicArchive — Guia Operacional da Guilda'));
    assert.equal(JSON.parse(readFileSync(join(root, 'docs/magicarchive/architecture-map.json'), 'utf8')).customArchitectureNote, 'keep-me-human');
    assert.ok(JSON.parse(readFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), 'utf8')).agents.some(a => a.id !== 'artifice-jogador-habilidades'));
  } finally {
    proc.kill();
    await delay(200);
    rmSync(data, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});
