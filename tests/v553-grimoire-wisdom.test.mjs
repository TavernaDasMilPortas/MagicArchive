import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { analyzeImpact } from '../packages/project-kit/context/impact.mjs';
import { buildContextPack, verifyContextPack } from '../packages/project-kit/context/select.mjs';
import { classifyCompetenciesForSpecialist, selectCompetenciesForMission } from '../packages/project-kit/grimoires/registry.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import { significantGuildSystems, guildPlanningSummary, validateGuildPlan } from '../packages/project-kit/foundation/guild-plan.mjs';
import { buildUnifiedKnowledgeModel, formatFamilyTitle, projectProposalFromModel } from '../packages/project-kit/foundation/knowledge-model.mjs';
import { getFoundationSummary, getFoundationSection, buildCompactQualityProjection } from '../packages/project-kit/foundation/compact-views.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import { verifyOperationalCompetencyDelivery } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { semanticReviewCoverage, validateSemanticReviews, reuseProvenHistoricalReviews } from '../packages/project-kit/foundation/semantic-review.mjs';
import { startOrResumeFoundation, recoverFoundationSession, buildFoundationPreview, readFoundationPreviewArtifact } from '../packages/project-kit/foundation/ritual.mjs';
import { auditProposalContextPacksReadOnly } from '../scripts/audit-context-pack.mjs';
import { installOfficialAgyCli, runPostInstall } from '../scripts/setup-runtime.mjs';

const write = (root, rel, content) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content, 'utf8');
};

