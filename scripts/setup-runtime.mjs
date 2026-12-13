import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync
} from 'node:fs';
import { dirname, isAbsolute, join, resolve, relative, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { installCompanion, inspectCompanionState } from './companion-install.mjs';
import { inspectOrphanLock, archiveOrphanLock, isProcessAlive, readLiveServiceLock, assertServiceStopped } from './service-lock.mjs';
import { applyArcaneTheme } from './arcane-theme.mjs';
import { normalizeSafeRelPath, resolveSafeProjectPath, ensureSafeDirectory } from '../packages/project-kit/safe-path.mjs';
import { readBuildIdentity } from '../packages/diagnostics/build-identity.mjs';

const hash = v => createHash('sha256').update(v).digest('hex');

const LEGACY_MCP_KEYS = new Set(['magicarchive', 'magicarchive-pilot']);

export function isDisabledMcpEntry(entry) {
  return Boolean(entry && typeof entry === 'object' && (entry.disabled === true || entry.enabled === false));
}

export function classifyMcpEntries(servers = {}) {
  const thirdParty = [];
  const legacyDisabled = [];
  const legacyActive = [];
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) {
    return { thirdParty, legacyDisabled, legacyActive };
  }
  for (const key of Object.keys(servers).sort()) {
    const entry = servers[key];
    if (!LEGACY_MCP_KEYS.has(key)) {
      thirdParty.push(key);
    } else if (isDisabledMcpEntry(entry)) {
      legacyDisabled.push(key);
    } else {
      legacyActive.push(key);
    }
  }
  return { thirdParty, legacyDisabled, legacyActive };
}

export function createPreventiveBackup({ dataDir, homeDir = null, now = () => new Date().toISOString() } = {}) {
  if (!dataDir) throw Error('DATA_DIR_REQUIRED');
  const data = resolve(dataDir);
  mkdirSync(data, { recursive: true });
  const stamp = now().replace(/[:.]/g, '-');
  const backupRoot = join(data, 'backups', `rc6-pre-update-${stamp}-${randomBytes(3).toString('hex')}`);
  mkdirSync(backupRoot, { recursive: true });
  const backedUp = [];

  if (homeDir) {
    const mcpPath = join(resolve(homeDir), '.gemini', 'config', 'mcp_config.json');
    if (existsSync(mcpPath)) {
      const st = lstatSync(mcpPath);
      if (st.isFile() && !st.isSymbolicLink() && st.nlink === 1 && st.size <= 512 * 1024) {
        const dest = join(backupRoot, 'mcp_config.json');
        writeAtomicUtf8(dest, readFileSync(mcpPath, 'utf8'), 0o600);
        backedUp.push('mcp_config.json');
      }
    }
  }

  const projectsDir = join(data, 'projects');
  if (existsSync(projectsDir)) {
    const destProjects = join(backupRoot, 'projects');
    let copiedProjects = 0;
    for (const entry of readdirSync(projectsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !/^project-[a-f0-9]{16}\.json$/.test(entry.name)) continue;
      const src = join(projectsDir, entry.name);
      const st = lstatSync(src);
      if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 65536) continue;
      mkdirSync(destProjects, { recursive: true });
      writeAtomicUtf8(join(destProjects, entry.name), readFileSync(src, 'utf8'), 0o600);
      copiedProjects++;
    }
    if (copiedProjects > 0) backedUp.push(`projects(${copiedProjects})`);
  }

  const manifest = {
    schemaVersion: 1,
    createdAt: now(),
    backupRoot,
    items: backedUp
  };
  writeAtomicUtf8(join(backupRoot, 'backup-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 0o600);
  return { ok: true, backupRoot, items: backedUp };
}

export function computeRuntimeFingerprint(runtimeDir) {
  const target = realpathSync.native(resolve(runtimeDir));
  const trackedFiles = [
    'package.json',
    'apps/local-service/server.mjs',
    'apps/local-service/services/human-intents.mjs',
    'apps/local-service/services/expedition.mjs',
    'packages/project-kit/delegation/capacity.mjs',
    'packages/project-kit/delegation/index.mjs',
    'packages/project-kit/delegation/strategy.mjs',
    'apps/local-service/services/operational-settings.mjs',
    'apps/local-service/services/expedition-desk.mjs',
    'apps/local-service/services/archmage-guide.mjs',
    'apps/local-service/services/mission-baseline.mjs',
    'packages/mcp-server/core-client.mjs',
    'apps/local-service/services/expedition-contributions.mjs',
    'apps/local-service/services/expedition-control.mjs',
    'apps/local-service/services/managed-worktrees.mjs',
    'apps/local-service/services/native-execution.mjs',
    'plugins/antigravity/agents/magicarchive-archmage.md',
    'plugins/antigravity/mcp_config.json',
    'plugins/antigravity/scripts/persistent-mcp.mjs',
    'plugins/antigravity/scripts/companion-binding.mjs',
    'plugins/antigravity/scripts/observe.mjs',
    'scripts/companion-install.mjs',
    'packages/mcp-server/pilot-app-bridge.mjs',
    'packages/mcp-server/core-probe.mjs',
    'scripts/pilot-workspace-autostart.mjs',
    'apps/local-service/services/foundation-job-authority.mjs',
    'scripts/human-intent-local.mjs',
    'apps/local-service/services/policy.mjs',
    'apps/local-service/services/http-authority.mjs',
    'apps/local-service/migrations.mjs',
    'apps/local-service/migration-v42.mjs',
    'packages/project-kit/foundation/knowledge-model.mjs',
    'packages/project-kit/foundation/routing-simulator.mjs',
    'packages/project-kit/foundation/quality-gates.mjs',
    'packages/project-kit/foundation/ritual.mjs'
  ];
  const parts = [];
  for (const rel of trackedFiles) {
    const full = join(target, rel);
    if (existsSync(full)) {
      parts.push(`${rel}:${hash(readFileSync(full))}`);
    }
  }
  return hash(parts.join('\n')).slice(0, 24);
}

function assertMinNodeVersion() {
  const [maj, min] = process.versions.node.split('.').map(Number);
  if (maj < 22 || (maj === 22 && min < 13)) {
    throw Error(`Node.js >= 22.13.0 required, found ${process.versions.node}`);
  }
}

function writeAtomicUtf8(filePath, content, mode = 0o600) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(tmp, content, { encoding: 'utf8', mode });
  renameSync(tmp, filePath);
}

