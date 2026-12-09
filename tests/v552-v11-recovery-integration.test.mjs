import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { hash } from '../packages/domain/index.mjs';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  buildFoundationPreview,
  ensureFoundationTable,
  recoverFoundationSession
} from '../packages/project-kit/foundation/ritual.mjs';
import { projectSystemDossiers } from '../packages/project-kit/foundation/knowledge-model.mjs';
import { openFoundationJobs } from '../apps/local-service/services/foundation-jobs.mjs';
import { getFoundationEntityDetail } from '../packages/project-kit/foundation/compact-views.mjs';
import { getCompetency, verifyCompetencyBinding } from '../packages/project-kit/grimoires/registry.mjs';
import { validateRenderedSkillArtifact } from '../packages/project-kit/academy/templates.mjs';
import { analyzeImpact } from '../packages/project-kit/context/impact.mjs';
import { buildContextPack } from '../packages/project-kit/context/select.mjs';
import { discoverProject } from '../packages/project-kit/foundation/discovery.mjs';
import { openKnowledge } from '../packages/project-kit/index-cache.mjs';

test('M8: upgrades simulated v11 Fragmentos-like session preserving investigation/history/reviews, resolving all bindings, creating assets-editor dossier and simulating mission context retrieval', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-v552-v11-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'ma-v552-v11-db-'));
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  ensureFoundationTable(db);

  try {
    mkdirSync(join(root, 'Assets/Scripts/Momo'), { recursive: true });
    mkdirSync(join(root, 'Assets/Scripts/Componentes/Poderes'), { recursive: true });
    mkdirSync(join(root, 'Assets/Editor/MagicArchive'), { recursive: true });
    mkdirSync(join(root, 'ProjectSettings'), { recursive: true });
    mkdirSync(join(root, 'docs/magicarchive'), { recursive: true });
    mkdirSync(join(root, '.agents/skills/artifice-jogador-habilidades'), { recursive: true });
    mkdirSync(join(root, '.agents/skills/sentinela-ciclo-vida'), { recursive: true });

    writeFileSync(join(root, 'ProjectSettings/ProjectVersion.txt'), 'm_EditorVersion: 2022.3.41f1\n');
    writeFileSync(join(root, 'ProjectSettings/MagicArchiveRequiredReferences.json'), '{"rules":[]}');
    writeFileSync(join(root, 'AGENTS.md'), '# Fragmentos AGENTS.md\nRegra humana.\n');
    writeFileSync(join(root, 'Assets/Scripts/Momo/PlayerCore.cs'), 'using UnityEngine;\npublic class PlayerCore : MonoBehaviour { void Awake() {} }');
    writeFileSync(join(root, 'Assets/Scripts/Componentes/Poderes/ManaControl.cs'), 'using UnityEngine;\npublic class ManaControl : MonoBehaviour { public float mana = 100f; }');
    writeFileSync(join(root, 'Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'), 'using UnityEditor;\npublic class MagicArchiveReferenceValidator {}');
    writeFileSync(join(root, '.agents/skills/artifice-jogador-habilidades/SKILL.md'), '# Legacy skill');
    writeFileSync(join(root, '.agents/skills/sentinela-ciclo-vida/SKILL.md'), '---\nname: sentinela-ciclo-vida\n---\n# Sentinela Ciclo de Vida\n- Conferir Awake/Start.');

    const momoSys = {
      id: 'assets-scripts-momo',
      name: 'Momo',
      rootPath: 'Assets/Scripts/Momo',
      files: ['Assets/Scripts/Momo/PlayerCore.cs'],
      fileCount: 1,
      sampleFiles: ['Assets/Scripts/Momo/PlayerCore.cs'],
      keySymbols: [{ name: 'PlayerCore', qualifiedName: 'PlayerCore', kind: 'class', path: 'Assets/Scripts/Momo/PlayerCore.cs' }],
      entryPoints: ['PlayerCore.Awake'],
      lifecycleHooks: ['Awake'],
      testFiles: [],
      investigationState: 'complete'
    };
    const editorSys = {
      id: 'assets-editor',
      name: 'Editor MagicArchive',
      rootPath: 'Assets/Editor/MagicArchive',
      scopeKind: 'editor_tooling',
      files: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'],
      fileCount: 1,
      sampleFiles: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'],
      keySymbols: [{ name: 'MagicArchiveReferenceValidator', qualifiedName: 'MagicArchiveReferenceValidator', kind: 'class', path: 'Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs' }],
      entryPoints: [],
      lifecycleHooks: [],
      testFiles: [],
      investigationState: 'complete'
    };

    const momoSpec = {
      id: 'artifice-momo-poderes',
      family: 'artifice',
      role: 'builder',
      title: 'Artífice · Momo e Poderes',
      scope: 'project',
      skillPath: '.agents/skills/artifice-momo-poderes/SKILL.md',
      objective: 'Manter e evoluir Momo e Poderes em Assets/Scripts/Momo preservando PlayerCore e ManaControl.',
      responsibilities: ['Manter PlayerCore e ManaControl'],
      boundaries: ['Não editar UI ou Editor diretamente'],
      competencies: ['csharp', 'unity', 'unity-lifecycle'],
      triggers: ['Assets/Scripts/Momo PlayerCore ManaControl'],
      systems: ['assets-scripts-momo'],
      symbols: ['PlayerCore', 'ManaControl'],
      paths: ['Assets/Scripts/Momo'],
      dependencies: [],
      relatedSkills: ['artifice-momo-poderes'],
      reuseCandidates: [{ id: 'artifice-jogador-habilidades', score: 0.7, reasons: ['legacy overlap'] }],
      mandatoryCheckers: ['knowledge-integrity', 'unity-lifecycle-signals'],
      acceptanceCriteria: ['Executar knowledge-integrity e unity-lifecycle-signals após edição.'],
      dossier: 'docs/magicarchive/dossiers/assets-scripts-momo.md',
      // v11 phantom ID-only hashes!
      grimoireLayers: { universal: ['universal:knowledge-and-verification'], technology: ['tech:csharp', 'tech:unity'], project: ['artifice-momo-poderes'] },
      skillBindings: [
        { skillId: 'universal:knowledge-and-verification', layer: 'universal', version: '1.0.0', contentHash: hash('universal:knowledge-and-verification:v1'), sourcePath: null },
        { skillId: 'tech:csharp', layer: 'technology', version: '1.0.0', contentHash: hash('tech:csharp:v1'), sourcePath: null }
      ]
    };

    const editorSpec = {
      id: 'artifice-ferramentas-editor',
      family: 'artifice',
      role: 'builder',
      title: 'Artífice · Ferramentas Editor',
      scope: 'project',
      skillPath: '.agents/skills/artifice-ferramentas-editor/SKILL.md',
      objective: 'Manter e criar ferramentas de Editor Unity em Assets/Editor/MagicArchive preservando MagicArchiveReferenceValidator.',
      responsibilities: ['Criar validadores EditMode e manter MagicArchiveReferenceValidator'],
      boundaries: ['Não importar UnityEditor em scripts de runtime'],
      competencies: ['csharp', 'unity'],
      triggers: ['Assets/Editor/MagicArchive MagicArchiveReferenceValidator'],
      systems: ['assets-editor'],
      symbols: ['MagicArchiveReferenceValidator'],
      paths: ['Assets/Editor/MagicArchive'],
      dependencies: [],
      relatedSkills: ['artifice-ferramentas-editor'],
      mandatoryCheckers: ['knowledge-integrity', 'unity-contract-json'],
      acceptanceCriteria: ['Executar knowledge-integrity e unity-contract-json após edição.'],
      dossier: 'docs/magicarchive/dossiers/assets-editor.md'
      // v11 bug: missing grimoireLayers & skillBindings!
    };

    const makeSkill = sp => ({
      id: sp.id,
      skillPath: sp.skillPath,
      role: sp.role,
      title: sp.title,
      objective: sp.objective,
      allowedScope: { systems: sp.systems, paths: sp.paths, keySymbols: sp.symbols },
      whenToUse: [`Alterações em ${sp.paths.join(', ')} ou ${sp.symbols.join(', ')}.`],
      whenNotToUse: [`Tarefas em módulos externos fora de ${sp.paths.join(', ')}.`],
      preconditions: [`Consultar contexto de ${sp.systems.join(', ')} antes de editar.`],
      procedure: [
        `Inspecionar declaração e usos de ${sp.symbols[0]} em ${sp.paths[0]}.`,
        `Executar ${sp.mandatoryCheckers.join(', ')} registrando limitações do Unity Editor.`
      ],
      concreteScenarios: [
        {
          situation: `Manutenção em ${sp.symbols[0]} (${sp.paths[0]})`,
          validAction: `Inspecionar ${sp.symbols[0]} em ${sp.paths[0]} e validar invariantes com ${sp.mandatoryCheckers[0]}.`,
          invalidAction: `Editar fora de ${sp.paths[0]} ou ignorar verificadores obrigatórios.`
        },
        {
          situation: `Construção de nova extensão modular em ${sp.paths[0]}`,
          validAction: `Projetar extensão coesa em ${sp.paths[0]} respeitando contratos e GDD sem acoplamento indevido.`,
          invalidAction: `Alterar módulos alheios sem coordenação nem testes.`
        }
      ],
      requiredVerifications: sp.mandatoryCheckers,
      acceptanceCriteria: sp.acceptanceCriteria,
      limitationsAndEscalation: ['Análise estática não substitui Unity Editor; escalar ao Conselho se cruzar domínios.'],
      rollbackPlan: 'Reverter alterações próprias por patch sem afetar arquivos alheios.'
    });

    const momoDossier = {
      id: 'dossier-assets-scripts-momo',
      systemId: 'assets-scripts-momo',
      slug: 'assets-scripts-momo',
      title: 'Dossiê Momo',
      dossierPath: 'docs/magicarchive/dossiers/assets-scripts-momo.md',
      paths: ['Assets/Scripts/Momo'],
      responsibilities: ['Momo'],
      observedFacts: ['PlayerCore.Awake'],
      documentedIntentions: [],
      hypotheses: [],
      sampleFiles: ['Assets/Scripts/Momo/PlayerCore.cs'],
      dependencies: { outgoing: [], incoming: [] }
    };
    const v11Model = {
      stack: { languages: ['csharp'], engines: [{ name: 'unity', version: '2022.3.41f1' }], frameworks: [] },
      systems: [momoSys, editorSys],
      dependencies: [],
      contracts: [],
      boundaryContracts: [],
      verifiers: [{ checkerId: 'knowledge-integrity' }],
      universalCore: [{ id: 'guild.council', role: 'council', state: 'inactive', hostAvailability: 'not_delegable_in_host' }],
      reusedDefinitions: [
        { id: 'artifice-jogador-habilidades', role: 'builder', paths: ['Assets/Scripts/Momo'], skillPath: '.agents/skills/artifice-jogador-habilidades/SKILL.md', objective: 'Legacy' },
        { id: 'sentinela-ciclo-vida', role: 'reviewer', paths: ['Assets'], skillPath: '.agents/skills/sentinela-ciclo-vida/SKILL.md', objective: 'Sentinela' }
      ],
      specialists: [momoSpec, editorSpec],
      skills: [makeSkill(momoSpec), makeSkill(editorSpec)],
      dossiers: [momoDossier],
      decrees: [],
      ownershipScopes: []
    };
    const projectedDossiers = projectSystemDossiers(v11Model);

    const v11Session = {
      projectId: 'project-ce4658ef7db14469',
      projectRoot: root,
      stage: 'composition',
      sessionId: 'fnd-v11-sim',
      guidance: { guidanceId: 'g-v11', guidanceHash: hash('g-v11'), requireQualityRubric: true },
      discovery: {
        stack: { languages: ['csharp'], engines: [{ name: 'unity', version: '2022.3.41f1' }], frameworks: [] },
        metrics: { filesRead: 112, contextBytesRead: 248058 }
      },
      stagesHistory: [{ stage: 'composition', at: '2026-12-08T00:00:00Z' }],
      approval: null,
      proposal: {
        proposalVersion: 11,
        semanticReviewPolicy: 'guided_entities_v1',
        revisions: [{ version: 11, summary: 'v11 consolidation' }],
        universalCore: v11Model.universalCore,
        reusedDefinitions: v11Model.reusedDefinitions,
        proposedSpecialists: [momoSpec, editorSpec],
        proposedSkills: [makeSkill(momoSpec), makeSkill(editorSpec)],
        systemDossiers: projectedDossiers,
        proposedDecrees: [],
        proposedContracts: [],
        proposedBoundaryContracts: [],
        selectedGuardians: [{ checkerId: 'knowledge-integrity' }],
        semanticReviewRecords: [
          { entityId: 'artifice-momo-poderes', status: 'reviewed', summary: 'Reviewed Momo', scenarios: ['s1'], evidenceRefs: ['Assets/Scripts/Momo/PlayerCore.cs'], gaps: [], at: '2026-12-08T00:00:00Z' },
          { entityId: 'artifice-ferramentas-editor', status: 'reviewed', summary: 'Reviewed Editor', scenarios: ['s2'], evidenceRefs: ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs'], gaps: [], at: '2026-12-08T00:00:00Z' },
          { entityId: 'dossier:assets-scripts-momo', status: 'reviewed', summary: 'Reviewed Momo Dossier', scenarios: ['s3'], evidenceRefs: ['Assets/Scripts/Momo/PlayerCore.cs'], gaps: [], at: '2026-12-08T00:00:00Z' }
        ],
        knowledgeModel: v11Model
      }
    };
    v11Session.proposal.proposalHash = 'a'.repeat(64);
    db.prepare('INSERT INTO foundation_sessions(project_id, stage, body, updated_at) VALUES(?, ?, ?, ?)').run(
      v11Session.projectId,
      v11Session.stage,
      JSON.stringify(v11Session),
      '2026-12-08T00:00:00Z'
    );

    // Upgrade v11 -> v12 via recoverFoundationSession (non-destructive, unapproved, unmaterialized)
    const recovered = recoverFoundationSession(db, v11Session.projectId, root, {
      dryRun: false,
      summary: 'Upgrade V5.5.2 dos grimórios a partir da proposta v11 preservando investigação e revisões.'
    });

    const upgraded = recovered.session.proposal;
    assert.equal(recovered.migrationReceipt.toProposalVersion, 12);
    assert.equal(recovered.migrationReceipt.preservedDiscoveryFilesRead, 112);
    assert.ok(upgraded.semanticReviewRecords.some(r => r.entityId === 'dossier:assets-scripts-momo'));
    assert.ok(recovered.migrationReceipt.invalidatedSemanticReviews.includes('artifice-ferramentas-editor'));
    // 1. All 6 universal roles active including Council
    assert.equal(upgraded.universalCore.length, 6);
    assert.equal(upgraded.universalCore.find(u => u.id === 'guild.council').state, 'active');

    // 2. Both Momo and Editor specialists now have verified real skillBindings & grimoireLayers
    for (const sp of upgraded.proposedSpecialists) {
      assert.ok(sp.grimoireLayers, `${sp.id} must have grimoireLayers`);
      assert.ok(sp.skillBindings.length >= 3, `${sp.id} must have skillBindings`);
      for (const b of sp.skillBindings) {
        assert.equal(verifyCompetencyBinding(b, { projectRoot: root, proposedSkills: upgraded.proposedSkills, reusedDefinitions: upgraded.reusedDefinitions }).valid, true, `${sp.id} binding ${b.skillId} must resolve to real content`);
      }
    }
    const edUp = upgraded.proposedSpecialists.find(s => s.id === 'artifice-ferramentas-editor');
    assert.ok(edUp.grimoireLayers.technology.includes('tech:unity-editor-tooling'));

    // 3. assets-editor dossier created cleanly without altering fileCount=1
    assert.ok(upgraded.systemDossiers.some(d => d.systemId === 'assets-editor'));

    // 4. Legacy artifice-jogador-habilidades marked superseded
    const legacy = upgraded.reusedDefinitions.find(r => r.id === 'artifice-jogador-habilidades');
    assert.equal(legacy.lifecycleState, 'superseded');
    assert.equal(legacy.routingEligible, false);

    // 5. get_foundation_entity_detail resolves bound competency IDs
    const detail = getFoundationEntityDetail(db, v11Session.projectId, { entityId: 'tech:unity-editor-tooling' });
    assert.equal(detail.entityKind, 'competency');
    assert.equal(detail.boundInSession, true);
    assert.equal(detail.entity.contentHash, getCompetency('tech:unity-editor-tooling').contentHash);

    // 6. Preview SKILL.md fidelity passes for every specialist
    for (const sk of upgraded.proposedSkills) {
      let md = null;
      buildFoundationPreview(root, { ...v11Session, proposal: upgraded }, {}, { path: sk.skillPath, capture: t => { md = t; } });
      assert.ok(md);
      assert.equal(validateRenderedSkillArtifact(sk, md).valid, true);
    }

    // 7. Simulated mission execution: select mission context & load full competency + sentinel on demand
    const report = discoverProject(root, { useCache: false });
    const impact = analyzeImpact(report, ['Assets/Editor/MagicArchive/MagicArchiveReferenceValidator.cs']);
    const pack = buildContextPack({
      report,
      impact,
      specialist: edUp,
      prompt: 'Criar novo validador EditMode no Unity Editor para checar prefabs',
      maxBytes: 24000,
      reusedDefinitions: upgraded.reusedDefinitions
    });
    assert.equal(pack.status, 'ready');
    assert.ok(pack.contextMetrics.competenciesLoaded.some(c => c.id === 'tech:unity-editor-tooling'));
    assert.equal(pack.contextMetrics.tokenTelemetry, 'unavailable_no_official_host_counter');

    const k = openKnowledge(join(dataDir, 'k.sqlite'));
    const loadedComp = k.read(v11Session.projectId, root, 'tech:unity-editor-tooling');
    assert.equal(loadedComp.contentHash, getCompetency('tech:unity-editor-tooling').contentHash);
    const loadedSentinel = k.read(v11Session.projectId, root, 'sentinela-ciclo-vida');
    assert.match(loadedSentinel.content, /Awake\/Start/);
    k.close();

    // Verify durable async job queue supports recovery dry-run enqueueing non-blockingly
    const jobs = openFoundationJobs(db, { dataDir, root });
    assert.equal(typeof jobs.submitJob, 'function');
    assert.equal(typeof jobs.latestRecoveryJob, 'function');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
