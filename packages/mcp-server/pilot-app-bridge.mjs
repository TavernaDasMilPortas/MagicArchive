// Native stdio MCP server, safe to discover from the global App configuration.
// Supports three mutually isolated authorization modes:
// 1. Clean-install / global Antigravity plugin bootstrap & activated mode (MAGICARCHIVE_DATA / MAGICARCHIVE_PLUGIN_DATA).
// 2. V5 workspace-pinned persistent receipt mode (MAGICARCHIVE_PERSISTENT_RECEIPT).
// 3. V5 temporary pilot capability mode (MAGICARCHIVE_PILOT_DATA_PARENT + workspaceBinding).
// V5.5: Live runtime uses async non-blocking Core HTTP calls via createCoreToolCaller.
import { createInterface } from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs';
import {createHash} from 'node:crypto';
import {getServiceLockPath,archiveOrphanLock} from '../../scripts/service-lock.mjs';
import {verifyLocalPilotCore} from '../../scripts/pilot-workspace-autostart.mjs';
import {selectPilotPort} from '../../scripts/pilot-port.mjs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs } from './definitions.mjs';
import { createCoreToolCaller } from './core-client.mjs';
import { formatMcpErrorText } from './schema-validator.mjs';
import { resolveAppBinding, resolvePersistentAppBinding } from '../../scripts/pilot-app-mcp.mjs';
import { readPilotJson } from '../../scripts/pilot-resume.mjs';
import {
  getProjectActivationSummary,
  listAuthorizedProjects,
  requestProjectConsentForWorkspace,
  resolveAuthorizedProject
} from '../../scripts/project-bootstrap.mjs';
import {Worker} from 'node:worker_threads';
import {
  portalTools,
  appOnlyPortalTools,
  portalResource,
  portalRead,
  portalSnapshot,
  portalSnapshotAsync,
  PORTAL_TOOL_NAMES,
  APP_ONLY_PORTAL_TOOL_NAMES
} from './native-portal.mjs';
import {
  RC6_AUX_PANE_URI,
  RC6_INLINE_CARD_URI,
  RC6_AUX_TOOL_NAMES,
  RC6_APP_ONLY_TOOL_NAMES,
  RC6_INLINE_TOOL_NAMES,
  RC6_INLINE_APP_ONLY_TOOL_NAMES,
  rc6AuxPaneTools,
  rc6AppOnlyTools,
  rc6InlineCardTools,
  rc6InlineAppOnlyTools,
  rc6AuxPaneResource,
  rc6InlineCardResource,
  readRc6AuxPaneResource,
  readRc6InlineCardResource,
  handleRc6AuxPaneHydrate,
  handleRc6AuxPaneAction,
  handlePresentInlineDecision,
  handleRc6InlineSubmitDecision,
  handleRc6InlineGetStatus
} from './rc6-apps.mjs';
import { validateNativeHandshake, negotiatePortalCapability } from '../adapter-antigravity/native-handshake.mjs';
import { openAuthenticatedUi } from '../../scripts/open-authenticated-ui.mjs';

const install = fileURLToPath(new URL('../..', import.meta.url));
const rootPkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const version = rootPkg.version;
const instructions = 'Native MagicArchive pilot gateway. Obtain the temporary workspaceBinding from the local-user APP-MCP-PROMPT.txt for the current disposable project; include it in EVERY tool call. Never infer a binding, reuse one across projects, or share it. No project is accessible without a valid binding. This is capability-based authorization, not verified host workspace identity. All original tool restrictions apply. For new V5.5 Foundation, use compact get_foundation_status (<=32 KiB) + get_foundation_section pagination and queue_foundation_job for heavy operations.';

function cleanBootstrapDataDir(opts = {}) {
  if (opts.persistentReceipt || opts.dataParent) return null;
  if (Object.hasOwn(opts, 'bootstrapDataDir')) return opts.bootstrapDataDir || null;
  if (process.env.MAGICARCHIVE_PERSISTENT_RECEIPT || process.env.MAGICARCHIVE_PILOT_DATA_PARENT) return null;
  return process.env.MAGICARCHIVE_DATA || process.env.MAGICARCHIVE_PLUGIN_DATA || null;
}

const BOOTSTRAP_TOOL_DEFS = [
  {
    name: 'get_project_activation',
    description: 'Identify the current workspace projectId, legacy Colmeia/MagicArchive artifacts, and local consent state without exposing tokens or other projects.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceRoot: { type: 'string', description: 'Absolute path to the active project workspace root.' },
        expectedProjectId: { type: 'string', description: 'Optional expected project-<16hex> identifier.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'request_project_consent',
    description: 'Create a pending local human consent request for workspaceRoot without granting authority or returning raw nonces/tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceRoot: { type: 'string', description: 'Absolute path to the active project workspace root.' },
        action: { type: 'string', enum: ['activate_project', 'approve_foundation', 'materialize_foundation'] }
      },
      required: ['workspaceRoot'],
      additionalProperties: false
    }
  }
];

function bootstrapPortalTools() {
  const base = portalTools('project-0000000000000000').map(tool => ({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      type: 'object',
      properties: {
        ...(tool.inputSchema?.properties ?? {}),
        expectedProjectId: {
          type: 'string',
          description: 'Locally authorized project-<16hex> identifier.'
        },
        workspaceRoot: {
          type: 'string',
          description: 'Optional workspace root when inspecting activation state before local consent.'
        }
      },
      additionalProperties: false
    }
  }));
  const appTools = appOnlyPortalTools('project-0000000000000000').map(tool => tool.name==='portal_list_projects'?tool:({
    ...tool,
    inputSchema: {
      ...tool.inputSchema,
      properties: {
        ...(tool.inputSchema?.properties ?? {}),
        expectedProjectId: { type: 'string', description: 'Locally authorized project-<16hex> identifier.' },
        ...(tool.name === 'portal_check_activation' || tool.name === 'portal_request_local_consent'
          ? { workspaceRoot: { type: 'string', description: 'Absolute workspace path for onboarding or initial consent.' } }
          : {})
      }
    }
  }));
  return [...base, ...appTools];
}

function publicPinnedProject(receipt, { installRoot = install, dataParent = process.env.MAGICARCHIVE_PILOT_DATA_PARENT, verify } = {}) {
  if (!receipt) return null;
  try {
    const r = readPilotJson(receipt), id = r.projectId;
    return resolvePersistentAppBinding(receipt, id, { installRoot, dataParent, verify }).projectId;
  } catch {
    return null;
  }
}

export function bridgeTools(persistentReceipt = process.env.MAGICARCHIVE_PERSISTENT_RECEIPT, opts = {}) {
  const bootstrapDataDir = persistentReceipt ? null : cleanBootstrapDataDir(opts);
  if (bootstrapDataDir) {
    const selector = {
      type: 'string',
      description: 'Canonical project-<16hex> ID authorized by local human consent (never shared across projects).'
    };
    return [
      ...BOOTSTRAP_TOOL_DEFS,
      ...Object.entries(defs)
        .filter(([name]) => name !== 'get_project_activation' && name !== 'request_project_consent')
        .map(([name, [schema, description]]) => ({
          name,
          description,
          inputSchema: { ...schema, properties: { ...schema.properties, expectedProjectId: selector }, required: [...schema.required, 'expectedProjectId'] }
        })),
      ...bootstrapPortalTools(),
      ...rc6AuxPaneTools(),
      ...rc6AppOnlyTools(),
      ...rc6InlineCardTools(),
      ...rc6InlineAppOnlyTools()
    ];
  }

  const key = persistentReceipt ? 'expectedProjectId' : 'workspaceBinding';
  const pinned = publicPinnedProject(persistentReceipt, opts);
  const descriptionForBinding = persistentReceipt
    ? (pinned ? 'Public locally authorized project ID: ' + pinned + '. Include this exact value after confirming the open workspace. Not a credential or proof of host workspace identity.' : 'Public project ID unavailable: renew local authorization, do not guess.')
    : 'Temporary capability from the local user for this exact disposable pilot.';
  const selector = { type: 'string', description: descriptionForBinding, ...(pinned ? { enum: [pinned], examples: [pinned] } : {}) };
  return [
    ...Object.entries(defs).map(([name, [schema, description]]) => ({
      name,
      description,
      inputSchema: { ...schema, properties: { ...schema.properties, [key]: selector }, required: [...schema.required, key] }
    })),
    ...(pinned ? [
      ...portalTools(pinned),
      ...appOnlyPortalTools(pinned),
      ...rc6AuxPaneTools(pinned),
      ...rc6AppOnlyTools(pinned),
      ...rc6InlineCardTools(pinned),
      ...rc6InlineAppOnlyTools(pinned)
    ] : [])
  ];
}

