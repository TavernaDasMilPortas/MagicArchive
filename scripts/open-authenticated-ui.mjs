import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLiveServiceLock } from './service-lock.mjs';
import { requestCooperativeCoreStop } from './setup-runtime.mjs';

function defaultDataDir() {
  if (process.env.MAGICARCHIVE_DATA) return resolve(process.env.MAGICARCHIVE_DATA);
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return join(process.env.LOCALAPPDATA, 'MagicArchive');
  }
  return join(process.env.HOME || '.', '.local', 'share', 'MagicArchive');
}

function readAdminToken(dataDir) {
  const tokenPath = join(resolve(dataDir), 'token');
  if (!existsSync(tokenPath)) {
    throw Error('LOCAL_AUTH_TOKEN_MISSING: local Core token not initialized; start Core or run recoverLocalAuth');
  }
  const st = lstatSync(tokenPath);
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 512) {
    throw Error('UNSAFE_LOCAL_TOKEN_FILE');
  }
  const token = readFileSync(tokenPath, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw Error('INVALID_LOCAL_TOKEN_FORMAT');
  }
  return token;
}

function defaultOpenUrl(url) {
  if (process.platform === 'win32') {
    const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      shell: false
    });
    child.unref();
    return true;
  }
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], {
    detached: true,
    stdio: 'ignore',
    shell: false
  });
  child.unref();
  return true;
}

/**
 * Mints a short-lived, single-use launch ticket from the Core and opens the local UI
 * via /auth/exchange (HttpOnly cookie) without placing tokens in URLs, argv, or logs.
 */
export async function openAuthenticatedUi({
  dataDir = defaultDataDir(),
  port = 47831,
  projectId = null,
  accountId = 'local-default',
  surface = 'legacy-dashboard',
  interactionId = null,
  openBrowser = true,
  fetchImpl = fetch,
  urlOpener = defaultOpenUrl
} = {}) {
  const resolvedData = resolve(dataDir);
  const resolvedPort = Number(port);
  if (!Number.isInteger(resolvedPort) || resolvedPort < 1 || resolvedPort > 65535) {
    throw Error('INVALID_PORT');
  }
  const token = readAdminToken(resolvedData);
  const baseUrl = `http://127.0.0.1:${resolvedPort}`;
  const res = await fetchImpl(`${baseUrl}/api/auth/launch-ticket`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      ...(projectId ? { projectId } : {}),
      accountId,
      surface,
      ...(interactionId ? { interactionId } : {})
    }),
    signal: AbortSignal.timeout(8000),
    redirect: 'error'
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw Error(errBody?.error || `LAUNCH_TICKET_FAILED: HTTP ${res.status}`);
  }
  const ticket = await res.json();
  if (!ticket?.exchangePath || typeof ticket.exchangePath !== 'string' || !ticket.exchangePath.startsWith('/auth/exchange?ticket=')) {
    throw Error('INVALID_EXCHANGE_RESPONSE');
  }
  const exchangeUrl = `${baseUrl}${ticket.exchangePath}`;
  let browserOpened = false;
  if (openBrowser) {
    browserOpened = urlOpener(exchangeUrl) !== false;
  }
  return {
    ok: true,
    authenticated: true,
    authMode: 'short_lived_launch_ticket',
    baseUrl,
    surface: ticket.surface ?? surface,
    projectId: ticket.projectId ?? projectId,
    accountId: ticket.accountId ?? accountId,
    expiresAt: ticket.expiresAt,
    browserOpened,
    exchangePath: openBrowser ? undefined : ticket.exchangePath
  };
}

/**
 * Rotates local admin token cleanly without reinstalling or deleting project data/SQLite.
 */
export async function recoverLocalAuth({
  dataDir = defaultDataDir(),
  port = 47831,
  confirm = false,
  now = () => new Date().toISOString()
} = {}) {
  if (confirm !== true) {
    throw Error('AUTH_RECOVERY_CONFIRMATION_REQUIRED');
  }
  const resolvedData = resolve(dataDir);
  mkdirSync(resolvedData, { recursive: true });
  const tokenPath = join(resolvedData, 'token');

  const liveLock = readLiveServiceLock(resolvedData);
  let stoppedCore = false;
  if (liveLock?.status === 'live' && liveLock.bootId && existsSync(tokenPath)) {
    const oldToken = readFileSync(tokenPath, 'utf8').trim();
    if (oldToken) {
      const stopRes = await requestCooperativeCoreStop({
        dataDir: resolvedData,
        port: Number(liveLock.port ?? port),
        expectedBootId: liveLock.bootId,
        token: oldToken
      });
      if (!stopRes.stopped) {
        throw Error(`AUTH_RECOVERY_CORE_BUSY: ${stopRes.error || stopRes.code || stopRes.reason}`);
      }
      stoppedCore = true;
    }
  }

  let archivedPriorToken = false;
  if (existsSync(tokenPath)) {
    const stamp = now().replace(/[:.]/g, '-');
    const archiveDir = join(resolvedData, 'backups', 'auth-recovery');
    mkdirSync(archiveDir, { recursive: true });
    writeFileSync(
      join(archiveDir, `token-rotated-${stamp}.json`),
      JSON.stringify({ rotatedAt: now(), dataPreserved: true }, null, 2) + '\n',
      { mode: 0o600 }
    );
    archivedPriorToken = true;
  }

  const nextToken = randomBytes(32).toString('hex');
  const tmp = `${tokenPath}.${randomBytes(6).toString('hex')}.tmp`;
  mkdirSync(dirname(tokenPath), { recursive: true });
  writeFileSync(tmp, nextToken, { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, tokenPath);

  return {
    ok: true,
    action: 'recover_local_auth',
    tokenRotated: true,
    archivedPriorToken,
    stoppedCore,
    reinstallRequired: false,
    dataPreserved: true
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = name => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  try {
    if (args.includes('--recover-auth')) {
      const res = await recoverLocalAuth({
        dataDir: flag('--data') || defaultDataDir(),
        port: Number(flag('--port') || 47831),
        confirm: args.includes('--confirm')
      });
      console.log(JSON.stringify(res, null, 2));
    } else {
      const noBrowser = args.includes('--no-browser');
      const res = await openAuthenticatedUi({
        dataDir: flag('--data') || defaultDataDir(),
        port: Number(flag('--port') || 47831),
        projectId: flag('--project'),
        accountId: flag('--account') || 'local-default',
        surface: flag('--surface') || 'legacy-dashboard',
        openBrowser: !noBrowser
      });
      if (!args.includes('--print-exchange-url')) {
        delete res.exchangePath;
      }
      console.log(JSON.stringify(res, null, 2));
    }
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exitCode = 1;
  }
}
