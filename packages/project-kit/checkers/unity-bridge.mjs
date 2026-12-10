import {acquireManagedUnityExecution} from '../../portal-unity/execution-lock.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { resolveSafeProjectPath } from '../safe-path.mjs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { registerChecker } from './registry.mjs';
import { registerExternalRunner } from './runner.mjs';

export const ALLOWLISTED_BATCH_METHODS = new Set([
  'MagicArchive.Editor.MagicArchiveBatchRunner.RunReferenceScan',
  'MagicArchive.Editor.MagicArchiveBatchRunner.RunSelectedTests'
]);

const UNITY_BINARY_RE = /(?:^|[\\/])unity(?:\.exe)?$/i;
const VALID_REPORT_STATUSES = new Set(['passed', 'failed', 'not_executed', 'infrastructure_error']);

export function readProjectUnityVersion(root) {
  const pv = join(root, 'ProjectSettings', 'ProjectVersion.txt');
  if (!existsSync(pv)) return null;
  const text = readFileSync(pv, 'utf8');
  return text.match(/^m_EditorVersion:\s*([^\r\n]+)/m)?.[1]?.trim() ?? null;
}

export function inspectUnityEnvironment(root, unityPath = process.env.UNITY_EDITOR_PATH ?? null) {
  const projectVersion = readProjectUnityVersion(root);
  const lockfile = existsSync(join(root, 'Temp', 'UnityLockfile'));
  const hasUnityPath = typeof unityPath === 'string' && unityPath.trim().length > 0 && existsSync(unityPath);
  const validBinaryName = hasUnityPath && UNITY_BINARY_RE.test(unityPath.trim());
  const installedPackage = existsSync(join(root, 'Packages', 'com.taverna.magicarchive.editor', 'package.json'))
    || existsSync(join(root, 'Assets', 'MagicArchive', 'Editor', 'MagicArchive.Editor.asmdef'));

  return {
    projectVersion,
    lockfile,
    unityPath: hasUnityPath ? unityPath.trim() : null,
    validBinaryName,
    installedPackage
  };
}

export function checkVersionCompatibility(projectVersion, editorVersion) {
  if (!projectVersion || !editorVersion) return { compatible: true, reason: 'No explicit version mismatch detected' };
  const pMajorMinor = projectVersion.split('.').slice(0, 2).join('.');
  const eMajorMinor = editorVersion.split('.').slice(0, 2).join('.');
  if (pMajorMinor !== eMajorMinor) {
    return {
      compatible: false,
      reason: `Unity major.minor mismatch: project=${projectVersion}, editor=${editorVersion}`
    };
  }
  return { compatible: true, reason: 'Major.minor match' };
}

function spawnAsync(command, args, { timeoutMs, signal }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Unity batchmode cancelled'), { code: 'CHECKER_CANCELLED' }));
      return;
    }
    const allowed=new Set(['path','pathext','systemroot','windir','comspec','home','userprofile','localappdata','appdata','temp','tmp','tmpdir','lang','lc_all','programfiles','programfiles(x86)','programdata','systemdrive','xdg_config_home','xdg_data_home','xdg_cache_home']);
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>allowed.has(k.toLowerCase())));
    const child = spawn(command, args, { env,shell:false,windowsHide:true,stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let cancelled = false;
    let settled = false;
    let grace = null;

    const cleanup = () => {
      clearTimeout(timer);clearTimeout(grace);
      if (signal) signal.removeEventListener('abort', onAbort);
    };

    const terminate=()=>{try{child.kill()}catch{};if(!grace)grace=setTimeout(()=>{if(settled)return;settled=true;cleanup();child.stdout?.destroy();child.stderr?.destroy();child.unref();reject(Object.assign(Error('Unity termination unconfirmed'),{code:'CHECKER_TERMINATION_UNCERTAIN'}));},5000);};
    const onAbort = () => {
      cancelled = true;
      terminate();
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs);

    child.stdout?.on('data', d => {
      if (stdout.length < 200_000) stdout += d;
    });
    child.stderr?.on('data', d => {
      if (stderr.length < 200_000) stderr += d;
    });

    child.on('error', err => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });

    child.on('close', status => {
      if (settled) return;
      settled = true;
      cleanup();
      if (cancelled) {
        reject(Object.assign(new Error('Unity batchmode cancelled'), { code: 'CHECKER_CANCELLED' }));
        return;
      }
      if (timedOut) {
        reject(Object.assign(new Error('Unity batchmode timed out'), { code: 'CHECKER_TIMEOUT' }));
        return;
      }
      resolve({ status, stdout, stderr });
    });
  });
}