function resolvePilotAuth(args, { dataParent, installRoot, verify, persistentReceipt, bootstrapDataDir }) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('INVALID_ARGUMENTS');
  const { workspaceBinding, expectedProjectId, ...params } = args;
  let pilot;
  try {
    if (bootstrapDataDir && !persistentReceipt) {
      if (workspaceBinding !== undefined) throw Error('Unexpected temporary binding');
      pilot = resolveAuthorizedProject(expectedProjectId, { dataDir: bootstrapDataDir });
    } else if (persistentReceipt) {
      if (workspaceBinding !== undefined) throw Error('Unexpected temporary binding');
      pilot = resolvePersistentAppBinding(persistentReceipt, expectedProjectId, { installRoot, dataParent, verify });
    } else {
      if (expectedProjectId !== undefined) throw Error('Unexpected persistent selector');
      pilot = resolveAppBinding(workspaceBinding, { installRoot, dataParent, verify });
    }
  } catch (err) {
    if (bootstrapDataDir && !persistentReceipt) {
      throw Error(err.message || 'PROJECT_ACTIVATION_REQUIRED: confirm local user consent first');
    }
    throw Error(persistentReceipt
      ? 'PERSISTENT_APP_BINDING_INVALID: verify local authorization and the pinned project ID'
      : 'WORKSPACE_BINDING_INVALID_OR_EXPIRED: use the current pilot prompt from the installer');
  }
  return { pilot, params };
}

/**
 * Synchronous bridgeCall preserved for unit tests injecting a custom `runner`.
 */
export function bridgeCall(name, args, {
  dataParent = process.env.MAGICARCHIVE_PILOT_DATA_PARENT,
  installRoot = install,
  verify,
  runner = spawnSync,
  persistentReceipt = process.env.MAGICARCHIVE_PERSISTENT_RECEIPT,
  bootstrapDataDir = cleanBootstrapDataDir({ persistentReceipt, dataParent })
} = {}) {
  if (PORTAL_TOOL_NAMES.includes(name)) {
    const opts = { dataParent, installRoot, verify, runner, persistentReceipt, bootstrapDataDir };
    const pinned = publicPinnedProject(persistentReceipt, opts);
    if (!pinned) throw Error('PERSISTENT_APP_BINDING_INVALID');
    const verified = resolvePersistentAppBinding(persistentReceipt, pinned, { installRoot, dataParent, verify });
    return portalSnapshot(args, pinned, (tool, params) => bridgeCall(tool, params, opts), name, { port: verified.port, sourceCommit: verified.package.sourceCommit });
  }
  if (!Object.hasOwn(defs, name)) throw Error('UNKNOWN_TOOL');
  const { pilot, params } = resolvePilotAuth(args, { dataParent, installRoot, verify, persistentReceipt, bootstrapDataDir });
  const env = { ...process.env, MAGICARCHIVE_CONFIG: pilot.config };
  delete env.MAGICARCHIVE_DIAGNOSTIC_UNTIL;
  if (persistentReceipt || bootstrapDataDir) env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE = '1';
  const input = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: params } }) + '\n';
  if (Buffer.byteLength(input) > 1024 * 1024) throw Error('REQUEST_TOO_LARGE');
  const proc = runner(process.execPath, [join(installRoot, 'packages/mcp-server/index.mjs')], {
    cwd: pilot.root,
    env,
    input,
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
    shell: false
  });
  if (proc.status !== 0) throw Error('PILOT_MCP_UNAVAILABLE');
  let msg;
  try {
    msg = JSON.parse(proc.stdout.trim());
  } catch {
    throw Error('PILOT_MCP_INVALID_RESPONSE');
  }
  if (msg.error || msg.result?.isError) throw Error(msg.result?.content?.[0]?.text ?? 'PILOT_TOOL_FAILED');
  if (name === 'get_companion_capabilities') {
    const value = JSON.parse(msg.result.content[0].text);
    msg.result.content[0].text = JSON.stringify({
      ...value,
      transport: persistentReceipt
        ? 'native_mcp_persistent_project_bridge'
        : bootstrapDataDir
        ? 'native_mcp_activated_project_bridge'
        : 'native_mcp_capability_bridge',
      boundProjectId: pilot.projectId,
      hostWorkspaceIdentity: 'not_verified'
    });
  }
  return msg.result;
}

const callerCache = new Map();
function getCachedCaller(pilot) {
  const key = `${pilot.projectId}:${pilot.config}`;
  const configObj = readPilotJson(pilot.config);
  const configHash=createHash('sha256').update(JSON.stringify(configObj)).digest('hex');
  const cached = callerCache.get(key);
  if (cached && cached.port === pilot.port&&cached.configHash===configHash) return cached.caller;
  const caller = createCoreToolCaller(configObj, { configPath: pilot.config, rootPkg, skipCwdDiagnosticCheck: true });
  callerCache.set(key, { port: pilot.port, configHash, caller });
  return caller;
}

const APP_TOOL_ALLOWED_KEYS = {
  portal_list_projects: new Set(),
  portal_check_activation: new Set(['expectedProjectId', 'workspaceRoot']),
  portal_get_summary: new Set(['expectedProjectId']),
  portal_get_expedition:new Set(['expectedProjectId','missionId']),
  portal_expedition_action:new Set(['expectedProjectId','action','payload']),
  portal_get_desk:new Set(['expectedProjectId','cursor','query']),
  portal_get_room_data: new Set(['expectedProjectId', 'room', 'section', 'cursor', 'limit', 'missionId']),
  portal_get_entity_detail: new Set(['expectedProjectId', 'entityId', 'entityKind']),
  portal_get_preview_artifact: new Set(['expectedProjectId', 'path', 'expectedProposalHash', 'expectedPreviewHash', 'offset', 'limit']),
  portal_get_job_status: new Set(['expectedProjectId', 'jobId', 'includeResult']),
  portal_request_local_consent: new Set(['expectedProjectId', 'workspaceRoot', 'action', 'proposalHash']),
  portal_extras_action:new Set(['expectedProjectId','action','payload']),
  portal_read_extras:new Set(['expectedProjectId','section','cursor']),
  portal_open_maintenance:new Set(['expectedProjectId','section']),
  portal_diagnostic_action:new Set(['expectedProjectId','action']),
  portal_get_operational_settings:new Set(['expectedProjectId']),
  portal_observatory_report:new Set(['expectedProjectId','missionId']),
  portal_chronicle_action:new Set(['expectedProjectId','action','payload']),
  portal_library_action:new Set(['expectedProjectId','action','payload']),
  portal_learning_action:new Set(['expectedProjectId','action','payload']),
  portal_foundation_action:new Set(['expectedProjectId','action','payload']),
  portal_request_domain_decision:new Set(['expectedProjectId','operationKind','targetId','targetRevision','taskId','criterionId','reason','idempotencyKey','outcome','decision','criteriaUsed','evidenceRefs','reviewRequestId','reviewRevision','modelId','effort','foundationInput','learningInput']),
   portal_request_task_authority:new Set(['expectedProjectId','missionId','taskId','reason','idempotencyKey']),
  portal_get_human_intent:new Set(['expectedProjectId','intentId']),
  portal_get_current_task_intent:new Set(['expectedProjectId','missionId','taskId']),
  portal_open_human_intent:new Set(['expectedProjectId','intentId'])
};
import {openPortalLocalWindow} from '../../scripts/portal-local-window.mjs';
const VALID_CONSENT_ACTIONS = new Set(['activate_project', 'approve_foundation', 'materialize_foundation', 'open_repair', 'revoke_project']);
const VALID_ROOMS = new Set(['library', 'foundation', 'missions', 'academy', 'forge']);