export function verifyInstalledRuntime(runtimeDir) {
  const target = realpathSync.native(resolve(runtimeDir));
  const requiredFiles = [
    'package.json',
    'apps/local-service/server.mjs',
    'apps/dashboard/dist/index.html',
    'packages/mcp-server/pilot-app-bridge.mjs',
    'plugins/antigravity/plugin.json',
    'plugins/antigravity/mcp_config.json',
    'plugins/antigravity/scripts/persistent-mcp.mjs',
    'plugins/antigravity/scripts/companion-binding.mjs',
    'scripts/setup-runtime.mjs'
  ];
  for (const rel of requiredFiles) {
    const full = resolveSafeProjectPath(target, rel, { allowMissingLeaf: false }).fullPath;
    const st = lstatSync(full);
    if (!st.isFile() || st.isSymbolicLink()) {
      throw Error(`RUNTIME_MISSING_REQUIRED_FILE: ${rel}`);
    }
  }
  const sumsPath = join(target, 'SHA256SUMS.txt');
  let verifiedFiles = 0;
  if (existsSync(sumsPath)) {
    const lines = readFileSync(sumsPath, 'utf8').trimEnd().split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      const m = line.match(/^([0-9a-f]{64})  (.+)$/);
      if (!m) throw Error('RUNTIME_INVALID_SHA256SUMS_LINE');
      const rel = normalizeSafeRelPath(m[2]);
      const full = resolveSafeProjectPath(target, rel, { allowMissingLeaf: false }).fullPath;
      const actual = hash(readFileSync(full));
      if (actual !== m[1]) {
        throw Error(`RUNTIME_CHECKSUM_MISMATCH: ${rel}`);
      }
      verifiedFiles++;
    }
  }
  const pkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
  const fingerprint = computeRuntimeFingerprint(target);
  const buildIdentity = readBuildIdentity(target, { runtimeFingerprint: fingerprint });
  return {
    verified: true,
    target,
    version: pkg.version,
    buildIdentity,
    sha256ManifestPresent: existsSync(sumsPath),
    verifiedFiles
  };
}

export const OFFICIAL_AGY_ORIGIN = 'https://antigravity.google';
export const OFFICIAL_AGY_DOCS_URL = 'https://antigravity.google/docs/cli-getting-started';
export const OFFICIAL_AGY_DOWNLOAD_URL = 'https://antigravity.google/download';
const SUPPORTED_AGY_PLATFORMS = new Set(['win32', 'linux', 'darwin']);
const SUPPORTED_AGY_ARCHES = new Set(['x64', 'arm64']);

