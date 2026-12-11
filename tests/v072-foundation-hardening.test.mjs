import {approveReviewedFixture as approveFoundationProposal} from './helpers/review-foundation.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import {
  buildFoundationPreview,
  getFoundationStatus,
  materializeFoundation,
  startOrResumeFoundation
} from '../packages/project-kit/foundation/ritual.mjs';

function makeTmpDir(label) {
  return mkdtempSync(join(tmpdir(), `ma-v072-${label}-`));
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

test('Stage A1: blocks symlink/junction escape in docs/magicarchive/dossiers with zero external writes', () => {
  const root = makeTmpDir('sym-proj');
  const outside = makeTmpDir('sym-out');
  const dataDir = makeTmpDir('sym-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'sym-app' }),
    'src/inventory/Bag.ts': 'export class Bag {}\n',
    'src/inventory/Item.ts': 'export class Item {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-sym', root);
    approveFoundationProposal(db, 'proj-sym');

    mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(outside, join(root, 'docs', 'magicarchive', 'dossiers'), linkType);

    assert.throws(
      () => materializeFoundation(db, dataDir, 'proj-sym', root),
      err => err.code === 'SYMLINK_ESCAPE' || err.code === 'PATH_ESCAPE' || /symlink|junction|escape/i.test(err.message)
    );
    assert.equal(existsSync(join(outside, 'inventory.md')), false, 'No file may ever be written outside project root via symlink/junction');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Stage A2: preserves customized dossier across re-materialization with CUSTOMIZATION_CONFLICT and preview hash binding', () => {
  const root = makeTmpDir('custom');
  const dataDir = makeTmpDir('custom-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'custom-app' }),
    'src/inventory/Bag.ts': 'export class Bag {}\n',
    'src/inventory/Item.ts': 'export class Item {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    const res1 = startOrResumeFoundation(db, dataDir, 'proj-custom', root);
    const preview1 = buildFoundationPreview(root, res1.session);
    assert.equal(preview1.hasConflicts, false);

    // Mismatched hash must be rejected on approval
    assert.throws(
      () => approveFoundationProposal(db, 'proj-custom', { expectedProposalHash: 'deadbeef' }),
      err => err.code === 'PROPOSAL_HASH_MISMATCH'
    );

    approveFoundationProposal(db, 'proj-custom', {
      expectedProposalHash: res1.session.proposal.proposalHash,
      expectedVersion: res1.session.proposal.proposalVersion
    });
    materializeFoundation(db, dataDir, 'proj-custom', root);

    // User manually customizes generated dossier
    const dossierPath = join(root, 'docs', 'magicarchive', 'dossiers', 'inventory.md');
    const customNote = '\n## Decisão Manual do Autor\nContrato fixado em produção.\n';
    writeFileSync(dossierPath, readFileSync(dossierPath, 'utf8') + customNote, 'utf8');

    // Rediscover (e.g. adding new file in inventory) and retry materialization
    writeFiles(root, { 'src/inventory/Weight.ts': 'export function weight() { return 1; }\n' });
    const res2 = startOrResumeFoundation(db, dataDir, 'proj-custom', root, { forceRediscover: true });
    const preview2 = buildFoundationPreview(root, res2.session);
    assert.equal(preview2.hasConflicts, true);
    assert.ok(preview2.conflicts.some(c => c.relativePath === 'docs/magicarchive/dossiers/inventory.md'));

    approveFoundationProposal(db, 'proj-custom');
    assert.throws(
      () => materializeFoundation(db, dataDir, 'proj-custom', root),
      err => err.code === 'CUSTOMIZATION_CONFLICT'
    );
    assert.ok(readFileSync(dossierPath, 'utf8').includes('Decisão Manual do Autor'), 'Customized dossier must never be overwritten');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Stage A3: real subprocess crash recovers durable journal cleanly, and external edit during rollback flags rollback_incomplete', () => {
  const root = makeTmpDir('crash');
  const dataDir = makeTmpDir('crash-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'crash-app' }),
    'src/inventory/Bag.ts': 'export class Bag {}\n',
    'src/inventory/Item.ts': 'export class Item {}\n'
  });

  // 1) Child process writes 1st file and hard-exits (process.exit(99)) simulating crash
  const crashScript = `
    import { mkdirSync } from 'node:fs';
    import { join } from 'node:path';
    import { DatabaseSync } from 'node:sqlite';
    import { applyMigrations } from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'apps/local-service/migrations.mjs')).href)};
    import {approveReviewedFixture as approveFoundationProposal} from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'tests/helpers/review-foundation.mjs')).href)};
    import { startOrResumeFoundation, materializeFoundation } from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'packages/project-kit/foundation/ritual.mjs')).href)};
    const root = ${JSON.stringify(root)};
    const dataDir = ${JSON.stringify(dataDir)};
    mkdirSync(dataDir, { recursive: true });
    const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    startOrResumeFoundation(db, dataDir, 'proj-crash', root);
    approveFoundationProposal(db, 'proj-crash');
    materializeFoundation(db, dataDir, 'proj-crash', root, {
      _afterWriteFile(_rel, idx) {
        if (idx === 0) process.exit(99);
      }
    });
  `;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', crashScript], { encoding: 'utf8' });
  assert.equal(child.status, 99, child.stderr || 'Child crash process failed unexpectedly');
  assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'architecture-map.json')), true, 'First file existed before crash');

  // Restart & recover
  const db = openTestDb(dataDir);
  try {
    const st = getFoundationStatus(db, 'proj-crash', { dataDir, root });
    assert.equal(st.stage, 'rolled_back');
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'architecture-map.json')), false, 'Recovered journal must revert written partial files');

    // 2) If a written file is altered externally before rollback triggers, must report rollback_incomplete (NEVER rolled_back)
    approveFoundationProposal(db, 'proj-crash');
    assert.throws(() =>
      materializeFoundation(db, dataDir, 'proj-crash', root, {
        _afterWriteFile(rel, idx) {
          if (idx === 0) {
            writeFileSync(join(root, rel), '{"tampered_by_user":true}\n', 'utf8');
          }
          if (idx === 1) {
            throw new Error('Abort after tamper');
          }
        }
      })
    );
    const stInc = getFoundationStatus(db, 'proj-crash');
    assert.equal(stInc.stage, 'rollback_incomplete');
    assert.ok(Array.isArray(stInc.session.rollbackConflicts) && stInc.session.rollbackConflicts.length > 0);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

