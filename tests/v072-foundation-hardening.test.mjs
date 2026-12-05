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
  approveFoundationProposal,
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
    import { startOrResumeFoundation, approveFoundationProposal, materializeFoundation } from ${JSON.stringify(pathToFileURL(join(process.cwd(), 'packages/project-kit/foundation/ritual.mjs')).href)};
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
