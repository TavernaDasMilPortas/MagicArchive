import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  statSync,
  readdirSync,
  openSync,
  closeSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import { requestLocalConsent, confirmLocalConsent } from '../scripts/local-consent-broker.mjs';
import {
  classifyPowerShellStderr,
  preflightWritableTarget,
  withBoundedFileRetry
} from '../scripts/file-ops-hardening.mjs';
import { inspectOrphanLock, archiveOrphanLock } from '../scripts/service-lock.mjs';
import { buildWindowsInstaller, verifyWindowsPe64 } from '../scripts/release/build-installer.mjs';
import { createHash } from 'node:crypto';

test('M6: schema v38 project_activations and local consent broker block agent self-approval', () => {
  assert.ok(LATEST_SCHEMA_VERSION >= 38);
  const root = mkdtempSync(join(tmpdir(), 'v55-m6-consent-root-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'v55-m6-consent-data-'));
  let db;
  try {
    db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    const ver = applyMigrations(db);
    assert.ok(ver >= 38);
    const activations = openProjectActivations(db, { dataDir });

    const unregistered = activations.getActivation('project-aaaabbbbccccdddd', root);
    assert.equal(unregistered.status, 'unregistered');

    const req = activations.beginConsentRequest('project-aaaabbbbccccdddd', root, { ttlSeconds: 600 });
    assert.equal(req.status, 'awaiting_local_consent');
    assert.ok(req.consentNonce && req.consentNonce.length >= 16);

    // Agent cannot self-approve
    assert.throws(
      () => activations.confirmConsentLocal('project-aaaabbbbccccdddd', root, { consentNonce: req.consentNonce, actor: 'agent' }),
      err => err.code === 'CONSENT_ACTOR_FORBIDDEN'
    );
    // Invalid nonce rejected
    assert.throws(
      () => activations.confirmConsentLocal('project-aaaabbbbccccdddd', root, { consentNonce: 'bad-nonce', actor: 'local_user' }),
      err => err.code === 'CONSENT_NONCE_INVALID'
    );
    db.close();
    db = null;

    // CLI broker confirm works for local_user using pending nonce
    const requested = requestLocalConsent({ dataDir, projectId: 'project-1111222233334444', rootPath: root });
    assert.equal(requested.status, 'awaiting_local_consent');
    const confirmed = confirmLocalConsent({ dataDir, projectId: 'project-1111222233334444', rootPath: root, actor: 'local_user' });
    assert.equal(confirmed.status, 'consented_active');
    assert.ok(existsSync(join(dataDir, 'activations', 'project-1111222233334444.json')));
  } finally {
    db?.close?.();
    rmSync(root, { recursive: true, force: true });
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('M6: PowerShell 5.1 stderr classification, PID-reuse lock recovery, and bounded EBUSY retries', async () => {
  const benign = classifyPowerShellStderr('#< CLIXML\nWARNING: Preparing local config\n');
  assert.equal(benign.hasRealError, false);
  assert.equal(benign.warnings.length, 1);

  const realErr = classifyPowerShellStderr('ERROR: Access denied writing config\nAt line:1 char:1');
  assert.equal(realErr.hasRealError, true);
  assert.ok(realErr.cleaned.includes('Access denied'));

  const lockDir = mkdtempSync(join(tmpdir(), 'v55-m6-lock-'));
  try {
    // Use current process PID with mismatched start-time fingerprint to simulate PID reuse (P02/P03)
    const lockPath = join(lockDir, 'service.lock');
    writeFileSync(lockPath, JSON.stringify({
      pid: process.pid,
      port: 47831,
      bootId: 'old-boot',
      processFingerprint: 'win-start:100000000000000000'
    }));
    const proof = inspectOrphanLock(lockDir);
    if (process.platform === 'win32' || process.platform === 'linux') {
      assert.equal(proof.present, true);
      assert.equal(proof.status, 'recovery_required');
      assert.equal(proof.reason, 'pid_identity_changed');
      assert.equal(proof.canArchive, true);
      const archived = archiveOrphanLock(lockDir, { expectedHash: proof.hash, confirm: true });
      assert.equal(archived.archived, true);
      assert.equal(existsSync(lockPath), false);
    }

    // Preflight and bounded EBUSY retry
    const file = join(lockDir, 'busy.txt');
    writeFileSync(file, 'ok');
    const pre = preflightWritableTarget(file);
    assert.equal(pre.writable, true);

    let attempts = 0;
    const val = await withBoundedFileRetry(() => {
      attempts += 1;
      if (attempts < 3) {
        const e = Error('transient lock');
        e.code = 'EBUSY';
        throw e;
      }
      return 'recovered';
    }, { maxRetries: 4, baseDelayMs: 5 });
    assert.equal(val, 'recovered');
    assert.equal(attempts, 3);
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
});

test('M6: Antigravity plugin ships all 6 compact V5.5 slash skills (<24 KiB) and passes agy plugin validate --strict', () => {
  const skillsRoot = join(process.cwd(), 'plugins/antigravity/skills');
  const expectedSkills = [
    'magicarchive',
    'magicarchive-foundation',
    'magicarchive-status',
    'magicarchive-repair',
    'magicarchive-mission',
    'mission',
    'magicarchive-bootstrap'
  ];
  const dirs = readdirSync(skillsRoot);
  for (const name of expectedSkills) {
    assert.ok(dirs.includes(name), `Missing skill folder: ${name}`);
    const mdPath = join(skillsRoot, name, 'SKILL.md');
    const stat = statSync(mdPath);
    assert.ok(stat.size > 50 && stat.size < 24 * 1024, `Skill ${name} out of compact size bounds: ${stat.size}`);
  }

  const agyCheck = spawnSync('agy', ['plugin', 'validate', '--strict', 'plugins/antigravity', '--json'], {
    encoding: 'utf8',
    windowsHide: true
  });
  if (agyCheck.error?.code === 'ENOENT') return; // gracefully skip if CI Linux has no agy CLI
  assert.equal(agyCheck.status, 0, agyCheck.stderr || agyCheck.stdout);
  const parsed = JSON.parse(agyCheck.stdout);
  assert.equal(parsed.components.skills, 7);
  assert.deepEqual(parsed.findings, []);
});

test('M6: MagicArchive-Setup.exe compiles to x64 WinForms GUI PE and supports idempotent install, verify-manifest, repair, theme, and uninstall preserving knowledge', { skip: process.platform !== 'win32' }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-m6-exe-'));
  try {
    const outExe = join(tmp, 'MagicArchive-Setup.exe');
    const build = buildWindowsInstaller({ outExe, runHeadlessSmoke: true });
    assert.equal(build.ok, true);
    assert.equal(build.pe.arch, 'x64');
    assert.equal(build.pe.subsystem, 2); // WinForms GUI subsystem
    assert.equal(build.headless.ok, true);
    const peCheck = verifyWindowsPe64(outExe);
    assert.equal(peCheck.valid, true);

    // Prepare mock portable source
    const src = join(tmp, 'src');
    const dst = join(tmp, 'installed-runtime');
    const dataDir = join(tmp, 'user-data');
    mkdirSync(join(src, 'apps/local-service'), { recursive: true });
    mkdirSync(join(src, 'plugins/antigravity/skills/magicarchive'), { recursive: true });
    const pkgBytes = JSON.stringify({ name: 'magicarchive', version: '0.8.2' });
    writeFileSync(join(src, 'package.json'), pkgBytes);
    writeFileSync(join(src, 'apps/local-service/server.mjs'), '// server\n');
    writeFileSync(join(src, 'plugins/antigravity/skills/magicarchive/SKILL.md'), '# /magicarchive\n');
    const pkgHash = createHash('sha256').update(pkgBytes).digest('hex');
    writeFileSync(join(src, 'SHA256SUMS.txt'), `${pkgHash}  package.json\n`);

    const vRes = spawnSync(outExe, ['--verify-manifest', src], { encoding: 'utf8', windowsHide: true });
    assert.equal(vRes.status, 0, vRes.stderr || vRes.stdout);

    // First install
    const i1 = spawnSync(outExe, ['--install', '--source', src, '--target', dst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.equal(i1.status, 0, i1.stderr || i1.stdout);
    const j1 = JSON.parse(i1.stdout.trim());
    assert.equal(j1.ok, true);
    assert.ok(j1.copied >= 3);

    // Second install (idempotent update - P11)
    const i2 = spawnSync(outExe, ['--install', '--source', src, '--target', dst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.equal(i2.status, 0, i2.stderr || i2.stdout);
    const j2 = JSON.parse(i2.stdout.trim());
    assert.equal(j2.copied, 0);
    assert.ok(j2.skippedUnchanged >= 3);

    // Repair preserves user knowledge DB while archiving orphan lock
    writeFileSync(join(dataDir, 'events.sqlite'), 'db-bytes');
    writeFileSync(join(dataDir, 'service.lock'), '{"pid":999999}');
    const rep = spawnSync(outExe, ['--repair', '--target', dst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.equal(rep.status, 0);
    assert.equal(JSON.parse(rep.stdout.trim()).archivedLocks, 1);
    assert.equal(existsSync(join(dataDir, 'events.sqlite')), true);
    assert.equal(existsSync(join(dataDir, 'service.lock')), false);

    // Theme reversible toggle
    const fakeSettings = join(tmp, 'settings.json');
    writeFileSync(fakeSettings, '{"workbench.colorTheme":"Default Dark+"}');
    const thOn = spawnSync(outExe, ['--theme', '--enable', '--settings', fakeSettings], { encoding: 'utf8', windowsHide: true });
    assert.equal(thOn.status, 0);
    assert.equal(existsSync(fakeSettings + '.magicarchive.bak'), true);
    const thOff = spawnSync(outExe, ['--theme', '--disable', '--settings', fakeSettings], { encoding: 'utf8', windowsHide: true });
    assert.equal(thOff.status, 0);
    assert.equal(JSON.parse(thOff.stdout.trim()).theme, 'restored_default');

    // Uninstall removes runtime while preserving knowledge DB
    const un = spawnSync(outExe, ['--uninstall', '--target', dst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.equal(un.status, 0);
    const uj = JSON.parse(un.stdout.trim());
    assert.equal(uj.runtimeRemoved, true);
    assert.equal(uj.knowledgePreserved, true);
    assert.equal(existsSync(join(dataDir, 'events.sqlite')), true);
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
});