export function findAgyCli(explicitPath = null, { env = process.env, platform = process.platform, runner = spawnSync } = {}) {
  if (explicitPath) {
    const resolved = resolve(explicitPath);
    if (!existsSync(resolved)) throw Error(`AGY_CLI_NOT_FOUND: ${resolved}`);
    return realpathSync.native(resolved);
  }
  const candidates = [];
  if (platform === 'win32') {
    if (env.LOCALAPPDATA) {
      candidates.push(join(env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe'));
      candidates.push(join(env.LOCALAPPDATA, 'Programs', 'Antigravity', 'bin', 'agy.exe'));
      candidates.push(join(env.LOCALAPPDATA, 'Programs', 'Antigravity', 'resources', 'app', 'bin', 'agy.exe'));
    }
    if (env.ProgramFiles) {
      candidates.push(join(env.ProgramFiles, 'Antigravity', 'bin', 'agy.exe'));
    }
    if (env.USERPROFILE) {
      candidates.push(join(env.USERPROFILE, '.local', 'bin', 'agy.exe'));
    }
    const where = runner('where.exe', ['agy.exe'], { encoding: 'utf8', windowsHide: true });
    if (where?.status === 0 && where.stdout?.trim()) {
      for (const line of where.stdout.trim().split(/\r?\n/)) {
        if (line.trim()) candidates.push(line.trim());
      }
    }
  } else {
    const home = env.HOME || '';
    if (home) {
      candidates.push(join(home, '.agy', 'bin', 'agy'));
      candidates.push(join(home, '.local', 'bin', 'agy'));
    }
    candidates.push('/usr/local/bin/agy');
    const which = runner('which', ['agy'], { encoding: 'utf8' });
    if (which?.status === 0 && which.stdout?.trim()) candidates.push(which.stdout.trim());
  }
  for (const c of candidates) {
    if (existsSync(c)) {
      try {
        return realpathSync.native(c);
      } catch {
        return resolve(c);
      }
    }
  }
  return null;
}

/**
 * Assisted official Antigravity CLI onboarding without downloading or executing
 * remote scripts in %TEMP% (avoids dropper heuristics while preserving explicit
 * consent, provenance verification, and OS/arch compatibility checks).
 */
export async function installOfficialAgyCli({
  consent = false,
  runner = spawnSync,
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  findCli = findAgyCli,
  openOfficialDownload = null
} = {}) {
  if (consent !== true) {
    const err = Error('Explicit user consent required for assisted Antigravity CLI setup.');
    err.code = 'AGY_CLI_INSTALL_CONSENT_REQUIRED';
    throw err;
  }
  if (!SUPPORTED_AGY_PLATFORMS.has(platform) || !SUPPORTED_AGY_ARCHES.has(arch)) {
    const err = Error(`Unsupported OS/arch for official Antigravity CLI: ${platform}/${arch}`);
    err.code = 'AGY_CLI_UNSUPPORTED_PLATFORM';
    throw err;
  }
  const existing = findCli(null, { env, platform, runner });
  if (existing) {
    const ver = runner(existing, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 15000, shell: false });
    const cliVersion = ver?.status === 0 ? (String(ver.stdout ?? '').match(/\b\d+\.\d+(?:\.\d+)?(?:[-+][\w.-]+)?\b/)?.[0] ?? null) : null;
    return {
      ok: Boolean(cliVersion),
      installed: false,
      alreadyPresent: true,
      cliPath: existing,
      cliVersion,
      provenance: { officialOrigin: OFFICIAL_AGY_ORIGIN, source: 'preexisting_local_cli', docsUrl: OFFICIAL_AGY_DOCS_URL, downloadUrl: OFFICIAL_AGY_DOWNLOAD_URL },
      hostDiscovery: 'not_tested'
    };
  }

  let browserOpened = false;
  if (typeof openOfficialDownload === 'function') {
    const opened = await openOfficialDownload(OFFICIAL_AGY_DOWNLOAD_URL);
    browserOpened = opened !== false;
  }
  return {
    ok: false,
    installed: false,
    status: 'official_installer_handover_required',
    browserOpened,
    provenance: {
      officialOrigin: OFFICIAL_AGY_ORIGIN,
      downloadUrl: OFFICIAL_AGY_DOWNLOAD_URL,
      docsUrl: OFFICIAL_AGY_DOCS_URL,
      remoteScriptDropperDisabled: true
    },
    diagnostic: `Instale o Antigravity oficialmente em ${OFFICIAL_AGY_DOWNLOAD_URL} (guia CLI: ${OFFICIAL_AGY_DOCS_URL}) e clique em 'Instalar / Atualizar Runtime' novamente para concluir o registro do plugin.`,
    hostDiscovery: 'not_tested'
  };
}

export function registerGlobalAntigravityMcp({
  preferPlugin = false,
  homeDir,
  runtimeDir,
  dataDir
} = {}) {
  if (!homeDir) throw Error('HOME_DIR_REQUIRED');
  const home = realpathSync.native(resolve(homeDir));
  const targetRuntime = realpathSync.native(resolve(runtimeDir));
  const targetData = resolve(dataDir);
  mkdirSync(targetData, { recursive: true });
  ensureSafeDirectory(home, '.gemini/config');
  const configPath = resolveSafeProjectPath(home, '.gemini/config/mcp_config.json').fullPath;
  const bridgeScript = join(targetRuntime, 'packages', 'mcp-server', 'pilot-app-bridge.mjs');
  if (!existsSync(bridgeScript)) throw Error('MISSING_MCP_BRIDGE_SCRIPT');

  let existingRaw = null;
  let existingObj = {};
  if (existsSync(configPath)) {
    const st = lstatSync(configPath);
    if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 512 * 1024) {
      throw Error('UNSAFE_GLOBAL_MCP_CONFIG');
    }
    existingRaw = readFileSync(configPath, 'utf8');
    existingObj = existingRaw.replace(/^\uFEFF/, '').trim() ? JSON.parse(existingRaw.replace(/^\uFEFF/, '')) : {};
    if (!existingObj || typeof existingObj !== 'object' || Array.isArray(existingObj)) {
      throw Error('INVALID_GLOBAL_MCP_CONFIG');
    }
  }

  const servers = existingObj.mcpServers && typeof existingObj.mcpServers === 'object' && !Array.isArray(existingObj.mcpServers)
    ? { ...existingObj.mcpServers }
    : {};
  const classified = classifyMcpEntries(servers);

  const desiredEntry = {
    command: process.execPath,
    args: [bridgeScript],
    env: {
      MAGICARCHIVE_DATA: targetData,
      MAGICARCHIVE_PLUGIN_ROOT: targetRuntime,
      MAGICARCHIVE_PLUGIN_DATA: targetData
    }
  };

  if (preferPlugin) {
    const result = {
      verified: true,
      serverKey: 'magicarchive_persistent',
      mode: 'plugin',
      legacyDisabledEntries: classified.legacyDisabled,
      thirdPartyPreserved: classified.thirdParty
    };
    if (!Object.hasOwn(servers, 'magicarchive') || isDisabledMcpEntry(servers.magicarchive)) {
      return result;
    }
    // Retire only our exact, receipted active entry. Never overwrite a customized server.
    const receipt = join(targetData, 'global-mcp-install.json');
    const digest = hash(JSON.stringify(servers.magicarchive));
    if (digest !== hash(JSON.stringify(desiredEntry)) || !existsSync(receipt)
        || JSON.parse(readFileSync(receipt, 'utf8')).entryHash !== digest) {
      return { ...result, verified: false, conflict: 'global_entry_preserved' };
    }
    const backupPath = configPath + '.before-plugin-' + hash(existingRaw).slice(0, 16);
    if (!existsSync(backupPath)) writeFileSync(backupPath, existingRaw, { flag: 'wx', mode: 0o600 });
    if (readFileSync(backupPath, 'utf8') !== existingRaw || readFileSync(configPath, 'utf8') !== existingRaw)
      throw Error('GLOBAL_MCP_CONFIG_CHANGED');
    delete servers.magicarchive;
    const next = JSON.stringify({ ...existingObj, mcpServers: servers }, null, 2) + '\n';
    writeAtomicUtf8(configPath, next);
    if (readFileSync(configPath, 'utf8') !== next) throw Error('GLOBAL_MCP_VERIFICATION_FAILED');
    return { ...result, backupPath };
  }

  if (Object.hasOwn(servers, 'magicarchive') && !isDisabledMcpEntry(servers.magicarchive)) {
    const current = servers.magicarchive;
    const isManaged =
      current &&
      Array.isArray(current.args) &&
      current.args.length === 1 &&
      String(current.args[0]).replaceAll('\\', '/').endsWith('/packages/mcp-server/pilot-app-bridge.mjs');
    if (!isManaged) {
      throw Error('GLOBAL_MCP_CONFLICT: unrecognized existing magicarchive entry; inspect ~/.gemini/config/mcp_config.json before overwriting');
    }
  }

  const receiptPath = join(targetData, 'global-mcp-install.json');
  const backupPath = `${configPath}.magicarchive.bak`;
  if (existingRaw !== null && !existsSync(backupPath)) {
    writeAtomicUtf8(backupPath, existingRaw);
  }

  servers.magicarchive = desiredEntry;
  const nextObj = { ...existingObj, mcpServers: servers };
  const nextRaw = JSON.stringify(nextObj, null, 2) + '\n';
  writeAtomicUtf8(configPath, nextRaw);

  // Re-read & verify parsed output matches expected managed entry with zero secrets
  const reread = JSON.parse(readFileSync(configPath, 'utf8'));
  const entry = reread?.mcpServers?.magicarchive;
  if (!entry || hash(JSON.stringify(entry)) !== hash(JSON.stringify(desiredEntry))) {
    throw Error('GLOBAL_MCP_VERIFICATION_FAILED');
  }

  writeAtomicUtf8(receiptPath, JSON.stringify({
    schemaVersion: 1,
    configPath,
    entryHash: hash(JSON.stringify(desiredEntry)),
    writtenHash: hash(nextRaw),
    runtimeDir: targetRuntime,
    dataDir: targetData,
    updatedAt: new Date().toISOString()
  }, null, 2) + '\n');

  return {
    verified: true,
    configPath,
    entryHash: hash(JSON.stringify(desiredEntry)),
    serverKey: 'magicarchive'
  };
}

