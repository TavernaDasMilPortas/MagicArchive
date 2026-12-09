import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { recoverFoundationSession } from '../packages/project-kit/foundation/ritual.mjs';
import {
  FINGERPRINT_VERSION,
  legacyV1ReviewFingerprints,
  retainSemanticReviews,
  reviewFingerprints,
  staleSemanticReviews
} from '../packages/project-kit/foundation/semantic-review.mjs';
import { hash } from '../packages/domain/index.mjs';

function makeScaleV11Proposal(root) {
  const systems = [
    { id: 'assets-scripts-momo', name: 'Momo', rootPath: 'Assets/Scripts/Momo', files: ['Assets/Scripts/Momo/PlayerCore.cs'], fileCount: 1, keySymbols: [], dependencies: [] },
    { id: 'assets-scripts-inimigos', name: 'Inimigos', rootPath: 'Assets/Scripts/Inimigos', files: ['Assets/Scripts/Inimigos/OponenteCore.cs'], fileCount: 1, keySymbols: [], dependencies: [] },
    { id: 'assets-editor', name: 'Editor', rootPath: 'Assets/Editor', files: ['Assets/Editor/MagicArchiveReferenceValidator.cs'], fileCount: 1, keySymbols: [], dependencies: [] }
  ];
  const specialists = [
    {
      id: 'artifice-momo-poderes',
      family: 'artifice',
      role: 'builder',
      title: 'Artífice Momo',
      systems: ['assets-scripts-momo'],
      paths: ['Assets/Scripts/Momo'],
      symbols: ['PlayerCore'],
      responsibilities: ['Manter PlayerCore'],
      boundaries: ['Não editar Inimigos'],
      mandatoryCheckers: ['knowledge-integrity'],
      acceptanceCriteria: ['Verificar invariantes'],
      skillPath: '.agents/skills/artifice-momo-poderes/SKILL.md'
    },
    {
      id: 'artifice-combate-oponentes',
      family: 'artifice',
      role: 'builder',
      title: 'Artífice Oponentes',
      systems: ['assets-scripts-inimigos'],
      paths: ['Assets/Scripts/Inimigos'],
      symbols: ['OponenteCore'],
      responsibilities: ['Manter OponenteCore'],
      boundaries: ['Não editar Momo'],
      mandatoryCheckers: ['knowledge-integrity'],
      acceptanceCriteria: ['Verificar invariantes'],
      skillPath: '.agents/skills/artifice-combate-oponentes/SKILL.md'
    },
    {
      id: 'artifice-ferramentas-editor',
      family: 'artifice',
      role: 'builder',
      title: 'Artífice Editor',
      systems: ['assets-editor'],
      paths: ['Assets/Editor'],
      symbols: ['MagicArchiveReferenceValidator'],
      responsibilities: ['Manter Editor'],
      boundaries: ['Não editar runtime'],
      mandatoryCheckers: ['knowledge-integrity'],
      acceptanceCriteria: ['Verificar invariantes'],
      skillPath: '.agents/skills/artifice-ferramentas-editor/SKILL.md'
    }
  ];
  const skills = specialists.map(s => ({
    id: s.id,
    skillPath: s.skillPath,
    role: s.role,
    title: s.title,
    objective: `Manter ${s.id}`,
    allowedScope: { systems: s.systems, paths: s.paths, keySymbols: s.symbols },
    whenToUse: [`Editar ${s.paths[0]}`],
    whenNotToUse: ['Fora de escopo'],
    preconditions: ['Ler dossiê'],
    procedure: [`Inspecionar e validar ${s.symbols[0]} em ${s.paths[0]}.`, `Executar ${s.mandatoryCheckers[0]} após edição.`],
    concreteScenarios: [
      { situation: `Cenário 1 ${s.id}`, validAction: `Validar ${s.symbols[0]} em ${s.paths[0]}`, invalidAction: 'Ignorar verificação' },
      { situation: `Cenário 2 ${s.id}`, validAction: `Estender ${s.paths[0]} com testes`, invalidAction: 'Alterar domínio alheio' }
    ],
    requiredVerifications: s.mandatoryCheckers,
    acceptanceCriteria: s.acceptanceCriteria,
    limitationsAndEscalation: ['Sem Unity Editor'],
    rollbackPlan: 'Reverter patch'
  }));
  const dossiers = [
    { id: 'd-momo', systemId: 'assets-scripts-momo', slug: 'assets-scripts-momo', title: 'Momo', dossierPath: 'docs/magicarchive/dossiers/assets-scripts-momo.md', paths: ['Assets/Scripts/Momo'], responsibilities: ['Momo'], observedFacts: ['PlayerCore'], documentedIntentions: [], hypotheses: [], sampleFiles: ['Assets/Scripts/Momo/PlayerCore.cs'], dependencies: { outgoing: [], incoming: [] } },
    { id: 'd-inim', systemId: 'assets-scripts-inimigos', slug: 'assets-scripts-inimigos', title: 'Inimigos', dossierPath: 'docs/magicarchive/dossiers/assets-scripts-inimigos.md', paths: ['Assets/Scripts/Inimigos'], responsibilities: ['Inimigos'], observedFacts: ['OponenteCore'], documentedIntentions: [], hypotheses: [], sampleFiles: ['Assets/Scripts/Inimigos/OponenteCore.cs'], dependencies: { outgoing: [], incoming: [] } }
  ];
  const contracts = Array.from({ length: 120 }, (_, i) => ({
    id: `c-${i}`,
    systemId: i % 2 === 0 ? 'assets-scripts-momo' : 'assets-scripts-inimigos',
    path: i % 2 === 0 ? 'Assets/Scripts/Momo/PlayerCore.cs' : 'Assets/Scripts/Inimigos/OponenteCore.cs',
    component: i % 2 === 0 ? 'PlayerCore' : 'OponenteCore',
    property: `field_${i}`,
    kind: 'required_reference',
    status: 'proposed'
  }));
  const boundaryContracts = [
    {
      id: 'b-1',
      name: 'Momo->Inimigos',
      kind: 'api_call',
      state: 'observed_static',
      producer: { systemId: 'assets-scripts-momo', path: 'Assets/Scripts/Momo/PlayerCore.cs', symbol: 'PlayerCore' },
      consumer: { systemId: 'assets-scripts-inimigos', path: 'Assets/Scripts/Inimigos/OponenteCore.cs', symbol: 'OponenteCore' },
      evidenceRefs: ['Assets/Scripts/Momo/PlayerCore.cs'],
      verification: { kind: 'manual_runtime', notes: 'Static' }
    }
  ];
  const decrees = [
    { id: 'decree-verify-before-close', title: 'Verify', trigger: 'always_on', paths: ['.'], rules: ['Run checks'] },
    { id: 'decree-editor-scope', title: 'Editor Scope', trigger: 'on_edit', paths: ['Assets/Editor'], rules: ['Keep editor isolated'] }
  ];
  const verifiers = [{ checkerId: 'knowledge-integrity' }];

  const knowledgeModel = {
    schemaVersion: 1,
    generatedAt: '2026-12-08T00:00:00Z',
    stack: { languages: ['csharp'], engines: [{ name: 'unity', version: '2022.3.41f1' }], frameworks: [] },
    systems,
    symbols: [],
    dependencies: [],
    evidences: [],
    contracts,
    boundaryContracts,
    specialists,
    skills,
    dossiers,
    decrees,
    verifiers,
    universalCore: [{ id: 'guild.council', role: 'council', state: 'inactive' }],
    reusedDefinitions: [],
    guildPlan: { groups: specialists.map(s => ({ id: s.id })) },
    completeness: { score: 86 },
    risks: [],
    gaps: []
  };

  const proposal = {
    proposalVersion: 11,
    schemaVersion: 1,
    semanticReviewPolicy: 'guided_entities_v1',
    proposedSpecialists: specialists,
    proposedSkills: skills,
    systemDossiers: dossiers,
    proposedContracts: contracts,
    proposedBoundaryContracts: boundaryContracts,
    proposedDecrees: decrees,
    selectedGuardians: verifiers,
    universalCore: knowledgeModel.universalCore,
    reusedDefinitions: [],
    knowledgeModel
  };

  // Stamp ALL targets with legacy V1 fingerprints + evidenceHashes (simulating real v11!)
  const v1Fps = legacyV1ReviewFingerprints(proposal);
  const evHashMomo = hash('player');
  const evHashInim = hash('oponente');
  const evHashEd = hash('editor');
  proposal.semanticReviewRecords = [...v1Fps.entries()].map(([entityId, fp]) => ({
    entityId,
    status: 'reviewed',
    summary: `Reviewed ${entityId}`,
    scenarios: ['Valid scenario'],
    gaps: [],
    evidenceRefs: [entityId.includes('inimigos') || entityId.endsWith('-1') ? 'Assets/Scripts/Inimigos/OponenteCore.cs' : entityId.includes('editor') ? 'Assets/Editor/MagicArchiveReferenceValidator.cs' : 'Assets/Scripts/Momo/PlayerCore.cs'],
    evidenceHashes: entityId.includes('inimigos') ? { 'Assets/Scripts/Inimigos/OponenteCore.cs': evHashInim } : entityId.includes('editor') ? { 'Assets/Editor/MagicArchiveReferenceValidator.cs': evHashEd } : { 'Assets/Scripts/Momo/PlayerCore.cs': evHashMomo },
    targetFingerprint: fp
  }));
  return proposal;
}

