import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  startOrResumeFoundation,
  buildFoundationPreview,
  approveFoundationProposal,
  materializeFoundation,
  reviseFoundationProposal
} from '../packages/project-kit/foundation/ritual.mjs';
import { rollbackFoundationJournal } from '../packages/project-kit/foundation/journal.mjs';
import { rollbackCandidate } from '../packages/project-kit/academy/staging.mjs';
import { hash } from '../packages/domain/index.mjs';

function makeReconciliationWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-recon-'));
  mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
  mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
  mkdirSync(join(root, '.agents/skills/artifice-jogador-habilidades'), { recursive: true });
  mkdirSync(join(root, '.agents/rules'), { recursive: true });
  mkdirSync(join(root, 'docs/magicarchive'), { recursive: true });

  writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { void Awake() {} }\n');
  writeFileSync(join(root, 'Assets/Scripts/Momo/ManaControl.cs'), 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { public float mana = 10f; }\n');
  writeFileSync(join(root, 'Assets/Editor/MagicArchive/Validator.cs'), 'using UnityEditor;\npublic class Validator { [MenuItem("Tools/V")] public static void Run() {} }\n');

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
  writeFileSync(join(root, 'docs/magicarchive/architecture-map.json'), JSON.stringify({ customArchitectureNote: 'keep-me', systems: [] }, null, 2));

  return { root, legacySkillContent };
}