export function validateBridgeReport(report,{nonce,checkerId,revision,fingerprint,exitCode}){
 if(!report||report.schemaVersion!==2||report.nonce!==nonce||report.checkerId!==checkerId||report.revision!==revision||report.fingerprint!==fingerprint||report.exitCode!==exitCode||!VALID_REPORT_STATUSES.has(report.status))return false;
 return !(report.status==='passed'&&exitCode!==0||report.status==='failed'&&exitCode===0);
}

export async function runUnityBatchBridge(root, opts = {}) {
  const method = opts.batchMethod ?? opts.def?.defaultMethod ?? 'MagicArchive.Editor.MagicArchiveBatchRunner.RunReferenceScan';
  if (!ALLOWLISTED_BATCH_METHODS.has(method)) {
    throw new Error('Disallowed Unity batchmode method: ' + method);
  }

  if(method.endsWith('.RunSelectedTests')&&(opts.testMode||opts.testFilter)){
    return {status:'not_executed',findings:[],limitations:['Existing UPM runner proves compilation only; Unity Test Runner execution is not implemented by this fallback.']};
  }
  const env = inspectUnityEnvironment(root, opts.unityPath);
  if (!env.projectVersion) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['Not a Unity project (ProjectSettings/ProjectVersion.txt missing).']
    };
  }
  if (env.lockfile) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['Unity Editor is currently open (Temp/UnityLockfile present); run check from open Editor or authorized copy.']
    };
  }
  if (!env.unityPath || !env.validBinaryName) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['Unity Editor executable not configured or unavailable; cannot fabricate Editor verification.']
    };
  }
  const compat = checkVersionCompatibility(env.projectVersion, opts.editorVersion);
  if (!compat.compatible) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: [compat.reason]
    };
  }
  if (opts.authorizedByUserConfig !== true) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['Unity batchmode execution requires persisted user configuration authorization; MCP client flags alone are insufficient.']
    };
  }
  if (opts.allowEditorSideEffects !== true) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['Batchmode Unity execution requires explicit allowEditorSideEffects=true authorization.']
    };
  }
  if (!env.installedPackage && opts.requireInstalledPackage !== false) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['com.taverna.magicarchive.editor package is not installed in the target Unity project.']
    };
  }

  const nonce = randomUUID();
  const checkerId = opts.def?.checkerId ?? 'unity-editor-references';
  const execTag = String(opts.executionId ?? 'run').replace(/[^a-zA-Z0-9_-]/g, '');
  const reportRel = `Temp/magicarchive-report-${execTag}-${nonce}.json`;
  const reportFull = resolveSafeProjectPath(root,reportRel).fullPath;
  if(existsSync(reportFull))throw Error('Unity report path already occupied');
  const timeoutMs = Math.min(120_000, Math.max(50, Number(opts.timeoutMs ?? 60_000)));

  const args = [
    '-batchmode',
    '-nographics',
    '-quit',
    '-projectPath', root,
    '-executeMethod', method,
    '-maReportPath', reportRel,
    '-maNonce', nonce,
    '-maCheckerId', checkerId,
    '-maRevision', String(opts.revision ?? 'unknown'),
    '-maFingerprint', String(opts.fingerprint ?? 'unknown')
  ];
  if (opts.testFilter) args.push('-maTestFilter', String(opts.testFilter));
  if (opts.testMode) args.push('-maTestMode', String(opts.testMode));
  if (opts.includeClosedScenes === true) args.push('-maIncludeClosedScenes', 'true');

  const guard=acquireManagedUnityExecution({root});
  if(!guard.acquired)return {status:'not_executed',findings:[],limitations:['Managed Unity execution unavailable: '+guard.reason+'. No second Editor launched.']};
  let proc;
  try {
    proc = await spawnAsync(env.unityPath, args, { timeoutMs, signal: opts.signal });
  } catch (err) {
    // Preserve any report after uncertain termination; do not unlink unknown files.
    throw err;
  }

  if(proc.status!==null&&!existsSync(join(root,'Temp','UnityLockfile')))guard.release();

  if (!existsSync(reportFull)) {
    return {
      status: 'infrastructure_error',
      findings: [{
        code: 'UNITY_REPORT_MISSING',
        severity: 'error',
        path: reportRel,
        expected: 'Fresh JSON report produced for nonce ' + nonce,
        observed: `Exit code ${proc.status}`,
        suggestion: 'Ensure com.taverna.magicarchive.editor package is installed and writes -maReportPath'
      }],
      limitations: ['Batchmode completed without producing the nonce-bound report artifact.']
    };
  }

  let parsed,bytes;
  try {
    if(resolveSafeProjectPath(root,reportRel,{allowMissingLeaf:false}).fullPath!==reportFull)throw Error('Report path changed');
    const st=lstatSync(reportFull);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>8*1024*1024)throw Error('Unsafe Unity report');
    bytes=readFileSync(reportFull);parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    return {status:'infrastructure_error',findings:[],limitations:['Unity report unreadable or unsafe; preserved for inspection.']};
  }

  if (!validateBridgeReport(parsed,{nonce,checkerId,revision:String(opts.revision ?? 'unknown'),fingerprint:String(opts.fingerprint ?? 'unknown'),exitCode:proc.status})) {
    return {
      status: 'infrastructure_error',
      findings: [{
        code: 'UNITY_REPORT_INVALID_OR_STALE',
        severity: 'error',
        path: reportRel,
        expected: `Valid report schema with nonce=${nonce}`,
        observed: `nonce=${parsed?.nonce ?? 'missing'}, status=${parsed?.status ?? 'missing'}`,
        suggestion: 'Verify Unity runner emits schemaVersion, nonce and status fields'
      }],
      limitations: ['Report rejected due to missing/mismatched nonce or invalid schema.']
    };
  }

  // Coherent exit status validation: exit 0 cannot claim failed; non-zero exit cannot claim passed
  if ((parsed.status === 'passed' && proc.status !== 0) || (parsed.status === 'failed' && proc.status === 0)) {
    return {
      status: 'infrastructure_error',
      findings: [{
        code: 'UNITY_EXIT_STATUS_MISMATCH',
        severity: 'error',
        path: reportRel,
        expected: parsed.status === 'passed' ? 'Exit code 0' : 'Non-zero exit code',
        observed: `status=${parsed.status}, exitCode=${proc.status}`,
        suggestion: 'Ensure MagicArchiveBatchRunner exits with matching process status'
      }],
      limitations: ['Unity process exit status contradicted report status.']
    };
  }

  if(opts.requireIdleCompile===true&&parsed.status==='passed'&&(parsed.compileStateObserved!==true||parsed.editorIdle!==true||parsed.unityVersion!==env.projectVersion))return {status:'not_executed',findings:[],limitations:['Current UPM compile-state observation and exact Unity version required. Update the trusted Editor package.']};
  if(opts.reportSink)opts.reportSink(bytes);
  rmSync(reportFull,{force:true});
  return {
    status: parsed.status,
    findings: Array.isArray(parsed.findings) ? parsed.findings : [],
    limitations: Array.isArray(parsed.limitations) ? parsed.limitations : [],
    ...(parsed.coverage ? { coverage: parsed.coverage } : {}),
    meta: {
      reportHash:createHash('sha256').update(bytes).digest('hex'),exitCode:proc.status,checkerId,nonce: parsed.nonce,
      unityVersion: parsed.unityVersion ?? env.projectVersion,
      revision: parsed.revision ?? opts.revision,
      fingerprint: parsed.fingerprint ?? opts.fingerprint,
      testResultsXmlPath: parsed.testResultsXmlPath ?? null
    }
  };
}