test('P0 Semantic continuity: v11->v12 schema upgrade, grimoire/competency additions & localized edits preserve >=130 unchanged reviews with traceable migration', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-semcont-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-semcont-db-'));
  try {
    mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
    mkdirSync(join(root, 'Assets/Scripts/Inimigos'), { recursive: true });
    mkdirSync(join(root, 'Assets/Editor'), { recursive: true });
    writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'player');
    writeFileSync(join(root, 'Assets/Scripts/Inimigos/OponenteCore.cs'), 'oponente');
    writeFileSync(join(root, 'Assets/Editor/MagicArchiveReferenceValidator.cs'), 'editor');

    const v11Proposal = makeScaleV11Proposal(root);
    assert.ok(v11Proposal.semanticReviewRecords.length >= 130);

    // Simulate V5.5.2 upgrade: schemaVersion bump, generatedAt change, grimoireLayers/skillBindings/intellectualProfile added, universalCore upgraded, new assets-editor dossier created
    const v12Proposal = structuredClone(v11Proposal);
    v12Proposal.proposalVersion = 12;
    v12Proposal.schemaVersion = 2;
    v12Proposal.knowledgeModel.schemaVersion = 2;
    v12Proposal.knowledgeModel.generatedAt = '2026-12-09T03:17:54Z';
    v12Proposal.knowledgeModel.completeness = { score: 98.92 };
    v12Proposal.knowledgeModel.risks = [{ id: 'risk-new', severity: 'low' }];
    v12Proposal.knowledgeModel.competencyPlan = { profiles: [{ specialistId: 'artifice-momo-poderes' }] };
    v12Proposal.knowledgeModel.universalCore = [{ id: 'guild.council', role: 'council', state: 'active' }];
    for (const sp of v12Proposal.proposedSpecialists) {
      sp.grimoireLayers = { universal: ['universal:knowledge-and-verification'], domain: ['domain:module-maintenance-and-extension'] };
      sp.skillBindings = [{ skillId: 'universal:knowledge-and-verification', layer: 'universal' }];
      sp.lifecycleState = 'active';
    }
    for (const sk of v12Proposal.proposedSkills) {
      sk.grimoireLayers = { universal: ['universal:knowledge-and-verification'] };
      sk.skillBindings = [{ skillId: 'universal:knowledge-and-verification', layer: 'universal' }];
      sk.intellectualProfile = { existingCodeKnowledge: ['ok'] };
      sk.architecturalContext = ['ctx'];
      sk.extensionStrategy = ['ext'];
      sk.knownPitfalls = ['pitfall'];
      sk.lifecycleState = 'active';
    }
    v12Proposal.knowledgeModel.specialists = v12Proposal.proposedSpecialists;
    v12Proposal.knowledgeModel.skills = v12Proposal.proposedSkills;
    // Add assets-editor dossier (local change affecting ONLY editor specialist/skill)
    const editorDossier = { id: 'd-editor', systemId: 'assets-editor', slug: 'assets-editor', title: 'Editor', dossierPath: 'docs/magicarchive/dossiers/assets-editor.md', paths: ['Assets/Editor'], responsibilities: ['Editor'], observedFacts: ['Validator'], documentedIntentions: [], hypotheses: [], sampleFiles: ['Assets/Editor/MagicArchiveReferenceValidator.cs'], dependencies: { outgoing: [], incoming: [] } };
    v12Proposal.systemDossiers.push(editorDossier);
    v12Proposal.knowledgeModel.dossiers.push(editorDossier);

    const impact = retainSemanticReviews(v11Proposal, v12Proposal);
    // Editor specialist & skill received new dossier -> selectively invalidated; ALL other ~130+ entities preserved!
    assert.ok(impact.invalidated.includes('artifice-ferramentas-editor'));
    assert.ok(impact.invalidated.includes('skill:artifice-ferramentas-editor'));
    assert.ok(impact.retained.length >= 128, `Expected >=128 preserved reviews, got ${impact.retained.length}`);
    assert.equal(impact.migrated.length, impact.retained.length);

    const momoRetained = impact.retained.find(r => r.entityId === 'artifice-momo-poderes');
    assert.ok(momoRetained);
    assert.equal(momoRetained.fingerprintVersion, FINGERPRINT_VERSION);
    assert.ok(momoRetained.migratedFromFingerprint);
    assert.equal(momoRetained.migrationReason, 'versioned_fingerprint_semantic_equivalence');

    // Invalidated records preserve full prior audit history
    assert.ok(impact.invalidatedRecords.some(r => r.entityId === 'artifice-ferramentas-editor' && r.invalidationReason === 'semantic_scope_or_policy_changed'));

    // Real policy change on Editor-scoped decree invalidates editor decree & verifier without invalidating unrelated contracts
    const policyEdited = structuredClone(v12Proposal);
    policyEdited.semanticReviewRecords = impact.retained;
    policyEdited.proposedDecrees[1].rules = ['Stricter editor check'];
    policyEdited.knowledgeModel.decrees = policyEdited.proposedDecrees;
    const policyImpact = retainSemanticReviews({ ...v12Proposal, semanticReviewRecords: impact.retained }, policyEdited);
    assert.ok(policyImpact.invalidated.includes('decree:decree-editor-scope'));
    assert.ok(policyImpact.invalidated.includes('verifier:knowledge-integrity'));
    assert.ok(policyImpact.retained.some(r => r.entityId === 'contract:c-0'));

    // Persist through recoverFoundationSession and check invalidatedSemanticReviewHistory
    const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    try {
      const sess = {
        projectId: 'proj-cont',
        projectRoot: root,
        stage: 'composition',
        sessionId: 'fnd-cont',
        guidance: { guidanceId: 'g', guidanceHash: hash('g'), requireQualityRubric: true },
        discovery: { stack: { languages: ['csharp'], engines: [{ name: 'unity' }] }, metrics: { filesRead: 10 } },
        stagesHistory: [],
        approval: null,
        proposal: { ...v11Proposal, proposalHash: 'a'.repeat(64) }
      };
      db.prepare('INSERT INTO foundation_sessions(project_id, stage, body, updated_at) VALUES(?, ?, ?, ?)').run('proj-cont', 'composition', JSON.stringify(sess), '2026-12-08T00:00:00Z');
      const recovered = recoverFoundationSession(db, 'proj-cont', root, { dryRun: false });
      assert.ok(recovered.migrationReceipt.preservedSemanticReviewsCount >= 128);
      assert.ok(recovered.migrationReceipt.migratedSemanticReviewsCount >= 128);
      assert.ok(recovered.session.proposal.semanticReviewRecords.some(r => r.entityId === 'artifice-momo-poderes'));
      assert.ok(recovered.session.proposal.semanticReviewRecords.some(r => r.entityId === 'contract:c-0'));
      assert.ok(recovered.migrationReceipt.invalidatedSemanticReviewHistoryCount >= 1);
      assert.ok(Array.isArray(recovered.session.proposal.invalidatedSemanticReviewHistory));

      // Stale check returns empty when evidence hashes match
      assert.deepEqual(staleSemanticReviews(root, recovered.session.proposal), []);
    } finally {
      db.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