function findInstalledSetupExe(installRoot, dataDir) {
  const candidates = [
    installRoot ? join(installRoot, 'MagicArchive-Setup.exe') : null,
    installRoot ? join(installRoot, '..', 'MagicArchive-Setup.exe') : null,
    dataDir ? join(dataDir, '..', 'runtime', 'MagicArchive-Setup.exe') : null
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (existsSync(p) && lstatSync(p).isFile()) return p;
    } catch { /* ignore unreadable path */ }
  }
  return null;
}

// Only a pending Core intent may open this GUI. The bridge has project
// credentials, not the admin secret, and has no decision tool.
const openIntentDialogs=new Map();
async function launchHumanIntentGui({installRoot,dataDir,projectId,intentId}){return openPortalLocalWindow({installRoot,dataDir,projectId,section:'intent',intentId});}
async function tryLaunchInteractiveConsentGui({installRoot,dataDir,projectId,rootPath,action,proposalHash}){return openPortalLocalWindow({installRoot,dataDir,projectId,section:'consent',rootPath,action:action||'activate_project',proposalHash});}

function buildOnboardingPortalPayload({ surface = 'open_arcane_library', summary = null, installRoot = install, dataDir = null, defaultPort = 47831 } = {}) {
  const setupUiAvailable = Boolean(findInstalledSetupExe(installRoot, dataDir));
  const localUrl = summary?.localDashboardUrl ?? `http://127.0.0.1:${defaultPort}/`;
  const activation = summary
    ? { ...summary, setupUiAvailable }
    : {
        status: 'unlinked',
        projectId: null,
        rootPath: null,
        consentExpiresAt: null,
        consentGrantedAt: null,
        configPresent: false,
        legacyDetected: null,
        setupUiAvailable,
        localDashboardUrl: localUrl,
        resumeHint: 'Informe a pasta do projeto abaixo ou execute /magicarchive no chat do Antigravity.'
      };
  return {
    content: [{
      type: 'text',
      text: summary
        ? `Biblioteca Arcana: projeto ${summary.projectId} em estado ${summary.status}. Confirme localmente para liberar a leitura.`
        : 'Biblioteca Arcana: nenhum projeto vinculado ainda. Informe o caminho do workspace para iniciar o consentimento local.'
    }],
    structuredContent: {
      scope: 'read_only',
      projectId: summary?.projectId ?? null,
      surface,
      stage: 'not_started',
      activation,
      world: { available: false, exists: false },
      foundation: {},
      investigation: {},
      agents: [],
      proposed: [],
      localDashboard: /^http:\/\/127\.0\.0\.1:\d+\/$/.test(localUrl)
        ? { url: localUrl, authentication: 'start_local_launcher' }
        : undefined
    }
  };
}

function validateAppOnlyToolArgs(name, args) {
  if (args !== undefined && (args === null || typeof args !== 'object' || Array.isArray(args))) {
    throw Error('INVALID_APP_TOOL_ARGUMENTS');
  }
  const obj = args ?? {};
  const allowed = APP_TOOL_ALLOWED_KEYS[name];
  if (!allowed || Object.keys(obj).some(k => !allowed.has(k))) {
    throw Error('UNKNOWN_APP_TOOL_ARGUMENT');
  }
  if (name === 'portal_get_room_data' && !VALID_ROOMS.has(obj.room)) throw Error('INVALID_ROOM');
  if (name === 'portal_get_entity_detail' && (!obj.entityId || typeof obj.entityId !== 'string')) throw Error('INVALID_ENTITY_ID');
  if (name === 'portal_get_preview_artifact' && (!obj.path || !obj.expectedProposalHash || !obj.expectedPreviewHash)) throw Error('INVALID_PREVIEW_ARTIFACT_ARGS');
  if (name === 'portal_get_job_status' && (!obj.jobId || typeof obj.jobId !== 'string')) throw Error('INVALID_JOB_ID');
  if (name === 'portal_request_local_consent' && !VALID_CONSENT_ACTIONS.has(obj.action)) throw Error('INVALID_CONSENT_ACTION');
  return obj;
}

const checks = new Map(), starts = new Map();
function singleFlight(map,key,run){
  if(!map.has(key)) map.set(key,Promise.resolve().then(run).finally(()=>map.delete(key)));
  return map.get(key);
}
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function lockVersion(dir){
  try { return digest(readFileSync(getServiceLockPath(dir),'utf8')); }
  catch(e){return e.code==='ENOENT'?'absent':'unreadable';}
}
function probe(root,dataDir){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./core-probe.mjs',import.meta.url),{workerData:{root,dataDir},execArgv:[]});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.once('exit',()=>reject(Error('CORE_PROBE_FAILED')));
  });
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const fail=error=>({ok:false,error});
const transient=new Set(['CORE_TIMEOUT','CORE_UNREACHABLE','CORE_TEMPORARY']);
async function authenticate(c,root,lock,fingerprint,unchanged){
  let error='CORE_IDENTITY_UNVERIFIED';
  if(!await verifyLocalPilotCore(c,lock,{onFailure:reason=>{error=reason}}))return fail(error);
  if(!unchanged())return fail('CORE_IDENTITY_CHANGED');
  try{
    const res=await fetch('http://127.0.0.1:'+c.port+'/api/health/fast',{
      headers:{Authorization:'Bearer '+c.token},redirect:'error',signal:AbortSignal.timeout(2500)
    });
    if(!res.ok)return fail([401,403].includes(res.status)?'CORE_AUTH_FAILED':'CORE_TEMPORARY');
    const h=await res.json();
    return h?.identityVerified===true && h.bootId===lock.bootId &&
      h.runtimeFingerprint===fingerprint && realpathSync.native(h.installRoot)===root && unchanged()
      ? {ok:true} : fail('CORE_IDENTITY_UNVERIFIED');
  }catch(e){return fail(e.name==='TimeoutError'?'CORE_TIMEOUT':'CORE_IDENTITY_UNVERIFIED');}
}

export async function ensureActivatedCoreReady({installRoot,dataDir,port=47831,config}){
  const root=realpathSync.native(installRoot), dir=realpathSync.native(dataDir);
  const cfg=readPilotJson(config), version=lockVersion(dir);
  if(cfg.port!==undefined&&cfg.port!==port)return fail('CORE_PORT_MISMATCH');
  const c={...cfg,port,sourceCommit:cfg.sourceCommit??'activated'};
  const disabled=process.env.MAGICARCHIVE_NO_AUTOSTART_CORE==='1';
  const key=digest([dir,root,port,config,cfg,version,disabled]);
  const sameConfig=()=>digest(readPilotJson(config))===digest(cfg);
  return singleFlight(checks,key,async()=>{
    async function check(){
      const before=lockVersion(dir);
      const {lock,fingerprint,orphan}=await probe(root,dir);
      const unchanged=()=>sameConfig()&&before===lockVersion(dir);
      if(!unchanged())return fail('CORE_IDENTITY_CHANGED');
      if(!lock||orphan?.canArchive)return {...fail('CORE_OFFLINE'),orphan};
      return authenticate(c,root,lock,fingerprint,unchanged);
    }
    let result=await check();
    if(transient.has(result.error)){await delay(180);result=await check();}
    if(result.error!=='CORE_OFFLINE'||disabled)return result;
    // Serialize ownership of the port. Each project still proves its own identity.
    const started=await singleFlight(starts,JSON.stringify([dir,port]),async()=>{
      if(!sameConfig()||lockVersion(dir)!==version)return false;
      if(result.orphan)archiveOrphanLock(dir,{expectedHash:result.orphan.hash,confirm:true});
      await selectPilotPort(port,{allowAlternative:false});
      const child=spawn(process.execPath,[join(root,'apps/local-service/server.mjs')],{
        cwd:root,env:{...process.env,MAGICARCHIVE_DATA:dir,MAGICARCHIVE_PORT:String(port),MAGICARCHIVE_CONFIG:config},
        detached:true,stdio:'ignore',windowsHide:true,shell:false
      });
      let failed=false;child.once('error',()=>{failed=true});child.unref();
      for(let i=0;i<60&&!failed;i++){
        if(lockVersion(dir)!=='absent')return true;
        await delay(250);
      }
      return false;
    });
    if(!started)return fail('CORE_STARTUP_NOT_VERIFIED');
    for(let i=0;i<4;i++){
      result=await check();
      if(!transient.has(result.error))break;
      await delay(250);
    }
    return result;
  }).catch(()=>fail('CORE_PROBE_FAILED'));
}

