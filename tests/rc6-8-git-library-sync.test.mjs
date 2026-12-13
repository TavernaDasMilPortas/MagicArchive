import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PORTABLE_LIBRARY_CATEGORIES,
  exportPortableLibrary,
  reconcilePortableLibrary,
  resolveGitSyncPolicy,
  scanPortableContent
} from '../packages/project-kit/portability/git-library-sync.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

function fullLibraryFixture(versionTag = 'v1') {
  return {
    mages: [{ id: 'mage-ui', title: 'Artífice UI', versionTag }],
    'custom-agents': [{ id: 'artifice-ui', ownershipPaths: ['Assets/UI'], versionTag }],
    skills: [{ id: 'skill-unity', title: 'Unity UI Toolkit', versionTag }],
    dossiers: [{ id: 'dossier-arch', summary: 'Estrutura modular', versionTag }],
    contracts: [{ id: 'contract-core', invariant: 'local_user only', versionTag }],
    decrees: [{ id: 'decree-1', ruling: 'Preservar Fundação', versionTag }],
    guardians: [{ id: 'guardian-sec', domain: 'auth', versionTag }],
    knowledge: [{ id: 'k-1', topic: 'Combat Loop', insight: `Snapshot ${versionTag}` }],
    'mission-experiences': [{ id: 'exp-1', outcome: 'accepted', versionTag }],
    memories: [{ id: 'mem-1', note: 'Preferir aux_pane', versionTag }]
  };
}

function git(cwd, args) {
  return execFileSync('git', ['-c', 'user.name=TestUser', '-c', 'user.email=test@example.local', ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true
  });
}

