import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBuildIdentity } from '../packages/diagnostics/build-identity.mjs';
import {
  buildWindowsShortcutSpecs,
  classifyMcpEntries,
  createPreventiveBackup,
  inspectEnvironment,
  isDisabledMcpEntry,
  registerGlobalAntigravityMcp
} from '../scripts/setup-runtime.mjs';
import { openAuthenticatedUi, recoverLocalAuth } from '../scripts/open-authenticated-ui.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

function makeTempDir(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function freePort() {
  const srv = createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const p = srv.address().port;
  await new Promise(r => srv.close(r));
  return p;
}

test('RC6.1: readBuildIdentity reports consistent RC6 build metadata', () => {
  const pluginManifest = JSON.parse(readFileSync(join(repoRoot, 'plugins', 'antigravity', 'plugin.json'), 'utf8'));
  assert.equal(Object.hasOwn(pluginManifest, 'magicarchiveBuild'), false, 'plugin.json must stay strictly schema-compliant for agy plugin validate --strict');

  const identity = readBuildIdentity(repoRoot);
  assert.equal(identity.edition, 'RC6');
  assert.equal(identity.channel, 'rc6');
  assert.equal(identity.series, 'v6-rc6');
  assert.equal(identity.version, '0.9.1');
  assert.equal(identity.pluginVersion, '0.9.1');
  assert.equal(identity.pluginEdition, 'RC6');
  assert.equal(identity.consistent, true);
  assert.match(identity.buildId, /^magicarchive-0\.9\.1-rc6-[a-f0-9]{12}$/);
});

test('RC6.1: disabled legacy MCP entries do not cause partial conflict and third-party servers are preserved', t => {
  const homeDir = makeTempDir(t, 'ma-rc6-mcp-');
  const dataDir = join(homeDir, 'data');
  const cfgDir = join(homeDir, '.gemini', 'config');
  mkdirSync(cfgDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });

  const initialConfig = {
    mcpServers: {
      magicarchive: { disabled: true, command: 'node', args: ['old-bridge.mjs'] },
      'magicarchive-pilot': { enabled: false, command: 'node', args: ['old-pilot.mjs'] },
      'third-party-tool': { command: 'npx', args: ['-y', 'other-mcp'] }
    }
  };
  const cfgPath = join(cfgDir, 'mcp_config.json');
  writeFileSync(cfgPath, JSON.stringify(initialConfig, null, 2) + '\n');

  assert.equal(isDisabledMcpEntry(initialConfig.mcpServers.magicarchive), true);
  assert.equal(isDisabledMcpEntry(initialConfig.mcpServers['magicarchive-pilot']), true);
  assert.equal(isDisabledMcpEntry(initialConfig.mcpServers['third-party-tool']), false);

  const classified = classifyMcpEntries(initialConfig.mcpServers);
  assert.deepEqual(classified.legacyDisabled, ['magicarchive', 'magicarchive-pilot']);
  assert.deepEqual(classified.legacyActive, []);
  assert.deepEqual(classified.thirdParty, ['third-party-tool']);

  const reg = registerGlobalAntigravityMcp({
    preferPlugin: true,
    homeDir,
    runtimeDir: repoRoot,
    dataDir
  });
  assert.equal(reg.verified, true);
  assert.equal(reg.mode, 'plugin');
  assert.equal(reg.conflict, undefined);
  assert.deepEqual(reg.legacyDisabledEntries, ['magicarchive', 'magicarchive-pilot']);
  assert.deepEqual(reg.thirdPartyPreserved, ['third-party-tool']);

  // Config file remains untouched with disabled legacy and third-party entries intact
  assert.deepEqual(JSON.parse(readFileSync(cfgPath, 'utf8')), initialConfig);

  // inspectEnvironment must not recommend v4/v5 migration solely due to disabled MCP entries
  const envReport = inspectEnvironment({ runtimeDir: repoRoot, dataDir, homeDir, skipHostCli: true });
  assert.deepEqual(envReport.legacyDisabledMcpEntries, ['magicarchive', 'magicarchive-pilot']);
  assert.deepEqual(envReport.legacyActiveMcpEntries, []);
  assert.deepEqual(envReport.thirdPartyMcpServers, ['third-party-tool']);
  assert.equal(envReport.recommendedAction, 'ready_to_install');
});