function buildCoreOfflinePortalPayload({ surface = 'open_arcane_library', summary, port = 47831, coreError = null, projection = false, installRoot = install, dataDir = null } = {}) {
  const setupUiAvailable = Boolean(findInstalledSetupExe(installRoot, dataDir));
  const localUrl = `http://127.0.0.1:${port}/`;
  return {
    content: [{
      type: 'text',
      text: projection ? 'Não foi possível carregar esta sala.' : 'Não foi possível confirmar a conexão local.'
    }],
    structuredContent: {
      scope: 'read_only',
      projectId: summary.projectId,
      surface,
      stage: 'unknown',
      activation: {
        ...summary,
        status: 'consented_active',
        coreOnline: projection ? true : coreError==='CORE_OFFLINE' ? false : null,
        issue: projection ? 'projection' : ({
          CORE_OFFLINE:'offline', CORE_TIMEOUT:'timeout', CORE_AUTH_FAILED:'auth',
          CORE_UNREACHABLE:'unreachable', CORE_TEMPORARY:'unreachable',
          CORE_STARTUP_NOT_VERIFIED:'unreachable', CORE_PROBE_FAILED:'probe'
        }[coreError]??'identity'),
        coreError,
        setupUiAvailable
      },
      world: { available: false },
      foundation: {},
      investigation: {},
      agents: [],
      proposed: [],
      localDashboard: { url: localUrl, authentication: 'start_local_launcher' }
    }
  };
}

async function loadActivatedPortalSnapshot({ surface, summary, verified, snapArgs, opts }) {
  const dataDir = opts.bootstrapDataDir;
  const setupUiAvailable = Boolean(findInstalledSetupExe(opts.installRoot, dataDir));
  const coreReady = await ensureActivatedCoreReady({
    installRoot: opts.installRoot,
    dataDir,
    port: verified.port,
    config:verified.config
  });
  if (!coreReady.ok) {
    return buildCoreOfflinePortalPayload({
      surface,
      summary,
      port: verified.port,
      coreError: coreReady.error,
      installRoot: opts.installRoot,
      dataDir
    });
  }
  try {
    const snap = await portalSnapshotAsync(
      snapArgs,
      verified.projectId,
      (tool, params) => bridgeCallAsync(tool, params, opts),
      surface,
      { port: verified.port, sourceCommit: verified.package.sourceCommit }
    );
    snap.structuredContent.activation = {
      ...summary,
      coreOnline: true,
      setupUiAvailable
    };
    return snap;
  } catch (err) {
    return buildCoreOfflinePortalPayload({
      surface,
      summary,
      port: verified.port,
      projection: true, coreError: 'PORTAL_SNAPSHOT_FAILED',
      installRoot: opts.installRoot,
      dataDir
    });
  }
}

async function handleBootstrapOnboardingAppTool(name, args, opts) {
  const dataDir = opts.bootstrapDataDir;
  if (name === 'portal_check_activation') {
    const workspaceRoot = typeof args.workspaceRoot === 'string' && args.workspaceRoot.trim() ? args.workspaceRoot.trim() : null;
    const expectedProjectId = typeof args.expectedProjectId === 'string' && args.expectedProjectId.trim() ? args.expectedProjectId.trim() : null;
    if (!workspaceRoot && !expectedProjectId) {
      return buildOnboardingPortalPayload({ surface: 'open_arcane_library', summary: null, installRoot: opts.installRoot, dataDir });
    }
    const summary = getProjectActivationSummary(dataDir, { workspaceRoot, expectedProjectId });
    if (summary.status === 'consented_active' && summary.configPresent) {
      const verified = resolveAuthorizedProject(summary.projectId, { dataDir });
      return loadActivatedPortalSnapshot({
        surface: 'open_arcane_library',
        summary,
        verified,
        snapArgs: { expectedProjectId: verified.projectId },
        opts
      });
    }
    return buildOnboardingPortalPayload({ surface: 'open_arcane_library', summary, installRoot: opts.installRoot, dataDir });
  }

  if (name === 'portal_request_local_consent') {
    let workspaceRoot = typeof args.workspaceRoot === 'string' && args.workspaceRoot.trim() ? args.workspaceRoot.trim() : null;
    let expectedProjectId = typeof args.expectedProjectId === 'string' && args.expectedProjectId.trim() ? args.expectedProjectId.trim() : null;
    const summary = (workspaceRoot || expectedProjectId)
      ? getProjectActivationSummary(dataDir, { workspaceRoot, expectedProjectId })
      : null;
    if (!workspaceRoot && summary?.rootPath) {
      workspaceRoot = summary.rootPath;
      expectedProjectId = summary.projectId ?? expectedProjectId;
    }
    if (!workspaceRoot) {
      throw Error('WORKSPACE_ROOT_OR_PROJECT_ID_REQUIRED');
    }
    const alreadyActive = summary?.status === 'consented_active' && summary?.configPresent;
    const requested = alreadyActive && args.action !== 'activate_project'
      ? summary
      : requestProjectConsentForWorkspace({
          dataDir,
          workspaceRoot,
          action: args.action,
          proposalHash: args.proposalHash ?? null
        });
    const gui = await tryLaunchInteractiveConsentGui({
      installRoot: opts.installRoot,
      dataDir,
      projectId: requested.projectId,
      rootPath: requested.rootPath,
      action: args.action,
      proposalHash: args.proposalHash ?? null
    });
    const payload = {
      accepted: false,
      consentRequired: true,
      status: requested.status ?? 'awaiting_local_consent',
      action: args.action,
      projectId: requested.projectId,
      rootPath: requested.rootPath,
      consentExpiresAt: requested.consentExpiresAt ?? null,
      legacyDetected: requested.legacyDetected ?? null,
      proposalHash: args.proposalHash ?? null,
      launchedConsentUi: gui.launched,
      setupUiAvailable: Boolean(findInstalledSetupExe(opts.installRoot, dataDir)),
      localLauncherUrl: requested.localDashboardUrl ?? null,
      instruction: gui.launched
        ? 'Janela local de confirmação aberta no Windows. Conclua o consentimento interativo por ela; a Biblioteca atualizará automaticamente.'
        : 'Confirme localmente pela janela MagicArchive-Setup.exe --consent ou pelo dashboard local autenticado. Nunca aprove dentro do chat ou iframe.'
    };
    return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
  }

  throw Error('UNKNOWN_TOOL');
}