export async function requestCooperativeCoreStop({
  dataDir,
  port = 47831,
  expectedBootId,
  token,
  timeoutMs = 15000
} = {}) {
  if (!expectedBootId || !token) {
    return { stopped: false, busy: false, reason: 'missing_boot_id_or_token' };
  }
  const baseUrl = `http://127.0.0.1:${port}`;
  let res;
  let bodyJson = null;
  // Brief bounded retry only for explicit transient blocker receipts. Older
  // Core versions and unknown/unsafe blockers remain fail-closed.
  const stopDeadline=Date.now()+Math.min(timeoutMs,4000);
  do {
  try {
    res = await fetch(`${baseUrl}/api/service/stop`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ expectedBootId, reason: 'installer_upgrade' }),
      signal: AbortSignal.timeout(5000), redirect:'error'
    });
    bodyJson = await res.json().catch(() => null);
  } catch (err) {
    return { stopped: false, busy: false, reason: `stop_request_failed:${err.message}` };
  }

  if(res.status===409&&bodyJson?.code==='CORE_BUSY'&&bodyJson?.retryable===true&&Array.isArray(bodyJson.blockers)&&bodyJson.blockers.length&&bodyJson.blockers.every(b=>['concurrent_request','operation_worker'].includes(b))&&Date.now()<stopDeadline){await new Promise(r=>setTimeout(r,150));continue;}
  break;
  }while(Date.now()<stopDeadline);
  if (res.status === 409) {
    return {
      stopped: false,
      busy: true,
      status: 409,
      code: bodyJson?.code ?? 'CORE_BUSY',
      error: bodyJson?.error ?? 'Core has active work; cooperative stop declined',
      blockers: Array.isArray(bodyJson?.blockers)?bodyJson.blockers.filter(b=>typeof b==='string'&&/^[a-z_]{1,64}$/.test(b)).slice(0,20):[]
    };
  }
  if (!res.ok) {
    return {
      stopped: false,
      busy: false,
      status: res.status,
      error: bodyJson?.error ?? `HTTP ${res.status}`
    };
  }

  if(bodyJson?.accepted!==true||bodyJson.bootId!==expectedBootId)return {stopped:false,busy:false,code:'CORE_STOP_RECEIPT_INVALID'};
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const lockProof = inspectOrphanLock(dataDir);
    if (!lockProof.present) {
      return { stopped: true, busy: false, mode: bodyJson?.mode ?? 'cooperative_drain', bootId: expectedBootId };
    }
    const owner=readLiveServiceLock(dataDir);
    if(owner&&owner.bootId!==expectedBootId)return {stopped:false,busy:false,code:'CORE_OWNER_CHANGED'};
    if (lockProof.canArchive&&owner?.bootId===expectedBootId) {
      archiveOrphanLock(dataDir, { expectedHash: lockProof.hash, confirm: true });
      return { stopped: true, busy: false, mode: bodyJson?.mode ?? 'cooperative_drain', bootId: expectedBootId };
    }
    await new Promise(r => setTimeout(r, 150));
  }
  return { stopped: false, busy: true, code: 'CORE_STOP_TIMEOUT', error: 'Old Core did not exit within cooperative drain window' };
}

// Local administrator only: no token or arbitrary URL leaves this process.
export async function runMaintenance({action,runtimeDir,dataDir,channel='stable',tag=null}={}){
  if(!runtimeDir||!dataDir||!['status','check','apply','stop','assert-stopped'].includes(action)||!['stable','experimental'].includes(channel))throw Error('INVALID_MAINTENANCE_REQUEST');
  const target=resolve(runtimeDir),data=resolve(dataDir);
  const canonicalCandidate=path=>{let parent=path,tail=[];while(!existsSync(parent)){const next=dirname(parent);if(next===parent)throw Error('Cannot resolve maintenance path');tail.unshift(basename(parent));parent=next;}return resolve(realpathSync(parent),...tail);};
  const t=canonicalCandidate(target),d=canonicalCandidate(data);
  const inside=(a,b)=>{const rel=relative(a,b);return rel===''||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));};
  if(inside(t,d)||inside(d,t))throw Error('RUNTIME_DATA_OVERLAP: preserve library outside the runtime');
  if(action==='assert-stopped'){assertServiceStopped(data,'runtime mutation');if(existsSync(join(data,'updates','update.lock')))throw Error('UPDATE_RECOVERY_REQUIRED');return {ok:true,stopped:true};}
  const {updateStatus,installedVersion,isUpdateActive}=await import('./auto-update.mjs');
  const job=updateStatus(data),lock=readLiveServiceLock(data);
  if(action==='status')return {ok:true,version:existsSync(join(target,'package.json'))?installedVersion(target):null,core:lock?.status??'stopped',demoCore:readLiveServiceLock(data,{demo:true})?.status??'stopped',job:job?{id:job.id,from:job.from,to:job.to,phase:job.phase,message:job.message??null}:null};
  if(action==='stop'){
    if(isUpdateActive(job)||existsSync(join(data,'updates','update.lock')))throw Error('UPDATE_ACTIVE_OR_RECOVERY_REQUIRED');
    if(!lock){assertServiceStopped(data,'maintenance');return {ok:true,stopped:true};}
    // Explicit local stop/installation authorizes archival of a proven orphan
    // only. Never clear a live, invalid or ambiguous lock.
    if(lock.status==='recovery_required'&&!readLiveServiceLock(data,{demo:true})){
      const proof=inspectOrphanLock(data);
      if(proof.canArchive){const repair=runSafeRepair(data);assertServiceStopped(data,'maintenance');return {ok:true,stopped:true,orphanArchived:true,repair};}
    }
  }
  if(lock?.status!=='live'||!Number.isInteger(lock.port)||lock.port<1||lock.port>65535)throw Error('CORE_IDENTITY_UNVERIFIED: use safe repair or start the verified Core');
  if(readLiveServiceLock(data,{demo:true}))throw Error('DEMO_CORE_ACTIVE_OR_UNVERIFIED');
  const token=readFileSync(join(data,'token'),'utf8').trim();
  if(!token)throw Error('LOCAL_ADMIN_TOKEN_UNAVAILABLE');
  const request=async(path,body)=>{
    const response=await fetch('http://127.0.0.1:'+lock.port+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(35000),redirect:'error'});
    const result=await response.json();
    if(!response.ok)throw Error(result.code??result.error??'MAINTENANCE_REQUEST_FAILED');
    return result;
  };
  const health=await request('/api/health/fast');
  if(health.identityVerified!==true||health.bootId!==lock.bootId||!health.installRoot||realpathSync(health.installRoot)!==realpathSync(target))throw Error('CORE_IDENTITY_MISMATCH');
  if(action==='stop'){
    const receipt=await requestCooperativeCoreStop({dataDir:data,port:lock.port,expectedBootId:lock.bootId,token});
    if(!receipt.stopped){const code=receipt.code??receipt.reason??'CORE_STOP_REFUSED';const blockers=receipt.blockers??[];throw Object.assign(Error(code+(blockers.length?': '+blockers.join(', '):'')),{code,diagnostic:receipt.error??null,blockers});}
    assertServiceStopped(data,'maintenance');return {ok:true,stopped:true};
  }
  if(action==='check')return await request('/api/update/check?channel='+channel);
  if(typeof tag!=='string'||!/^v?[0-9]+\\.[0-9]+\\.[0-9]+(?:-[A-Za-z0-9.-]+)?$/.test(tag))throw Error('EXACT_RELEASE_TAG_REQUIRED');
  return {accepted:true,...await request('/api/update/apply',{channel,tag})};
}