export function registerUnityBridgeCheckers() {
  const defs = [
    {
      checkerId: 'unity-editor-references',
      version: 1,
      description: 'Unity Editor SerializedObject reference and Missing Script inspection.',
      category: 'references',
      applicability: ['Assets/', 'ProjectSettings/'],
      inputSchema: { type: 'object', properties: { scope: { type: 'array' } } },
      allowedRoots: ['Assets', 'ProjectSettings'],
      runner: 'unity:editor-references',
      defaultMethod: 'MagicArchive.Editor.MagicArchiveBatchRunner.RunReferenceScan',
      timeoutMs: 60000,
      sideEffects: 'editor-import-compile',
      requiredCapabilities: ['unity-editor', 'com.taverna.magicarchive.editor'],
      outputSchema: 'magicarchive.checker.result.v1'
    },
    {
      checkerId: 'unity-editor-compile',
      version: 1,
      description: 'Unity Editor script compilation and selected EditMode/PlayMode test execution.',
      category: 'compilation',
      applicability: ['Assets/'],
      inputSchema: { type: 'object', properties: { testFilter: { type: 'string' }, testMode: { type: 'string' } } },
      allowedRoots: ['Assets'],
      runner: 'unity:editor-compile',
      defaultMethod: 'MagicArchive.Editor.MagicArchiveBatchRunner.RunSelectedTests',
      timeoutMs: 120000,
      sideEffects: 'editor-import-compile',
      requiredCapabilities: ['unity-editor'],
      outputSchema: 'magicarchive.checker.result.v1'
    },
    {
      checkerId: 'unity-editor-integration',
      version: 1,
      description: 'Scene/prefab component integration contracts via Unity Editor.',
      category: 'integration',
      applicability: ['Assets/', 'ProjectSettings/'],
      inputSchema: { type: 'object', properties: { scope: { type: 'array' } } },
      allowedRoots: ['Assets', 'ProjectSettings'],
      runner: 'unity:editor-references',
      defaultMethod: 'MagicArchive.Editor.MagicArchiveBatchRunner.RunReferenceScan',
      timeoutMs: 60000,
      sideEffects: 'editor-import-compile',
      requiredCapabilities: ['unity-editor', 'com.taverna.magicarchive.editor'],
      outputSchema: 'magicarchive.checker.result.v1'
    },
    {
      checkerId: 'unity-multiplayer-contracts',
      version: 1,
      description: 'Multiplayer authority/RPC/replication contract adapter (requires project networking tests).',
      category: 'multiplayer',
      applicability: ['Assets/'],
      inputSchema: { type: 'object', properties: {} },
      allowedRoots: ['Assets'],
      runner: 'unity:project-adapter-pending',
      timeoutMs: 30000,
      sideEffects: 'read-only',
      requiredCapabilities: ['unity-editor', 'project-multiplayer-adapter'],
      outputSchema: 'magicarchive.checker.result.v1'
    },
    {
      checkerId: 'unity-performance-budget',
      version: 1,
      description: 'Performance budget & allocation check (requires fixed scenario profiler run).',
      category: 'performance',
      applicability: ['Assets/'],
      inputSchema: { type: 'object', properties: {} },
      allowedRoots: ['Assets'],
      runner: 'unity:project-adapter-pending',
      timeoutMs: 30000,
      sideEffects: 'read-only',
      requiredCapabilities: ['unity-editor', 'profiler-scenario'],
      outputSchema: 'magicarchive.checker.result.v1'
    }
  ];

  for (const d of defs) registerChecker(d);
  registerExternalRunner('unity:editor-references', (root, opts) => runUnityBatchBridge(root, opts));
  registerExternalRunner('unity:editor-compile', (root, opts) => runUnityBatchBridge(root, opts));
  registerExternalRunner('unity:project-adapter-pending', (_root, opts) => ({
    status: 'not_executed',
    findings: [],
    limitations: [`${opts.def.checkerId} requires a real project adapter and hardware/Editor run; not certified statically.`]
  }));
}