async function handleAppOnlyPortalTool(name, rawArgs, pinned, opts) {
  const args = validateAppOnlyToolArgs(name, rawArgs);
  if(name==='portal_list_projects'){
    const payload=opts.bootstrapDataDir&&!opts.persistentReceipt?listAuthorizedProjects(opts.bootstrapDataDir):{items:pinned?[{projectId:pinned,label:pinned}]:[],truncated:false};
    return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
  }
  if (opts.bootstrapDataDir && !opts.persistentReceipt && (name === 'portal_check_activation' || name === 'portal_request_local_consent')) {
    return handleBootstrapOnboardingAppTool(name, args, opts);
  }
  const verified = opts.bootstrapDataDir && !opts.persistentReceipt
    ? resolveAuthorizedProject(pinned, { dataDir: opts.bootstrapDataDir })
    : resolvePersistentAppBinding(opts.persistentReceipt, pinned, opts);
  const callTool = (tool, params) => bridgeCallAsync(tool, { ...params, expectedProjectId: pinned }, opts);
  switch (name) {
    case 'portal_extras_action': {
      if(args.expectedProjectId!==pinned||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_EXTRAS_ACTION');
      const routes={researchRead:['read_research',['researchId']],researchRequest:['request_research',['researchId','question','impact','units','validUntil']],operationRead:['get_operation',['operationId']],operationInspect:['inspect_workspace',['paths','idempotencyKey']],operationCancel:['cancel_operation',['operationId','expectedRevision']],checkerSuggest:['sugerir_verificadores',['paths','detailed','risk','closing']],checkerRun:['executar_verificador',['id','scope','timeoutMs']]};
      if(!Object.hasOwn(routes,args.action))throw Error('INVALID_EXTRAS_ACTION');
      const [tool,keys]=routes[args.action];
      if(Object.keys(args.payload).some(k=>!keys.includes(k)))throw Error('INVALID_EXTRAS_FIELDS');
      return callTool('command_arcane_extras',{action:args.action,payload:args.payload});
    }
    case 'portal_read_extras': {
      if(args.expectedProjectId!==pinned||!['codex','research','operations','checkers','genealogy','incidents'].includes(args.section))throw Error('INVALID_EXTRAS_SCOPE');
      return callTool('read_arcane_extras',{section:args.section,...(args.cursor?{cursor:args.cursor}:{})});
    }
    case 'portal_open_maintenance': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const section=args.section??'maintenance';if(!['maintenance','transfer','advanced'].includes(section))throw Error('INVALID_MAINTENANCE_SECTION');
      const gui=await openPortalLocalWindow({installRoot:opts.installRoot,dataDir:verified.data??opts.bootstrapDataDir,projectId:pinned,section});
      const payload={projectId:pinned,...gui,section,operationPerformed:false,scope:'installation_global_local_confirmation'};
      return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
    }
    case 'portal_get_current_task_intent': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const result=await callTool('get_current_task_intent',{missionId:args.missionId,taskId:args.taskId});
      const payload=JSON.parse(result.content[0].text);
      if(payload.intent&&(payload.intent.projectId!==pinned||payload.intent.preview.missionId!==args.missionId||payload.intent.preview.taskId!==args.taskId))throw Error('PORTAL_PROJECT_MISMATCH');
      return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
    }
    case 'portal_diagnostic_action': {
      if(args.expectedProjectId!==pinned||!['report','host','database'].includes(args.action))throw Error('INVALID_DIAGNOSTIC_ACTION');
      if(args.action!=='report')return callTool('probe_native_diagnostics',{kind:args.action});
      try{return await callTool('get_native_diagnostics',{});}catch{
        const lock=inspectOrphanLock(verified.data);
        const payload={projectId:pinned,scope:'offline_local_metadata',coreOnline:false,sources:[{id:'core',available:false,status:'unreachable'},{id:'service_lock',available:true,status:lock.status??'missing',archiveEligible:lock.canArchive===true},{id:'setup',available:true,status:findInstalledSetupExe(opts.installRoot,verified.data)?'available':'unavailable'}],issues:[{id:'offline',severity:'blocking',title:'Core não consultável',hint:'Use o Setup local para revisar o serviço. Nenhuma instância ou journal foi alterado.'}],records:[],partial:true,executionAuthorized:false};
        return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
      }
    }
    case 'portal_get_operational_settings': {if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');return callTool('get_operational_settings',{});}
    case 'portal_observatory_report': {if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');return callTool('get_native_observatory',args.missionId?{missionId:args.missionId}:{});}
    case 'portal_chronicle_action': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const actions={list:'list_arcane_chronicle',replay:'replay_arcane_chronicle',records:'list_arcane_historical_records'};
      if(!Object.hasOwn(actions,args.action)||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_CHRONICLE_ACTION');
      return callTool(actions[args.action],args.payload);
    }
    case 'portal_library_action': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const actions={catalog:'get_arcane_library',detail:'get_arcane_library_record',search:'search_arcane_library',document:'read_arcane_library_document',context:'weave_arcane_context'};
      if(!Object.hasOwn(actions,args.action)||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_LIBRARY_ACTION');
      return callTool(actions[args.action],args.payload);
    }
    case 'portal_learning_action': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const actions={read:'get_learning_workbench',detail:'get_learning_workbench_detail',stage:'stage_engineering_tool',proposeUse:'propose_engineering_tool_use'};
      if(!Object.hasOwn(actions,args.action)||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_LEARNING_ACTION');
      if(args.action==='stage'&&!args.payload.reuseReview)throw Error('ARSENAL_REVIEW_REQUIRED');
      return callTool(actions[args.action],args.payload);
    }
    case 'portal_foundation_action': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');const actions={"read":"get_foundation_workbench","begin":"begin_foundation_guidance","scope":"submit_foundation_guidance","guildPrepare":"prepare_foundation_guild_plan","guildSubmit":"submit_foundation_guild_plan","queue":"queue_foundation_job","job":"get_foundation_job","cancel":"cancel_foundation_job","preview":"get_foundation_preview","previewSelection":"preview_foundation_selection","quality":"get_foundation_quality","reconcile":"reconcile_previous_foundation_review","artifact":"read_foundation_preview_artifact","evolutionList":"list_incremental_evolutions","evolutionPropose":"propose_incremental_evolution","evolutionPreview":"preview_incremental_evolution"};if(!Object.hasOwn(actions,args.action)||!args.payload||typeof args.payload!=='object'||Array.isArray(args.payload))throw Error('INVALID_FOUNDATION_ACTION');return callTool(actions[args.action],args.payload);
    }
    case 'portal_request_domain_decision':
    case 'portal_request_task_authority':
    case 'portal_get_human_intent':
    case 'portal_open_human_intent': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const {expectedProjectId,...domainArgs}=args;
      const result=name==='portal_request_domain_decision'?await callTool('request_domain_decision_intent',domainArgs):name==='portal_request_task_authority'
        ? await callTool('request_task_authority_intent',{missionId:args.missionId,taskId:args.taskId,reason:args.reason,idempotencyKey:args.idempotencyKey})
        : await callTool('get_human_intent',{intentId:args.intentId});
      const intent=JSON.parse(result.content[0].text);
      if(intent.projectId!==pinned||typeof intent.intentId!=='string')throw Error('PORTAL_PROJECT_MISMATCH');
      const gui=name!=='portal_get_human_intent'&&intent.state==='pending'
        ? await launchHumanIntentGui({installRoot:opts.installRoot,dataDir:verified.data??opts.bootstrapDataDir,projectId:pinned,intentId:intent.intentId})
        : {launched:false,reason:'status_only'};
      const payload={...intent,dialog:gui,confirmationSurface:'trusted_local_gui',humanAuthorityVerified:false};
      return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
    }
    case 'portal_check_activation': {
      const snap = await portalSnapshotAsync(
        { expectedProjectId: pinned },
        pinned,
        (t, p) => bridgeCallAsync(t, p, opts),
        'open_arcane_library',
        { port: verified.port, sourceCommit: verified.package.sourceCommit }
      );
      snap.structuredContent.activation = {
        status: 'consented_active',
        projectId: pinned,
        rootPath: verified.root,
        setupUiAvailable: Boolean(findInstalledSetupExe(opts.installRoot, opts.bootstrapDataDir))
      };
      return snap;
    }
    case 'portal_get_expedition':
    case 'portal_expedition_action': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      if(name==='portal_get_expedition'){
       const res=await callTool('get_expedition_desk',{missionId:args.missionId}),payload=JSON.parse(res.content[0].text);
       if(payload.projectId!==pinned||payload.missionId!==args.missionId)throw Error('PORTAL_PROJECT_MISMATCH');
       return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
      }
      const map={roslyn:['inspect_expedition_roslyn',['missionId','resourceId','expectedManifestHash','manifest']],compare:['compare_expedition_candidates',['missionId','firstResourceId','firstManifestHash','secondResourceId','secondManifestHash']],create:['create_mission',['objective','scope','idempotencyKey']],plan:['revise_mission_plan',['missionId','expectedRevision','expectedVersion','plan','reason','idempotencyKey']],start:['transition_mission',['missionId','expectedRevision','reason','idempotencyKey']],reserve:['advance_expedition',['missionId','expectedSnapshotHash','taskId','idempotencyKey']],check:['check_mission_criterion',['missionId','expectedRevision','planVersion','taskId','criterionId','idempotencyKey']],pause:['checkpoint_expedition',['missionId','expectedSnapshotHash','reason','idempotencyKey']],review:['checkpoint_expedition',['missionId','expectedSnapshotHash','reason','idempotencyKey']],escalate:['escalate_expedition',['missionId','expectedSnapshotHash','taskId','requestId','reason']]};
      const entry=Object.hasOwn(map,args.action)?map[args.action]:null,params=args.payload;
      if(!entry||!params||typeof params!=='object'||Array.isArray(params)||Object.keys(params).some(k=>!entry[1].includes(k))||entry[1].some(k=>!Object.hasOwn(params,k)))throw Error('INVALID_EXPEDITION_ACTION');
      const result=await callTool(entry[0],{...params,...(args.action==='start'?{targetState:'executing'}:['pause','review'].includes(args.action)?{action:args.action}:{})});
      if(result.isError)return result;const payload=JSON.parse(result.content[0].text);
      return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
    }
    case 'portal_get_desk': {
      if(args.expectedProjectId!==pinned)throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      const res=await callTool('get_arcane_desk',{...(args.cursor?{cursor:args.cursor}:{}),...(args.query?{query:args.query}:{})});
      const payload=JSON.parse(res.content[0].text);
      if(payload.projectId!==pinned)throw Error('PORTAL_PROJECT_MISMATCH');
      return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload};
    }
    case 'portal_get_summary': {
      const [statusRes, catalogRes] = await Promise.all([
        callTool('get_foundation_status', {}),
        callTool('get_catalog', {})
      ]);
      const summary = JSON.parse(statusRes.content[0].text);
      const catalog = JSON.parse(catalogRes.content[0].text);
      const payload = {
        ...summary,
        catalogCount: Array.isArray(catalog.agents) ? catalog.agents.length : 0,
        localDashboard: Number.isInteger(verified.port) ? { url: `http://127.0.0.1:${verified.port}/`, authentication: 'short_lived_local_session_launcher' } : null
      };
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    case 'portal_get_room_data': {
      const { room, section, cursor, limit, missionId } = args ?? {};
      if (room === 'foundation' && section) {
        const res = await callTool('get_foundation_section', { section, ...(cursor !== undefined ? { cursor } : {}), ...(limit !== undefined ? { limit } : {}) });
        const parsed = JSON.parse(res.content[0].text);
        return { content: [{ type: 'text', text: JSON.stringify(parsed) }], structuredContent: parsed };
      }
      const surfaceMap = {
        library: 'open_arcane_library',
        foundation: 'open_arcane_foundation',
        missions: 'open_arcane_missions',
        academy: 'open_arcane_academy',
        forge: 'open_arcane_forge'
      };
      return portalSnapshotAsync({ expectedProjectId: pinned, ...(missionId && room === 'missions' ? { missionId } : {}) }, pinned, (t, p) => bridgeCallAsync(t, p, opts), surfaceMap[room] ?? 'open_arcane_library', { port: verified.port, sourceCommit: verified.package.sourceCommit });
    }
    case 'portal_get_entity_detail': {
      const res = await callTool('get_foundation_entity_detail', { entityId: args.entityId, ...(args.entityKind ? { entityKind: args.entityKind } : {}) });
      const parsed = JSON.parse(res.content[0].text);
      return { content: [{ type: 'text', text: JSON.stringify(parsed) }], structuredContent: parsed };
    }
    case 'portal_get_preview_artifact': {
      const res = await callTool('read_foundation_preview_artifact', {
        path: args.path,
        expectedProposalHash: args.expectedProposalHash,
        expectedPreviewHash: args.expectedPreviewHash,
        ...(args.offset !== undefined ? { offset: args.offset } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {})
      });
      const parsed = JSON.parse(res.content[0].text);
      return { content: [{ type: 'text', text: JSON.stringify(parsed) }], structuredContent: parsed };
    }
    case 'portal_get_job_status': {
      const res = await callTool('get_foundation_job', { jobId: args.jobId, includeResult: args.includeResult === true });
      const parsed = JSON.parse(res.content[0].text);
      return { content: [{ type: 'text', text: JSON.stringify(parsed) }], structuredContent: parsed };
    }
    case 'portal_request_local_consent': {
      const gui = await tryLaunchInteractiveConsentGui({
        installRoot: opts.installRoot,
        dataDir: verified.data ?? opts.bootstrapDataDir,
        projectId: pinned,
        rootPath: verified.root,
        action: args.action,
        proposalHash: args.proposalHash ?? null
      });
      const payload = {
        accepted: false,
        consentRequired: true,
        status: 'awaiting_local_consent',
        action: args.action,
        projectId: pinned,
        proposalHash: args.proposalHash ?? null,
        launchedConsentUi: gui.launched,
        setupUiAvailable: Boolean(findInstalledSetupExe(opts.installRoot, verified.data ?? opts.bootstrapDataDir)),
        localLauncherUrl: Number.isInteger(verified.port) ? `http://127.0.0.1:${verified.port}/` : null,
        instruction: gui.launched
          ? 'Janela local de confirmação aberta no Windows. Conclua o consentimento interativo por ela.'
          : 'Privileged human decisions require the local trusted consent broker or local authenticated launcher. Never approve inside chat or iframe.'
      };
      return { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent: payload };
    }
    default:
      throw Error('UNKNOWN_TOOL');
  }
}