test('RC6.8: policy matrix respects new default opt-in, explicit opt-out, and legacy migration consent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-8-policy-'));
  try {
    const root = join(dir, 'proj');
    mkdirSync(root, { recursive: true });
    const pid = 'project-' + '1'.repeat(16);

    const newPol = resolveGitSyncPolicy({ isNewProject: true });
    assert.equal(newPol.enabled, true);
    assert.equal(newPol.mode, 'enabled_default');

    const offPol = resolveGitSyncPolicy({ config: { gitLibrarySync: 'disabled' }, isNewProject: true });
    assert.equal(offPol.enabled, false);
    assert.equal(offPol.mode, 'disabled_by_user');
    const disabledOut = exportPortableLibrary({ root, projectId: pid, libraryData: fullLibraryFixture(), policy: offPol });
    assert.equal(disabledOut.exported, false);
    assert.equal(disabledOut.reason, 'disabled_by_user');

    // Existing project without consent must NOT publish silently
    const legacyPol = resolveGitSyncPolicy({ config: {}, isNewProject: false });
    assert.equal(legacyPol.mode, 'migration_required');
    const legacyBlocked = exportPortableLibrary({ root, projectId: pid, libraryData: fullLibraryFixture(), policy: legacyPol });
    assert.equal(legacyBlocked.exported, false);
    assert.equal(legacyBlocked.reason, 'migration_consent_required');
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'library', 'manifest.json')), false);

    // Assisted migration with explicit human consent exports cleanly
    const legacyConfirmed = exportPortableLibrary({
      root,
      projectId: pid,
      libraryData: fullLibraryFixture(),
      policy: legacyPol,
      confirmMigration: true
    });
    assert.equal(legacyConfirmed.exported, true);
    assert.equal(legacyConfirmed.categoriesExported, 10);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC6.8: deep content scanner blocks embedded secrets/tokens/keys and writes zero files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-8-sec-'));
  try {
    const root = join(dir, 'proj');
    mkdirSync(root, { recursive: true });
    const pid = 'project-' + '2'.repeat(16);
    const policy = resolveGitSyncPolicy({ isNewProject: true });

    const taintedPayloads = [
      { knowledge: [{ id: 'k-sec', text: 'Use Bearer abcdef1234567890abcdef' }] },
      { dossiers: [{ id: 'd-gh', text: 'ghp_1234567890abcdefghij123456' }] },
      { memories: [{ id: 'm-key', text: '-----BEGIN RSA PRIVATE KEY-----\nabc' }] },
      { contracts: [{ id: 'c-sess', text: 'Cookie: ma_session=' + 'a'.repeat(32) }] },
      { mages: [{ id: 'm-obj', localCookie: 'opaque' }] }
    ];

    for (const bad of taintedPayloads) {
      const scan = scanPortableContent(bad);
      assert.equal(scan.safe, false);
      assert.throws(
        () => exportPortableLibrary({ root, projectId: pid, libraryData: bad, policy }),
        err => err.code === 'PORTABLE_SECRET_CONTENT_BLOCKED'
      );
    }
    assert.equal(existsSync(join(root, 'docs', 'magicarchive', 'library', 'manifest.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC6.8: real 2-computer Git roundtrip, preventive backup, idempotency, and non-destructive conflict handling', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-8-git-'));
  try {
    const bare = join(dir, 'remote.git');
    const cloneA = join(dir, 'comp-a');
    const cloneB = join(dir, 'comp-b');
    const dataA = join(dir, 'data-a');
    mkdirSync(bare, { recursive: true });
    mkdirSync(dataA, { recursive: true });

    git(bare, ['init', '--bare', '-b', 'main']);
    git(dir, ['clone', bare, 'comp-a']);
    writeFileSync(join(cloneA, 'README.md'), '# Repo\n');
    git(cloneA, ['add', 'README.md']);
    git(cloneA, ['commit', '-m', 'init']);
    git(cloneA, ['push', '-u', 'origin', 'main']);
    git(dir, ['clone', bare, 'comp-b']);

    const pid = 'project-' + '3'.repeat(16);
    const policy = resolveGitSyncPolicy({ isNewProject: true });
    const libV1 = fullLibraryFixture('v1');

    // Computer A exports all 10 categories; zero automatic commits
    const exp1 = exportPortableLibrary({
      root: cloneA,
      dataDir: dataA,
      projectId: pid,
      portableId: '00000000-0000-4000-8000-000000000001',
      libraryData: libV1,
      policy,
      computerId: 'computer-a'
    });
    assert.equal(exp1.exported, true);
    assert.equal(exp1.idempotent, false);
    assert.equal(exp1.categoriesExported, PORTABLE_LIBRARY_CATEGORIES.length);
    assert.ok(git(cloneA, ['status', '--porcelain', '-uall']).includes('docs/magicarchive/library/'));

    // Second identical export is idempotent
    const expReplay = exportPortableLibrary({
      root: cloneA,
      dataDir: dataA,
      projectId: pid,
      portableId: '00000000-0000-4000-8000-000000000001',
      libraryData: libV1,
      policy,
      computerId: 'computer-a'
    });
    assert.equal(expReplay.idempotent, true);

    // Explicitly commit & push on Computer A, pull on Computer B
    git(cloneA, ['add', 'docs']);
    git(cloneA, ['commit', '-m', 'export library v1']);
    git(cloneA, ['push']);
    git(cloneB, ['pull']);

    const recB1 = reconcilePortableLibrary({ root: cloneB, localData: {} });
    assert.equal(recB1.ok, true);
    assert.equal(recB1.hasConflicts, false);
    assert.equal(recB1.imported.length, PORTABLE_LIBRARY_CATEGORIES.length);
    assert.equal(recB1.merged.knowledge[0].insight, 'Snapshot v1');

    // Divergent edits: Computer A updates k-1 to v2-A & creates backup; Computer B edits k-1 locally to v2-B
    const libA2 = fullLibraryFixture('v2-A');
    const exp2 = exportPortableLibrary({
      root: cloneA,
      dataDir: dataA,
      projectId: pid,
      libraryData: libA2,
      policy,
      computerId: 'computer-a'
    });
    assert.ok(exp2.backupPath && readdirSync(exp2.backupPath).includes('manifest.json'));
    git(cloneA, ['add', 'docs']);
    git(cloneA, ['commit', '-m', 'update k-1 to v2-A']);
    git(cloneA, ['push']);
    git(cloneB, ['pull']);

    const localB2 = fullLibraryFixture('v2-B');
    const recB2 = reconcilePortableLibrary({ root: cloneB, localData: localB2 });
    assert.equal(recB2.ok, false);
    assert.equal(recB2.hasConflicts, true);
    const conflict = recB2.conflicts.find(c => c.category === 'knowledge' && c.itemId === 'k-1');
    assert.ok(conflict, 'Expected explicit conflict for divergent knowledge item');
    assert.equal(conflict.resolution, 'pending_human_decision');
    // Must NEVER silently overwrite local Computer B item
    assert.equal(recB2.merged.knowledge.find(k => k.id === 'k-1').insight, 'Snapshot v2-B');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('RC6.8: live Core HTTP routes /api/v1/library/git-sync/* enforce local_user on export/reconcile', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-8-http-'));
  const data = join(dir, 'data');
  const root = join(dir, 'proj');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(join(root, 'docs', 'magicarchive'), { recursive: true });

  const port = await freePort();
  const projectId = 'project-' + createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 16);
  const projectToken = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${projectId}.json`), JSON.stringify({ projectId, root, data, port, token: projectToken }));

  const core = spawn(process.execPath, [join(repoRoot, 'apps', 'local-service', 'server.mjs')], {
    cwd: repoRoot,
    env: { ...process.env, MAGICARCHIVE_DATA: data, MAGICARCHIVE_PORT: String(port) },
    stdio: 'ignore'
  });
  t.after(async () => {
    if (core.exitCode === null) {
      core.kill();
      await once(core, 'exit').catch(() => {});
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health/fast`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  assert.equal(ready, true);

  const st1 = await fetch(`${baseUrl}/api/v1/library/git-sync/status?project=${encodeURIComponent(projectId)}&isNewProject=1`, {
    headers: { Authorization: `Bearer ${projectToken}` }
  });
  assert.equal(st1.status, 200);
  const stBody1 = await st1.json();
  assert.equal(stBody1.manifestExists, false);
  assert.equal(stBody1.policy.mode, 'enabled_default');

  // project_agent blocked on export (403)
  const agentExp = await fetch(`${baseUrl}/api/v1/library/git-sync/export?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${projectToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ isNewProject: true, libraryData: fullLibraryFixture() })
  });
  assert.equal(agentExp.status, 403);

  // local_user exports and reconciles cleanly
  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();
  const localExp = await fetch(`${baseUrl}/api/v1/library/git-sync/export?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ isNewProject: true, libraryData: fullLibraryFixture('http-v1') })
  });
  assert.equal(localExp.status, 200);
  const expBody = await localExp.json();
  assert.equal(expBody.exported, true);
  assert.equal(expBody.categoriesExported, 10);

  const localRec = await fetch(`${baseUrl}/api/v1/library/git-sync/reconcile?project=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ localData: {} })
  });
  assert.equal(localRec.status, 200);
  const recBody = await localRec.json();
  assert.equal(recBody.ok, true);
  assert.equal(recBody.imported.length, 10);
});
