import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { openFoundationWorkbench,verifyFoundationMaterializedBytes } from '../apps/local-service/services/foundation-workbench.mjs';
import { workspaceInspection } from '../apps/local-service/services/workspace-inspection.mjs';
import {
  specialistCoversSystem,
  deriveOmittedSystems,
  validateGuildCoverageSelection,
  projectProposalFromModel
} from '../packages/project-kit/foundation/knowledge-model.mjs';
import { evaluateFoundationQuality } from '../packages/project-kit/foundation/quality-gates.mjs';
import { validateSemanticReviews } from '../packages/project-kit/foundation/semantic-review.mjs';
import {
  buildFoundationPreview,
  approveFoundationProposal,
  materializeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';
import { hash } from '../packages/domain/index.mjs';

const write = (root, rel, content) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content, 'utf8');
};

function makeFixtureModel() {
  const systems = [
    {
      id: 'assets-scripts-controles',
      name: 'Controles (Raiz)',
      rootPath: 'Assets/Scripts/Controles',
      classification: 'runtime',
      scopeKind: 'gameplay',
      ownershipMode: 'explicit_files',
      looseParentContainer: true,
      fileCount: 2,
      files: [
        'Assets/Scripts/Controles/CombatVitals.cs',
        'Assets/Scripts/Controles/HitboxController.cs'
      ],
      sampleFiles: ['Assets/Scripts/Controles/CombatVitals.cs'],
      keySymbols: [
        { name: 'CombatVitals', qualifiedName: 'CombatVitals' },
        { name: 'HitboxController', qualifiedName: 'HitboxController' }
      ],
      dependencies: [],
      investigationState: 'complete'
    },
    {
      id: 'assets-scripts-controles-camera',
      name: 'Controles Camera',
      rootPath: 'Assets/Scripts/Controles/Camera',
      classification: 'runtime',
      scopeKind: 'gameplay',
      fileCount: 1,
      files: ['Assets/Scripts/Controles/Camera/CameraRig.cs'],
      sampleFiles: ['Assets/Scripts/Controles/Camera/CameraRig.cs'],
      keySymbols: [{ name: 'CameraRig', qualifiedName: 'CameraRig' }],
      dependencies: [],
      investigationState: 'complete'
    },
    {
      id: 'assets-shaders',
      name: 'Shaders Estáticos',
      rootPath: 'Assets/Shaders',
      classification: 'runtime',
      scopeKind: 'shaders_assets',
      fileCount: 1,
      files: ['Assets/Shaders/Water.shader'],
      sampleFiles: ['Assets/Shaders/Water.shader'],
      keySymbols: [],
      dependencies: [],
      investigationState: 'complete'
    }
  ];

  const specialists = [
    {
      id: 'artifice-combat-vitals',
      title: 'Artífice de Combate e Vitais',
      role: 'builder',
      objective: 'Manter CombatVitals e HitboxController preservando contratos de dano e vida.',
      systems: ['assets-scripts-controles'],
      paths: [
        'Assets/Scripts/Controles/CombatVitals.cs',
        'Assets/Scripts/Controles/HitboxController.cs'
      ],
      responsibilities: ['Manter cálculo de dano em CombatVitals.cs', 'Validar hitboxes em HitboxController.cs'],
      triggers: ['Alterações em CombatVitals.cs ou HitboxController.cs'],
      verifiers: ['git-diff-scope'],
      evidenceRefs: ['Assets/Scripts/Controles/CombatVitals.cs']
    },
    {
      id: 'artifice-camera-rig',
      title: 'Artífice de Câmera',
      role: 'builder',
      objective: 'Manter CameraRig e transições de câmera sem interferir em combate.',
      systems: ['assets-scripts-controles-camera'],
      paths: ['Assets/Scripts/Controles/Camera'],
      responsibilities: ['Manter follow e damping em CameraRig.cs'],
      triggers: ['Alterações em Assets/Scripts/Controles/Camera'],
      verifiers: ['git-diff-scope'],
      evidenceRefs: ['Assets/Scripts/Controles/Camera/CameraRig.cs']
    }
  ];

  const guildPlan = {
    schemaVersion: 1,
    groups: [
      { id: 'artifice-combat-vitals', systemIds: ['assets-scripts-controles'] },
      { id: 'artifice-camera-rig', systemIds: ['assets-scripts-controles-camera'] }
    ],
    justifiedOmissions: [
      {
        systemId: 'assets-shaders',
        reason: 'Shaders estáticos sem lógica de runtime ativa nesta fase.',
        evidenceRefs: ['Assets/Shaders/Water.shader']
      }
    ]
  };

  return {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    colmeiaPreserved: false,
    libraryProfile: 'unity',
    universalCore: [],
    reusedDefinitions: [],
    systems,
    dossiers: [
      {
        systemId: 'assets-scripts-controles',
        name: 'Controles (Raiz)',
        rootPath: 'Assets/Scripts/Controles',
        dossierPath: '.agents/docs/systems/assets-scripts-controles.md',
        paths: ['Assets/Scripts/Controles/CombatVitals.cs', 'Assets/Scripts/Controles/HitboxController.cs'],
        keyFiles: ['Assets/Scripts/Controles/CombatVitals.cs', 'Assets/Scripts/Controles/HitboxController.cs'],
        keySymbols: ['CombatVitals', 'HitboxController'],
        observedFacts: [],
        documentedIntentions: [],
        hypotheses: [],
        sampleFiles: ['Assets/Scripts/Controles/CombatVitals.cs'],
        summary: 'Dossiê de combate e vitais.'
      },
      {
        systemId: 'assets-scripts-controles-camera',
        name: 'Controles Camera',
        rootPath: 'Assets/Scripts/Controles/Camera',
        dossierPath: '.agents/docs/systems/assets-scripts-controles-camera.md',
        paths: ['Assets/Scripts/Controles/Camera'],
        keyFiles: ['Assets/Scripts/Controles/Camera/CameraRig.cs'],
        keySymbols: ['CameraRig'],
        observedFacts: [],
        documentedIntentions: [],
        hypotheses: [],
        sampleFiles: ['Assets/Scripts/Controles/Camera/CameraRig.cs'],
        summary: 'Dossiê de câmera.'
      }
    ],
    specialists,
    skills: [],
    verifiers: [{ id: 'git-diff-scope', title: 'Git Diff Scope' }],
    decrees: [
      {
        id: 'decree-scope-boundaries',
        title: 'Respeitar fronteiras explícitas de arquivos',
        rule: 'Não ampliar escopo de containers ancestrais além dos arquivos explícitos.',
        scope: 'project',
        evidenceRefs: ['Assets/Scripts/Controles/CombatVitals.cs']
      }
    ],
    contracts: [],
    boundaryContracts: [],
    relations: [],
    guildPlan,
    completeness: { truncated: false },
    risks: [],
    designDecisions: [],
    systemInvestigationStates: {
      'assets-scripts-controles': 'complete',
      'assets-scripts-controles-camera': 'complete',
      'assets-shaders': 'complete'
    }
  };
}