/**
 * Non-blocking async bridge call used by the live stdio MCP server.
 * Eliminates spawnSync per call; never freezes ping or concurrent tool calls.
 */
export async function bridgeCallAsync(name, args, {
  dataParent = process.env.MAGICARCHIVE_PILOT_DATA_PARENT,
  installRoot = install,
  verify,
  runner = null,
  persistentReceipt = process.env.MAGICARCHIVE_PERSISTENT_RECEIPT,
  bootstrapDataDir = cleanBootstrapDataDir({ persistentReceipt, dataParent })
} = {}) {
  if (runner) return bridgeCall(name, args, { dataParent, installRoot, verify, runner, persistentReceipt, bootstrapDataDir });
  const opts = { dataParent, installRoot, verify, persistentReceipt, bootstrapDataDir };

  if (bootstrapDataDir && !persistentReceipt) {
    if (name === 'get_project_activation') {
      const summary = getProjectActivationSummary(bootstrapDataDir, {
        workspaceRoot: args?.workspaceRoot ?? null,
        expectedProjectId: args?.expectedProjectId ?? null
      });
      return { content: [{ type: 'text', text: JSON.stringify(summary) }], structuredContent: summary };
    }
    if (name === 'request_project_consent') {
      const requested = requestProjectConsentForWorkspace({
        dataDir: bootstrapDataDir,
        workspaceRoot: args?.workspaceRoot,
        action: args?.action ?? 'activate_project'
      });
      const gui = requested.consentAction==='activate_project' ? await tryLaunchInteractiveConsentGui({installRoot,dataDir:bootstrapDataDir,projectId:requested.projectId,rootPath:requested.rootPath,action:'activate_project'}) : null;
      const publicResult={...requested,...(gui?{localConsentWindow:gui}:{})};
      return { content: [{ type: 'text', text: JSON.stringify(publicResult) }], structuredContent: publicResult };
    }
  }

  if (
    RC6_AUX_TOOL_NAMES.includes(name) ||
    RC6_APP_ONLY_TOOL_NAMES.includes(name) ||
    RC6_INLINE_TOOL_NAMES.includes(name) ||
    RC6_INLINE_APP_ONLY_TOOL_NAMES.includes(name)
  ) {
    let targetProjectId = typeof args?.expectedProjectId === 'string' && args.expectedProjectId.trim() ? args.expectedProjectId.trim() : null;
    const projects = bootstrapDataDir && !persistentReceipt ? listAuthorizedProjects(bootstrapDataDir).items : [];
    if (!targetProjectId && persistentReceipt) {
      targetProjectId = publicPinnedProject(persistentReceipt, opts);
    } else if (!targetProjectId && projects.length === 1) {
      targetProjectId = projects[0].projectId;
    }

    let callCoreApi = null;
    let projectLabel = null;
    if (targetProjectId) {
      let pilot = null;
      if (bootstrapDataDir && !persistentReceipt) {
        pilot = resolveAuthorizedProject(targetProjectId, { dataDir: bootstrapDataDir });
        await ensureActivatedCoreReady({ installRoot, dataDir: bootstrapDataDir, port: pilot.port, config: pilot.config });
      } else if (persistentReceipt) {
        pilot = resolvePersistentAppBinding(persistentReceipt, targetProjectId, { installRoot, dataParent, verify });
      }
      if (pilot) {
        const caller = getCachedCaller(pilot);
        callCoreApi = (path, body) => caller.api(path, body);
        projectLabel = projects.find(p => p.projectId === targetProjectId)?.label ?? targetProjectId;
      }
    }

    if (name === 'present_inline_decision') {
      return handlePresentInlineDecision(args, { projectId: targetProjectId, callCoreApi });
    }
    if (name === 'rc6_inline_submit_decision') {
      return handleRc6InlineSubmitDecision(args, { projectId: targetProjectId, callCoreApi });
    }
    if (name === 'rc6_inline_get_status') {
      return handleRc6InlineGetStatus(args, { projectId: targetProjectId, callCoreApi });
    }
    if (name === 'rc6_aux_pane_action') {
      return handleRc6AuxPaneAction(args, { projectId: targetProjectId, projectLabel, projects, callCoreApi });
    }
    return handleRc6AuxPaneHydrate(args, { projectId: targetProjectId, projectLabel, projects, callCoreApi });
  }

  if (PORTAL_TOOL_NAMES.includes(name)) {
    if (bootstrapDataDir && !persistentReceipt) {
      const requestedProjectId = typeof args?.expectedProjectId === 'string' && args.expectedProjectId.trim()
        ? args.expectedProjectId.trim()
        : null;
      const requestedWorkspace = typeof args?.workspaceRoot === 'string' && args.workspaceRoot.trim()
        ? args.workspaceRoot.trim()
        : null;
      if (!requestedProjectId && !requestedWorkspace) {
        return buildOnboardingPortalPayload({ surface: name, summary: null, installRoot, dataDir: bootstrapDataDir });
      }
      const summary = getProjectActivationSummary(bootstrapDataDir, {
        workspaceRoot: requestedWorkspace,
        expectedProjectId: requestedProjectId
      });
      if (summary.status !== 'consented_active' || !summary.configPresent) {
        return buildOnboardingPortalPayload({ surface: name, summary, installRoot, dataDir: bootstrapDataDir });
      }
      const verified = resolveAuthorizedProject(summary.projectId, { dataDir: bootstrapDataDir });
      const snapArgs = requestedWorkspace ? { expectedProjectId: verified.projectId, ...(args?.missionId ? { missionId: args.missionId } : {}),...(args?.taskId ? {taskId:args.taskId}: {}) } : args;
      return loadActivatedPortalSnapshot({
        surface: name,
        summary,
        verified,
        snapArgs,
        opts
      });
    }
    const pinned = publicPinnedProject(persistentReceipt, opts);
    if (!pinned) throw Error('PERSISTENT_APP_BINDING_INVALID');
    const verified = resolvePersistentAppBinding(persistentReceipt, pinned, { installRoot, dataParent, verify });
    return portalSnapshotAsync(args, pinned, (tool, params) => bridgeCallAsync(tool, params, opts), name, { port: verified.port, sourceCommit: verified.package.sourceCommit });
  }

  if (APP_ONLY_PORTAL_TOOL_NAMES.includes(name)) {
    if (bootstrapDataDir && !persistentReceipt) {
      if (name === 'portal_check_activation' || name === 'portal_request_local_consent' || name==='portal_list_projects') {
        return handleAppOnlyPortalTool(name, args, args?.expectedProjectId ?? null, opts);
      }
      if (!args?.expectedProjectId) throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
      return handleAppOnlyPortalTool(name, args, args.expectedProjectId, opts);
    }
    const pinned = publicPinnedProject(persistentReceipt, opts);
    if (!pinned) throw Error('PERSISTENT_APP_BINDING_INVALID');
    if (args?.expectedProjectId && args.expectedProjectId !== pinned) throw Error('PORTAL_PROJECT_SELECTOR_INVALID');
    return handleAppOnlyPortalTool(name, args, pinned, opts);
  }

  if (!Object.hasOwn(defs, name)) throw Error('UNKNOWN_TOOL');
  const { pilot, params } = resolvePilotAuth(args, { dataParent, installRoot, verify, persistentReceipt, bootstrapDataDir });
  if (bootstrapDataDir && !persistentReceipt) {
    const coreReady = await ensureActivatedCoreReady({ installRoot, dataDir: bootstrapDataDir, port: pilot.port,config:pilot.config });
    if (!coreReady.ok) {
      throw Error(coreReady.error || `CORE_OFFLINE: Core local indisponível na porta ${pilot.port}`);
    }
  }
  const prevRequire = process.env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE;
  if (persistentReceipt || bootstrapDataDir) process.env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE = '1';
  try {
    const caller = getCachedCaller(pilot);
    const value = await caller.call(name, params);
    if (name === 'get_companion_capabilities') {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            ...value,
            transport: persistentReceipt
              ? 'native_mcp_persistent_project_bridge'
              : bootstrapDataDir
              ? 'native_mcp_activated_project_bridge'
              : 'native_mcp_capability_bridge',
            boundProjectId: pilot.projectId,
            hostWorkspaceIdentity: 'not_verified'
          })
        }]
      };
    }
    return { content: [{ type: 'text', text: JSON.stringify(value) }] };
  } finally {
    if (prevRequire === undefined) delete process.env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE;
    else process.env.MAGICARCHIVE_REQUIRE_VERIFIED_CORE = prevRequire;
  }
}