test('RC6.1: createPreventiveBackup snapshots mcp_config and project configs without mutating sources', t => {
  const homeDir = makeTempDir(t, 'ma-rc6-bak-');
  const dataDir = join(homeDir, 'data');
  mkdirSync(join(homeDir, '.gemini', 'config'), { recursive: true });
  mkdirSync(join(dataDir, 'projects'), { recursive: true });

  const mcpRaw = JSON.stringify({ mcpServers: { thirdParty: { command: 'node' } } }, null, 2);
  const pid = 'project-' + 'a'.repeat(16);
  const projRaw = JSON.stringify({ projectId: pid, root: homeDir, token: 'b'.repeat(64) });
  writeFileSync(join(homeDir, '.gemini', 'config', 'mcp_config.json'), mcpRaw);
  writeFileSync(join(dataDir, 'projects', `${pid}.json`), projRaw);

  const backup = createPreventiveBackup({ dataDir, homeDir });
  assert.equal(backup.ok, true);
  assert.ok(existsSync(join(backup.backupRoot, 'backup-manifest.json')));
  assert.equal(readFileSync(join(backup.backupRoot, 'mcp_config.json'), 'utf8'), mcpRaw);
  assert.equal(readFileSync(join(backup.backupRoot, 'projects', `${pid}.json`), 'utf8'), projRaw);
});