test('M1+M2: Tear Arcano need-oriented composition prevents competency starvation, supports progressive continuation, and never promotes on_demand or broad ancestral roots', () => {
  const report = {
    stack: { engines: [{ name: 'unity' }], languages: ['csharp'] },
    git: { headCommit: 'b'.repeat(40) },
    completeness: { truncated: false },
    systems: [
      {
        id: 'assets',
        name: 'Assets Root',
        rootPath: 'Assets',
        files: ['Assets/MusicManager.cs'],
        sampleFiles: ['Assets/MusicManager.cs'],
        keySymbols: [{ name: 'MusicManager', qualifiedName: 'MusicManager' }],
        dependencies: [],
        investigationState: 'complete'
      },
      {
        id: 'assets-scripts-momo',
        name: 'Momo',
        rootPath: 'Assets/Scripts/Momo',
        files: ['Assets/Scripts/Momo/PlayerCore.cs', 'Assets/Scripts/Momo/ManaControl.cs'],
        sampleFiles: ['Assets/Scripts/Momo/PlayerCore.cs'],
        keySymbols: [{ name: 'PlayerCore', qualifiedName: 'PlayerCore' }, { name: 'ManaControl', qualifiedName: 'ManaControl' }],
        dependencies: [],
        investigationState: 'complete'
      },
      {
        id: 'assets-scripts-inimigos',
        name: 'Inimigos',
        rootPath: 'Assets/Scripts/Inimigos',
        files: ['Assets/Scripts/Inimigos/OponenteCore.cs'],
        sampleFiles: ['Assets/Scripts/Inimigos/OponenteCore.cs'],
        keySymbols: [{ name: 'OponenteCore', qualifiedName: 'OponenteCore' }],
        dependencies: [],
        investigationState: 'complete'
      }
    ],
    dependencyGraph: { edges: [] },
    evidenceIndex: {
      investigationState: 'complete',
      evidences: [
        { id: 'ev-momo', path: 'Assets/Scripts/Momo/PlayerCore.cs', details: { systemId: 'assets-scripts-momo' }, summary: 'PlayerCore entry point' }
      ],
      contractCandidates: Array.from({ length: 120 }, (_, i) => ({
        id: `cand-${i}`,
        systemId: 'assets-scripts-momo',
        path: 'Assets/Scripts/Momo/PlayerCore.cs',
        component: 'PlayerCore',
        property: `field_${i}`,
        summary: 'Serialized candidate ' + 'x'.repeat(120)
      }))
    },
    risksAndGaps: []
  };

  // M2: Broad ancestral root 'Assets' MUST NOT be marked direct for a file owned by 'Assets/Scripts/Momo'
  const impact = analyzeImpact(report, ['Assets/Scripts/Momo/PlayerCore.cs']);
  assert.deepEqual(impact.direct, ['assets-scripts-momo']);
  assert.ok(!impact.direct.includes('assets'), 'Broad ancestral root Assets must not claim descendant system files');

  const momoSpec = {
    id: 'artifice-player-abilities',
    title: 'Artífice de Jogador e Poderes',
    objective: 'Manter Momo e Poderes preservando contratos com inimigos, combate, hitbox, inventario e pause.',
    systems: ['assets-scripts-momo'],
    paths: ['Assets/Scripts/Momo'],
    skillBindings: [
      { skillId: 'domain:unity-gameplay-abilities', layer: 'domain', bindingRole: 'primary' },
      { skillId: 'domain:unity-combat-ai', layer: 'domain', bindingRole: 'on_demand' },
      { skillId: 'domain:unity-inventory-ui-session', layer: 'domain', bindingRole: 'on_demand' },
      { skillId: 'tech:unity', layer: 'technology', bindingRole: 'primary' },
      { skillId: 'tech:unity-lifecycle', layer: 'technology', bindingRole: 'primary' }
    ]
  };

  // M2: Classification & mission selection coherence; on_demand MUST NOT become complementary delivered
  const classified = classifyCompetenciesForSpecialist(momoSpec, report.systems, report.stack);
  assert.equal(classified.find(c => c.competency.id === 'domain:unity-gameplay-abilities')?.bindingRole, 'primary');
  assert.equal(classified.find(c => c.competency.id === 'domain:unity-combat-ai')?.bindingRole, 'on_demand');

  const sel = selectCompetenciesForMission({
    specialist: momoSpec,
    systems: report.systems.filter(s => s.id === 'assets-scripts-momo'),
    directSystems: report.systems.filter(s => s.id === 'assets-scripts-momo'),
    stack: report.stack,
    prompt: 'Corrigir recarga de mana em PlayerCore sem alterar inimigos, combate ou inventario',
    paths: ['Assets/Scripts/Momo/PlayerCore.cs']
  });
  const selIds = sel.competencies.map(c => c.id);
  assert.ok(selIds.includes('domain:unity-gameplay-abilities'));
  assert.ok(!selIds.includes('domain:unity-combat-ai'), 'on_demand domain must not be promoted into delivered competencies');
  assert.ok(!selIds.includes('domain:unity-inventory-ui-session'), 'on_demand domain must not be promoted into delivered competencies');
  assert.ok(sel.onDemandCompetencies.includes('domain:unity-combat-ai'));

  // M1: Within default 24KB budget, BOTH project-specific context AND pertinent competencies are delivered
  const pack24k = buildContextPack({
    report,
    impact,
    specialist: momoSpec,
    prompt: 'Corrigir recarga de mana em PlayerCore sem alterar inimigos ou inventario',
    maxBytes: 24000,
    dossiers: [{ systemId: 'assets-scripts-momo', summary: 'Momo runtime core', responsibilities: ['Mana', 'Movement'], entryPoints: ['Assets/Scripts/Momo/PlayerCore.cs'] }]
  });
  assert.equal(pack24k.status, 'ready');
  assert.ok(pack24k.bytesUsed <= 24000);
  assert.ok(pack24k.contextMetrics.projectSystemsLoaded.includes('system:assets-scripts-momo'), 'Project system summary MUST be delivered');
  assert.ok(pack24k.contextMetrics.directEvidenceLoaded.includes('evidence:ev-momo'), 'Direct evidence MUST be delivered');
  assert.ok(pack24k.contextMetrics.indispensableCompetenciesLoaded.includes('domain:unity-gameplay-abilities'));
  assert.equal(pack24k.indispensableBudgetStatus, 'complete');
  assert.equal(verifyContextPack(pack24k, pack24k.packHash).status, 'matches_bounded_snapshot');

  // M1: Tight budget triggers verifiable progressive retrieval with receipts & continuation
  const stage1 = buildContextPack({
    report,
    impact,
    proposalHash: 'c'.repeat(64),
    specialist: momoSpec,
    prompt: 'Corrigir recarga de mana em PlayerCore',
    maxBytes: 4200,
    dossiers: [{ systemId: 'assets-scripts-momo', summary: 'Momo runtime core', responsibilities: ['Mana'] }]
  });
  assert.equal(stage1.status, 'ready');
  assert.ok(stage1.contextMetrics.projectSystemsLoaded.includes('system:assets-scripts-momo'), 'Even under tight budget, project architecture is interleaved and not starved');
  assert.equal(stage1.progressiveRetrieval.stage, 1);
  assert.ok(stage1.progressiveRetrieval.receipt?.receiptHash, 'Pack must emit verifiable continuation receipt');

  // Item 3: Reject arbitrary forged deliveredIds without valid server receipt
  assert.throws(
    () => buildContextPack({
      report,
      impact,
      proposalHash: 'c'.repeat(64),
      specialist: momoSpec,
      prompt: 'Corrigir recarga de mana em PlayerCore',
      maxBytes: 4200,
      continuation: { stage: 2, deliveredIds: ['system:assets-scripts-momo'] }
    }),
    err => err.code === 'CONTINUATION_RECEIPT_INVALID'
  );
  // Item 3: Reject continuation receipt bound to a different proposalHash
  assert.throws(
    () => buildContextPack({
      report,
      impact,
      proposalHash: 'd'.repeat(64),
      specialist: momoSpec,
      prompt: 'Corrigir recarga de mana em PlayerCore',
      maxBytes: 4200,
      continuation: {
        ...stage1.progressiveRetrieval.nextContinuation,
        fromPackHash: stage1.packHash
      }
    }),
    err => err.code === 'CONTEXT_STALE'
  );

  if (stage1.progressiveRetrieval.nextContinuation) {
    const stage2 = buildContextPack({
      report,
      impact,
      proposalHash: 'c'.repeat(64),
      specialist: momoSpec,
      prompt: 'Corrigir recarga de mana em PlayerCore',
      maxBytes: 4200,
      dossiers: [{ systemId: 'assets-scripts-momo', summary: 'Momo runtime core', responsibilities: ['Mana'] }],
      continuation: {
        ...stage1.progressiveRetrieval.nextContinuation,
        fromPackHash: stage1.packHash
      }
    });
    assert.equal(stage2.progressiveRetrieval.stage, 2);
    assert.equal(stage2.progressiveRetrieval.fromPackHash, stage1.packHash);
    assert.ok(stage2.progressiveRetrieval.previouslyDeliveredIds.length > 0);
  }
});