function initializeInstructions() {
  const receipt = process.env.MAGICARCHIVE_PERSISTENT_RECEIPT;
  const bootstrapData = cleanBootstrapDataDir();
  if (bootstrapData && !receipt) {
    return 'MagicArchive Antigravity MCP gateway (RC6). Start with get_project_activation(workspaceRoot) or prepare_project(expectedProjectId) for the active project. If not yet activated, call request_project_consent(workspaceRoot) and await human confirmation without self-approving or exposing tokens. Once consented_active, call prepare_project({ expectedProjectId, prepareConsentInteraction: true }) to reconcile readiness in one call and proceed naturally with the mission.';
  }
  if (!receipt) return instructions;
  const projectId = publicPinnedProject(receipt);
  if (!projectId) return 'Persistent MagicArchive plugin is not authorized or the package changed. Ask the local user to renew authorization in the installer. Do not guess another project or use any token.';
  return 'MagicArchive persistent MCP, explicitly pinned to ' + projectId + '. Include expectedProjectId: "' + projectId + '" on every call (public identifier, not a credential). This server cannot attest the current host workspace. Confirm the actual open project with the user before work; never use for another project. No tokens in chat. V5.5 Foundation: compact get_foundation_status (<=32 KiB), paginate sections, use queue_foundation_job for heavy operations. Approval and materialization stay local.';
}

function resourcesAvailableNow() {
  if (cleanBootstrapDataDir()) return true;
  return Boolean(publicPinnedProject(process.env.MAGICARCHIVE_PERSISTENT_RECEIPT));
}

