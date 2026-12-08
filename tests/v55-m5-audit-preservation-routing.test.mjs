import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { createUnityRegressionFixture } from './helpers/v55-fixtures.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import {
  buildUnifiedKnowledgeModel,
  projectProposalFromModel,
  applyModelRevision
} from '../packages/project-kit/foundation/knowledge-model.mjs';
import {
  retainSemanticReviews,
  computeTransitiveReviewImpact
} from '../packages/project-kit/foundation/semantic-review.mjs';
import {
  FOUR_REVIEW_AXES,
  buildFourAxisReconciliationView,
  reconcilePreviousProposalBatch
} from '../packages/project-kit/foundation/previous-proposal-review.mjs';
import { operationalEntityRubric } from '../packages/project-kit/foundation/operational-rubric.mjs';
import { simulateFoundationRouting } from '../packages/project-kit/foundation/routing-simulator.mjs';
import { openRiskRegistry } from '../packages/project-kit/foundation/risk-registry.mjs';
import { hash } from '../packages/domain/index.mjs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { startOrResumeFoundation } from '../packages/project-kit/foundation/ritual.mjs';

test('M5: schema v37 creates foundation_risks and foundation_entity_fingerprints tables', () => {
  assert.ok(LATEST_SCHEMA_VERSION >= 37);
  const dataDir = mkdtempSync(join(tmpdir(), 'v55-m5-schema-'));
  let db;
  try {
    db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    const ver = applyMigrations(db);
    assert.ok(ver >= 37);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
    assert.ok(tables.includes('foundation_risks'));
    assert.ok(tables.includes('foundation_entity_fingerprints'));
  } finally {
    db?.close?.();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M5: partial paths patch preserves authored objective/skill refinements and retains unrelated semantic reviews (P22, P38)', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m5-preserve-'));
  createUnityRegressionFixture(root);
  try {
    // Add an independent leaf system (Settings) not depended upon by Audio/Social
    mkdirSync(join(root, 'Assets/Scripts/Audio'), { recursive: true });
    writeFileSync(join(root, 'Assets/Scripts/Audio/AudioMixer.cs'), 'namespace Game.Audio { public class AudioMixer { public void Play() {} } }\n');
    writeFileSync(join(root, 'Assets/Scripts/Audio/SoundBank.cs'), 'namespace Game.Audio { public class SoundBank { } }\n');

    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    const baseModel = buildUnifiedKnowledgeModel(discovery, { agents: [], skills: [] }, { projectRoot: root });
    const audioSpec = baseModel.specialists.find(s => s.paths.some(p => p.includes('Audio')));
    const settingsSpec = baseModel.specialists.find(s => s.paths.some(p => p.includes('Settings') || p.includes('Inventory')));
    assert.ok(audioSpec && settingsSpec && audioSpec.id !== settingsSpec.id);

    // 1. Author rich objective + skill steps on Audio spec
    const customObjective = 'Authored immutable objective for Audio domain';
    const customProcedure = ['Step 1: Verify AudioMixer bus routing', 'Step 2: Validate SoundBank clip refs'];
    const authoredModel = applyModelRevision(baseModel, {
      specialistOverrides: [{
        id: audioSpec.id,
        action: 'update',
        objective: customObjective,
        procedure: customProcedure,
        justification: 'Authorial specialization',
        evidence: ['Assets/Scripts/Audio/AudioMixer.cs']
      }]
    });

    const baseProposal = projectProposalFromModel(authoredModel);
    baseProposal.semanticReviewRecords = authoredModel.specialists.map(s => ({
      entityId: s.id,
      status: 'reviewed',
      summary: `Reviewed ${s.id}`,
      scenarios: ['Scenario 1', 'Scenario 2'],
      evidenceRefs: s.paths
    }));

    // 2. Patch ONLY paths of audioSpec (without re-specifying objective or procedure)
    const patchedModel = applyModelRevision(authoredModel, {
      specialistOverrides: [{
        id: audioSpec.id,
        action: 'update',
        paths: ['Assets/Scripts/Audio', 'Assets/Data'],
        justification: 'Narrow/expand audio path scope',
        evidence: ['Assets/Scripts/Audio/AudioMixer.cs']
      }]
    });
    const patchedProposal = projectProposalFromModel(patchedModel);

    const updatedAudioSpec = patchedModel.specialists.find(s => s.id === audioSpec.id);
    const updatedAudioSkill = patchedModel.skills.find(s => s.id === audioSpec.id);
    assert.equal(updatedAudioSpec.objective, customObjective, 'Paths patch must not clobber authored specialist objective');
    assert.deepEqual(updatedAudioSkill.procedure, customProcedure, 'Paths patch must not discard authored skill procedure');

    const retained = retainSemanticReviews(baseProposal, patchedProposal);
    assert.ok(retained.retained.some(r => r.entityId === settingsSpec.id), 'Unrelated specialist review must stay retained');
    assert.ok(retained.invalidated.includes(audioSpec.id), 'Modified specialist review must be selectively invalidated');

    const impact = computeTransitiveReviewImpact(baseProposal, patchedProposal, [audioSpec.id]);
    assert.ok(impact.transitiveInvalidated.includes(audioSpec.id));
    assert.ok(impact.graph.nodes.length >= 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M5: 4-axis previous-proposal reconciliation and atomic CAS batch reconcile (P26, P36)', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'v55-m5-prev-'));
  let db;
  try {
    db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    assert.deepEqual(FOUR_REVIEW_AXES, ['scope', 'competencies', 'contracts', 'verification']);

    const archiveId = 'arch-1';
    const priorRecords = [
      { entityId: 'artifice-combat', status: 'reviewed', summary: 'Old combat', scenarios: ['A'], evidenceRefs: ['Assets/Combat/A.cs'], evidenceHashes: { 'Assets/Combat/A.cs': '1'.repeat(64) } },
      { entityId: 'artifice-ui', status: 'reviewed', summary: 'Old ui', scenarios: ['B'], evidenceRefs: ['Assets/UI/B.cs'], evidenceHashes: { 'Assets/UI/B.cs': '2'.repeat(64) } }
    ];
    const priorProposal = { proposalHash: 'p-old', semanticReviewRecords: priorRecords };
    db.prepare('INSERT INTO foundation_learning_archives(project_id, archive_id, body) VALUES(?, ?, ?)').run(
      'proj-m5',
      archiveId,
      JSON.stringify({ archiveId, previousSession: { proposal: priorProposal } })
    );

    const session = {
      projectId: 'proj-m5',
      stage: 'composition',
      previousProposalArchiveId: archiveId,
      proposal: {
        proposalHash: 'p-new',
        semanticReviewRecords: []
      }
    };

    const viewBefore = buildFourAxisReconciliationView(db, session);
    assert.equal(viewBefore.required, true);
    assert.equal(viewBefore.axes.scope.status, 'pending_review');

    const d = x => hash(JSON.stringify(x));
    const res = reconcilePreviousProposalBatch(db, session, [
      {
        expectedProposalHash: 'p-new',
        expectedArchiveHash: viewBefore.axes ? hash(JSON.stringify({ archiveId, previousSession: { proposal: priorProposal } })) : '',
        reviews: [{ entityId: 'artifice-combat', recordHash: d(priorRecords[0]), disposition: 'historical_only', reason: 'Keep history for audit' }]
      },
      {
        expectedProposalHash: 'p-new',
        expectedArchiveHash: hash(JSON.stringify({ archiveId, previousSession: { proposal: priorProposal } })),
        reviews: [{ entityId: 'artifice-ui', recordHash: d(priorRecords[1]), disposition: 'historical_only', reason: 'Legacy UI retired' }]
      }
    ]);
    assert.equal(res.batchCount, 2);
    assert.equal(res.review.reviews.length, 2);
    assert.equal(res.axes.contracts.status, 'reconciled');

    // Stale CAS hash rejects atomically
    assert.throws(() => reconcilePreviousProposalBatch(db, session, [{
      expectedProposalHash: 'p-wrong',
      expectedArchiveHash: hash(JSON.stringify({ archiveId, previousSession: { proposal: priorProposal } })),
      reviews: []
    }]), /PREVIOUS_PROPOSAL_REVIEW_CHANGED/);
  } finally {
    db?.close?.();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M5: weighted 0-10 operational rubric (>=85/100) and >=90% routing simulator accuracy with Council escalation (P34)', () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m5-rubric-'));
  createUnityRegressionFixture(root);
  try {
    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    const model = buildUnifiedKnowledgeModel(discovery, { agents: [], skills: [] }, { projectRoot: root });
    const proposal = projectProposalFromModel(model);

    const rubric = operationalEntityRubric(proposal);
    assert.equal(rubric.weightedBreakdown.scopePrecision.weight, 25);
    assert.equal(rubric.weightedBreakdown.competencyDepth.weight, 25);
    assert.equal(rubric.weightedBreakdown.contractRigor.weight, 20);
    assert.equal(rubric.weightedBreakdown.verificationCoverage.weight, 15);
    assert.equal(rubric.weightedBreakdown.routingClarity.weight, 10);
    assert.equal(rubric.weightedBreakdown.roleCompleteness.weight, 5);
    assert.ok(rubric.weightedScore >= 85, `Expected rubric >=85, got ${rubric.weightedScore}`);
    assert.equal(rubric.rubricPassed, true);

    // Eliminatory blocker fails rubric
    const brokenProposal = structuredClone(proposal);
    brokenProposal.knowledgeModel.boundaryContracts = [{
      id: 'sec-leak',
      claimRole: 'security_risk',
      producer: { path: 'Assets/Scripts/Combat/CombatController.cs' },
      consumer: { path: 'Assets/Scripts/Inventory/InventoryService.cs' }
    }];
    const brokenRubric = operationalEntityRubric(brokenProposal);
    assert.equal(brokenRubric.rubricPassed, false);
    assert.ok(brokenRubric.eliminatoryBlockers.length >= 1);

    // Routing simulation with held-out prompts
    const combatSpec = proposal.proposedSpecialists.find(s => s.paths.some(p => p.includes('Combat')));
    const invSpec = proposal.proposedSpecialists.find(s => s.paths.some(p => p.includes('Inventory')));
    assert.ok(combatSpec && invSpec);
    const sim = simulateFoundationRouting(proposal, [
      { id: 'c1', prompt: 'Fix damage cooldown calculation in Assets/Scripts/Combat/CombatController.cs', expectedOwnerId: combatSpec.id, ambiguous: false },
      { id: 'c2', prompt: 'Prevent negative stack count inside Assets/Scripts/Inventory/InventoryService.cs', expectedOwnerId: invSpec.id, ambiguous: false },
      { id: 'c3', prompt: 'Update CombatController and InventoryService shared item equip contract', expectedEscalation: 'guild.council', ambiguous: true }
    ]);
    assert.ok(sim.unambiguousAccuracy >= 0.9, `Accuracy ${sim.unambiguousAccuracy} < 0.9`);
    assert.equal(sim.passed, true);
    assert.equal(sim.escalationCount, 1);

    // Independent natural-language (path-free) + escalation routing cases
    const autoSim = simulateFoundationRouting(proposal);
    assert.ok(autoSim.byCategory.natural_domain_request?.total >= 2);
    assert.ok(autoSim.byCategory.cross_domain_collaboration?.matched >= 1);
    assert.ok(autoSim.byCategory.ambiguous_generic?.matched >= 1);
    assert.ok(autoSim.byCategory.out_of_scope?.matched >= 1);
    assert.equal(autoSim.passed, true);
    assert.ok(autoSim.escalationAccuracy >= 0.9);

    // Missing Council -> escalation fails -> routing MUST fail even if unambiguous cases match 100%
    const noCouncilProp = structuredClone(proposal);
    noCouncilProp.universalCore = [];
    if (noCouncilProp.knowledgeModel) noCouncilProp.knowledgeModel.universalCore = [];
    const failedEsc = simulateFoundationRouting(noCouncilProp, [
      { id: 'u1', prompt: 'Modify damage logic in Assets/Scripts/Combat/CombatController.cs', expectedOwnerId: combatSpec.id, ambiguous: false },
      { id: 'e1', prompt: 'Coordinate CombatController and InventoryService shared contract', expectedEscalation: 'guild.council', ambiguous: true }
    ]);
    assert.equal(failedEsc.unambiguousAccuracy, 1);
    assert.equal(failedEsc.escalationAccuracy, 0);
    assert.equal(failedEsc.passed, false);

    // Generic boilerplate skill & incoherent dossier drop intellectual scores below 85/100 while separating behavioral/human review
    const shallowProp = structuredClone(proposal);
    const firstSk = shallowProp.proposedSkills.find(sk => sk.id === combatSpec.id);
    firstSk.procedure = ['Seguir boas praticas gerais', 'Verificar tudo'];
    firstSk.concreteScenarios = [
      { situation: 'Editar geral', validAction: 'Manter codigo limpo', invalidAction: 'Alterar sem ver' },
      { situation: 'Outro ajuste', validAction: 'Seguir boas praticas', invalidAction: 'Quebrar fluxo' }
    ];
    firstSk.whenNotToUse = ['Geral'];
    const intRubric = operationalEntityRubric(shallowProp);
    assert.equal(intRubric.intellectualAssessment.certifiesIntellectualQuality, false);
    assert.equal(intRubric.behavioralQuality.runtimeProof, 'not_inferred');
    assert.ok(intRubric.intellectualAssessment.findings.some(f => f.code === 'V55_GENERIC_SKILL_BOILERPLATE'));
    assert.ok(intRubric.weightedScore < 85, `Expected generic boilerplate proposal < 85, got ${intRubric.weightedScore}`);
    assert.equal(intRubric.rubricPassed, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('M5: persistent RiskRegistry (secret redaction + lifecycle) and HTTP endpoints simulate-routing & risks', async () => {
  const root = mkdtempSync(join(tmpdir(), 'v55-m5-srv-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'v55-m5-srv-data-'));
  createUnityRegressionFixture(root);

  const sock = createServer();
  sock.listen(0, '127.0.0.1');
  await once(sock, 'listening');
  const port = sock.address().port;
  await new Promise(r => sock.close(r));

  const projectId = 'project-1111222233334444';
  const token = 'c'.repeat(64);
  mkdirSync(join(dataDir, 'projects'), { recursive: true });
  const cfgPath = join(dataDir, 'projects', `${projectId}.json`);
  writeFileSync(cfgPath, JSON.stringify({ data: dataDir, root, projectId, token, port }));

  let db;
  let srvProc;
  let out = '';
  try {
    db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    const rr = openRiskRegistry(db);

    const added = rr.upsertRisk(projectId, {
      severity: 'high',
      category: 'security',
      title: 'Auth token exposure',
      summary: 'Token leaked in log Bearer secretToken12345',
      evidenceRefs: ['Assets/Scripts/Combat/CombatController.cs']
    });
    assert.ok(!added.summary.includes('secretToken12345'));
    assert.ok(added.summary.includes('[REDACTED_SECRET]'));

    assert.throws(() => rr.transitionRisk(projectId, added.riskId, { state: 'accepted_with_rationale' }), /requires explicit rationale/);
    const accepted = rr.transitionRisk(projectId, added.riskId, {
      state: 'accepted_with_rationale',
      rationale: 'Accepted in local dev profile only'
    });
    assert.equal(accepted.state, 'accepted_with_rationale');

    // Start foundation so simulate-routing has a proposal
    const discovery = discoverProject(root, { useCache: false, pageSize: 100 });
    startOrResumeFoundation(db, dataDir, projectId, root, {
      rootScopes: discovery.systems
        .filter(s => s.rootPath !== '.' && s.sampleFiles?.length)
        .map(s => ({ path: s.rootPath, classification: 'authored_candidate', reason: 'fixture', evidenceRefs: [s.sampleFiles[0]] }))
    });
    db.close();
    db = null;

    srvProc = spawn(process.execPath, ['apps/local-service/server.mjs'], {
      env: { ...process.env, MAGICARCHIVE_DATA: dataDir, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: cfgPath },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    srvProc.stdout.on('data', x => { out += x; });
    srvProc.stderr.on('data', x => { out += x; });
    for (let i = 0; i < 200 && !out.includes('http://'); i++) {
      if (srvProc.exitCode !== null) throw Error('Core exited early: ' + out);
      await new Promise(r => setTimeout(r, 50));
    }
    assert.ok(out.includes('http://'), 'Server did not start: ' + out);

    const baseUrl = `http://127.0.0.1:${port}`;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const riskPost = await fetch(`${baseUrl}/api/foundation/risks?project=${encodeURIComponent(projectId)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Missing tests', summary: 'Combat lacks unit tests', severity: 'medium', category: 'testing' })
    });
    assert.equal(riskPost.status, 201);

    const riskReport = await fetch(`${baseUrl}/api/foundation/risks?project=${encodeURIComponent(projectId)}&report=true`, { headers });
    assert.equal(riskReport.status, 200);
    const reportJson = await riskReport.json();
    assert.ok(reportJson.total >= 2);

    const simRes = await fetch(`${baseUrl}/api/foundation/simulate-routing?project=${encodeURIComponent(projectId)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    });
    assert.equal(simRes.status, 200);
    const simJson = await simRes.json();
    assert.equal(simJson.passed, true);
    assert.ok(simJson.totalCases >= 1);
  } finally {
    db?.close?.();
    if (srvProc && srvProc.exitCode === null) srvProc.kill();
    await new Promise(r => setTimeout(r, 150));
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