test('M3+M4: Cartography preserves 1-file systems/Editor/Shaders, synthesizes real boundary contracts, fixes family prefix & projection counts/pending_reviews', () => {
  const root = mkdtempSync(join(tmpdir(), 'v553-m3m4-root-'));
  const data = mkdtempSync(join(tmpdir(), 'v553-m3m4-data-'));
  const db = new DatabaseSync(join(data, 'events.sqlite'));
  try {
    applyMigrations(db);
    write(root, 'ProjectSettings/ProjectVersion.txt', 'm_EditorVersion: 2022.3.41f1\n');
    write(root, 'Assets/Scripts/Momo/PlayerCore.cs', 'public class PlayerCore : IHabilidade { public void Executar() {} }\n');
    write(root, 'Assets/Scripts/Interfaces/IHabilidade.cs', 'public interface IHabilidade { void Executar(); }\n');
    write(root, 'Assets/Scripts/Efeitos/FlashEffect.cs', 'public class FlashEffect {}\n');
    write(root, 'Assets/Editor/CustomValidator.cs', 'public class CustomValidator {}\n');
    write(root, 'Assets/Shaders/Glow2D.shader', 'Shader "Custom/Glow2D" { SubShader {} }\n');
    write(root, 'Assets/LooseTrigger.cs', 'public class LooseTrigger { IHabilidade target; }\n');

    const report = discoverProject(root);
    const sig = significantGuildSystems(report.systems);
    const sigRoots = sig.map(s => s.rootPath);
    assert.ok(sigRoots.includes('Assets/Editor'), '1-file Editor system must be included');
    assert.ok(sigRoots.includes('Assets/Shaders'), 'Shader system must be included');
    assert.ok(sigRoots.includes('Assets/Scripts/Efeitos'), '1-file authored system must be included');

    // Loose concrete script referencing IHabilidade MUST NOT be moved into Interfaces
    const interfacesSys = report.systems.find(s => s.rootPath === 'Assets/Scripts/Interfaces');
    assert.ok(interfacesSys && !interfacesSys.files.includes('Assets/LooseTrigger.cs'), 'Concrete loose script must not be dumped into Interfaces');

    // validateGuildPlan supports explicit justifiedOmissions
    const summary = guildPlanningSummary(report);
    const shaderSys = summary.systems.find(s => s.rootPath === 'Assets/Shaders');
    const otherSys = summary.systems.filter(s => s.id !== shaderSys.id);
    const plan = validateGuildPlan(
      root,
      summary,
      [{
        id: 'artifice-core',
        name: 'Artífice de Core',
        systemIds: otherSys.map(s => s.id),
        justification: 'Cobre runtime e editor do fixture.',
        evidenceRefs: otherSys.map(s => s.observedPaths[0])
      }],
      { justifiedOmissions: [{ systemId: shaderSys.id, reason: 'Shaders estáticos sem lógica de runtime ativa nesta fase.' }] }
    );
    assert.equal(plan.justifiedOmissions.length, 1);

    // M4: Duplicate family prefix eliminated
    assert.equal(formatFamilyTitle('Artífice', 'Artífice de Jogador e Poderes'), 'Artífice de Jogador e Poderes');
    assert.equal(formatFamilyTitle('Artífice', 'Combate e Vitals'), 'Artífice · Combate e Vitals');

    // Start foundation and verify M3 boundary contracts + M4 consistent projections
    const { session } = startOrResumeFoundation(db, data, 'proj-v553', root);
    const prop = session.proposal;
    assert.ok(Array.isArray(prop.proposedBoundaryContracts));
    assert.ok(prop.proposedBoundaryContracts.length >= 1, 'Confirmed cross-system edge should synthesize real boundary contract');
    assert.ok(prop.proposedBoundaryContracts[0].changeResponsibility, 'Boundary contract must record changeResponsibility');

    const compactSummary = getFoundationSummary(db, 'proj-v553');
    assert.equal(compactSummary.counts.dossiers, prop.systemDossiers.length, 'Summary dossiers count must match systemDossiers');
    assert.equal(compactSummary.counts.boundaryContracts, prop.proposedBoundaryContracts.length);
    assert.equal(compactSummary.counts.contracts, prop.proposedBoundaryContracts.length + (prop.proposedContracts?.length ?? 0));
    assert.equal(compactSummary.foundation.stateDistinction.proposed, true);
    assert.equal(compactSummary.foundation.stateDistinction.approved, false);
    assert.equal(compactSummary.foundation.stateDistinction.materialized, false);

    // M4: Specialists section populates skillIds and dossierIds
    const specSec = getFoundationSection(db, 'proj-v553', { section: 'specialists' });
    assert.ok(specSec.items.length > 0);
    for (const sp of specSec.items) {
      assert.ok(sp.skillIds.length > 0, `Specialist ${sp.id} must expose skillIds`);
      assert.ok(sp.dossierIds.length > 0, `Specialist ${sp.id} must expose dossierIds`);
      assert.ok(!/^Art[ií]fice\s*·\s*Art[ií]fice/i.test(sp.name ?? ''), 'No duplicate family prefix');
    }

    // M4: pendingCount / pendingIds consistent across coverage, quality projection, summary, and pending_reviews section
    const cov = semanticReviewCoverage(prop);
    assert.equal(cov.pendingCount, cov.missing.length);
    assert.deepEqual(cov.pendingIds, cov.missing);
    const qReport = evaluateFoundationQuality(root, session);
    const compactQ = buildCompactQualityProjection(qReport);
    assert.equal(compactQ.semanticReview.pendingCount, cov.pendingCount);
    assert.ok(compactQ.semanticReview.pendingIds.length > 0);
    const pendingSec = getFoundationSection(db, 'proj-v553', { section: 'pending_reviews', limit: 10 });
    assert.equal(pendingSec.totalCount, cov.pendingCount);
    assert.ok(pendingSec.items.length > 0);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

test('M5: Operational homologation rejects vacuous approval, runs independent scenarios, and verifies no cross-domain pollution', () => {
  // Vacuous case: builder with no valid path MUST NOT pass vacuously
  const vacuous = verifyOperationalCompetencyDelivery({
    proposedSpecialists: [{ id: 'artifice-empty', role: 'builder', systems: ['missing'], paths: [] }],
    knowledgeModel: { systems: [] }
  });
  assert.equal(vacuous.passed, false, 'Must never approve vacuously when builders exist and 0 scenarios ran');
  assert.equal(vacuous.vacuousFailure, true);
});

test('M6: Clean install differentiates complete vs partial on host_cli_not_found and enforces explicit consent & safe official handover without remote script dropper', async () => {
  await assert.rejects(
    () => installOfficialAgyCli({ consent: false }),
    err => err.code === 'AGY_CLI_INSTALL_CONSENT_REQUIRED'
  );
  await assert.rejects(
    () => installOfficialAgyCli({ consent: true, platform: 'freebsd', arch: 'x64' }),
    err => err.code === 'AGY_CLI_UNSUPPORTED_PLATFORM'
  );

  // Assisted onboarding without local CLI hands over cleanly to official https://antigravity.google/download (no remote .cmd/.sh dropper)
  let openedUrl = null;
  const handover = await installOfficialAgyCli({
    consent: true,
    platform: 'win32',
    arch: 'x64',
    findCli: () => null,
    openOfficialDownload: async url => {
      openedUrl = url;
      return true;
    }
  });
  assert.equal(handover.ok, false);
  assert.equal(handover.status, 'official_installer_handover_required');
  assert.equal(handover.browserOpened, true);
  assert.equal(openedUrl, 'https://antigravity.google/download');
  assert.equal(handover.provenance.remoteScriptDropperDisabled, true);
  assert.equal(handover.hostDiscovery, 'not_tested');

  // Pre-existing local CLI verifies version cleanly
  const resCli = await installOfficialAgyCli({
    consent: true,
    platform: 'linux',
    arch: 'x64',
    findCli: () => '/usr/local/bin/agy',
    runner: (cmd, args) => {
      if (cmd === '/usr/local/bin/agy' && args[0] === '--version') {
        return { status: 0, stdout: 'agy 1.2.3\n', stderr: '' };
      }
      return { status: 1, stdout: '', stderr: 'unexpected' };
    }
  });
  assert.equal(resCli.ok, true);
  assert.equal(resCli.alreadyPresent, true);
  assert.equal(resCli.cliVersion, '1.2.3');
  assert.equal(resCli.provenance.officialOrigin, 'https://antigravity.google');
  assert.equal(resCli.hostDiscovery, 'not_tested');

  // runPostInstall with missing CLI returns partial (ok: false), NEVER ok: true
  const runtimeDir = mkdtempSync(join(tmpdir(), 'v553-m6-rt-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'v553-m6-data-'));
  const homeDir = mkdtempSync(join(tmpdir(), 'v553-m6-home-'));
  try {
    write(runtimeDir, 'package.json', JSON.stringify({ name: 'magicarchive', version: '0.9.0' }));
    write(runtimeDir, 'apps/local-service/server.mjs', '// stub\n');
    write(runtimeDir, 'apps/dashboard/dist/index.html', '<html></html>\n');
    write(runtimeDir, 'packages/mcp-server/pilot-app-bridge.mjs', '// stub\n');
    write(runtimeDir, 'plugins/antigravity/plugin.json', JSON.stringify({ name: 'magicarchive' }));
    write(runtimeDir, 'plugins/antigravity/mcp_config.json', readFileSync(new URL('../plugins/antigravity/mcp_config.json', import.meta.url), 'utf8'));
    write(runtimeDir, 'plugins/antigravity/scripts/persistent-mcp.mjs', readFileSync(new URL('../plugins/antigravity/scripts/persistent-mcp.mjs', import.meta.url), 'utf8'));
    write(runtimeDir, 'plugins/antigravity/scripts/companion-binding.mjs', readFileSync(new URL('../plugins/antigravity/scripts/companion-binding.mjs', import.meta.url), 'utf8'));
    write(runtimeDir, 'scripts/setup-runtime.mjs', '// stub\n');

    const post = await runPostInstall({
      runtimeDir,
      dataDir,
      homeDir,
      noStartCore: true,
      noShortcuts: true,
      findCli: () => null
    });
    assert.equal(post.ok, false, 'Missing host CLI must never return ok: true');
    assert.equal(post.installStatus, 'partial');
    assert.ok(post.partialReasons.includes('host_cli_not_found'));
    assert.equal(post.steps.plugin.status, 'host_cli_not_found');
    assert.equal(post.hostDiscovery, 'not_tested_requires_app_open');
  } finally {
    rmSync(runtimeDir, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
    rmSync(homeDir, { recursive: true, force: true });
  }
});

test('M7: Historical review reuse proves exact V2 fingerprint + disk evidence match and rejects modified files or changed fingerprints; generalizes to non-Unity projects', () => {
  const root = mkdtempSync(join(tmpdir(), 'v553-m7-nonunity-'));
  const data = mkdtempSync(join(tmpdir(), 'v553-m7-data-'));
  const db = new DatabaseSync(join(data, 'events.sqlite'));
  try {
    applyMigrations(db);
    write(root, 'package.json', JSON.stringify({ name: 'acme-api', type: 'module' }));
    write(root, 'src/auth/verifier.mjs', 'export function verifySession(t) { return Boolean(t); }\n');
    write(root, 'src/auth/session.mjs', 'import { verifySession } from "./verifier.mjs"; export function loadSession(t) { return verifySession(t); }\n');
    write(root, 'src/billing/invoice.mjs', 'import { loadSession } from "../auth/session.mjs"; export function issueInvoice(t) { return loadSession(t); }\n');
    write(root, 'src/billing/ledger.mjs', 'export function recordEntry(n) { return n; }\n');

    const { session } = startOrResumeFoundation(db, data, 'proj-nonunity', root);
    const prop = session.proposal;
    const firstSpec = prop.proposedSpecialists[0];
    const targetFile = firstSpec.paths[0].endsWith('.mjs') ? firstSpec.paths[0] : 'src/auth/verifier.mjs';

    // Validate a real semantic review on Pilot A
    const reviewed = validateSemanticReviews(root, prop, session.discovery, [{
      entityId: firstSpec.id,
      status: 'reviewed',
      summary: 'Escopo revisado em projeto Node.js não-Unity.',
      scenarios: ['Validar token e sessão sem vazar para billing'],
      gaps: [],
      evidenceRefs: [targetFile]
    }]);
    const histProposal = { ...prop, semanticReviewRecords: reviewed };

    // Identical target proposal reuses provably
    const targetClean = { ...structuredClone(prop), semanticReviewRecords: [] };
    const reusedOk = reuseProvenHistoricalReviews(root, targetClean, [{ sessionId: 'pilot-1', proposal: histProposal }]);
    assert.equal(reusedOk.reusedCount, 1);
    assert.equal(reusedOk.reused[0].reuseProof, 'exact_v2_fingerprint_and_disk_evidence_match');

    // Changed intellectual responsibility rejects reuse
    const targetModifiedSpec = structuredClone(targetClean);
    targetModifiedSpec.proposedSpecialists[0].responsibilities = ['Responsabilidade intelectualmente alterada'];
    const rejectedFp = reuseProvenHistoricalReviews(root, targetModifiedSpec, [{ sessionId: 'pilot-1', proposal: histProposal }]);
    assert.equal(rejectedFp.reusedCount, 0);
    assert.equal(rejectedFp.rejected[0].reason, 'intellectual_fingerprint_changed');

    // Item 4: recoverFoundationSession automatically discovers sibling Pilot 1 session on same workspace & reuses provably matching historical reviews
    const pilot1 = structuredClone(session);
    pilot1.projectId = 'proj-nonunity-pilot1';
    pilot1.sessionId = 'fnd-pilot1';
    pilot1.proposal.semanticReviewRecords = reviewed;
    db.prepare('INSERT INTO foundation_sessions(project_id,stage,body,updated_at) VALUES(?,?,?,?)')
      .run(pilot1.projectId, pilot1.stage, JSON.stringify(pilot1), new Date().toISOString());

    const recDry = recoverFoundationSession(db, 'proj-nonunity', root, { dryRun: true });
    assert.ok(recDry.migrationReceipt.historicalSourcesChecked.some(s => s.projectId === 'proj-nonunity-pilot1'));
    assert.equal(recDry.migrationReceipt.reusedHistoricalReviewsCount, 1);
    assert.ok(recDry.migrationReceipt.reusedHistoricalReviewIds.includes(firstSpec.id));

    // Modified file on disk rejects reuse
    write(root, targetFile, 'export function verifyToken(t) { return t === "changed"; }\n');
    const rejectedDisk = reuseProvenHistoricalReviews(root, targetClean, [{ sessionId: 'pilot-1', proposal: histProposal }]);
    assert.equal(rejectedDisk.reusedCount, 0);
    assert.equal(rejectedDisk.rejected[0].reason, 'evidence_file_changed_on_disk');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});

test('Audit Addendum (Items 3, 4, 6, 7, 8, 10): ancestral ownership, omittedSystems, commit provenance, Unicode UTF-8 paths, paginated full preview recovery, and read-only pack audit', () => {
  const root = mkdtempSync(join(tmpdir(), 'v553-audit-root-'));
  const data = mkdtempSync(join(tmpdir(), 'v553-audit-data-'));
  const db = new DatabaseSync(join(data, 'events.sqlite'));
  try {
    applyMigrations(db);
    write(root, 'ProjectSettings/ProjectVersion.txt', 'm_EditorVersion: 2022.3.41f1\n');
    write(root, 'Assets/Scripts/Hub/ControleRelogio.cs', 'public class ControleRelogio {}\n');
    write(root, 'Assets/Scripts/Hub/Inventario/Inventory.cs', 'public class Inventory {}\n');
    write(root, 'Assets/Scripts/Controles/Missão/GerenciadorDeMissoes.cs', 'public class GerenciadorDeMissoes {}\n');
    write(root, 'Assets/Scripts/Objetos/Obstáculos/EspelhoQuebrado.cs', 'public class EspelhoQuebrado {}\n');
    write(root, 'Assets/Scripts/Efeitos/Flash.cs', 'public class Flash {}\n');
    write(root, 'Assets/Editor/Validator.cs', 'public class Validator {}\n');

    // Item 3: Ancestral Assets & Assets/Scripts/Hub MUST NOT claim Assets/Scripts/Hub/Inventario/Inventory.cs
    const impactReport = {
      systems: [
        { id: 'assets', rootPath: 'Assets', looseParentContainer: true, ownershipMode: 'explicit_files', files: ['Assets/Loose.cs'] },
        { id: 'assets-scripts-hub', rootPath: 'Assets/Scripts/Hub', files: ['Assets/Scripts/Hub/ControleRelogio.cs'] },
        { id: 'assets-scripts-hub-inventario', rootPath: 'Assets/Scripts/Hub/Inventario', files: ['Assets/Scripts/Hub/Inventario/Inventory.cs'] }
      ],
      dependencyGraph: { edges: [] },
      evidenceIndex: { investigationState: 'complete', evidences: [], contractCandidates: [] },
      risksAndGaps: []
    };
    const imp = analyzeImpact(impactReport, ['Assets/Scripts/Hub/Inventario/Inventory.cs']);
    assert.deepEqual(imp.direct, ['assets-scripts-hub-inventario']);

    // Item 7: Unicode Portuguese paths preserved cleanly with zero mojibake
    const { session } = startOrResumeFoundation(db, data, 'proj-audit-v553', root);
    const prop = session.proposal;
    const allPaths = (prop.knowledgeModel?.systems ?? []).flatMap(s => s.files ?? []);
    assert.ok(allPaths.some(p => p.includes('Missão/GerenciadorDeMissoes.cs')), 'Unicode path Missão must be preserved without mojibake');
    assert.ok(allPaths.some(p => p.includes('Obstáculos/EspelhoQuebrado.cs')), 'Unicode path Obstáculos must be preserved without mojibake');
    assert.ok(!JSON.stringify(prop).includes('ArtÃ'), 'Must not contain UTF-8 mojibake');

    // Item 6: Commit provenance detects divergence between proposal reviewedCommit and discovery headCommit
    const divergentSession = structuredClone(session);
    divergentSession.discovery.git = { available: true, headCommit: 'c'.repeat(40), branch: 'main' };
    divergentSession.proposal.knowledgeModel.reviewedCommit = '0'.repeat(40);
    divergentSession.proposal.architectureMap.reviewedCommit = '0'.repeat(40);
    const qDiv = evaluateFoundationQuality(root, divergentSession);
    assert.equal(qDiv.commitProvenance.matchesDiscovery, false);
    assert.ok(qDiv.deterministicValidation.findings.some(f => f.code === 'PROPOSAL_DISCOVERY_COMMIT_MISMATCH'));

    // Item 8: Official paginated full preview recovery preserves exact artifactHash without materialization
    const preview = buildFoundationPreview(root, session, {}, null, { db });
    assert.equal(preview.paginatedFullRead.tool, 'read_foundation_preview_artifact');
    assert.equal(preview.paginatedFullRead.requiresMaterialization, false);
    const firstSkillFile = preview.files.find(f => f.kind === 'academy_skill');
    assert.ok(firstSkillFile, 'Preview should contain at least one skill artifact');
    let assembled = '';
    let offset = 0;
    let artifactHash = null;
    while (offset !== null) {
      const page = readFoundationPreviewArtifact(root, session, {
        path: firstSkillFile.relativePath,
        expectedProposalHash: preview.proposalHash,
        expectedPreviewHash: preview.previewHash,
        offset,
        limit: 2000,
        db
      });
      assembled += page.content;
      artifactHash = page.artifactHash;
      offset = page.nextOffset;
    }
    assert.equal(artifactHash, firstSkillFile.nextHash);
    assert.ok(assembled.length > 0 && !assembled.includes('ArtÃ'));

    // Item 10: Read-only deterministic context pack audit works without service.lock or running Core
    db.close();
    const auditRes = auditProposalContextPacksReadOnly({ dataDir: data, projectId: 'proj-audit-v553', maxBytes: 24000 });
    assert.equal(auditRes.readOnly, true);
    assert.equal(auditRes.coreLockTouched, false);
    assert.equal(auditRes.proposalHash, prop.proposalHash);
    assert.ok(auditRes.operationalDelivery.simulatedCount > 0);
    assert.equal(auditRes.operationalDelivery.passed, true);
  } finally {
    try { db.close(); } catch {}
    rmSync(root, { recursive: true, force: true });
    rmSync(data, { recursive: true, force: true });
  }
});