export async function dispatchBridgeJsonRpc(m, session = null) {
  if (m.id === undefined) return;
  let result;
  try {
    switch (m.method) {
      case 'initialize': {
        const requestedProtocol = m.params?.protocolVersion ?? '2025-06-18';
        const clientVersion = m.params?.clientInfo?.version ?? null;
        const negotiation=negotiatePortalCapability(m.params);
        const mcpAppSupported=negotiation.supported;
        if(session){session.portalNegotiated=false;session.portalNegotiation=null;}
        const handshake = validateNativeHandshake({
          protocolVersion: requestedProtocol,
          // clientInfo.version identifies the MCP client, not an observed
          // Antigravity executable version. Never compare it to the agy CLI
          // minimum. Protocol support and authorization remain independent.
          hostVersion: null,
          mcpAppSupported,
          installRoot: install,
          activationStatus: resourcesAvailableNow() ? 'consented_active' : 'consent_required'
        });
        if (m.params?.protocolVersion && !handshake.compatible && handshake.discoveryState === 'incompatible_version') {
          return {
            jsonrpc: '2.0',
            id: m.id,
            error: {
              code: -32602,
              message: handshake.issues.map(i => `${i.code}: ${i.message}`).join(' '),
              data: handshake
            }
          };
        }
        const canResources = resourcesAvailableNow() && handshake.portalInteractive;
        if(session){session.portalNegotiated=canResources;session.portalNegotiation=negotiation;}
        result = {
          protocolVersion: handshake.negotiatedProtocolVersion,
          capabilities: { tools: {}, ...(canResources ? { resources: {}, extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } } : {}) },
          serverInfo: {
            name: process.env.MAGICARCHIVE_PERSISTENT_RECEIPT
              ? 'magicarchive-persistent'
              : cleanBootstrapDataDir()
              ? 'magicarchive'
              : 'magicarchive-pilot',
            version
          },
          _meta: {
            magicarchiveDiscovery: {
              discoveryState: handshake.discoveryState,
              uiSurface: handshake.uiSurface,
              portalInteractive: handshake.portalInteractive,
              negotiation,
              clientVersion: typeof clientVersion === 'string' ? clientVersion.slice(0,128) : null,
              hostVersionVerified: false,
              humanAuthorityVerified:false,
              placeboButtonsSuppressed: handshake.placeboButtonsSuppressed,
              issues: handshake.issues
            }
          },
          instructions: initializeInstructions()
        };
        break;
      }
      case 'ping':
        result = {};
        break;
      case 'tools/list':
        result = { tools: bridgeTools().filter(t=>!session||session.portalNegotiated||(!PORTAL_TOOL_NAMES.includes(t.name)&&!APP_ONLY_PORTAL_TOOL_NAMES.includes(t.name)&&!RC6_AUX_TOOL_NAMES.includes(t.name)&&!RC6_APP_ONLY_TOOL_NAMES.includes(t.name)&&!RC6_INLINE_TOOL_NAMES.includes(t.name)&&!RC6_INLINE_APP_ONLY_TOOL_NAMES.includes(t.name))).map(t=>{
          // Inline is the standard UI; use Antigravity entrypoints only when
          // explicitly offered. Retain complete tool schema and resource URI.
          if(!session||!t._meta?.['com.google.antigravity/ui'])return t;
          const {['com.google.antigravity/ui']:google,...meta}=t._meta;
          const entrypoints=google.entrypoints.filter(x=>session.portalNegotiation?.entrypoints.includes(x.type));
          return {...t,_meta:{...meta,...(entrypoints.length?{'com.google.antigravity/ui':{entrypoints}}:{})}};
        }) };
        break;
      case 'resources/list':
        result = { resources: resourcesAvailableNow() && (!session||session.portalNegotiated) ? [portalResource(), rc6AuxPaneResource(), rc6InlineCardResource()] : [] };
        break;
      case 'resources/read':
        if (!resourcesAvailableNow()||(session&&!session.portalNegotiated)) throw Error('PORTAL_CAPABILITY_UNAVAILABLE');
        result = m.params?.uri === RC6_AUX_PANE_URI
          ? readRc6AuxPaneResource()
          : m.params?.uri === RC6_INLINE_CARD_URI
            ? readRc6InlineCardResource()
            : portalRead(m.params?.uri);
        break;
      case 'tools/call':
        try {
          if(session&&!session.portalNegotiated&&(PORTAL_TOOL_NAMES.includes(m.params?.name)||APP_ONLY_PORTAL_TOOL_NAMES.includes(m.params?.name)||RC6_AUX_TOOL_NAMES.includes(m.params?.name)||RC6_APP_ONLY_TOOL_NAMES.includes(m.params?.name)||RC6_INLINE_TOOL_NAMES.includes(m.params?.name)||RC6_INLINE_APP_ONLY_TOOL_NAMES.includes(m.params?.name)))throw Error('PORTAL_CAPABILITY_UNAVAILABLE');
          result = await bridgeCallAsync(m.params?.name, m.params?.arguments);
          if(['request_domain_decision_intent','request_task_authority_intent'].includes(m.params?.name)&&!result.isError){
            // Only a successful, authenticated request can surface a trusted decision.
            const intent=JSON.parse(result.content[0].text);
            const dataDir=cleanBootstrapDataDir();
            if(dataDir&&intent.state==='pending'&&intent.projectId===m.params.arguments.expectedProjectId&&intent.decisionAllowed){
              let dialog;
              try{
                resolveAuthorizedProject(intent.projectId,{dataDir});
                dialog=await launchHumanIntentGui({installRoot:install,dataDir,projectId:intent.projectId,intentId:intent.intentId});
              }catch{dialog={launched:false,reason:'local_window_unavailable'};}
              const info={...intent,dialog,humanAuthorityVerified:false,
                next:dialog.launched?'Aguarde a decisão na janela local.':'Abra Minha atenção na Biblioteca para revisar o pedido.'};
              result={content:[{type:'text',text:JSON.stringify(info)}],structuredContent:info};
            }
          }
          if (
            (m.params?.name === 'rc6_inline_submit_decision' ||
              (m.params?.name === 'rc6_aux_pane_action' && m.params?.arguments?.action === 'submit_interaction')) &&
            !result?.isError &&
            result?.structuredContent?.requiresLocalConfirmation === true &&
            result?.structuredContent?.interaction?.interactionId &&
            result?.structuredContent?.interaction?.projectId
          ) {
            const sc = result.structuredContent;
            const dataDir = cleanBootstrapDataDir();
            if (dataDir && !process.env.NODE_TEST_CONTEXT) {
              let localWin = { launched: false, reason: 'local_window_unavailable' };
              try {
                const pilot = resolveAuthorizedProject(sc.interaction.projectId, { dataDir });
                const opened = await openAuthenticatedUi({
                  dataDir,
                  port: pilot.port,
                  projectId: sc.interaction.projectId,
                  surface: 'confirm-interaction',
                  interactionId: sc.interaction.interactionId
                });
                localWin = {
                  launched: Boolean(opened?.browserOpened),
                  surface: 'confirm-interaction',
                  interactionId: sc.interaction.interactionId
                };
              } catch {
                // Keep persisted awaiting_local_authorization state even if browser open is blocked.
              }
              result = {
                ...result,
                structuredContent: { ...sc, localConfirmationWindow: localWin }
              };
            }
          }
          if(session?.portalNegotiation&&m.params?.name==='get_project_activation'&&result?.structuredContent){
            const summary={...result.structuredContent,portalNegotiation:session.portalNegotiation};
            result={...result,structuredContent:summary,content:[{type:'text',text:JSON.stringify(summary)}]};
          }
        } catch (e) {
          result = { isError: true, content: [{ type: 'text', text: formatMcpErrorText(e, m.params?.name) }], structuredContent:{error:{code:typeof e.code==='string'?e.code:'TOOL_ERROR',message:formatMcpErrorText(e,m.params?.name),retryable:e.retryable===true,correlationId:e.correlationId??null}} };
          const args=m.params?.arguments;
          if(typeof args?.missionId==='string'&&typeof args?.expectedProjectId==='string'
             &&['INVALID_WORK_CONTRACT','REVISION_CONFLICT','INVALID_TRANSITION','STALE_BASELINE','INSUFFICIENT_EVIDENCE','IDEMPOTENCY_CONFLICT','LEASE_EXPIRED','CAPACITY_EXCEEDED'].includes(e.code)
             &&['transition_mission','advance_expedition','checkpoint_expedition','revise_mission_plan','check_mission_criterion','prepare_delegation_handoff','propose_expedition_contribution'].includes(m.params?.name)){
            // Fresh authorized read only. Never replay a possibly committed effect.
            const recovery={repeatEffects:false,read:'get_expedition_desk',brief:true};
            try{
              const fresh=await bridgeCallAsync(recovery.read,{expectedProjectId:args.expectedProjectId,missionId:args.missionId,brief:true});
              const summary=JSON.parse(fresh.content[0].text);
              if(summary.projectId===args.expectedProjectId&&summary.missionId===args.missionId&&summary.action){
                recovery.action=summary.action;
                recovery.revision=summary.revision;
                recovery.digest=summary.digest;
              }
            }catch{/* preserve original error */}
            result.structuredContent.recovery=recovery;
            result.content.push({type:'text',text:JSON.stringify({recovery})});
          }
        }
        break;
      default:
        return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } };
    }
    return { jsonrpc: '2.0', id: m.id, result };
  } catch {
    return { jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'Bridge request failed' } };
  }
}

export function runBridgeStdio() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const session={portalNegotiated:false};
  let serialChain = Promise.resolve();
  const handleLine = async parsed => {
    try {
      const response = await dispatchBridgeJsonRpc(parsed,session);
      if (response) process.stdout.write(JSON.stringify(response) + '\n');
    } catch {
      if (parsed?.id !== undefined) {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: parsed.id, error: { code: -32603, message: 'Bridge request failed' } }) + '\n');
      }
    }
  };
  rl.on('line', line => {
    if (!line.trim()) return;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    if (parsed.method === 'ping') {
      void handleLine(parsed);
      return;
    }
    serialChain = serialChain.then(() => handleLine(parsed));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runBridgeStdio();