export async function ensureCoreStartedAndVerified({
  runtimeDir,
  dataDir,
  port = 47831,
  allowCooperativeRestart = false
} = {}) {
  const target = realpathSync.native(resolve(runtimeDir));
  const data = resolve(dataDir);
  mkdirSync(data, { recursive: true });
  const expectedVersion = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).version;
  const expectedFingerprint = computeRuntimeFingerprint(target);

  const baseUrl = `http://127.0.0.1:${port}`;
  const readToken = () => {
    const tokenPath = join(data, 'token');
    return existsSync(tokenPath) ? readFileSync(tokenPath, 'utf8').trim() : '';
  };
  const checkHealthOnPort = async targetPort => {
    try {
      const token = readToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`http://127.0.0.1:${targetPort}/api/health/fast`, { headers, signal: AbortSignal.timeout(1500) });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };
  const checkHealth = async (preferredPort = port) => {
    const candidatePorts = [...new Set([preferredPort, port].filter(p => Number.isSafeInteger(Number(p)) && Number(p) > 0))];
    for (let attempt = 0; attempt < 3; attempt++) {
      for (const p of candidatePorts) {
        const h = await checkHealthOnPort(p);
        if (h?.ok) return { health: h, port: p };
      }
      if (attempt < 2) await new Promise(r => setTimeout(r, 250));
    }
    return null;
  };

  let restartedPreviousCore = false;
  let previousBootId = null;

  let lockProof = inspectOrphanLock(data);
  if (lockProof.present && !lockProof.canArchive) {
    const lockPort = Number(lockProof.lock?.port ?? port);
    const probed = await checkHealth(lockPort);
    const liveHealth = probed?.health ?? null;
    const activePort = probed?.port ?? lockPort;
    if (liveHealth?.ok) {
      if (liveHealth.identityVerified !== true) {
        throw Error(`CORE_IDENTITY_UNVERIFIED: service on port ${activePort} responded with identityVerified:false; cannot confirm updated MagicArchive Core`);
      }
      const runningRoot = liveHealth.installRoot ? realpathSync.native(resolve(liveHealth.installRoot)) : null;
      const versionOk = liveHealth.version === expectedVersion;
      const rootOk = !runningRoot || runningRoot === target;
      const fingerprintOk = Boolean(liveHealth.runtimeFingerprint && liveHealth.runtimeFingerprint === expectedFingerprint);
      if (!versionOk || !rootOk || !fingerprintOk) {
        if (allowCooperativeRestart && liveHealth.bootId) {
          const stopRes = await requestCooperativeCoreStop({
            dataDir: data,
            port: activePort,
            expectedBootId: liveHealth.bootId,
            token: readToken()
          });
          if (stopRes.stopped) {
            restartedPreviousCore = true;
            previousBootId = liveHealth.bootId;
            lockProof = inspectOrphanLock(data);
          } else if (stopRes.busy) {
            throw Error(`CORE_BUSY_DURING_UPDATE: ${stopRes.error}; wait for active missions/jobs to finish and retry update`);
          } else {
            throw Error(`CORE_COOPERATIVE_STOP_FAILED: ${stopRes.error || stopRes.reason}`);
          }
        } else {
          throw Error(
            `CORE_STALE_VERSION_RUNNING: outdated Core is still running on port ${activePort} ` +
            `(running version=${liveHealth.version ?? 'unknown'}, fingerprint=${liveHealth.runtimeFingerprint ?? 'legacy_unfingerprinted'}, ` +
            `expected version=${expectedVersion}, fingerprint=${expectedFingerprint}); stop the old Core and restart`
          );
        }
      } else {
        return {
          verified: true,
          alreadyRunning: true,
          identityVerified: true,
          pid: lockProof.pid,
          port: activePort,
          version: liveHealth.version,
          bootId: liveHealth.bootId ?? null,
          runtimeFingerprint: liveHealth.runtimeFingerprint,
          health: liveHealth
        };
      }
    } else {
      throw Error(`CORE_LOCK_ACTIVE_UNREACHABLE: service.lock owned by PID ${lockProof.pid} (${lockProof.reason ?? lockProof.status}, lockPort=${lockPort}, requestedPort=${port}) did not respond after retries`);
    }
  }

  if (lockProof.present && lockProof.canArchive) {
    archiveOrphanLock(data, { expectedHash: lockProof.hash, confirm: true });
  }

  const serverScript = join(target, 'apps', 'local-service', 'server.mjs');
  let childPid = null;
  let childRef = null;
  let spawnErr = null;

  if (process.platform === 'win32') {
    // Launch via ShellExecuteEx (Start-Process) so detached Core NEVER inherits anonymous stdout/stderr pipe handles.
    const q = s => `'${String(s).replaceAll("'", "''")}'`;
    const quotedArg = `"${serverScript}"`;
    const psLines = [
      "$ErrorActionPreference = 'Stop'",
      `$p = Start-Process -FilePath ${q(process.execPath)} -ArgumentList ${q(quotedArg)} -WorkingDirectory ${q(target)} -WindowStyle Hidden -PassThru`,
      '[Console]::Write($p.Id)'
    ];
    const encoded = Buffer.from(psLines.join('\n'), 'utf16le').toString('base64');
    const launch = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
      env: {
        ...process.env,
        MAGICARCHIVE_DATA: data,
        MAGICARCHIVE_PORT: String(port)
      }
    });
    if (launch.status !== 0) {
      throw Error(`CORE_SPAWN_FAILED: ${launch.stderr || launch.stdout || launch.error?.message}`);
    }
    childPid = Number(launch.stdout.trim());
    if (!Number.isInteger(childPid) || childPid <= 0) {
      throw Error(`CORE_SPAWN_FAILED: invalid PID output (${launch.stdout})`);
    }
  } else {
    childRef = spawn(process.execPath, [serverScript], {
      cwd: target,
      detached: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        MAGICARCHIVE_DATA: data,
        MAGICARCHIVE_PORT: String(port)
      }
    });
    childRef.on('error', err => { spawnErr = err; });
    childRef.unref();
    childPid = childRef.pid ?? null;
  }

  const deadline = Date.now() + 45000;
  let statusJson = null;
  let healthJson = null;
  const startedAt = Date.now();
  while (Date.now() < deadline) {
    if (spawnErr) throw Error(`CORE_SPAWN_FAILED: ${spawnErr.message}`);
    if (childRef && childRef.exitCode !== null) {
      throw Error(`CORE_EXITED_EARLY: code ${childRef.exitCode}`);
    }
    if (!childRef && Date.now() - startedAt > 500 && !isProcessAlive(childPid)) {
      throw Error(`CORE_EXITED_EARLY: PID ${childPid} is no longer alive`);
    }
    healthJson = await checkHealthOnPort(port);
    const tokenPath = join(data, 'token');
    if (healthJson?.ok && healthJson?.identityVerified === true && healthJson?.runtimeFingerprint === expectedFingerprint && existsSync(tokenPath)) {
      const token = readFileSync(tokenPath, 'utf8').trim();
      try {
        const res = await fetch(`${baseUrl}/api/status`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(1500)
        });
        if (res.ok) {
          statusJson = await res.json();
          const lock = readLiveServiceLock(data);
          if (lock && lock.pid === childPid && (lock.status === 'live' || lock.status === 'live_identity_unverified')) {
            return {
              verified: true,
              alreadyRunning: false,
              restartedPreviousCore,
              ...(previousBootId ? { previousBootId } : {}),
              identityVerified: true,
              pid: childPid,
              port,
              version: statusJson.version,
              bootId: healthJson.bootId ?? null,
              runtimeFingerprint: healthJson.runtimeFingerprint
            };
          }
        }
      } catch {
        // retry until deadline
      }
    }
    await new Promise(r => setTimeout(r, 200));
  }
  try {
    if (childPid) process.kill(childPid);
  } catch {}
  throw Error(`CORE_STARTUP_TIMEOUT: Core did not reach healthy /api/status on port ${port}`);
}