test('Unified coverage validation respects explicit_files, looseParentContainer, justifiedOmissions, and rejects uncovered or incomplete selections', () => {
  const model = makeFixtureModel();
  const controlsSys = model.systems[0];
  const cameraSys = model.systems[1];
  const combatSpec = model.specialists[0];

  assert.equal(specialistCoversSystem(combatSpec, controlsSys), true);
  assert.equal(specialistCoversSystem(combatSpec, cameraSys), false);

  // Missing one file from explicit_files must NOT count as covered
  const partialCombatSpec = { ...combatSpec, paths: ['Assets/Scripts/Controles/CombatVitals.cs'] };
  assert.equal(specialistCoversSystem(partialCombatSpec, controlsSys), false);

  // Full selection: only assets-shaders is omitted, and it is justified
  const fullCoverage = validateGuildCoverageSelection(model, {
    approvedSpecialistIds: ['artifice-combat-vitals', 'artifice-camera-rig'],
    approvedDossierIds: ['assets-scripts-controles', 'assets-scripts-controles-camera']
  });
  assert.deepEqual(fullCoverage.uncoveredOwnerSystemIds, []);
  assert.deepEqual(fullCoverage.missingDossierSystemIds, []);
  assert.deepEqual(fullCoverage.blockingSystemIds, []);
  assert.equal(fullCoverage.omittedSystems.length, 1);
  assert.equal(fullCoverage.omittedSystems[0].id, 'assets-shaders');
  assert.equal(fullCoverage.omittedSystems[0].justifiedOmission, true);

  // Incomplete specialist selection must block on assets-scripts-controles
  const missingSpec = validateGuildCoverageSelection(model, {
    approvedSpecialistIds: ['artifice-camera-rig'],
    approvedDossierIds: ['assets-scripts-controles', 'assets-scripts-controles-camera']
  });
  assert.deepEqual(missingSpec.uncoveredOwnerSystemIds, ['assets-scripts-controles']);
  assert.deepEqual(missingSpec.blockingSystemIds, ['assets-scripts-controles']);

  // Incomplete dossier selection must block on assets-scripts-controles
  const missingDossier = validateGuildCoverageSelection(model, {
    approvedSpecialistIds: ['artifice-combat-vitals', 'artifice-camera-rig'],
    approvedDossierIds: ['assets-scripts-controles-camera']
  });
  assert.deepEqual(missingDossier.uncoveredOwnerSystemIds, []);
  assert.deepEqual(missingDossier.missingDossierSystemIds, ['assets-scripts-controles']);
  assert.deepEqual(missingDossier.blockingSystemIds, ['assets-scripts-controles']);

  // Unjustified omission must block
  const withoutJustification = {
    ...model,
    guildPlan: { ...model.guildPlan, justifiedOmissions: [] }
  };
  const omitted = deriveOmittedSystems(withoutJustification);
  assert.equal(omitted.some(o => o.id === 'assets-shaders' && o.justifiedOmission !== true), true);
  const uncoveredCheck = validateGuildCoverageSelection(withoutJustification, {
    approvedSpecialistIds: ['artifice-combat-vitals', 'artifice-camera-rig'],
    approvedDossierIds: ['assets-scripts-controles', 'assets-scripts-controles-camera', 'assets-shaders']
  });
  assert.deepEqual(uncoveredCheck.blockingSystemIds, ['assets-shaders']);
});