test('P0 Host deactivation & reconciliation: differentiates host discovery, prevents silent removal, and materializes exact approved plan', () => {
  const { root, legacySkillContent } = makeReconciliationWorkspace();
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-recondb-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  try {
    const started = startOrResumeFoundation(db, dataDir, 'proj-recon', root);
    let session = started.session;

    // Replace legacy momo specialist with artifice-momo-poderes or ensure Momo specialist exists alongside superseded legacy def
    const momoSpec = session.proposal.proposedSpecialists.find(s => (s.paths ?? []).some(p => p.includes('Momo')));
    const reviewEntries = [];
    for (const sp of session.proposal.proposedSpecialists) {
      const ev = sp.paths[0].includes('Editor') ? 'Assets/Editor/MagicArchive/Validator.cs' : 'Assets/Scripts/Momo/PlayerCore.cs';
      reviewEntries.push({ entityId: sp.id, status: 'reviewed', summary: 'Reviewed', scenarios: ['Scenario 1'], evidenceRefs: [ev] });
    }
    session = reviseFoundationProposal(db, 'proj-recon', root, {
      baseProposalHash: session.proposal.proposalHash,
      summary: 'Replace legacy momo specialist and complete reviews',
      evidenceRefs: ['Assets/Scripts/Momo/PlayerCore.cs', 'Assets/Editor/MagicArchive/Validator.cs'],
      ...(momoSpec && momoSpec.id !== 'artifice-momo-poderes' ? {
        specialistOverrides: [{
          id: momoSpec.id,
          action: 'update',
          title: 'Artífice · Momo e Poderes',
          justification: 'Atualizar especialista Momo preservando continuidade',
          evidence: ['Assets/Scripts/Momo/PlayerCore.cs']
        }]
      } : {}),
      semanticReviews: reviewEntries
    });
    // Mark legacy skill as superseded in reusedDefinitions (matching Fragmentos v12 state) and persist in DB
    session.proposal.reusedDefinitions = [
      ...(session.proposal.reusedDefinitions ?? []).filter(r => r.id !== 'artifice-jogador-habilidades'),
      {
        id: 'artifice-jogador-habilidades',
        role: 'builder',
        lifecycleState: 'superseded',
        supersededBy: (momoSpec ?? session.proposal.proposedSpecialists[0]).id,
        supersessionRelation: '1:1',
        skillPath: '.agents/skills/artifice-jogador-habilidades/SKILL.md',
        paths: ['Assets/Scripts/Momo']
      }
    ];
    db.prepare('UPDATE foundation_sessions SET body = ? WHERE project_id = ?').run(JSON.stringify(session), 'proj-recon');

    // 1. Default preview detects host competition & pending decisions without removing anything
    const rawPreview = buildFoundationPreview(root, session);
    const planItem = rawPreview.reconciliation.legacyDeactivationPlan.find(p => p.entityId === 'artifice-jogador-habilidades');
    assert.ok(planItem, 'Legacy skill on disk must appear in legacyDeactivationPlan');
    assert.equal(planItem.hostCompetitionActive, true);
    assert.equal(planItem.requiresHumanApproval, true);
    assert.equal(planItem.reversible, true);
    assert.equal(planItem.approvedForDeactivation, false);
    assert.equal(planItem.baseHash, hash(legacySkillContent));
    assert.ok(rawPreview.reconciliation.pendingHumanDecisions.some(d => d.relativePath === '.agents/skills/artifice-jogador-habilidades/SKILL.md'));
    assert.ok(rawPreview.reconciliation.pendingHumanDecisions.some(d => d.relativePath === 'AGENTS.md'));

    // 2. Explicit human reconciliation decisions bound to previewHash
    const reconciliationDecisions = {
      archiveSupersededSkills: ['artifice-jogador-habilidades'],
      applyAgentsMd: true,
      fileDecisions: {
        'docs/magicarchive/guild-catalog.json': 'apply_proposed',
        'docs/magicarchive/architecture-map.json': 'preserve_existing',
        '.agents/rules/decree-verify-before-close.md': 'apply_proposed'
      }
    };
    const resolvedPreview = buildFoundationPreview(root, session, { reconciliationDecisions });
    assert.equal(resolvedPreview.hasConflicts, false, 'Resolved conflicts must clear conflict block');

    // Capture exact previewed AGENTS.md & guild-catalog.json bytes
    let previewAgentsText = null;
    let previewCatalogText = null;
    buildFoundationPreview(root, session, { reconciliationDecisions }, { path: 'AGENTS.md', capture: t => { previewAgentsText = t; } });
    buildFoundationPreview(root, session, { reconciliationDecisions }, { path: 'docs/magicarchive/guild-catalog.json', capture: t => { previewCatalogText = t; } });

    approveFoundationProposal(db, 'proj-recon', {
      projectRoot: root,
      expectedProposalHash: session.proposal.proposalHash,
      expectedVersion: session.proposal.proposalVersion,
      expectedPreviewHash: resolvedPreview.previewHash,
      reconciliationDecisions
    });

    const materialized = materializeFoundation(db, dataDir, 'proj-recon', root);

    // Exact bytes materialized match approved preview
    assert.equal(readFileSync(join(root, 'AGENTS.md'), 'utf8'), previewAgentsText);
    assert.equal(readFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), 'utf8'), previewCatalogText);
    // Preserved architecture-map.json remains untouched
    assert.equal(JSON.parse(readFileSync(join(root, 'docs/magicarchive/architecture-map.json'), 'utf8')).customArchitectureNote, 'keep-me');
    // Decree updated via apply_proposed
    assert.ok(!readFileSync(join(root, '.agents/rules/decree-verify-before-close.md'), 'utf8').includes('Custom existing decree'));

    // Superseded skill archived with exact SHA-256 and removed from host discovery path
    assert.equal(existsSync(join(root, '.agents/skills/artifice-jogador-habilidades/SKILL.md')), false);
    const archivedSkillPath = join(root, 'docs/magicarchive/archived-skills/artifice-jogador-habilidades/SKILL.md');
    const archivedMetaPath = join(root, 'docs/magicarchive/archived-skills/artifice-jogador-habilidades/metadata.json');
    assert.equal(existsSync(archivedSkillPath), true);
    assert.equal(existsSync(archivedMetaPath), true);
    assert.equal(readFileSync(archivedSkillPath, 'utf8'), legacySkillContent);
    const meta = JSON.parse(readFileSync(archivedMetaPath, 'utf8'));
    assert.equal(meta.contentHash, hash(legacySkillContent));
    assert.equal(meta.reversible, true);
    assert.equal(materialized.materialization.archivedLegacySkills.length, 1);

    // Rollback restores legacy skill in .agents/skills/ and original AGENTS.md!
    const rb = rollbackFoundationJournal(dataDir, 'proj-recon', root, materialized.materialization.journalOperationId, {
      rollbackAcademyOp: opId => rollbackCandidate(dataDir, 'proj-recon', root, opId, { reason: 'Test rollback', force: false })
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