export function buildWindowsShortcutSpecs({
  runtimeDir,
  dataDir,
  setupExePath,
  port = 47831,
  nodeExecutable = process.execPath
} = {}) {
  const targetRuntime = resolve(runtimeDir);
  const targetData = resolve(dataDir);
  const exe = setupExePath && existsSync(setupExePath)
    ? resolve(setupExePath)
    : join(targetRuntime, 'MagicArchive-Setup.exe');
  const authLauncher = join(targetRuntime, 'scripts', 'open-authenticated-ui.mjs');

  return [
    {
      name: 'Abrir Biblioteca Arcana.lnk',
      target: exe,
      args: `--maintenance-center --target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    },
    {
      name: 'Dashboard legado (Contingência).lnk',
      target: nodeExecutable,
      args: `"${authLauncher}" --data "${targetData}" --port ${port} --surface legacy-dashboard`,
      workdir: targetRuntime
    },
    {
      name: 'Operações avançadas MagicArchive.lnk',
      target: exe,
      args: `--advanced-workbench --target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    },
    {
      name: 'MagicArchive Setup (Atualizar).lnk',
      target: exe,
      args: `--target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    },
    {
      name: 'Transferir Biblioteca MagicArchive.lnk',
      target: exe,
      args: `--library-transfer --target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    },
    {
      name: 'Reparar MagicArchive.lnk',
      target: exe,
      args: `--maintenance-center --target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    },
    {
      name: 'Recuperar Autenticação MagicArchive.lnk',
      target: exe,
      args: `--recover-auth --target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    },
    {
      name: 'Desinstalar MagicArchive.lnk',
      target: exe,
      args: `--maintenance-center --target "${targetRuntime}" --data "${targetData}"`,
      workdir: targetRuntime
    }
  ];
}

export function createWindowsShortcuts({
  shortcutsDir,
  runtimeDir,
  dataDir,
  setupExePath,
  port = 47831
} = {}) {
  if (process.platform !== 'win32') {
    return { verified: false, skipped: true, reason: 'Windows shortcuts require win32' };
  }
  if (!shortcutsDir) throw Error('SHORTCUTS_DIR_REQUIRED');
  const dir = resolve(shortcutsDir);
  mkdirSync(dir, { recursive: true });
  const specs = buildWindowsShortcutSpecs({ runtimeDir, dataDir, setupExePath, port });

  const q = s => `'${String(s).replaceAll("'", "''")}'`;
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    "$ws = New-Object -ComObject WScript.Shell"
  ];
  for (const s of specs) {
    const lnkPath = join(dir, s.name);
    lines.push(`$sc = $ws.CreateShortcut(${q(lnkPath)})`);
    lines.push(`$sc.TargetPath = ${q(s.target)}`);
    lines.push(`$sc.Arguments = ${q(s.args)}`);
    lines.push(`$sc.WorkingDirectory = ${q(s.workdir)}`);
    lines.push('$sc.Save()');
  }
  const encoded = Buffer.from(lines.join('\n'), 'utf16le').toString('base64');
  const res = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    timeout: 45000,
    windowsHide: true
  });
  if (res.status !== 0) {
    throw Error(`SHORTCUT_CREATION_FAILED: ${res.stderr || res.stdout}`);
  }
  const created = specs.map(s => join(dir, s.name));
  for (const p of created) {
    if (!existsSync(p)) throw Error(`SHORTCUT_VERIFICATION_FAILED: missing ${p}`);
  }
  return { verified: true, shortcutsDir: dir, files: created };
}

export function runSafeRepair(dataDir) {
  if (!dataDir) throw Error('DATA_DIR_REQUIRED');
  const data = resolve(dataDir);
  mkdirSync(data, { recursive: true });
  const proof = inspectOrphanLock(data);
  let archivedLocks = 0;
  let archivedPath = null;
  let reason = null;
  if (proof.present) {
    if (!proof.canArchive) {
      const err = Error(`LOCK_OWNER_ACTIVE_OR_UNVERIFIED: service.lock owned by PID ${proof.pid} (${proof.reason ?? proof.status}); refusing unsafe repair move`);
      err.code = 'LOCK_OWNER_ACTIVE_OR_UNVERIFIED';
      err.lockProof = proof;
      throw err;
    }
    const archived = archiveOrphanLock(data, { expectedHash: proof.hash, confirm: true });
    archivedLocks = 1;
    archivedPath = archived.archivePath;
    reason = archived.reason;
  }

  let dbIntegrity = 'not_present';
  const dbPath = join(data, 'events.sqlite');
  if (existsSync(dbPath)) {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const row = db.prepare('PRAGMA quick_check').get();
      dbIntegrity = row?.quick_check ?? 'unknown';
      if (dbIntegrity !== 'ok') {
        throw Error(`SQLITE_INTEGRITY_FAILED: ${dbIntegrity}`);
      }
    } finally {
      db.close();
    }
  }

  return {
    ok: true,
    action: 'repair',
    archivedLocks,
    archivedPath,
    reason,
    dbIntegrity,
    dataPreserved: true
  };
}