test('approveFoundationProposal and materializeFoundation succeed for explicit_files ancestral systems and block incomplete selections', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-approval-cov-proj-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-approval-cov-data-'));
  const db = new DatabaseSync(':memory:');
  try {
    applyMigrations(db);
    write(root, 'Assets/Scripts/Controles/CombatVitals.cs', 'public class CombatVitals { public int Hp; }\n');
    write(root, 'Assets/Scripts/Controles/HitboxController.cs', 'public class HitboxController { public bool Active; }\n');
    write(root, 'Assets/Scripts/Controles/Camera/CameraRig.cs', 'public class CameraRig { public float Damping; }\n');
    write(root, 'Assets/Shaders/Water.shader', 'Shader "Custom/Water" {}\n');

    const model = makeFixtureModel();
    const proposal = projectProposalFromModel(model);
    proposal.proposalVersion = 6;
    proposal.proposalHash = hash(JSON.stringify(proposal));

    const discovery = {
      projectRoot: root,
      stack: { engines: [{ name: 'unity' }], languages: ['csharp'] },
      systems: model.systems,
      completeness: { truncated: false, inventoryEntries: 4, inventoryLimit: 10000 },
      evidenceIndex: {
        investigationState: 'complete',
        systemInvestigationStates: model.systemInvestigationStates,
        evidences: []
      }
    };

    const session = {
      projectId: 'proj-cov-test',
      sessionId: 'foundation-cov-fixture',
      projectRoot: root,
      stage: 'composition',
      discovery,
      proposal,
      approval: null,
      semanticReviews: {},
      stagesHistory: [{ stage: 'composition', at: new Date().toISOString() }],
      updatedAt: new Date().toISOString()
    };
    const revInput = [
      {
        entityId: 'artifice-combat-vitals',
        status: 'reviewed',
        summary: 'Escopo explícito por arquivos validado para CombatVitals e HitboxController.',
        evidenceRefs: ['Assets/Scripts/Controles/CombatVitals.cs', 'Assets/Scripts/Controles/HitboxController.cs'],
        scenarios: ['Alteração de cálculo de dano em CombatVitals.cs preserva HitboxController.cs'],
        gaps: []
      },
      {
        entityId: 'artifice-camera-rig',
        status: 'reviewed',
        summary: 'Escopo de câmera validado para Assets/Scripts/Controles/Camera.',
        evidenceRefs: ['Assets/Scripts/Controles/Camera/CameraRig.cs'],
        scenarios: ['Ajuste de damping em CameraRig.cs não afeta scripts de combate'],
        gaps: []
      }
    ];
    proposal.semanticReviewRecords = validateSemanticReviews(root, proposal, discovery, revInput);

    // Quality gate must pass using the unified deriveOmittedSystems logic
    const quality = evaluateFoundationQuality(root, session);
    const v4OwnerFindings = quality.deterministicValidation.findings.filter(f => f.code === 'V4_SYSTEM_WITHOUT_OWNER');
    assert.deepEqual(v4OwnerFindings, []);
    assert.equal(
      quality.foundationSummary.eligibleForApproval,
      true,
      JSON.stringify({
        blocking: quality.deterministicValidation.findings.filter(f => f.classification === 'blocking'),
        summary: quality.foundationSummary
      })
    );

    db.prepare(
      'INSERT INTO foundation_sessions (project_id, stage, body, updated_at) VALUES (?, ?, ?, ?)'
    ).run(session.projectId, session.stage, JSON.stringify(session), session.updatedAt);

    // 1. Incomplete specialist selection MUST be rejected
    assert.throws(
      () =>
        approveFoundationProposal(db, session.projectId, {
          projectRoot: root,
          expectedVersion: 6,
          expectedProposalHash: proposal.proposalHash,
          approvedSpecialistIds: ['artifice-camera-rig'],
          approvedDossierIds: ['assets-scripts-controles', 'assets-scripts-controles-camera']
        }),
      /V4 approval would omit a significant system owner or dossier: assets-scripts-controles/
    );

    // 2. Incomplete dossier selection MUST be rejected
    assert.throws(
      () =>
        approveFoundationProposal(db, session.projectId, {
          projectRoot: root,
          expectedVersion: 6,
          expectedProposalHash: proposal.proposalHash,
          approvedSpecialistIds: ['artifice-combat-vitals', 'artifice-camera-rig'],
          approvedDossierIds: ['assets-scripts-controles-camera']
        }),
      /V4 approval would omit a significant system owner or dossier: assets-scripts-controles/
    );

    // 3. Complete valid selection (with explicit_files + looseParentContainer + justified omission) MUST succeed
    const preview = buildFoundationPreview(root, session, {
      approvedSpecialists: ['artifice-combat-vitals', 'artifice-camera-rig'],
      approvedDossiers: ['assets-scripts-controles', 'assets-scripts-controles-camera'],
      approvedDecrees: ['decree-scope-boundaries']
    });

    const approved = approveFoundationProposal(db, session.projectId, {
      projectRoot: root,
      expectedVersion: 6,
      expectedProposalHash: proposal.proposalHash,
      expectedPreviewHash: preview.previewHash,
      approvedSpecialistIds: ['artifice-combat-vitals', 'artifice-camera-rig'],
      approvedDossierIds: ['assets-scripts-controles', 'assets-scripts-controles-camera'],
      approvedDecreeIds: ['decree-scope-boundaries']
    });
    assert.equal(approved.stage, 'approval');

    // 4. Materialization MUST succeed with the approved explicit_files selection
    const materialized = materializeFoundation(db, dataDir, session.projectId, root);
    assert.equal(materialized.stage, 'awaiting_host_discovery');
    assert.equal(existsSync(join(root, '.agents/skills/artifice-combat-vitals/SKILL.md')), true);
    assert.equal(existsSync(join(root, '.agents/skills/artifice-camera-rig/SKILL.md')), true);

    // The native decision broker must allow actual materialized decrees as
    // rules, without mislabeling them as agents. Use real file inspection.
    const rule = materialized.materialization.materializedDefinitions.find(d=>d.targetKind==='rule');
    assert.ok(rule, 'Fixture must materialize a decree rule');
    const workbench=openFoundationWorkbench(db,{rootFor:()=>root,guidance:{get:()=>({exists:false})},jobs:{hasActive:()=>false},inspection:workspaceInspection(()=>root)});
    const actor={kind:'local_user',principalId:'local-user',projectId:session.projectId};
    const decision={operationKind:'foundation.activate',targetId:session.sessionId,targetRevision:proposal.proposalVersion,reason:'Inspect materialized fixture rule',foundationInput:{proposalHash:proposal.proposalHash,confirmations:[{id:rule.id,hostType:'rule',evidence:'Fixture rule inspected'}]}};
    const proof=workbench.preview(actor,decision);
    assert.equal(proof.foundation.hostDiscoveryAuthority,'local_human_report_not_native_proof');
    assert.equal(proof.foundation.confirmations[0].hostType,'rule');
    assert.ok(proof.foundation.observedManagedFiles>0);
    const skill=materialized.materialization.materializedDefinitions.find(d=>d.targetKind==='skill');
    const skillFile=join(root,skill.skillPath),skillBytes=readFileSync(skillFile);
    const inspection=workspaceInspection(()=>root);
    assert.equal(skill.artifactHash,hash(skillBytes));
    assert(verifyFoundationMaterializedBytes(materialized,inspection,actor).some(([p])=>p===skill.skillPath));
    writeFileSync(skillFile,Buffer.concat([skillBytes,Buffer.from('\nmanual skill edit')]));
    assert.throws(()=>verifyFoundationMaterializedBytes(materialized,inspection,actor),{code:'REVISION_CONFLICT'});
    assert.throws(()=>workbench.preview(actor,decision),{code:'REVISION_CONFLICT'});
    writeFileSync(skillFile,skillBytes);
    const ruleFile=join(root,rule.rulePath),ruleBytes=readFileSync(ruleFile);
    assert.equal(rule.artifactHash,hash(ruleBytes));
    writeFileSync(ruleFile,Buffer.concat([ruleBytes,Buffer.from('\nmanual edit')]));
    assert.throws(()=>workbench.preview(actor,decision),{code:'REVISION_CONFLICT'});
    writeFileSync(ruleFile,ruleBytes);
    assert.equal(workbench.preview(actor,decision).foundation.confirmations[0].hostType,'rule');
    assert.throws(()=>workbench.preview(actor,{...decision,foundationInput:{...decision.foundationInput,confirmations:[{...decision.foundationInput.confirmations[0],hostType:'subagent'}]}}),{code:'HOST_TYPE_MISMATCH'});

    // 5. Materialization MUST also reject if a persisted approval has an incomplete specialist selection
    const tampered = {
      ...approved,
      stage: 'awaiting_host_discovery',
      approval: { ...approved.approval, approvedSpecialists: ['artifice-camera-rig'] }
    };
    db.prepare('UPDATE foundation_sessions SET stage=?, body=? WHERE project_id=?').run(
      'awaiting_host_discovery',
      JSON.stringify(tampered),
      session.projectId
    );
    assert.throws(
      () => materializeFoundation(db, dataDir, session.projectId, root),
      /V4 approval would omit a significant system owner or dossier: assets-scripts-controles/
    );
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