test('RC6.1: short-lived launch tickets, HttpOnly cookie sessions, multi-project switch, CSRF & replay defenses', { timeout: 45000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ma-rc6-auth-'));
  const data = join(dir, 'data');
  const proj1Root = join(dir, 'proj-one');
  const proj2Root = join(dir, 'proj-two');
  mkdirSync(join(data, 'projects'), { recursive: true });
  mkdirSync(proj1Root, { recursive: true });
  mkdirSync(proj2Root, { recursive: true });

  const port = await freePort();
  const pid1 = 'project-' + createHash('sha256').update(proj1Root.toLowerCase()).digest('hex').slice(0, 16);
  const pid2 = 'project-' + createHash('sha256').update(proj2Root.toLowerCase()).digest('hex').slice(0, 16);
  const pToken1 = randomBytes(32).toString('hex');
  const pToken2 = randomBytes(32).toString('hex');
  writeFileSync(join(data, 'projects', `${pid1}.json`), JSON.stringify({ projectId: pid1, root: proj1Root, data, port, token: pToken1 }));
  writeFileSync(join(data, 'projects', `${pid2}.json`), JSON.stringify({ projectId: pid2, root: proj2Root, data, port, token: pToken2 }));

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
  assert.equal(ready, true, 'Core HTTP server failed to start');

  const adminToken = readFileSync(join(data, 'token'), 'utf8').trim();

  // 1. Unauthenticated access rejected
  const unauthSess = await fetch(`${baseUrl}/api/auth/session`);
  assert.equal(unauthSess.status, 401);

  // 2. Project-scoped token cannot mint a local admin launch ticket
  const projMint = await fetch(`${baseUrl}/api/auth/launch-ticket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${pToken1}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: pid1 })
  });
  assert.equal(projMint.status, 403);

  // 3. Open authenticated UI via short-lived launch ticket (without opening real browser)
  let openedUrl = null;
  const launch = await openAuthenticatedUi({
    dataDir: data,
    port,
    projectId: pid1,
    accountId: 'work-account',
    surface: 'legacy-dashboard',
    openBrowser: true,
    urlOpener: url => { openedUrl = url; return true; }
  });
  assert.equal(launch.ok, true);
  assert.equal(launch.browserOpened, true);
  assert.ok(openedUrl && openedUrl.startsWith(`${baseUrl}/auth/exchange?ticket=`));
  assert.equal(openedUrl.includes(adminToken), false, 'Admin token must never appear in launch URL');

  // 4. Exchange single-use ticket for HttpOnly SameSite=Strict cookie
  const exchange = await fetch(openedUrl, { redirect: 'manual' });
  assert.equal(exchange.status, 303);
  const location = exchange.headers.get('location');
  assert.equal(location, `/?project=${pid1}`);
  const setCookie = exchange.headers.get('set-cookie') || '';
  assert.match(setCookie, /ma_session=[a-f0-9]{64}/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const cookieHeader = setCookie.split(';')[0];

  // 5. Replaying the same ticket is rejected (single-use)
  const replay = await fetch(openedUrl, { redirect: 'manual' });
  assert.equal(replay.status, 401);

  // 6. Cookie session authenticates /api/auth/session & /api/status with zero tokens in payload
  const sessRes = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: cookieHeader } });
  assert.equal(sessRes.status, 200);
  const sessBody = await sessRes.json();
  assert.equal(sessBody.authenticated, true);
  assert.equal(sessBody.authMode, 'local_session_cookie');
  assert.equal(sessBody.accountId, 'work-account');
  assert.equal(sessBody.activeProjectId, pid1);
  assert.equal(sessBody.buildIdentity?.edition, 'RC6');
  assert.equal(sessBody.projects.length, 2);
  const serializedSess = JSON.stringify(sessBody);
  assert.equal(serializedSess.includes(adminToken), false);
  assert.equal(serializedSess.includes(pToken1), false);

  // 7. Cross-site CSRF header rejected on cookie-backed POST
  const csrfRes = await fetch(`${baseUrl}/api/auth/select-project`, {
    method: 'POST',
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    body: JSON.stringify({ projectId: pid2 })
  });
  assert.equal(csrfRes.status, 403);

  // 8. Multi-project / multi-account switch on active session
  const switchRes = await fetch(`${baseUrl}/api/auth/select-project`, {
    method: 'POST',
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' },
    body: JSON.stringify({ projectId: pid2, accountId: 'personal-account' })
  });
  assert.equal(switchRes.status, 200);
  const switched = await switchRes.json();
  assert.equal(switched.activeProjectId, pid2);
  assert.equal(switched.accountId, 'personal-account');

  // 9. Unauthorized project ID rejected
  const badProj = await fetch(`${baseUrl}/api/auth/select-project`, {
    method: 'POST',
    headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: 'project-' + 'f'.repeat(16) })
  });
  assert.equal(badProj.status, 404);

  // 10. Logout invalidates cookie session
  const logout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookieHeader }
  });
  assert.equal(logout.status, 200);
  const afterLogout = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: cookieHeader } });
  assert.equal(afterLogout.status, 401);

  // 11. Recover local auth cleanly without reinstalling (after stopping Core)
  const stopRes = await fetch(`${baseUrl}/api/service/stop`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedBootId: (await (await fetch(`${baseUrl}/api/health/fast`, { headers: { Authorization: `Bearer ${adminToken}` } })).json()).bootId, reason: 'installer_upgrade' })
  });
  assert.equal(stopRes.status, 202);
  await once(core, 'exit');

  const recovered = await recoverLocalAuth({ dataDir: data, port, confirm: true });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.tokenRotated, true);
  assert.equal(recovered.reinstallRequired, false);
  assert.equal(recovered.dataPreserved, true);
  const rotatedToken = readFileSync(join(data, 'token'), 'utf8').trim();
  assert.notEqual(rotatedToken, adminToken);
  assert.equal(existsSync(join(data, 'projects', `${pid1}.json`)), true);
  assert.equal(existsSync(join(data, 'events.sqlite')), true);
});

test('RC6.1: Windows shortcut specs never open unauthenticated browser URLs or embed tokens', t => {
  const tmp = makeTempDir(t, 'ma-rc6-lnk-');
  const specs = buildWindowsShortcutSpecs({
    runtimeDir: tmp,
    dataDir: join(tmp, 'data'),
    setupExePath: join(tmp, 'MagicArchive-Setup.exe'),
    port: 47831
  });
  assert.ok(specs.some(s => s.name.includes('Dashboard legado')));
  assert.ok(specs.some(s => s.name.includes('Recuperar Autenticação')));
  for (const s of specs) {
    assert.equal(/explorer\.exe/i.test(s.target), false, `Unauthenticated explorer shortcut found: ${s.name}`);
    assert.equal(/http:\/\/127\.0\.0\.1/i.test(s.args), false, `Raw HTTP URL in shortcut args: ${s.name}`);
    assert.equal(/[a-f0-9]{64}/i.test(s.args), false, `Token-like hex64 in shortcut args: ${s.name}`);
  }
  const legacyShortcut = specs.find(s => s.name.includes('Dashboard legado'));
  assert.match(legacyShortcut.args, /open-authenticated-ui\.mjs/);
});