export function inspectEnvironment({
  runtimeDir = null,
  dataDir,
  homeDir = process.env.USERPROFILE || process.env.HOME,
  agyPath = null,
  skipHostCli = false
} = {}) {
  const resolvedData = resolve(dataDir);
  const parentRoot = dirname(resolvedData);
  const legacyDbCandidates = [
    join(resolvedData, 'events.sqlite'),
    join(parentRoot, 'events.sqlite')
  ];
  const legacyV4V5DataPresent = legacyDbCandidates.some(p => existsSync(p)) || existsSync(join(parentRoot, 'projects'));

  let legacyMcpPilotPresent = false;
  let globalMcpMagicArchivePresent = false;
  let mcpServers = [];
  let legacyDisabledMcpEntries = [];
  let legacyActiveMcpEntries = [];
  let thirdPartyMcpServers = [];
  if (homeDir) {
    const mcpCfgPath = join(resolve(homeDir), '.gemini', 'config', 'mcp_config.json');
    if (existsSync(mcpCfgPath)) {
      try {
        const parsed = JSON.parse(readFileSync(mcpCfgPath, 'utf8').replace(/^\uFEFF/, ''));
        const srv = parsed?.mcpServers && typeof parsed.mcpServers === 'object' ? parsed.mcpServers : {};
        mcpServers = Object.keys(srv);
        const classified = classifyMcpEntries(srv);
        legacyDisabledMcpEntries = classified.legacyDisabled;
        legacyActiveMcpEntries = classified.legacyActive;
        thirdPartyMcpServers = classified.thirdParty;
        legacyMcpPilotPresent = legacyActiveMcpEntries.includes('magicarchive-pilot');
        globalMcpMagicArchivePresent = legacyActiveMcpEntries.includes('magicarchive');
      } catch {
        // leave unparsed flag false
      }
    }
  }

  let legacyConfigPluginPresent = false;
  let legacyConfigPluginRoot = null;
  if (homeDir) {
    const hostCfgPath = join(resolve(homeDir), '.gemini', 'config', 'config.json');
    if (existsSync(hostCfgPath)) {
      try {
        const parsed = JSON.parse(readFileSync(hostCfgPath, 'utf8').replace(/^\uFEFF/, ''));
        const maPlugin = parsed?.plugins?.magicarchive;
        if (maPlugin && typeof maPlugin === 'object') {
          legacyConfigPluginPresent = true;
          legacyConfigPluginRoot = maPlugin?.mcp?.magicarchive_persistent?.variables?.MAGICARCHIVE_INSTALL_ROOT ?? null;
        }
      } catch {
        // ignore parse errors on read-only inspect
      }
    }
  }

  let cliPath = null;
  if (!skipHostCli) {
    try {
      cliPath = findAgyCli(agyPath);
    } catch {
      cliPath = null;
    }
  }
  const companion = cliPath
    ? inspectCompanionState({ dataDir: resolvedData, cliPath })
    : { receiptState: null, receiptPath: null, lockPresent: false, lastDiagnostic: null, hostPluginInstalled: false };

  // Also scan companion/*.json read-only in case a receipt was created by another CLI path or without CLI present
  const compDir = join(resolvedData, 'companion');
  if (!companion.receiptState && existsSync(compDir)) {
    try {
      for (const name of readdirSync(compDir)) {
        if (!name.endsWith('.json') || name.includes('.recovered-')) continue;
        const parsed = JSON.parse(readFileSync(join(compDir, name), 'utf8'));
        if (parsed?.state === 'ambiguous' || parsed?.state === 'started' || !companion.receiptState) {
          companion.receiptState = parsed?.state ?? null;
          companion.receiptPath = join(compDir, name);
          companion.lastDiagnostic = parsed?.diagnostic ?? null;
          companion.lastExitCode = parsed?.exitCode ?? null;
          if (parsed?.state === 'ambiguous' || parsed?.state === 'started') break;
        }
      }
    } catch {
      // ignore malformed candidate files in read-only inspect
    }
  }

  const runtimeInstalled = Boolean(runtimeDir && existsSync(join(resolve(runtimeDir), 'package.json')));
  const buildIdentity = runtimeInstalled
    ? readBuildIdentity(runtimeDir, { runtimeFingerprint: computeRuntimeFingerprint(runtimeDir) })
    : null;

  let recommendedAction = 'ready_to_install';
  if (companion.lockPresent) recommendedAction = 'inspect_companion_lock';
  else if (companion.receiptState === 'ambiguous' || companion.receiptState === 'started') recommendedAction = 'recover_companion_plugin';
  else if (legacyV4V5DataPresent || legacyActiveMcpEntries.length > 0 || legacyConfigPluginPresent) recommendedAction = 'safe_migrate_v4_v5';

  return {
    ok: true,
    action: 'inspect',
    runtimeInstalled,
    buildIdentity,
    dataDir: resolvedData,
    legacyV4V5DataPresent,
    legacyMcpPilotPresent,
    globalMcpMagicArchivePresent,
    legacyDisabledMcpEntries,
    legacyActiveMcpEntries,
    thirdPartyMcpServers,
    mcpServers,
    legacyConfigPluginPresent,
    legacyConfigPluginRoot,
    cliFound: Boolean(cliPath),
    companion,
    recommendedAction
  };
}

