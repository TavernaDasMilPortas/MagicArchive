import {approveReviewedFixture as approveFoundationProposal} from './helpers/review-foundation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { discoverProject, getDiscoveryStage } from '../packages/project-kit/foundation/discovery.mjs';
import { composeGuildProposal } from '../packages/project-kit/foundation/guild-composer.mjs';
import {
  confirmFoundationActivation,
  getFoundationStatus,
  materializeFoundation,
  startOrResumeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';
import { evaluateReconnaissance } from '../packages/project-kit/foundation/reconnaissance.mjs';
import { loadCatalog } from '../packages/project-kit/importer.mjs';
import { buildLibraryWorld } from '../apps/dashboard/src/world/generator.ts';

function makeTmpDir(label) {
  return mkdtempSync(join(tmpdir(), `ma-fnd-${label}-`));
}

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
}

function openTestDb(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  applyMigrations(db);
  return db;
}

const EMPTY_SNAPSHOT = { cursor: 0, runs: [], questions: [], candidates: [], decrees: [], incidents: [], tools: [] };

test('1. Empty project: compact universal guild, compact library, no arbitrary specialists or narrative role', () => {
  const root = makeTmpDir('empty');
  const dataDir = makeTmpDir('empty-data');
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-empty', root);
    assert.equal(session.discovery.isEmptyProject, true);
    assert.equal(session.proposal.libraryProfile, 'compact');
    assert.equal(session.proposal.proposedSpecialists.length, 0);
    assert.ok(session.proposal.universalCore.length >= 4);
    assert.equal(session.observableCosts.tokenCountStatus, 'unavailable_not_fabricated');
    assert.equal(typeof session.observableCosts.discoveryBytesRead, 'number');

    const slice = getDiscoveryStage(session.discovery, 'overview');
    assert.ok(slice && typeof slice === 'object' && slice.stack);

    approveFoundationProposal(db, 'proj-empty');
    const mat = materializeFoundation(db, dataDir, 'proj-empty', root);
    assert.equal(mat.stage, 'awaiting_host_discovery');

    const catalog = loadCatalog(root);
    assert.equal(catalog.origin, 'docs/magicarchive/guild-catalog.json');
    const world = buildLibraryWorld('proj-empty', catalog.agents.slice(0, 3), EMPTY_SNAPSHOT);
    assert.ok(world.rooms.length <= 5, `Empty project should yield compact library, got ${world.rooms.length} rooms`);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('2. Small Unity project: detects engine/version, preserves gameplay code, avoids redundant specialists', () => {
  const root = makeTmpDir('unity-small');
  const dataDir = makeTmpDir('unity-small-data');
  writeFiles(root, {
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
    'Packages/manifest.json': JSON.stringify({ dependencies: { 'com.unity.netcode.gameobjects': '2.0.0' } }),
    'Assets/Scripts/Player/PlayerMover.cs': 'using UnityEngine;\npublic class PlayerMover : MonoBehaviour {}\n',
    'Assets/Scripts/Player/PlayerCamera.cs': 'using UnityEngine;\npublic class PlayerCamera : MonoBehaviour {}\n',
    '.env': 'SECRET_TOKEN=super_secret_should_never_be_indexed\n',
    'Library/ArtifactDB/huge.cs': '// generated unity library noise\n'
  });
  const priorPlayerBytes = readFileSync(join(root, 'Assets/Scripts/Player/PlayerMover.cs'), 'utf8');
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-unity-small', root);
    assert.equal(session.discovery.stack.engines[0].name, 'unity');
    assert.equal(session.discovery.stack.engines[0].version, '6000.3.6f1');
    assert.equal(session.discovery.stack.languages.includes('csharp'), true);

    // Ensure .env and Library/ were completely excluded
    const serialized = JSON.stringify(session.discovery);
    assert.equal(serialized.includes('super_secret_should_never_be_indexed'), false);
    assert.equal(serialized.includes('ArtifactDB'), false);

    // Guardians should include Unity static checks
    assert.ok(session.proposal.selectedGuardians.some(g => g.checkerId === 'unity-duplicate-guid'));

    approveFoundationProposal(db, 'proj-unity-small');
    const matUnity = materializeFoundation(db, dataDir, 'proj-unity-small', root);
    assert.equal(matUnity.stage, 'awaiting_host_discovery');

    // Zero IDs must NEVER conclude the ritual
    assert.throws(
      () => confirmFoundationActivation(db, 'proj-unity-small', { confirmedHostIds: [] }),
      err => err.code === 'EMPTY_CONFIRMATION'
    );
    confirmFoundationActivation(db, 'proj-unity-small', {
      confirmations: matUnity.materialization.materializedDefinitions.map(d => ({
        id: d.id,
        version: d.version,
        packageHash: d.packageHash,
        hostType: d.targetKind,
        evidence: 'agy plugin validate --strict'
      }))
    });

    const finalSt = getFoundationStatus(db, 'proj-unity-small');
    assert.equal(finalSt.stage, 'completed');
    // Gameplay source code must remain untouched byte-for-byte
    assert.equal(readFileSync(join(root, 'Assets/Scripts/Player/PlayerMover.cs'), 'utf8'), priorPlayerBytes);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('3. Multi-system Unity project: asmdef dependency map, full specialist fields, structured dossiers, larger library', () => {
  const root = makeTmpDir('unity-multi');
  const dataDir = makeTmpDir('unity-multi-data');
  writeFiles(root, {
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
    'README.md': '# Haunted Party\nCo-op horror party prototype.\n',
    'Assets/Game/Networking/Game.Networking.asmdef': JSON.stringify({ name: 'Game.Networking', references: [] }),
    'Assets/Game/Networking/LobbySync.cs': 'namespace Game.Networking { public class LobbySync {} }\n',
    'Assets/Game/Networking/MatchRpc.cs': 'namespace Game.Networking { public class MatchRpc {} }\n',
    'Assets/Game/Gameplay/Game.Gameplay.asmdef': JSON.stringify({ name: 'Game.Gameplay', references: ['Game.Networking'] }),
    'Assets/Game/Gameplay/RoundLoop.cs': 'using Game.Networking;\npublic class RoundLoop {}\n',
    'Assets/Game/Gameplay/ScoreBoard.cs': 'public class ScoreBoard {}\n',
    'Assets/Game/UI/Game.UI.asmdef': JSON.stringify({ name: 'Game.UI', references: ['Game.Gameplay', 'Game.Networking'] }),
    'Assets/Game/UI/HudController.cs': 'using Game.Gameplay;\npublic class HudController {}\n',
    'Assets/Game/UI/LobbyMenu.cs': 'public class LobbyMenu {}\n',
    'Assets/Game/Procedural/Game.Procedural.asmdef': JSON.stringify({ name: 'Game.Procedural', references: [] }),
    'Assets/Game/Procedural/CityBuilder.cs': 'public class CityBuilder {}\n',
    'Assets/Game/Procedural/NavMeshBaker.cs': 'public class NavMeshBaker {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-unity-multi', root);
    const { discovery, proposal } = session;

    assert.ok(discovery.systems.length >= 4);
    assert.ok(discovery.dependencyGraph.edges.some(e => e.to === 'networking' || e.evidence.includes('.asmdef')));
    assert.ok(proposal.proposedSpecialists.length >= 3);

    // Every proposed specialist has all required documentation/contract fields
    for (const sp of proposal.proposedSpecialists) {
      assert.ok(sp.id);
      assert.ok(sp.family);
      assert.ok(sp.objective);
      assert.ok(Array.isArray(sp.responsibilities) && sp.responsibilities.length > 0);
      assert.ok(Array.isArray(sp.boundaries) && sp.boundaries.length > 0);
      assert.ok(Array.isArray(sp.competencies) && sp.competencies.length > 0);
      assert.ok(Array.isArray(sp.paths) && sp.paths.length > 0);
      assert.equal(typeof sp.delegationCriteria === 'string' && sp.delegationCriteria.length > 0, true);
      assert.ok(Array.isArray(sp.mandatoryCheckers) && sp.mandatoryCheckers.length > 0);
      assert.ok(Array.isArray(sp.acceptanceCriteria) && sp.acceptanceCriteria.length > 0);
      assert.ok(sp.dossier);
      assert.ok(Array.isArray(sp.evidence) && sp.evidence.length > 0);
    }

    approveFoundationProposal(db, 'proj-unity-multi');
    materializeFoundation(db, dataDir, 'proj-unity-multi', root);

    // Verify dossier separation: Fatos Observados / Intenções Documentadas / Hipóteses
    const dossierSample = proposal.systemDossiers[0];
    const dossierMd = readFileSync(join(root, dossierSample.dossierPath), 'utf8');
    assert.match(dossierMd, /## Fatos Observados/);
    assert.match(dossierMd, /## Intenções Documentadas/);
    assert.match(dossierMd, /## Hipóteses e Lacunas de Conhecimento/);

    const catalog = loadCatalog(root);
    const smallWorld = buildLibraryWorld('proj-unity-multi', catalog.agents.slice(0, 3), EMPTY_SNAPSHOT, null, { seed: 42 });
    const fullWorld = buildLibraryWorld('proj-unity-multi', catalog.agents, EMPTY_SNAPSHOT, null, { seed: 42 });
    assert.ok(fullWorld.rooms.length > smallWorld.rooms.length, 'Complex multi-system project must generate a larger library than compact project');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('4. Non-Unity TypeScript/React/Node project: detects JS/TS/React stack without Unity checks', () => {
  const root = makeTmpDir('non-unity');
  const dataDir = makeTmpDir('non-unity-data');
  writeFiles(root, {
    'package.json': JSON.stringify({
      name: 'web-app',
      dependencies: { react: '^19.0.0', express: '^5.0.0' },
      devDependencies: { typescript: '^5.7.0', vitest: '^2.0.0' },
      scripts: { test: 'vitest run' }
    }),
    'tsconfig.json': '{}',
    'src/server/index.ts': 'import { buildRouter } from "./routes";\nexport function start() { return buildRouter(); }\n',
    'src/server/routes.ts': 'export function buildRouter() { return []; }\n',
    'src/web/App.tsx': 'import "../server/routes";\nexport function App() { return null; }\n',
    'src/web/Button.tsx': 'export function Button() { return null; }\n'
  });
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-web', root);
    assert.equal(session.discovery.stack.engines.some(e => e.name === 'unity'), false);
    assert.equal(session.discovery.stack.engines.some(e => e.name === 'node'), true);
    assert.equal(session.discovery.stack.languages.includes('typescript'), true);
    assert.equal(session.discovery.stack.frameworks.includes('react'), true);
    assert.equal(session.proposal.selectedGuardians.some(g => g.checkerId.startsWith('unity-')), false);
    assert.ok(session.proposal.selectedGuardians.some(g => g.checkerId === 'knowledge-integrity'));
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('5. Pre-configured .agents skills/rules project: imports existing definitions without duplicates', () => {
  const root = makeTmpDir('preconf');
  const dataDir = makeTmpDir('preconf-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'preconf', dependencies: {} }),
    '.agents/skills/gameplay-artifice/SKILL.md': '---\nname: gameplay-artifice\ndescription: Custom skill\n---\n# Custom Gameplay Skill\n',
    '.agents/rules/custom-safety.md': '# Custom Safety Rule\nAlways preserve save compatibility.\n',
    'src/combat/CombatSystem.ts': 'export class CombatSystem {}\n',
    'src/combat/DamageCalc.ts': 'export function calcDamage() { return 1; }\n'
  });
  const priorSkill = readFileSync(join(root, '.agents/skills/gameplay-artifice/SKILL.md'), 'utf8');
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-preconf', root);
    assert.ok(session.discovery.existingAgents.installedSkills.some(s => s.includes('gameplay-artifice')));
    assert.ok(session.discovery.existingAgents.installedRules.some(r => r.includes('custom-safety')));
    assert.ok(session.proposal.reusedDefinitions.some(r => r.id === 'gameplay-artifice'));

    approveFoundationProposal(db, 'proj-preconf');
    materializeFoundation(db, dataDir, 'proj-preconf', root);
    assert.equal(readFileSync(join(root, '.agents/skills/gameplay-artifice/SKILL.md'), 'utf8'), priorSkill);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('6. Fragmentos project: preserves Colmeia catalogo.json 100% and creates zero 2nd coordinator', () => {
  const root = makeTmpDir('fragmentos');
  const dataDir = makeTmpDir('fragmentos-data');
  const colmeiaCatalog = {
    schemaVersion: 1,
    agents: [
      { id: 'colmeia.rainha', role: 'coordinator', title: 'Rainha da Colmeia', scope: 'core', competencies: ['orchestration'] },
      { id: 'colmeia.escrivao', role: 'reporter', title: 'Escrivão', scope: 'core', competencies: ['reporting'] },
      { id: 'colmeia.arquiteto', role: 'gdd', title: 'Arquiteto de Sistemas', scope: 'project', paths: ['src/combat'] }
    ]
  };
  writeFiles(root, {
    'docs/colmeia/catalogo.json': JSON.stringify(colmeiaCatalog, null, 2),
    'src/combat/TurnManager.ts': 'export class TurnManager {}\n',
    'src/combat/SkillResolver.ts': 'export class SkillResolver {}\n'
  });
  const colmeiaBefore = readFileSync(join(root, 'docs/colmeia/catalogo.json'), 'utf8');
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-frag', root);
    assert.equal(session.discovery.existingAgents.colmeiaPresent, true);
    assert.equal(session.proposal.colmeiaPreserved, true);
    assert.equal(
      session.proposal.universalCore.some(u => u.id === 'guild.archmage'),
      false,
      'Must NOT propose guild.archmage as a second coordinator when Colmeia exists'
    );
    assert.ok(session.proposal.reusedDefinitions.some(u => u.id === 'colmeia.rainha' && u.reusedFromExisting === true));

    approveFoundationProposal(db, 'proj-frag');
    materializeFoundation(db, dataDir, 'proj-frag', root);

    // Must not overwrite docs/colmeia/catalogo.json or replace it with guild-catalog.json
    assert.equal(readFileSync(join(root, 'docs/colmeia/catalogo.json'), 'utf8'), colmeiaBefore);
    assert.equal(existsSync(join(root, 'docs/magicarchive/guild-catalog.json')), false);
    const loaded = loadCatalog(root);
    assert.equal(loaded.origin, 'docs/colmeia/catalogo.json');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('7. Idempotency: re-running foundation and materialization does not duplicate definitions or files', () => {
  const root = makeTmpDir('idemp');
  const dataDir = makeTmpDir('idemp-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'idemp-app' }),
    'src/audio/AudioMixer.ts': 'export class AudioMixer {}\n',
    'src/audio/SoundBank.ts': 'export class SoundBank {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-idemp', root);
    approveFoundationProposal(db, 'proj-idemp');
    materializeFoundation(db, dataDir, 'proj-idemp', root);
    const firstCatalog = readFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), 'utf8');
    const firstCount = JSON.parse(firstCatalog).agents.length;

    // Force rediscover & rematerialize
    startOrResumeFoundation(db, dataDir, 'proj-idemp', root, { forceRediscover: true });
    approveFoundationProposal(db, 'proj-idemp');
    const secondMat = materializeFoundation(db, dataDir, 'proj-idemp', root);
    const secondCount = JSON.parse(readFileSync(join(root, 'docs/magicarchive/guild-catalog.json'), 'utf8')).agents.length;

    assert.equal(secondCount, firstCount, 'Agent definitions must not be duplicated on reinstall/re-foundation');
    assert.equal(secondMat.materialization.writtenFiles.length, 0, 'Idempotent run should produce zero redundant writes');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('8. Interruption & Resume: SQLite persistence resumes interrupted session safely', () => {
  const root = makeTmpDir('resume');
  const dataDir = makeTmpDir('resume-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'resume-app' }),
    'src/inventory/Bag.ts': 'export class Bag {}\n',
    'src/inventory/Item.ts': 'export class Item {}\n'
  });
  const db1 = openTestDb(dataDir);
  let sessionId;
  try {
    const res1 = startOrResumeFoundation(db1, dataDir, 'proj-resume', root);
    sessionId = res1.session.sessionId;
    approveFoundationProposal(db1, 'proj-resume', { note: 'Saved before interruption' });
  } finally {
    db1.close();
  }

  const db2 = openTestDb(dataDir);
  try {
    const resumed = startOrResumeFoundation(db2, dataDir, 'proj-resume', root);
    assert.equal(resumed.resumed, true);
    assert.equal(resumed.session.sessionId, sessionId);
    assert.equal(resumed.session.stage, 'approval');
    assert.equal(resumed.session.approval.note, 'Saved before interruption');

    const mat = materializeFoundation(db2, dataDir, 'proj-resume', root);
    assert.equal(mat.stage, 'awaiting_host_discovery');
  } finally {
    db2.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('9. Failure & Rollback: mid-materialization exception rolls back written files and Academy installs', () => {
  const root = makeTmpDir('rollback');
  const dataDir = makeTmpDir('rollback-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'rollback-app' }),
    'src/physics/Collider.ts': 'export class Collider {}\n',
    'src/physics/Solver.ts': 'export class Solver {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-rb', root);
    approveFoundationProposal(db, 'proj-rb');

    assert.throws(
      () =>
        materializeFoundation(db, dataDir, 'proj-rb', root, {
          _afterWriteFile(_relPath, idx) {
            if (idx >= 1) throw new Error('Simulated disk/permission fault during materialization');
          }
        }),
      /Simulated disk\/permission fault/
    );

    const st = getFoundationStatus(db, 'proj-rb');
    assert.equal(st.stage, 'rolled_back');
    assert.equal(existsSync(join(root, 'docs/magicarchive/architecture-map.json')), false);
    assert.equal(existsSync(join(root, 'docs/magicarchive/guild-catalog.json')), false);

    // Retry cleanly after rollback must succeed
    approveFoundationProposal(db, 'proj-rb');
    const okMat = materializeFoundation(db, dataDir, 'proj-rb', root);
    assert.equal(okMat.stage, 'awaiting_host_discovery');
    assert.equal(existsSync(join(root, 'docs/magicarchive/guild-catalog.json')), true);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('10. Subsequent reconnaissance + non-destructive library growth preserves existing rooms and detects new system', () => {
  const root = makeTmpDir('recon');
  const dataDir = makeTmpDir('recon-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'recon-app' }),
    'src/core/Engine.ts': 'export class Engine {}\n',
    'src/core/Clock.ts': 'export class Clock {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    const { session: baseline } = startOrResumeFoundation(db, dataDir, 'proj-recon', root);
    approveFoundationProposal(db, 'proj-recon');
    materializeFoundation(db, dataDir, 'proj-recon', root);

    const initialAgents = loadCatalog(root).agents;
    const baseWorld = buildLibraryWorld('proj-recon', initialAgents, EMPTY_SNAPSHOT, null, { seed: 77 });
    const baseRoomsById = new Map(baseWorld.rooms.map(r => [r.roomId, r]));

    // Now add a brand new subsystem importing core
    writeFiles(root, {
      'src/ai/BehaviorTree.ts': 'import "../core/Engine";\nexport class BehaviorTree {}\n',
      'src/ai/Blackboard.ts': 'export class Blackboard {}\n',
      'src/core/Engine.ts': 'export class Engine { tick() {} }\n'
    });

    const recon = evaluateReconnaissance(root, baseline);
    assert.ok(recon.signalsCount > 0);
    assert.ok(recon.recommendations.some(r => r.action === 'create_specialist' && r.systemId === 'ai'));
    assert.ok(recon.recommendations.some(r => r.action === 'expand_library' && r.targetId === 'ai'));
    assert.ok(recon.recommendations.some(r => r.action === 'review_dossier_or_decree'));

    // Grow world with new specialist using baseWorld as prior layout: existing rooms preserve topology & coordinates
    const expandedAgents = [
      ...initialAgents,
      { id: 'artifice-ai', role: 'discipline', title: 'Artífice de IA', scope: 'project' },
      { id: 'artifice-fx', role: 'builder', title: 'Artífice de FX', scope: 'project' },
      { id: 'artifice-qa', role: 'checker', title: 'Guardião QA', scope: 'project' }
    ];
    const grownWorld = buildLibraryWorld('proj-recon', expandedAgents, EMPTY_SNAPSHOT, baseWorld);
    assert.equal(grownWorld.seed, baseWorld.seed);
    assert.ok(grownWorld.rooms.length >= baseWorld.rooms.length);
    for (const [id, oldRoom] of baseRoomsById.entries()) {
      const preserved = grownWorld.rooms.find(r => r.roomId === id);
      assert.ok(preserved, `Previous room ${id} must be preserved on incremental expansion`);
      assert.equal(preserved.x, oldRoom.x);
      assert.equal(preserved.y, oldRoom.y);
      assert.equal(preserved.templateId, oldRoom.templateId);
    }
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
