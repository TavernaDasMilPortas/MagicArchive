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