export async function runPostInstall({
  runtimeDir,
  dataDir,
  homeDir = process.env.USERPROFILE || process.env.HOME,
  port = 47831,
  shortcutsDir = process.env.APPDATA ? join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'MagicArchive') : null,
  setupExePath = null,
  agyPath = null,
  skipHost = false,
  noPlugin = false,
  noStartCore = false,
  noShortcuts = false,
  recoverCompanion = false,
  installAgyCli = false,
  agyCliConsent = false,
  findCli = findAgyCli,
  installCli = installOfficialAgyCli
} = {}) {
  assertMinNodeVersion();
  const runtime = verifyInstalledRuntime(runtimeDir);
  const steps = { runtime };
  const partialReasons = [];

  if (skipHost) {
    steps.plugin = { verified: false, skipped: true, status: 'skipped_by_flag' };
    steps.mcp = { verified: false, skipped: true, status: 'skipped_by_flag' };
  } else {
    steps.backup = createPreventiveBackup({ dataDir, homeDir });
    if (noPlugin) {
      steps.plugin = { verified: false, skipped: true, status: 'skipped_by_flag' };
    } else {
      let cliPath = findCli(agyPath);
      if (!cliPath && installAgyCli) {
        steps.agyCliInstall = await installCli({ consent: agyCliConsent === true });
        if (steps.agyCliInstall.ok && steps.agyCliInstall.cliPath) {
          cliPath = steps.agyCliInstall.cliPath;
        }
      }
      if (!cliPath) {
        partialReasons.push('host_cli_not_found');
        steps.plugin = {
          verified: false,
          installed: false,
          pluginRegistered: false,
          pluginEnabled: null,
          hostDiscovery: 'not_tested',
          status: 'host_cli_not_found',
          assistedInstallAvailable: true,
          diagnostic: 'Antigravity CLI (agy) não encontrada no PATH nem nos caminhos padrão. Autorize a instalação assistida (--install-agy-cli --confirm-consent) ou instale a CLI oficial do Antigravity.'
        };
      } else {
        const res = installCompanion({
          dataDir,
          installRoot: runtime.target,
          cliPath,
          confirm: true,
          allowUpgrade: true,
          recoverAmbiguous: recoverCompanion,
          homeDir
        });
        const inspected = inspectCompanionState({ dataDir, cliPath });
        const pluginRegistered = res.pluginRegistered ?? inspected.hostPluginInstalled ?? false;
        const pluginEnabled = res.pluginEnabled ?? inspected.hostPluginEnabled ?? null;
        if (pluginEnabled === false) partialReasons.push('plugin_disabled_in_host_cli');
        if (!res.installedPayloadVerified) partialReasons.push('plugin_installed_payload_unverified');
        if (!pluginRegistered) partialReasons.push('plugin_registration_unverified');
        steps.plugin = {
          verified: pluginEnabled !== false && pluginRegistered && res.installedPayloadVerified === true,
          installed: true,
          cliPath,
          ...res,
          pluginRegistered,
          pluginEnabled,
          hostDiscovery: 'not_tested_requires_app_open'
        };
      }
    }
    steps.mcp = registerGlobalAntigravityMcp({
      preferPlugin: steps.plugin?.verified === true && steps.plugin.pluginEnabled === true,
      homeDir,
      runtimeDir: runtime.target,
      dataDir
    });
    if(steps.mcp.conflict) partialReasons.push(steps.mcp.conflict);
  }

  if (noStartCore) {
    steps.core = { verified: false, skipped: true, status: 'skipped_by_flag' };
  } else {
    steps.core = await ensureCoreStartedAndVerified({
      runtimeDir: runtime.target,
      dataDir,
      port,
      allowCooperativeRestart: true
    });
    if (!steps.core?.verified) partialReasons.push('core_not_verified');
  }

  if (noShortcuts || !shortcutsDir) {
    steps.shortcuts = { verified: false, skipped: true, status: 'skipped_by_flag' };
  } else {
    steps.shortcuts = createWindowsShortcuts({
      shortcutsDir,
      runtimeDir: runtime.target,
      dataDir,
      setupExePath,
      port
    });
  }

  const installStatus = partialReasons.length === 0 ? 'complete' : 'partial';
  return {
    ok: installStatus === 'complete',
    installStatus,
    partialReasons,
    hostDiscovery: 'not_tested_requires_app_open',
    knowledgePreserved: true,
    action: 'post-install',
    version: runtime.version,
    buildId: runtime.buildIdentity?.buildId ?? null,
    buildIdentity: runtime.buildIdentity ?? null,
    target: runtime.target,
    dataDir: resolve(dataDir),
    steps
  };
}

if (process.argv[1] && isAbsolute(process.argv[1]) && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const sub = args[0];
  const flag = name => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  try {
    if (sub === 'inspect') {
      const res = inspectEnvironment({
        runtimeDir: flag('--target'),
        dataDir: flag('--data') || resolve(process.env.LOCALAPPDATA || '.', 'MagicArchive', 'data'),
        homeDir: flag('--home') || process.env.USERPROFILE || process.env.HOME,
        agyPath: flag('--agy-path')
      });
      console.log(JSON.stringify(res, null, 2));
    } else if (sub === 'maintenance') {
      const res=await runMaintenance({action:flag('--action'),runtimeDir:flag('--target'),dataDir:flag('--data'),channel:flag('--channel')||'stable',tag:flag('--tag')});
      console.log(JSON.stringify(res,null,2));
    } else if (sub === 'repair') {
      const res = runSafeRepair(flag('--data'));
      console.log(JSON.stringify(res, null, 2));
    } else if (sub === 'post-install') {
      const res = await runPostInstall({
        runtimeDir: flag('--target'),
        dataDir: flag('--data'),
        homeDir: flag('--home') || process.env.USERPROFILE || process.env.HOME,
        port: Number(flag('--port') || 47831),
        shortcutsDir: flag('--shortcuts-dir') || (process.env.APPDATA ? join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'MagicArchive') : null),
        setupExePath: flag('--setup-exe'),
        agyPath: flag('--agy-path'),
        skipHost: args.includes('--skip-host'),
        noPlugin: args.includes('--no-plugin'),
        noStartCore: args.includes('--no-start-core'),
        noShortcuts: args.includes('--no-shortcuts'),
        recoverCompanion: args.includes('--recover-companion'),
        installAgyCli: args.includes('--install-agy-cli'),
        agyCliConsent: args.includes('--confirm-consent')
      });
      console.log(JSON.stringify(res, null, 2));
      if (res.installStatus === 'partial') process.exitCode = 10;
    } else if (sub === 'install-agy-cli') {
      const res = await installOfficialAgyCli({
        consent: args.includes('--confirm-consent')
      });
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exitCode = 1;
    } else if (sub === 'theme') {
      const settingsPath =
        flag('--settings') ||
        (process.env.APPDATA
          ? resolve(process.env.APPDATA, 'Antigravity', 'User', 'settings.json')
          : resolve(process.env.HOME || '.', '.config', 'Antigravity', 'User', 'settings.json'));
      const res = applyArcaneTheme({
        settingsPath,
        enable: !args.includes('--disable'),
        includeFont: !args.includes('--no-font')
      });
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.error('Usage: setup-runtime.mjs <inspect|repair|post-install|theme> ...');
      process.exitCode = 2;
    }
  } catch (err) {
    console.error(JSON.stringify({
      ok: false,
      error: err.message,
      code: err.code ?? 'SETUP_RUNTIME_FAILED',
      ...(err.diagnostic ? { diagnostic: err.diagnostic } : {}),
      ...(err.receiptPath ? { receiptPath: err.receiptPath } : {}),
      ...(err.blockers?.length ? { blockers: err.blockers } : {})
    }));
    // Let undici/SQLite/libuv close their handles naturally on Windows.
    // Forced process.exit during a failed HTTP request caused UV_HANDLE_CLOSING.
    process.exitCode = ['LOCK_OWNER_ACTIVE_OR_UNVERIFIED', 'LOCK_OWNER_ACTIVE_OR_UNIFIED'].includes(err.code) ? 3 : 1;
  }
}
