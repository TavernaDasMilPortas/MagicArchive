import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, unlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { index, stale, incident, searchIncidents } from '../packages/project-kit/knowledge.mjs';
import { recordDossierReview } from '../packages/project-kit/dossier-review.mjs';
import { openKnowledge } from '../packages/project-kit/index-cache.mjs';
import { createKnowledgeWatcher } from '../packages/project-kit/knowledge/watcher.mjs';

const delay = ms => new Promise(r => setTimeout(r, ms));

test('incremental knowledge index, bounded section read, system context and secret exclusion', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-know-'));
  const rootA = join(dir, 'proj-a');
  const rootB = join(dir, 'proj-b');
  mkdirSync(join(rootA, '.agents'), { recursive: true });
  mkdirSync(join(rootA, 'docs/gdd'), { recursive: true });
  mkdirSync(join(rootB, '.agents'), { recursive: true });

  // Secrets and ignored paths must never be indexed
  writeFileSync(join(rootA, '.agents', '.env'), 'SECRET_KEY=top-secret-123');
  writeFileSync(join(rootA, '.agents', 'mcp_config.json'), '{"token":"secret-mcp-token"}');
  writeFileSync(join(rootA, '.magicarchiveignore'), 'docs/gdd/ignored.md\n');
  writeFileSync(join(rootA, 'docs/gdd/ignored.md'), '# Secret Draft\nIGNORE_ME_XYZ');

  const invPath = join(rootA, '.agents', 'inventory.md');
  writeFileSync(invPath, [
    '# Inventory System',
    '',
    '## Overview',
    'Manages stackable items and slots.',
    '',
    '## Contracts',
    'InventorySlot requires ItemDatabase reference.'
  ].join('\n'));
  writeFileSync(join(rootA, 'docs/gdd/retired-note.json'), JSON.stringify({ title: 'Old Note', status: 'retired', description: 'Deprecated' }));
  writeFileSync(join(rootB, '.agents', 'combat.md'), '# Combat\nMelee rules.');

  const k = openKnowledge(join(dir, 'knowledge.sqlite'), { ttl: 0 });
  try {
    const resA = k.search('a', rootA, 'Inventory', 8, { paths: ['Assets/Inventory'] });
    assert.equal(resA.length, 1);
    assert.equal(resA[0].title, 'Inventory System');
    assert(!JSON.stringify(resA).includes('top-secret-123'));
    assert(!JSON.stringify(resA).includes('secret-mcp-token'));
    assert(!JSON.stringify(resA).includes('IGNORE_ME_XYZ'));

    // Retired documents excluded by default
    assert.equal(k.search('a', rootA, 'Old Note').length, 0);
    assert.equal(k.search('a', rootA, 'Old Note', 8, { includeRetired: true }).length, 1);

    // Bounded section read
    const sec = k.read('a', rootA, resA[0].id, undefined, { section: 'Contracts', maxBytes: 1024 });
    assert.equal(sec.sectionMatched, 'Contracts');
    assert(sec.content.includes('ItemDatabase'));
    assert(sec.bytesReturned <= 1024);

    // Two-project isolation
    assert.equal(k.search('b', rootB, 'Inventory').length, 0);
    assert.equal(k.search('b', rootB, 'Combat').length, 1);

    // Curated system context with byte cap
    const ctx = k.getSystemContext('a', rootA, { system: 'Inventory', maxBytes: 4096 });
    assert(ctx.entries.length >= 1);
    assert(ctx.bytesUsed <= 4096);
  } finally {
    k.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('watcher detects create, edit, rename and delete and triggers reconciliation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-watch-'));
  mkdirSync(join(root, '.agents'), { recursive: true });
  const events = [];
  const watcher = createKnowledgeWatcher(root, evt => events.push(evt), { debounceMs: 50 });

  try {
    const f1 = join(root, '.agents', 'doc1.md');
    writeFileSync(f1, '# Doc 1\nInitial');
    await delay(150);
    writeFileSync(f1, '# Doc 1\nEdited');
    await delay(150);
    const f2 = join(root, '.agents', 'doc2.md');
    renameSync(f1, f2);
    await delay(150);
    unlinkSync(f2);
    await delay(150);

    // Startup reconciliation + at least one FS event reconciliation
    assert(events[0].reason === 'startup');
    assert(events.length >= 2, `Expected >=2 reconcile callbacks, got ${events.length}`);
    // Manual fallback reconciliation recovers any missed change
    writeFileSync(join(root, '.agents', 'doc3.md'), '# Doc 3');
    watcher.reconcileNow('overflow-recovery');
    assert.equal(events.at(-1).reason, 'overflow-recovery');
    assert(index(root).some(x => x.title === 'Doc 3'));
  } finally {
    watcher.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('living dossier A vs B staleness, dependency propagation, review baseline reconciliation and incident recurrence', () => {
  const root = mkdtempSync(join(tmpdir(), 'ma-live-dos-'));
  const git = (...args) => {
    const p = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
  };

  try {
    git('init');
    git('config', 'user.name', 'Tester');
    git('config', 'user.email', 'tester@example.invalid');

    mkdirSync(join(root, '.agents'), { recursive: true });
    mkdirSync(join(root, 'Assets/Inventory'), { recursive: true });
    mkdirSync(join(root, 'Assets/Audio'), { recursive: true });
    writeFileSync(join(root, 'Assets/Inventory/Bag.cs'), 'class Bag {}');
    writeFileSync(join(root, 'Assets/Audio/Sfx.cs'), 'class Sfx {}');
    writeFileSync(join(root, '.agents', 'dossier-a.json'), JSON.stringify({
      id: 'dos-inv',
      type: 'dossier',
      title: 'Dossier A Inventory',
      paths: ['Assets/Inventory']
    }));
    writeFileSync(join(root, '.agents', 'dossier-b.json'), JSON.stringify({
      id: 'dos-audio',
      type: 'dossier',
      title: 'Dossier B Audio',
      paths: ['Assets/Audio']
    }));
    writeFileSync(join(root, '.agents', 'dossier-c.json'), JSON.stringify({
      id: 'dos-ui',
      type: 'dossier',
      title: 'Dossier C Inventory UI',
      paths: ['Assets/UI'],
      dependsOn: ['dos-inv']
    }));
    git('add', '.');
    git('commit', '-m', 'init');

    // Modify Assets/Inventory/Bag.cs -> Dossier A stale, Dossier C propagated stale, Dossier B clean
    writeFileSync(join(root, 'Assets/Inventory/Bag.cs'), 'class Bag { int slots = 10; }');
    let st = stale(root);
    const dosA = st.dossiers.find(d => d.stableId === 'dos-inv');
    const dosB = st.dossiers.find(d => d.stableId === 'dos-audio');
    const dosC = st.dossiers.find(d => d.stableId === 'dos-ui');
    assert.equal(dosA.needsReview, true);
    assert.equal(dosB.needsReview, false);
    assert.equal(dosC.needsReview, true);

    // Commit change and record dossier A review against new baseline
    git('add', 'Assets/Inventory/Bag.cs');
    git('commit', '-m', 'update bag');
    recordDossierReview(root, dosA.id, ['checked-bag'], 'relatora');
    st = stale(root);
    assert.equal(st.dossiers.find(d => d.stableId === 'dos-inv').needsReview, false);

    // Edit Bag.cs AFTER review -> fingerprint mismatches -> needsReview flips back to true!
    writeFileSync(join(root, 'Assets/Inventory/Bag.cs'), 'class Bag { int slots = 20; }');
    st = stale(root);
    assert.equal(st.dossiers.find(d => d.stableId === 'dos-inv').needsReview, true);

    // Incident lifecycle with distinct occurrences & proven fixes vs hypotheses
    incident(root, {
      id: 'inc-null-ref',
      title: 'NullReference on Bag open',
      status: 'reported',
      causeHypothesis: 'Missing ItemDatabase link',
      linkedDossiers: ['dos-inv'],
      occurrence: { occurrenceId: 'occ-1', fingerprint: 'fp-1', steps: 'Open bag', expected: 'Opens', observed: 'NRE' }
    });
    // Duplicate fingerprint does not inflate recurrenceCount
    incident(root, {
      id: 'inc-null-ref',
      title: 'NullReference on Bag open',
      status: 'investigating',
      occurrence: { occurrenceId: 'occ-1', fingerprint: 'fp-1', steps: 'Open bag', expected: 'Opens', observed: 'NRE' }
    });
    assert.equal(searchIncidents(root, 'Bag').items[0].recurrenceCount, 1);
    assert.equal(searchIncidents(root, 'Bag').hypotheses.length, 1);
    assert.equal(searchIncidents(root, 'Bag').provenFixes.length, 0);

    incident(root, { id: 'inc-null-ref', title: 'NullReference on Bag open', status: 'cause_confirmed', evidence: ['stack-1'], causeConfirmed: 'Missing reference' });
    const fixed = incident(root, {
      id: 'inc-null-ref',
      title: 'NullReference on Bag open',
      status: 'fix_verified',
      evidence: ['test-1'],
      fix: 'Bind ItemDatabase in prefab and guard null'
    });
    assert.equal(fixed.status, 'fix_verified');
    assert.equal(searchIncidents(root, 'Bag').provenFixes.length, 1);

    // Reopen with new distinct occurrence preserves history and increments recurrenceCount
    const reopened = incident(root, {
      id: 'inc-null-ref',
      title: 'NullReference on Bag open',
      status: 'reported',
      occurrence: { occurrenceId: 'occ-2', fingerprint: 'fp-2', steps: 'Open bag in scene 2', expected: 'Opens', observed: 'NRE' }
    });
    assert.equal(reopened.recurrenceCount, 2);
    assert(reopened.history.length >= 3);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