import { loadCatalog } from '../packages/project-kit/importer.mjs';
import { index as indexKnowledge, stale as staleKnowledge } from '../packages/project-kit/knowledge.mjs';
import { suggestSpecialist } from '../packages/project-kit/delegation/index.mjs';
import { recordDossierReview } from '../packages/project-kit/dossier-review.mjs';
import { buildLibraryWorld } from '../apps/dashboard/src/world/generator.ts';

test('Stage B1: Colmeia + guild-extensions composition preserves Colmeia bytes, single coordinator, skill vs agent separation, and visibility', () => {
  const root = makeTmpDir('colmeia-ext');
  const dataDir = makeTmpDir('colmeia-ext-data');
  const colmeiaCatalog = {
    schemaVersion: 1,
    agents: [
      { id: 'colmeia.rainha', role: 'coordinator', title: 'Rainha da Colmeia', scope: 'core', competencies: ['orchestration'] },
      { id: 'colmeia.escrivao', role: 'reporter', title: 'Escrivão', scope: 'core', competencies: ['reporting'] }
    ]
  };
  writeFiles(root, {
    'docs/colmeia/catalogo.json': JSON.stringify(colmeiaCatalog, null, 2),
    '.agents/skills/helper-only/SKILL.md': '---\nname: helper-only\ndescription: Skill standalone\n---\n',
    'src/inventory/Bag.ts': 'export class Bag {}\n',
    'src/inventory/Item.ts': 'export class Item {}\n'
  });
  const colmeiaBytesBefore = readFileSync(join(root, 'docs/colmeia/catalogo.json'), 'utf8');
  const db = openTestDb(dataDir);
  try {
    const { session } = startOrResumeFoundation(db, dataDir, 'proj-col-ext', root);
    const skillEntry = session.proposal.reusedDefinitions.find(r => r.id === 'helper-only');
    assert.ok(skillEntry);
    assert.equal(skillEntry.entityKind, 'skill_only');

    approveFoundationProposal(db, 'proj-col-ext');
    materializeFoundation(db, dataDir, 'proj-col-ext', root);

    // 1. Original Colmeia untouched byte-for-byte
    assert.equal(readFileSync(join(root, 'docs/colmeia/catalogo.json'), 'utf8'), colmeiaBytesBefore);

    // 2. Composed catalog contains Colmeia + artifice-inventory + general fallbacks, with ONLY 1 coordinator
    const loaded = loadCatalog(root);
    assert.equal(loaded.origin, 'docs/colmeia/catalogo.json');
    assert.equal(loaded.extensionOrigin, 'docs/magicarchive/guild-extensions.json');
    const coordinators = loaded.agents.filter(a => a.role === 'coordinator');
    assert.equal(coordinators.length, 1);
    assert.equal(coordinators[0].id, 'colmeia.rainha');

    const invArtifice = loaded.agents.find(a => a.id === 'artifice-inventory');
    assert.ok(invArtifice, 'Approved specialist must appear in composed catalog even when Colmeia exists');
    assert.equal(invArtifice.entityKind, 'agent_definition');
    assert.equal(invArtifice.skillPath, '.agents/skills/artifice-inventory/SKILL.md');

    // 3. Visible in delegation & procedural world; skill_only must NOT be delegated to as full specialist
    const suggested = suggestSpecialist(loaded, { paths: ['src/inventory/Bag.ts'], system: 'inventory' });
    assert.equal(suggested.recommended?.id, 'artifice-inventory');
    const skillOnlyDeleg = suggestSpecialist(
      { agents: [...loaded.agents, skillEntry] },
      { paths: ['.agents/skills/helper-only/SKILL.md'], competencies: ['helper-only'] }
    );
    assert.notEqual(skillOnlyDeleg.recommended?.id, 'helper-only');

    const world = buildLibraryWorld('proj-col-ext', loaded.agents, { cursor: 0, runs: [], questions: [], candidates: [], decrees: [], incidents: [], tools: [] });
    assert.ok(world.stations.some(s => s.agentId === 'artifice-inventory'), 'Composed specialist must receive a station in the continuous library');

    // 4. Re-import / re-materialize does not duplicate
    const reloaded = loadCatalog(root);
    assert.equal(reloaded.agents.filter(a => a.id === 'artifice-inventory').length, 1);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Stage B2: dossier YAML frontmatter populates paths, reviewedCommit, dependsOn, and selective/transitive staleness', () => {
  const root = makeTmpDir('dossier-meta');
  const dataDir = makeTmpDir('dossier-meta-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'dossier-app' }),
    'src/core/Clock.ts': 'export class Clock {}\n',
    'src/core/Bus.ts': 'export class Bus {}\n',
    'src/combat/Attack.ts': 'import "../core/Clock";\nexport class Attack {}\n',
    'src/combat/Hitbox.ts': 'export class Hitbox {}\n',
    'src/audio/Mixer.ts': 'export class Mixer {}\n',
    'src/audio/Sfx.ts': 'export class Sfx {}\n'
  });
  spawnSync('git', ['-C', root, 'init'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'config', 'user.email', 'test@magicarchive.local'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'config', 'user.name', 'Test'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'add', '.'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'commit', '-m', 'init'], { encoding: 'utf8' });

  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-dmeta', root);
    approveFoundationProposal(db, 'proj-dmeta');
    materializeFoundation(db, dataDir, 'proj-dmeta', root);

    const indexed = indexKnowledge(root).filter(i => i.type === 'dossier');
    assert.ok(indexed.length >= 3);
    const coreD = indexed.find(d => d.system === 'core');
    const combatD = indexed.find(d => d.system === 'combat');
    const audioD = indexed.find(d => d.system === 'audio');
    assert.ok(coreD.paths.includes('src/core'));
    assert.ok(coreD.reviewedCommit && coreD.reviewedCommit !== 'nogit');
    assert.ok(coreD.associatedFilesFingerprint);
    assert.ok(combatD.dependsOn.includes('dossier-core'));

    // Untracked change inside src/core should mark ONLY core and dependent combat stale, keeping audio current
    writeFiles(root, { 'src/core/Timer.ts': 'export class Timer {}\n' });
    const st1 = staleKnowledge(root);
    const stCore = st1.dossiers.find(d => d.system === 'core');
    const stCombat = st1.dossiers.find(d => d.system === 'combat');
    const stAudio = st1.dossiers.find(d => d.system === 'audio');
    assert.equal(stCore.needsReview, true);
    assert.equal(stCombat.needsReview, true, 'Dependent dossier combat must become stale transitively');
    assert.equal(stAudio.needsReview, false, 'Unrelated dossier audio must stay current');

    // Recording review with evidence updates baseline to clean current state
    recordDossierReview(root, coreD.id, ['git diff src/core'], 'artifice-core');
    const st2 = staleKnowledge(root);
    assert.equal(st2.dossiers.find(d => d.system === 'core').needsReview, false);
    assert.equal(st2.dossiers.find(d => d.system === 'combat').needsReview, false);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

import { discoverProject, getDiscoveryStage } from '../packages/project-kit/foundation/discovery.mjs';
import { evaluateReconnaissance } from '../packages/project-kit/foundation/reconnaissance.mjs';
import { reviseFoundationProposal } from '../packages/project-kit/foundation/ritual.mjs';

test('Stage C1: discovery disambiguates homonymous systems, honors nested/glob gitignore, limits physical reads, paginates 14+ systems and avoids false retirements when truncated', () => {
  const root = makeTmpDir('disc-c1');
  const dataDir = makeTmpDir('disc-c1-data');
  const bigContent = '// ' + 'X'.repeat(600000) + '\n';
  const files = {
    '.gitignore': 'src/private/**\n*.secret.ts\n!src/private/public-api.ts\n',
    'src/private/hidden.ts': 'export const leaked = "SHOULD_NOT_SCAN";\n',
    'src/private/deep/also-hidden.ts': 'export const leaked2 = true;\n',
    'src/private/public-api.ts': 'export const ok = true;\n',
    'src/core/.gitignore': 'local-only/\n',
    'src/core/local-only/scratch.ts': 'export const s = 1;\n',
    'src/core/Engine.ts': 'export class Engine {}\n',
    'src/core/Loop.ts': 'export class Loop {}\n',
    'packages/core/Shared.ts': 'export class Shared {}\n',
    'packages/core/Types.ts': 'export type Id = string;\n',
    'src/big/Huge.ts': bigContent,
    'src/big/Small.ts': 'export const small = 1;\n'
  };
  for (let i = 1; i <= 14; i++) {
    files[`src/mod${i}/Index.ts`] = `export const mod${i} = ${i};\n`;
    files[`src/mod${i}/Helper.ts`] = `export const helper${i} = ${i};\n`;
  }
  writeFiles(root, files);

  const cacheFile = join(dataDir, 'disc-cache.json');
  try {
    assert.throws(() => discoverProject(root, { maxFiles: 0 }), /Invalid discovery budget/);

    const report = discoverProject(root, { maxBytesPerFile: 256, maxTotalReadBytes: 4096, cacheFile });
    assert.equal(JSON.stringify(report.systems).includes('hidden.ts'), false, 'src/private/** must be ignored');
    assert.equal(JSON.stringify(report.systems).includes('scratch.ts'), false, 'nested .gitignore must be honored');
    assert.ok(report.metrics.contextBytesRead <= 4096, `Physical bytes read (${report.metrics.contextBytesRead}) exceeded budget`);
    assert.equal(report.completeness.truncated, true);

    const coreSystems = report.systems.filter(s => s.rootPath.endsWith('/core'));
    assert.equal(coreSystems.length, 2, 'Homonymous src/core and packages/core must stay distinct');
    assert.notEqual(coreSystems[0].id, coreSystems[1].id);
    assert.ok(coreSystems.some(s => s.id === 'src-core'));
    assert.ok(coreSystems.some(s => s.id === 'packages-core'));

    // Full scan without truncation sees all 14+ systems and paginates properly
    const full = discoverProject(root, { maxFiles: 4000, cacheFile });
    assert.ok(full.systems.length >= 16);
    const p1 = getDiscoveryStage(full, 'systems', { page: 1, pageSize: 10 });
    const p2 = getDiscoveryStage(full, 'systems', { page: 2, pageSize: 10 });
    assert.equal(p1.systems.length, 10);
    assert.equal(p2.systems.length, full.systems.length - 10);
    assert.equal(full.metrics.cacheHits > 0, true, 'Second scan must reuse cached file metadata selectively');

    // Truncated reconnaissance must NOT recommend false retirements
    const partialScan = discoverProject(root, { maxFiles: 3 });
    assert.equal(partialScan.completeness.truncated, true);
    const recon = evaluateReconnaissance(root, { discovery: full }, { maxFiles: 3 });
    assert.equal(recon.recommendations.some(r => r.action === 'retire_definition'), false);
    assert.ok(recon.recommendations.some(r => r.action === 'partial_inventory_notice'));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Stage C2: Archmage reviseFoundationProposal fixes grouping, records evidence/version, blocks duplicate coordinator and narrative', () => {
  const root = makeTmpDir('arch-rev');
  const dataDir = makeTmpDir('arch-rev-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'rev-app' }),
    'src/net-client/Client.ts': 'export class Client {}\n',
    'src/net-client/Socket.ts': 'export class Socket {}\n',
    'src/net-server/Server.ts': 'import "../net-client/Client";\nexport class Server {}\n',
    'src/net-server/Room.ts': 'export class Room {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    const start = startOrResumeFoundation(db, dataDir, 'proj-rev', root);
    const v1Hash = start.session.proposal.proposalHash;
    assert.equal(start.session.proposal.proposalVersion, 1);

    // Blocks narrative specialist by default
    assert.throws(
      () =>
        reviseFoundationProposal(db, 'proj-rev', root, {
          baseProposalHash: v1Hash,
          summary: 'Teste narrativo indevido',
          evidenceRefs: ['README.md'],
          specialistOverrides: [{ id: 'artifice-narrativa', action: 'add', role: 'narrative', justification: 'Não precisa', evidence: ['x'] }]
        }),
      err => err.code === 'NARRATIVE_SPECIALIST_BLOCKED'
    );

    // Blocks second coordinator
    assert.throws(
      () =>
        reviseFoundationProposal(db, 'proj-rev', root, {
          baseProposalHash: v1Hash,
          summary: 'Teste segundo coordenador',
          evidenceRefs: ['package.json'],
          specialistOverrides: [{ id: 'extra-coord', action: 'add', role: 'coordinator', justification: 'Extra', evidence: ['x'] }]
        }),
      err => err.code === 'DUPLICATE_COORDINATOR_BLOCKED'
    );

    // Archmage merges net-server + net-client into a unified networking specialist with justification
    const revised = reviseFoundationProposal(db, 'proj-rev', root, {
      author: 'guild.archmage',
      baseProposalHash: v1Hash,
      baseProposalVersion: 1,
      summary: 'Unificar net-client e net-server sob um único especialista de rede após leitura dos contratos.',
      evidenceRefs: ['src/net-server/Server.ts'],
      systemRefinements: [
        { systemId: 'net-client', action: 'merge', targetSystemId: 'net-server' }
      ],
      specialistOverrides: [
        {
          id: 'artifice-net-server',
          action: 'update',
          title: 'Artífice · Rede Compartilhada',
          justification: 'Cliente e servidor compartilham protocolo de mensagens.',
          evidence: ['src/net-server/Server.ts', 'src/net-client/Client.ts'],
          boundaries: ['Não alterar regras de lobby fora de net-client/net-server.']
        }
      ]
    });

    assert.equal(revised.proposal.proposalVersion, 2);
    assert.notEqual(revised.proposal.proposalHash, v1Hash);
    assert.equal(revised.proposal.revisions.length, 1);
    assert.equal(revised.proposal.revisions[0].author, 'guild.archmage');
    const mergedSpec = revised.proposal.proposedSpecialists.find(s => s.id === 'artifice-net-server');
    assert.equal(mergedSpec.title, 'Artífice · Rede Compartilhada');
    assert.ok(mergedSpec.paths.includes('src/net-client'));
    assert.equal(revised.proposal.proposedSpecialists.some(s => s.id === 'artifice-net-client'), false);

    // Stale approval hash from v1 must fail; approving v2 reaches materialization cleanly
    assert.throws(
      () => approveFoundationProposal(db, 'proj-rev', { expectedProposalHash: v1Hash }),
      err => err.code === 'PROPOSAL_HASH_MISMATCH'
    );
    approveFoundationProposal(db, 'proj-rev', { expectedProposalHash: revised.proposal.proposalHash });
    const mat = materializeFoundation(db, dataDir, 'proj-rev', root);
    const cat = loadCatalog(root);
    const finalAgent = cat.agents.find(a => a.id === 'artifice-net-server');
    assert.ok(finalAgent);
    assert.equal(finalAgent.title, 'Artífice · Rede Compartilhada');
    assert.ok(mat.materialization.writtenFiles.includes('docs/magicarchive/architecture-map.json'));
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

import { confirmFoundationActivation } from '../packages/project-kit/foundation/ritual.mjs';

test('Stage D1: host discovery confirmation rejects zero IDs, unknown IDs, missing evidence, version mismatch, separates partial/completed and skill vs subagent', () => {
  const root = makeTmpDir('host-act');
  const dataDir = makeTmpDir('host-act-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'act-app' }),
    'src/inventory/Bag.ts': 'export class Bag {}\n',
    'src/inventory/Item.ts': 'export class Item {}\n',
    'src/audio/Mixer.ts': 'export class Mixer {}\n',
    'src/audio/Sfx.ts': 'export class Sfx {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-act', root);
    approveFoundationProposal(db, 'proj-act');
    const mat = materializeFoundation(db, dataDir, 'proj-act', root);
    assert.equal(mat.stage, 'awaiting_host_discovery');
    assert.ok(mat.materialization.materializedDefinitions.length >= 2);

    // 1. Zero IDs cannot complete ritual
    assert.throws(
      () => confirmFoundationActivation(db, 'proj-act', { confirmedHostIds: [], evidence: 'none' }),
      err => err.code === 'EMPTY_CONFIRMATION'
    );
    assert.equal(getFoundationStatus(db, 'proj-act').stage, 'awaiting_host_discovery');

    // 2. Missing evidence rejected
    assert.throws(
      () => confirmFoundationActivation(db, 'proj-act', { confirmedHostIds: ['artifice-inventory'], evidence: '' }),
      err => err.code === 'EVIDENCE_REQUIRED'
    );

    // 3. Unknown definition ID rejected
    assert.throws(
      () => confirmFoundationActivation(db, 'proj-act', { confirmedHostIds: ['artifice-ghost'], evidence: 'manual' }),
      err => err.code === 'UNKNOWN_HOST_DEFINITION'
    );

    // 4. Version mismatch rejected
    const invDef = mat.materialization.materializedDefinitions.find(d => d.id === 'artifice-inventory');
    assert.throws(
      () => confirmFoundationActivation(db, 'proj-act', { confirmations: [{ id: invDef.id, version: 999, evidence: 'stale' }] }),
      err => err.code === 'VERSION_MISMATCH'
    );

    assert.throws(()=>confirmFoundationActivation(db,'proj-act',{confirmations:[{id:invDef.id,version:invDef.version,hostType:'subagent',evidence:'Incorrect artifact kind'}]}),{code:'HOST_TYPE_MISMATCH'});
    // 5. Confirming 1 of 2 definitions transitions to partially_confirmed, separating skill confirmation from subagent
    const partial = confirmFoundationActivation(db, 'proj-act', {
      confirmations: [
        { id: 'artifice-inventory', version: invDef.version, packageHash: invDef.packageHash, hostType: 'skill', evidence: 'Listed in .agents/skills via agy plugin validate' }
      ]
    });
    assert.equal(partial.stage, 'partially_confirmed');
    assert.equal(partial.activation.confirmedCount, 1);
    const invConf = partial.activation.confirmations.find(c => c.id === 'artifice-inventory');
    assert.equal(invConf.skillConfirmedInHost, true);
    assert.equal(invConf.subagentConfirmed, false);
    assert.equal(invConf.evidenceAuthority,'human_report');
    assert.equal(invConf.hostExecutionVerified,false);

    // 6. Confirming remaining definitions reaches completed
    const remaining = mat.materialization.materializedDefinitions.filter(d => d.id !== 'artifice-inventory');
    const done = confirmFoundationActivation(db, 'proj-act', {
      confirmations: remaining.map(d => ({ id: d.id, version: d.version, packageHash: d.packageHash, hostType: d.targetKind, evidence: 'Host scan confirmed' }))
    });
    assert.equal(done.stage, 'completed');
    assert.equal(done.activation.coverageRatio, 1);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';

test('Stage E1: HTTP server enforces world layout compare-and-swap (409), project validation and historical replay query', { timeout: 25000 }, async () => {
  const data = makeTmpDir('cas');
  const root = makeTmpDir('cas-root');
  writeFiles(root, { 'package.json': JSON.stringify({ name: 'cas-proj' }) });

  const srvSock = createServer();
  srvSock.listen(0, '127.0.0.1');
  await once(srvSock, 'listening');
  const port = srvSock.address().port;
  await new Promise(r => srvSock.close(r));

  const projectId = 'project-abcdef1234567890';
  const token = 'b'.repeat(64);
  mkdirSync(join(data, 'projects'), { recursive: true });
  const config = join(data, 'projects', `${projectId}.json`);
  writeFileSync(config, JSON.stringify({ data, root, projectId, token, port }));
  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: config };
  const child = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', x => (output += x));
  child.stderr.on('data', x => (output += x));

  try {
    for (let i = 0; i < 100 && !output.includes('http://'); i++) await new Promise(r => setTimeout(r, 50));
    assert.ok(output.includes('http://'), output);
    const admin = readFileSync(join(data, 'token'), 'utf8').trim();
    const baseUrl = `http://127.0.0.1:${port}`;
    const req = (path, key, body) =>
      fetch(baseUrl + path, {
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(4000)
      });

    // Reject wrong projectId in layout payload
    const badProj = await req(`/api/world/layout?project=${projectId}`, admin, {
      layout: { projectId: 'project-0000000000000000', version: 1, seed: 10, revision: 1, rooms: [] }
    });
    assert.equal(badProj.status, 400);

    // Save rev 1 at cursor 0
    const layout1 = { projectId, version: 1, seed: 10, revision: 1, rooms: [{ roomId: 'r1' }] };
    const r1 = await req(`/api/world/layout?project=${projectId}`, admin, { layout: layout1 });
    assert.equal(r1.status, 200);

    // Append event cursor 1, then save rev 2
    await req('/api/events', token, {
      eventId: 'evt-cas-1',
      eventType: 'run.started',
      projectId,
      sessionId: 's1',
      runId: 'run1',
      agentDefinitionId: 'guild.archmage',
      source: 'agent',
      payload: { title: 'Test' }
    });
    const layout2 = { projectId, version: 1, seed: 10, revision: 2, rooms: [{ roomId: 'r1' }, { roomId: 'r2' }] };
    const r2 = await req(`/api/world/layout?project=${projectId}`, admin, { layout: layout2, expectedRevision: 1 });
    assert.equal(r2.status, 200);

    // Concurrent second tab trying to save with stale expectedRevision=1 must receive 409 Conflict
    const staleTab = await req(`/api/world/layout?project=${projectId}`, admin, {
      layout: { projectId, version: 1, seed: 10, revision: 2, rooms: [{ roomId: 'stale' }] },
      expectedRevision: 1
    });
    assert.equal(staleTab.status, 409);
    const conflictBody = await staleTab.json();
    assert.equal(conflictBody.code, 'LAYOUT_REVISION_CONFLICT');
    assert.equal(conflictBody.currentRevision, 2);

    // Historical replay query at cursor 0 must return rev 1 layout!
    const hist0 = await req(`/api/world/layout?project=${projectId}&through=0`, admin);
    assert.equal(hist0.status, 200);
    const histBody = await hist0.json();
    assert.equal(histBody.historicalMatch, true);
    assert.equal(histBody.revision, 1);
    assert.equal(histBody.layout.rooms.length, 1);
  } finally {
    child.kill();
    await once(child, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

test('Stage G1: synthetic Fragmentos E2E pipeline preserves Colmeia and gameplay while completing foundation, revision, discovery, mission, checker and dossier review', { timeout: 25000 }, async () => {
  const data = makeTmpDir('frag-e2e-data');
  const root = makeTmpDir('frag-e2e-root');
  const colmeiaCatalog = {
    schemaVersion: 1,
    agents: [
      { id: 'colmeia.rainha', role: 'coordinator', title: 'Rainha da Colmeia', scope: 'core', competencies: ['orchestration'] },
      { id: 'colmeia.escrivao', role: 'reporter', title: 'Escrivão', scope: 'core', competencies: ['reporting'] },
      { id: 'colmeia.combat', role: 'builder', title: 'Especialista Combate', scope: 'project', paths: ['Assets/Scripts/Gameplay'] }
    ]
  };
  writeFiles(root, {
    'docs/colmeia/catalogo.json': JSON.stringify(colmeiaCatalog, null, 2),
    'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3.6f1\n',
    'Assets/Scripts/Gameplay/CombatLoop.cs': 'using UnityEngine;\npublic class CombatLoop : MonoBehaviour {}\n',
    'Assets/Scripts/Gameplay/PlayerHitbox.cs': 'using UnityEngine;\npublic class PlayerHitbox : MonoBehaviour {}\n',
    'Assets/Scripts/Audio/AudioMixer.cs': 'using UnityEngine;\npublic class AudioMixer : MonoBehaviour {}\n',
    'Assets/Scripts/Audio/SoundBank.cs': 'using UnityEngine;\npublic class SoundBank : MonoBehaviour {}\n'
  });
  spawnSync('git', ['-C', root, 'init'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'config', 'user.email', 'test@magicarchive.local'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'config', 'user.name', 'Test'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'add', '.'], { encoding: 'utf8' });
  spawnSync('git', ['-C', root, 'commit', '-m', 'fragmentos base'], { encoding: 'utf8' });

  const colmeiaBefore = readFileSync(join(root, 'docs/colmeia/catalogo.json'), 'utf8');
  const gameplayBefore = readFileSync(join(root, 'Assets/Scripts/Gameplay/CombatLoop.cs'), 'utf8');

  const srvSock = createServer();
  srvSock.listen(0, '127.0.0.1');
  await once(srvSock, 'listening');
  const port = srvSock.address().port;
  await new Promise(r => srvSock.close(r));

  const projectId = 'project-f4a9000000000001';
  const token = 'c'.repeat(64);
  mkdirSync(join(data, 'projects'), { recursive: true });
  const config = join(data, 'projects', `${projectId}.json`);
  writeFileSync(config, JSON.stringify({ data, root, projectId, token, port }));
  const env = { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port), MAGICARCHIVE_CONFIG: config };
  const serverProc = spawn(process.execPath, ['apps/local-service/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let srvOut = '';
  serverProc.stdout.on('data', x => (srvOut += x));
  serverProc.stderr.on('data', x => (srvOut += x));

  try {
    for (let i = 0; i < 100 && !srvOut.includes('http://'); i++) await new Promise(r => setTimeout(r, 50));
    assert.ok(srvOut.includes('http://'), srvOut);
    const admin = readFileSync(join(data, 'token'), 'utf8').trim();
    const baseUrl = `http://127.0.0.1:${port}`;
    const apiCall = (path, key, body) =>
      fetch(baseUrl + path, {
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        method: body !== undefined ? 'POST' : 'GET',
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(5000)
      });

    // 1. Propose + Archmage semantic revision via HTTP + Preview + Approve + Materialize + Host Discovery
    const propRes = await (await apiCall(`/api/foundation/propose?project=${projectId}`, admin, {})).json();
    assert.equal(propRes.session.proposal.colmeiaPreserved, true);
    assert.equal(propRes.session.proposal.proposedSpecialists.some(s => /narrat/i.test(s.id)), false);

    const revRes = await (
      await apiCall(`/api/foundation/revise?project=${projectId}`, admin, {
        author: 'colmeia.rainha',
        baseProposalHash: propRes.session.proposal.proposalHash,
        summary: 'Validado sistema Audio em Assets/Scripts/Audio preservando Colmeia e jogabilidade.',
        evidenceRefs: ['Assets/Scripts/Audio/AudioMixer.cs'],
        semanticReviews: propRes.session.proposal.proposedSpecialists.map(sp=>({entityId:sp.id,status:'limited',summary:'Fixture de integração: revisão de escopo',scenarios:['Inspecionar mudanças dentro do escopo'],gaps:['Fixture sintética não executa Unity'],evidenceRefs:[]})),
        specialistOverrides: [
          {
            id: 'artifice-audio',
            action: 'update',
            justification: 'Sistema Audio não coberto pela Colmeia original.',
            evidence: ['Assets/Scripts/Audio/AudioMixer.cs']
          }
        ]
      })
    ).json();

    const prevRes = await (await apiCall(`/api/foundation/preview?project=${projectId}`, admin)).json();
    assert.equal(prevRes.hasConflicts, false);

    await apiCall(`/api/foundation/approve?project=${projectId}`, admin, {
      expectedProposalHash: revRes.proposal.proposalHash,
      expectedVersion: revRes.proposal.proposalVersion
    });
    const matRes = await (await apiCall(`/api/foundation/materialize?project=${projectId}`, admin, {})).json();
    assert.equal(matRes.stage, 'awaiting_host_discovery');

    const matDefs = matRes.materialization.materializedDefinitions;
    const actRes = await (
      await apiCall(`/api/foundation/activate?project=${projectId}`, admin, {
        confirmations: matDefs.map(d => ({
          id: d.id,
          version: d.version,
          packageHash: d.packageHash,
          hostType: d.targetKind,
          evidence: 'fragmentos-pilot-confirmed'
        }))
      })
    ).json();
    assert.equal(actRes.stage, 'completed');

    // 2. Run MCP mission lifecycle -> checker binding -> dossier review -> close
    const mcp = spawn(process.execPath, ['packages/mcp-server/index.mjs'], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let mcpOut = '';
    mcp.stdout.on('data', x => (mcpOut += x));
    const ctx = { sessionId: 'frag-s1', runId: 'frag-r1', agentDefinitionId: 'colmeia.rainha' };
    const plan = {
      version: 1,
      tasks: [{ id: 't-audio', title: 'Verificar Audio', weight: 1, milestones: [{ id: 'm1', fraction: 1 }] }]
    };
    const calls = [
      { method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { method: 'tools/call', params: { name: 'get_catalog', arguments: {} } },
      { method: 'tools/call', params: { name: 'start_run', arguments: { ...ctx, title: 'Auditoria Audio' } } },
      { method: 'tools/call', params: { name: 'register_plan', arguments: { ...ctx, plan } } },
      { method: 'tools/call', params: { name: 'executar_verificador', arguments: { ...ctx, taskId: 't-audio', id: 'knowledge-integrity', bindCheckpoint: { sessionId: 'frag-s1', runId: 'frag-r1', taskId: 't-audio', milestoneId: 'm1', planVersion: 1 } } } },
      { method: 'tools/call', params: { name: 'registrar_revisao_sistema', arguments: { ...ctx, id: 'dossier-audio', evidenceRefs: ['checker:knowledge-integrity'] } } },
      { method: 'tools/call', params: { name: 'finish_run', arguments: { ...ctx, status: 'finished', summary: 'Missão encerrada com checker válido' } } }
    ];
    mcp.stdin.end(calls.map((x, idx) => JSON.stringify({ jsonrpc: '2.0', id: idx, ...x })).join('\n') + '\n');
    const [mcpCode] = await once(mcp, 'close');
    assert.equal(mcpCode, 0);
    const replies = mcpOut.trim().split('\n').map(JSON.parse);
    assert.equal(replies.length, calls.length);
    assert.ok(replies.every(r => !r.error && !r.result?.isError), mcpOut);

    const catReply = JSON.parse(replies[1].result.content[0].text);
    assert.equal(catReply.agents.filter(a => a.role === 'coordinator').length, 1);
    assert.ok(catReply.agents.some(a => a.id === 'artifice-audio'));

    const snap = await (await apiCall(`/api/snapshot?project=${projectId}`, admin)).json();
    assert.equal(snap.runs[0].progress.percent, 100);
    assert.equal(readFileSync(join(root, 'docs/colmeia/catalogo.json'), 'utf8'), colmeiaBefore);
    assert.equal(readFileSync(join(root, 'Assets/Scripts/Gameplay/CombatLoop.cs'), 'utf8'), gameplayBefore);
  } finally {
    serverProc.kill();
    await once(serverProc, 'close').catch(() => {});
    rmSync(data, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

import {
  createFoundationJournal,
  rollbackFoundationJournal
} from '../packages/project-kit/foundation/journal.mjs';

test('Post-audit Fix 1: selective approvedDossierIds supports partial selection, empty list and invalid IDs', () => {
  const root = makeTmpDir('sel-dos');
  const dataDir = makeTmpDir('sel-dos-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'sel-dos' }),
    'src/core/Clock.ts': 'export class Clock {}\n',
    'src/core/Bus.ts': 'export class Bus {}\n',
    'src/audio/Mixer.ts': 'export class Mixer {}\n',
    'src/audio/Sfx.ts': 'export class Sfx {}\n'
  });
  const db = openTestDb(dataDir);
  try {
    startOrResumeFoundation(db, dataDir, 'proj-seldos', root);

    // 1. Empty array -> approves zero dossiers, materializes cleanly without writing dossier files
    const appEmpty = approveFoundationProposal(db, 'proj-seldos', { approvedDossierIds: [] });
    assert.deepEqual(appEmpty.approval.approvedDossiers, []);
    materializeFoundation(db, dataDir, 'proj-seldos', root);
    assert.equal(existsSync(join(root, 'docs/magicarchive/dossiers/core.md')), false);
    assert.equal(existsSync(join(root, 'docs/magicarchive/dossiers/audio.md')), false);

    // 2. Partial selection + invalid IDs ignored -> approves ONLY 'core'
    startOrResumeFoundation(db, dataDir, 'proj-seldos', root, { forceRediscover: true });
    const appPartial = approveFoundationProposal(db, 'proj-seldos', {
      approvedDossierIds: ['core', 'nonexistent-system', 'invalid-id']
    });
    assert.deepEqual(appPartial.approval.approvedDossiers, ['core']);
    materializeFoundation(db, dataDir, 'proj-seldos', root);
    assert.equal(existsSync(join(root, 'docs/magicarchive/dossiers/core.md')), true);
    assert.equal(existsSync(join(root, 'docs/magicarchive/dossiers/audio.md')), false);

    // 3. Only invalid IDs -> behaves cleanly as empty selection without throwing
    startOrResumeFoundation(db, dataDir, 'proj-seldos', root, { forceRediscover: true });
    const appOnlyInvalid = approveFoundationProposal(db, 'proj-seldos', { approvedDossierIds: ['fake-1', 42] });
    assert.deepEqual(appOnlyInvalid.approval.approvedDossiers, []);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Post-audit Fix 2a: journal rollback reverts unmarked targetHash files, skips priorHash unchanged files, and conflicts on external edits', () => {
  const root = makeTmpDir('jwin-file');
  const dataDir = makeTmpDir('jwin-file-data');
  writeFiles(root, {
    'docs/magicarchive/existing.md': '# Original Untouched\n'
  });

  // Case 1: file written on disk (matching targetHash) without calling markJournalFileApplied + untouched existing file
  const j1 = createFoundationJournal(dataDir, 'proj-jw1', root, {
    proposalVersion: 1,
    proposalHash: 'h1',
    plannedWrites: [
      { relativePath: 'docs/magicarchive/existing.md', content: '# Updated Unmarked\n' },
      { relativePath: 'docs/magicarchive/new-unmarked.md', content: '# Created Before Mark\n' }
    ]
  });
  // Write ONLY new-unmarked.md without calling markJournalFileApplied (reproducing exact crash window); leave existing.md equal to priorHash
  writeFileSync(join(root, 'docs/magicarchive/new-unmarked.md'), '# Created Before Mark\n', 'utf8');

  const rb1 = rollbackFoundationJournal(dataDir, 'proj-jw1', root, j1.operationId);
  assert.equal(rb1.completed, true);
  assert.equal(rb1.status, 'rolled_back');
  assert.equal(existsSync(join(root, 'docs/magicarchive/new-unmarked.md')), false, 'Unmarked destination file must be removed');
  assert.equal(rb1.revertedFiles.includes('docs/magicarchive/existing.md'), false, 'Untouched priorHash file needs no revert');
  assert.equal(readFileSync(join(root, 'docs/magicarchive/existing.md'), 'utf8'), '# Original Untouched\n');

  // Case 2: unmarked file content differs from BOTH priorHash and targetHash (external edit) -> must conflict & preserve
  const j2 = createFoundationJournal(dataDir, 'proj-jw2', root, {
    proposalVersion: 1,
    proposalHash: 'h2',
    plannedWrites: [
      { relativePath: 'docs/magicarchive/edited.md', content: '# Target Content\n' }
    ]
  });
  writeFileSync(join(root, 'docs/magicarchive/edited.md'), '# User Custom Content\n', 'utf8');
  const rb2 = rollbackFoundationJournal(dataDir, 'proj-jw2', root, j2.operationId);
  assert.equal(rb2.completed, false);
  assert.equal(rb2.status, 'rollback_incomplete');
  assert.ok(rb2.conflicts.some(c => c.kind === 'file_modified_externally' && c.relativePath === 'docs/magicarchive/edited.md'));
  assert.equal(readFileSync(join(root, 'docs/magicarchive/edited.md'), 'utf8'), '# User Custom Content\n');

  rmSync(root, { recursive: true, force: true });
  rmSync(dataDir, { recursive: true, force: true });
});

test('Post-audit Fix 2b: crash between installCandidate and recordJournalAcademyOp leaves zero orphan Academy installs after recovery', () => {
  const root = makeTmpDir('jwin-acad');
  const dataDir = makeTmpDir('jwin-acad-data');
  writeFiles(root, {
    'package.json': JSON.stringify({ name: 'acad-win' }),
    'src/combat/Attack.ts': 'export class Attack {}\n',
    'src/combat/Hitbox.ts': 'export class Hitbox {}\n'
  });

  // Kill child process RIGHT AFTER installCandidate writes skill, BEFORE recordJournalAcademyOp runs
  const crashScript = `
    import { mkdirSync } from 'node:fs';
    import { join } from 'node:path';
    import { DatabaseSync } from 'node:sqlite';
    import { applyMigrations } from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'apps/local-service/migrations.mjs')).href)};
    import {approveReviewedFixture as approveFoundationProposal} from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'tests/helpers/review-foundation.mjs')).href)};
    import { startOrResumeFoundation, materializeFoundation } from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'packages/project-kit/foundation/ritual.mjs')).href)};
    const root = ${JSON.stringify(root)};
    const dataDir = ${JSON.stringify(dataDir)};
    mkdirSync(dataDir, { recursive: true });
    const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    applyMigrations(db);
    startOrResumeFoundation(db, dataDir, 'proj-acwin', root);
    approveFoundationProposal(db, 'proj-acwin');
    materializeFoundation(db, dataDir, 'proj-acwin', root, {
      _afterAcademyInstall() {
        process.exit(88);
      }
    });
  `;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', crashScript], { encoding: 'utf8' });
  assert.equal(child.status, 88, child.stderr || 'Expected crash exit code 88 after installCandidate');
  assert.equal(existsSync(join(root, '.agents/skills/artifice-combat/SKILL.md')), true, 'Skill was installed before crash');

  const db = openTestDb(dataDir);
  try {
    const st = getFoundationStatus(db, 'proj-acwin', { dataDir, root });
    assert.equal(st.stage, 'rolled_back');
    assert.equal(existsSync(join(root, '.agents/skills/artifice-combat/SKILL.md')), false, 'Orphan Academy skill must be reverted on crash recovery');
    assert.equal(existsSync(join(root, 'docs/magicarchive/architecture-map.json')), false, 'Foundation docs must also be reverted cleanly');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});
