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
  copyFileSync,
  realpathSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, LATEST_SCHEMA_VERSION } from '../apps/local-service/migrations.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import { requestLocalConsent, confirmLocalConsent } from '../scripts/local-consent-broker.mjs';
import {
  classifyPowerShellStderr,
  preflightWritableTarget,
  withBoundedFileRetry
} from '../scripts/file-ops-hardening.mjs';
import { inspectOrphanLock, archiveOrphanLock, processFingerprint, isProcessAlive, readLiveServiceLock } from '../scripts/service-lock.mjs';
import { installCompanion, inspectCompanionState } from '../scripts/companion-install.mjs';
import { inspectEnvironment, requestCooperativeCoreStop } from '../scripts/setup-runtime.mjs';
import { buildWindowsInstaller, verifyWindowsPe64 } from '../scripts/release/build-installer.mjs';
import { createZipArchive } from '../scripts/release/build-release.mjs';

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise(r => s.close(r));
  return p;
}

test('M6: schema v39 HMAC project_activations and consent broker reject headless CLI bypass, replay, and stale proposals', () => {
  assert.ok(LATEST_SCHEMA_VERSION >= 39);
  const root = mkdtempSync(join(tmpdir(), 'v55-m6-consent-root-'));
  const dataDir = mkdtempSync(join(tmpdir(), 'v55-m6-consent-data-'));
  const secondRoot = mkdtempSync(join(tmpdir(), 'v55-m6-consent-second-root-'));
  let db;
  try {
    mkdirSync(dataDir, { recursive: true });
    const adminSecret = randomBytes(32).toString('hex');
    writeFileSync(join(dataDir, 'token'), adminSecret, { mode: 0o600 });

    db = new DatabaseSync(join(dataDir, 'events.sqlite'));
    const ver = applyMigrations(db);
    assert.ok(ver >= 39);
    const activations = openProjectActivations(db, { dataDir });

    const pid = 'project-aaaabbbbccccdddd';
    const unregistered = activations.getActivation(pid, root);
    assert.equal(unregistered.status, 'unregistered');

    const req = activations.beginConsentRequest(pid, root, {
      ttlSeconds: 600,
      action: 'approve_foundation',
      proposalHash: 'a'.repeat(64)
    });
    assert.equal(req.status, 'awaiting_local_consent');
    assert.ok(req.consentNonce && req.consentNonce.length >= 32);

    // Agent self-approval and wrong admin secret rejected
    assert.throws(
      () => activations.confirmConsentLocal(pid, root, { consentNonce: req.consentNonce, actor: 'agent', adminSecret }),
      err => err.code === 'CONSENT_ACTOR_FORBIDDEN'
    );
    assert.throws(
      () => activations.confirmConsentLocal(pid, root, { consentNonce: req.consentNonce, actor: 'local_user', adminSecret: 'wrong' }),
      err => err.code === 'CONSENT_ADMIN_SECRET_INVALID'
    );
    assert.throws(
      () => activations.confirmConsentLocal(pid, root, { consentNonce: 'bad-nonce', actor: 'local_user', adminSecret }),
      err => err.code === 'CONSENT_NONCE_INVALID'
    );
    db.close();
    db = null;

    // CLI broker --confirm MUST be rejected (CONSENT_HEADLESS_FORBIDDEN)
    for (const bypassFlag of ['--confirm', '--yes', '--auto-confirm', '--actor']) {
      const bypass = spawnSync(process.execPath, [
        'scripts/local-consent-broker.mjs',
        bypassFlag,
        '--data', dataDir,
        '--project-id', 'project-1111222233334444',
        '--project', root
      ], { encoding: 'utf8', windowsHide: true });
      assert.equal(bypass.status, 4);
      assert.ok((bypass.stderr || '').includes('CONSENT_HEADLESS_FORBIDDEN'));
    }

    // RC4: an existing root cannot acquire a second project ID, even by
    // requesting a consent receipt. A distinct workspace remains independent.
    assert.throws(()=>requestLocalConsent({dataDir,projectId:'project-1111222233334444',rootPath:root,action:'activate_project'}),err=>err.code==='CONSENT_PROJECT_MISMATCH');
    const checkDb=new DatabaseSync(join(dataDir,'events.sqlite'),{readOnly:true});
    try{
      const rows=checkDb.prepare('SELECT project_id,consent_nonce FROM project_activations').all();
      assert.equal(rows.length,1);assert.equal(rows[0].project_id,pid);assert.equal(rows[0].consent_nonce,req.consentNonce);
    }finally{checkDb.close();}
    // Request via broker never stores raw consentNonce inside .pending.json
    const requested = requestLocalConsent({
      dataDir,
      projectId: 'project-1111222233334444',
      rootPath: secondRoot,
      action: 'activate_project'
    });
    assert.equal(requested.status, 'awaiting_local_consent');
    const pendingDisk = JSON.parse(readFileSync(requested.pendingPath, 'utf8'));
    assert.equal(pendingDisk.consentNonce, undefined);

    // Confirm programmatically requires interactiveProof + matching adminSecret + valid nonce
    assert.throws(
      () => confirmLocalConsent({
        dataDir,
        projectId: 'project-1111222233334444',
        rootPath: secondRoot,
        consentNonce: requested.consentNonce,
        adminSecret,
        actor: 'local_user'
      }),
      err => err.code === 'CONSENT_INTERACTIVE_REQUIRED'
    );

    const confirmed = confirmLocalConsent({
      dataDir,
      projectId: 'project-1111222233334444',
      rootPath: secondRoot,
      consentNonce: requested.consentNonce,
      adminSecret,
      interactiveProof: true,
      actor: 'local_user'
    });
    assert.equal(confirmed.status, 'consented_active');
    assert.ok(confirmed.receiptHmac);
    assert.equal(existsSync(requested.pendingPath), false);
    assert.ok(existsSync(join(dataDir, 'activations', 'project-1111222233334444.json')));
  } finally {
    db?.close?.();
    rmSync(secondRoot, { recursive: true, force: true });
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
  if (agyCheck.error?.code === 'ENOENT') return;
  assert.equal(agyCheck.status, 0, agyCheck.stderr || agyCheck.stdout);
  const parsed = JSON.parse(agyCheck.stdout);
  assert.equal(parsed.components.skills, 7);
  assert.deepEqual(parsed.findings, []);
});

test('M6: self-contained MagicArchive-Setup.exe supports verified install, shortcuts, Core start, safe repair, real reversible theme, and rollback', { skip: process.platform !== 'win32' }, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-m6-exe-'));
  let startedCorePid = null;
  const dataDir = join(tmp,'user-data');
  async function stopFixtureCore(){
    const lock=inspectOrphanLock(dataDir);
    if(!lock.present)return;
    if(lock.canArchive){archiveOrphanLock(dataDir,{expectedHash:lock.hash,confirm:true});return;}
    // inspectOrphanLock intentionally exposes only a recovery summary, never
    // the full owner. Re-read the current lock and bind it to this fixture's
    // verified installer receipt before asking the Core to stop.
    const owner=readLiveServiceLock(dataDir);
    assert.ok(owner?.bootId&&owner.pid===startedCorePid&&owner.pid!==process.pid&&owner.pid===lock.pid&&owner.status==='live','Expected verified isolated fixture Core owner');
    const result=await requestCooperativeCoreStop({dataDir,port:owner.port,expectedBootId:owner.bootId,token:readFileSync(join(dataDir,'token'),'utf8').trim()});
    assert.equal(result.stopped,true,JSON.stringify(result));
    const deadline=Date.now()+15000;
    while(isProcessAlive(owner.pid)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));
    assert.equal(isProcessAlive(owner.pid),false,'Core still owns runtime directory');
    startedCorePid=null;
  }
  try {
    // 1. Prepare minimal runnable runtime payload and zip it to embed into Setup.exe
    const src = join(tmp, 'src');
    const runtimeDst = join(tmp, 'installed-runtime');
    const homeDir = join(tmp, 'fake-home');
    const shortcutsDir = join(tmp, 'start-menu-shortcuts');
    const soloDir = join(tmp, 'standalone-exe-dir');
    mkdirSync(homeDir, { recursive: true });
    mkdirSync(soloDir, { recursive: true });

    for (const rel of [
      'package.json',
      'apps/local-service',
      'apps/dashboard/dist',
      'packages',
      'plugins/antigravity',
      'scripts'
    ]) {
      const s = join(process.cwd(), rel);
      const t = join(src, rel);
      const st = statSync(s);
      if (st.isDirectory()) {
        // Copy without node_modules or heavy extracted source assets
        const cp = (a, b) => {
          mkdirSync(b, { recursive: true });
          for (const d of readdirSync(a, { withFileTypes: true })) {
            const p = join(a, d.name).replaceAll('\\', '/');
            if (d.name === 'node_modules' || d.name === '.git' || d.name.endsWith('.sqlite') ||
                p.endsWith('packages/pixel-assets/source/extracted') ||
                /\/roslyn\/(?:bin|obj)$/.test(p)) continue;
            if (d.isDirectory()) cp(join(a, d.name), join(b, d.name));
            else if (d.isFile()) copyFileSync(join(a, d.name), join(b, d.name));
          }
        };
        cp(s, t);
      } else {
        mkdirSync(join(t, '..'), { recursive: true });
        copyFileSync(s, t);
      }
    }

    // Write SHA256SUMS.txt covering critical staged files
    const sumLines = [];
    for (const rel of ['package.json', 'apps/local-service/server.mjs', 'scripts/setup-runtime.mjs']) {
      const h = createHash('sha256').update(readFileSync(join(src, rel))).digest('hex');
      sumLines.push(`${h}  ${rel}`);
    }
    writeFileSync(join(src, 'SHA256SUMS.txt'), sumLines.join('\n') + '\n');

    const payloadZip = join(tmp, 'payload.zip');
    createZipArchive(src, payloadZip);

    const outExe = join(soloDir, 'MagicArchive-Setup.exe');
    const build = buildWindowsInstaller({ outExe, payloadZip, runHeadlessSmoke: true });
    assert.equal(build.ok, true);
    assert.equal(build.pe.arch, 'x64');
    assert.equal(build.pe.subsystem, 2);
    assert.equal(build.headless.embeddedPayload, true);
    assert.equal(build.embedded.ok, true);
    assert.equal(build.embedded.sha256, build.embeddedPayloadSha256);
    assert.equal(verifyWindowsPe64(outExe).valid, true);

    // Delete source folder so standalone Setup.exe MUST install purely from embedded payload!
    rmSync(src, { recursive: true, force: true });

    const port = await freePort();
    // Run standalone exe WITHOUT --source! Must extract embedded payload, verify SHA-256, register global MCP, create .lnk shortcuts, start & verify live Core!
    const i1 = spawnSync(outExe, [
      '--install',
      '--target', runtimeDst,
      '--data', dataDir,
      '--home', homeDir,
      '--shortcuts-dir', shortcutsDir,
      '--port', String(port),
      '--no-plugin'
    ], { cwd: soloDir, encoding: 'utf8', timeout: 120000, windowsHide: true });
    assert.equal(i1.error, undefined, i1.error?.message);
    assert.equal(i1.status, 0, i1.stderr || i1.stdout);
    const j1 = JSON.parse(i1.stdout.trim());
    assert.equal(j1.ok, true);
    assert.ok(j1.copied >= 50);
    assert.equal(j1.postInstall.steps.runtime.verified, true);
    assert.equal(j1.postInstall.steps.mcp.verified, true);
    assert.equal(j1.postInstall.steps.core.verified, true);
    assert.equal(j1.postInstall.steps.shortcuts.verified, true);
    startedCorePid = j1.postInstall.steps.core.pid;

    // Verify real global mcp_config.json written without tokens (normalize 8.3 short paths on Windows CI)
    const globalMcp = JSON.parse(readFileSync(join(homeDir, '.gemini/config/mcp_config.json'), 'utf8'));
    assert.ok(globalMcp.mcpServers.magicarchive.args[0].endsWith('pilot-app-bridge.mjs'));
    assert.equal(
      realpathSync.native(globalMcp.mcpServers.magicarchive.env.MAGICARCHIVE_DATA),
      realpathSync.native(dataDir)
    );
    assert.ok(existsSync(join(shortcutsDir, 'Abrir Biblioteca Arcana.lnk')));
    assert.ok(existsSync(join(shortcutsDir, 'Reparar MagicArchive.lnk')));

    // Verify idempotent second run reuses verified files without overwriting custom config
    const i2 = spawnSync(outExe, [
      '--install',
      '--target', runtimeDst,
      '--data', dataDir,
      '--home', homeDir,
      '--shortcuts-dir', shortcutsDir,
      '--port', String(port),
      '--no-plugin',
      '--no-shortcuts'
    ], { cwd: soloDir, encoding: 'utf8', timeout: 120000, windowsHide: true });
    assert.equal(i2.error, undefined, i2.error?.message);
    assert.equal(i2.status, 0, i2.stderr || i2.stdout);
    const j2 = JSON.parse(i2.stdout.trim());
    assert.equal(j2.copied, 0);
    assert.ok(j2.skippedUnchanged >= 50);

    // The second install cooperatively restarts Core even if bytes are unchanged.
    // Stop the current boot, not the stale first-install PID.
    assert.equal(j2.postInstall.steps.core.verified,true);
    startedCorePid=j2.postInstall.steps.core.pid;
    await stopFixtureCore();

    // Repair MUST REFUSE to move a lock owned by a live process with matching fingerprint!
    const lockPath = join(dataDir, 'service.lock');
    const liveFp = processFingerprint(process.pid);
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, port, bootId: 'live-test', processFingerprint: liveFp }));
    const repRefused = spawnSync(outExe, ['--repair', '--target', runtimeDst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.notEqual(repRefused.status, 0, 'Repair must refuse moving an active verified service.lock');
    assert.equal(existsSync(lockPath), true, 'Live service.lock must NOT be moved');

    // Repair archives ONLY provably dead / mismatched orphan lock while preserving SQLite DB!
    writeFileSync(lockPath, JSON.stringify({ pid: 999999, port, bootId: 'dead-test' }));
    const repOk = spawnSync(outExe, ['--repair', '--target', runtimeDst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.equal(repOk.status, 0, repOk.stderr || repOk.stdout);
    assert.equal(JSON.parse(repOk.stdout.trim()).archivedLocks, 1);
    assert.equal(existsSync(lockPath), false);
    assert.equal(existsSync(join(dataDir, 'events.sqlite')), true);

    // Consent EXE bypass flags rejected
    const consentBypass = spawnSync(outExe, ['--consent', '--confirm', '--project', tmp, '--project-id', 'project-0123456789abcdef'], { encoding: 'utf8', windowsHide: true });
    assert.equal(consentBypass.status, 4);

    // Rollback check: failing source manifest leaves previous valid runtime intact!
    const badSrc = join(tmp, 'bad-src');
    mkdirSync(badSrc, { recursive: true });
    writeFileSync(join(badSrc, 'package.json'), '{"name":"bad"}');
    writeFileSync(join(badSrc, 'SHA256SUMS.txt'), `${'f'.repeat(64)}  missing-file.mjs\n`);
    const badInstall = spawnSync(outExe, [
      '--install',
      '--source', badSrc,
      '--target', runtimeDst,
      '--data', dataDir,
      '--home', homeDir,
      '--shortcuts-dir', shortcutsDir,
      '--no-plugin',
      '--no-start-core'
    ], { encoding: 'utf8', windowsHide: true });
    assert.notEqual(badInstall.status, 0);
    assert.equal(existsSync(join(runtimeDst, 'apps/local-service/server.mjs')), true, 'Rollback must preserve prior runtime');

    // Real reversible Arcane Theme on JSONC settings.json
    const fakeSettings = join(tmp, 'settings.json');
    writeFileSync(fakeSettings, '// User comment\n{"workbench.colorTheme":"Default Dark+","editor.tabSize":2,"workbench.colorCustomizations":{"editor.background":"#111111"},}\n');
    const thOn = spawnSync(outExe, ['--theme', '--enable', '--target', runtimeDst, '--settings', fakeSettings], { encoding: 'utf8', windowsHide: true });
    assert.equal(thOn.status, 0, thOn.stderr || thOn.stdout);
    const enabledJson = JSON.parse(readFileSync(fakeSettings, 'utf8'));
    assert.equal(enabledJson['editor.tabSize'], 2);
    assert.equal(enabledJson['workbench.colorCustomizations']['editor.background'], '#111111');
    assert.equal(enabledJson['workbench.colorCustomizations']['titleBar.activeBackground'], '#141622');
    assert.ok(enabledJson['editor.fontFamily'].includes('Cascadia Code'));

    // Simulate user editing another setting AFTER enabling theme
    enabledJson['files.autoSave'] = 'afterDelay';
    writeFileSync(fakeSettings, JSON.stringify(enabledJson, null, 2));

    const thOff = spawnSync(outExe, ['--theme', '--disable', '--target', runtimeDst, '--settings', fakeSettings], { encoding: 'utf8', windowsHide: true });
    assert.equal(thOff.status, 0, thOff.stderr || thOff.stdout);
    const disabledJson = JSON.parse(readFileSync(fakeSettings, 'utf8'));
    assert.equal(disabledJson['files.autoSave'], 'afterDelay', 'Unrelated user edits after theme enable must be preserved');
    assert.equal(disabledJson['editor.tabSize'], 2);
    assert.equal(disabledJson['workbench.colorCustomizations']['editor.background'], '#111111');
    assert.equal(disabledJson['workbench.colorCustomizations']['titleBar.activeBackground'], undefined);
    assert.equal(disabledJson['editor.fontFamily'], undefined);

    // Uninstall removes runtime while preserving knowledge DB
    const un = spawnSync(outExe, ['--uninstall', '--target', runtimeDst, '--data', dataDir], { encoding: 'utf8', windowsHide: true });
    assert.equal(un.status, 0);
    const uj = JSON.parse(un.stdout.trim());
    assert.equal(uj.runtimeRemoved, true);
    assert.equal(uj.knowledgePreserved, true);
    assert.equal(existsSync(join(dataDir, 'events.sqlite')), true);
  } finally {
    if(startedCorePid)await stopFixtureCore();
    rmSync(tmp, { recursive: true, force: true, maxRetries: 6, retryDelay: 120 });
  }
});

test('M6: companion-install upgrades global plugin receipt when allowUpgrade=true and blocks silent mismatch otherwise', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-m6-comp-up-'));
  try {
    const installRoot = join(tmp, 'rt');
    const dataDir = join(tmp, 'data');
    mkdirSync(dataDir, { recursive: true });
    const fakeCliDir = join(tmp, 'cli');
    mkdirSync(join(installRoot, 'plugins/antigravity/skills/magicarchive'), { recursive: true });
    mkdirSync(join(installRoot, 'packages/mcp-server'), { recursive: true });
    mkdirSync(fakeCliDir, { recursive: true });
    const cliExe = join(fakeCliDir, process.platform === 'win32' ? 'agy.exe' : 'agy');
    writeFileSync(cliExe, 'mock-cli');
    const cpPlugin = (a, b) => {
      mkdirSync(b, { recursive: true });
      for (const d of readdirSync(a, { withFileTypes: true })) {
        if (d.isDirectory()) cpPlugin(join(a, d.name), join(b, d.name));
        else if (d.isFile()) copyFileSync(join(a, d.name), join(b, d.name));
      }
    };
    cpPlugin(join(process.cwd(), 'plugins/antigravity'), join(installRoot, 'plugins/antigravity'));
    copyFileSync(join(process.cwd(), 'packages/mcp-server/index.mjs'), join(installRoot, 'packages/mcp-server/index.mjs'));
    copyFileSync(join(process.cwd(), 'packages/mcp-server/pilot-app-bridge.mjs'), join(installRoot, 'packages/mcp-server/pilot-app-bridge.mjs'));

    const seenCmds = [];
    const runner = (_cli, args) => {
      seenCmds.push(args.join(' '));
      if (args[0] === '--version') return { status: 0, stdout: '1.2.0\n', stderr: '' };
      if (args[0] === 'plugin' && args[1] === 'list') return { status: 0, stdout: 'magicarchive\n', stderr: '' };
      return { status: 0, stdout: '{"findings":[]}', stderr: '' };
    };

    const first = installCompanion({ dataDir, installRoot, cliPath: cliExe, runner, confirm: true });
    assert.equal(first.state, 'installation_recorded');

    // Mutate plugin asset to simulate upgrade
    writeFileSync(join(installRoot, 'plugins/antigravity/skills/magicarchive/SKILL.md'), '# /magicarchive v2\n');
    assert.throws(
      () => installCompanion({ dataDir, installRoot, cliPath: cliExe, runner, confirm: true }),
      /Companion receipt changed/
    );

    const upgraded = installCompanion({ dataDir, installRoot, cliPath: cliExe, runner, confirm: true, allowUpgrade: true });
    assert.equal(upgraded.state, 'installation_recorded');
    assert.ok(seenCmds.filter(c => c.startsWith('plugin install')).length === 2);
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('M6: companion-install captures redacted diagnostic on failure and supports explicit V4/V5 recovery without automatic retry', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-m6-comp-rec-'));
  try {
    const installRoot = join(tmp, 'rt');
    const dataDir = join(tmp, 'data');
    const fakeCliDir = join(tmp, 'cli');
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(join(installRoot, 'packages/mcp-server'), { recursive: true });
    mkdirSync(fakeCliDir, { recursive: true });
    const cliExe = join(fakeCliDir, process.platform === 'win32' ? 'agy.exe' : 'agy');
    writeFileSync(cliExe, 'mock-cli');

    const cpPlugin = (a, b) => {
      mkdirSync(b, { recursive: true });
      for (const d of readdirSync(a, { withFileTypes: true })) {
        if (d.isDirectory()) cpPlugin(join(a, d.name), join(b, d.name));
        else if (d.isFile()) copyFileSync(join(a, d.name), join(b, d.name));
      }
    };
    cpPlugin(join(process.cwd(), 'plugins/antigravity'), join(installRoot, 'plugins/antigravity'));
    copyFileSync(join(process.cwd(), 'packages/mcp-server/index.mjs'), join(installRoot, 'packages/mcp-server/index.mjs'));
    copyFileSync(join(process.cwd(), 'packages/mcp-server/pilot-app-bridge.mjs'), join(installRoot, 'packages/mcp-server/pilot-app-bridge.mjs'));

    let shouldFailInstall = true;
    const cmds = [];
    const secretToken = 'a'.repeat(64);
    const runner = (_cli, args) => {
      cmds.push(args.join(' '));
      if (args[0] === '--version') return { status: 0, stdout: '1.5.25\n', stderr: '' };
      if (args[0] === 'plugin' && args[1] === 'list' && args[2] === '--json') {
        return { status: 0, stdout: JSON.stringify([{ name: 'magicarchive', version: '0.8.2', path: 'C:\\legacy\\magicarchive' }]), stderr: '' };
      }
      if (args[0] === 'plugin' && args[1] === 'list') return { status: 0, stdout: 'magicarchive\n', stderr: '' };
      if (args[0] === 'plugin' && args[1] === 'validate') return { status: 0, stdout: '{"findings":[]}', stderr: '' };
      if (args[0] === 'plugin' && args[1] === 'install' && shouldFailInstall) {
        return { status: 1, stdout: '', stderr: `EBUSY locked by Bearer ${secretToken} target` };
      }
      return { status: 0, stdout: 'ok', stderr: '' };
    };

    assert.throws(
      () => installCompanion({ dataDir, installRoot, cliPath: cliExe, runner, confirm: true, allowUpgrade: true }),
      err => {
        assert.equal(err.code, 'COMPANION_INSTALL_AMBIGUOUS');
        assert.ok(err.message.includes('EBUSY'));
        assert.ok(!err.message.includes(secretToken));
        return true;
      }
    );

    const stateAfterFail = inspectCompanionState({ dataDir, cliPath: cliExe, runner });
    assert.equal(stateAfterFail.receiptState, 'ambiguous');
    assert.equal(stateAfterFail.lastExitCode, 1);
    assert.ok(stateAfterFail.lastDiagnostic.includes('[REDACTED]'));
    assert.ok(!stateAfterFail.lastDiagnostic.includes(secretToken));

    // Retry without explicit recoverAmbiguous MUST remain blocked
    assert.throws(
      () => installCompanion({ dataDir, installRoot, cliPath: cliExe, runner, confirm: true, allowUpgrade: true }),
      err => err.code === 'COMPANION_RECEIPT_AMBIGUOUS'
    );

    // Explicit user-confirmed recovery archives prior receipt, uninstalls conflicting plugin, and succeeds
    shouldFailInstall = false;
    const recovered = installCompanion({
      dataDir,
      installRoot,
      cliPath: cliExe,
      runner,
      confirm: true,
      allowUpgrade: true,
      recoverAmbiguous: true
    });
    assert.equal(recovered.state, 'installation_recorded');
    assert.ok(cmds.includes('plugin uninstall magicarchive'));
    const compFiles = readdirSync(join(dataDir, 'companion'));
    assert.ok(compFiles.some(f => f.includes('.recovered-')));
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('M6: inspectEnvironment detects V4/V5 legacy artifacts, MCP config, host plugin and ambiguous receipts read-only', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'v55-m6-inspect-'));
  try {
    const baseRoot = join(tmp, 'MagicArchive');
    const dataDir = join(baseRoot, 'data');
    const homeDir = join(tmp, 'home');
    mkdirSync(join(baseRoot, 'projects'), { recursive: true });
    mkdirSync(join(dataDir, 'companion'), { recursive: true });
    mkdirSync(join(homeDir, '.gemini', 'config'), { recursive: true });

    writeFileSync(join(baseRoot, 'events.sqlite'), 'sqlite-stub');
    writeFileSync(join(homeDir, '.gemini', 'config', 'mcp_config.json'), JSON.stringify({
      mcpServers: {
        'magicarchive-pilot': { command: 'node', args: ['old/pilot-app-bridge.mjs'], env: { MAGICARCHIVE_PILOT_DATA_PARENT: 'x' } }
      }
    }));
    writeFileSync(join(homeDir, '.gemini', 'config', 'config.json'), JSON.stringify({
      plugins: {
        magicarchive: { enabled: true, mcp: { magicarchive_persistent: { variables: { MAGICARCHIVE_INSTALL_ROOT: 'C:\\old-v5' } } } }
      }
    }));
    writeFileSync(join(dataDir, 'companion', '1'.repeat(64) + '.json'), JSON.stringify({
      schemaVersion: 1,
      packageHash: '2'.repeat(64),
      cliVersion: '1.5.25',
      at: new Date().toISOString(),
      state: 'ambiguous'
    }));

    const report = inspectEnvironment({
      runtimeDir: join(baseRoot, 'runtime'),
      dataDir,
      homeDir,
      skipHostCli: true
    });
    assert.equal(report.ok, true);
    assert.equal(report.legacyV4V5DataPresent, true);
    assert.equal(report.legacyMcpPilotPresent, true);
    assert.equal(report.legacyConfigPluginPresent, true);
    assert.equal(report.legacyConfigPluginRoot, 'C:\\old-v5');
    assert.equal(report.companion.receiptState, 'ambiguous');
    assert.equal(report.recommendedAction, 'recover_companion_plugin');
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
