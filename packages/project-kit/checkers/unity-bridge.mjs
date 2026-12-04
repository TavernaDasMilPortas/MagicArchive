import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { registerChecker } from './registry.mjs';
import { registerExternalRunner } from './runner.mjs';

export const ALLOWLISTED_BATCH_METHODS = new Set([
  'MagicArchive.Editor.MagicArchiveBatchRunner.RunReferenceScan',
  'MagicArchive.Editor.MagicArchiveBatchRunner.RunSelectedTests'
]);

const UNITY_BINARY_RE = /(?:^|[\\/])unity(?:\.exe)?$/i;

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

export function runUnityBatchBridge(root, opts = {}) {
  const method = opts.batchMethod ?? opts.def?.defaultMethod ?? 'MagicArchive.Editor.MagicArchiveBatchRunner.RunReferenceScan';
  if (!ALLOWLISTED_BATCH_METHODS.has(method)) {
    throw new Error('Disallowed Unity batchmode method: ' + method);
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
  if (opts.allowEditorSideEffects !== true) {
    return {
      status: 'not_executed',
      findings: [],
      limitations: ['Batchmode Unity execution requires explicit allowEditorSideEffects=true authorization.']
    };
  }

  const reportRel = 'Temp/magicarchive-editor-report.json';
  const reportFull = join(root, reportRel);
  const timeoutMs = Math.min(120_000, Math.max(5_000, Number(opts.timeoutMs ?? 60_000)));
  const proc = spawnSync(
    env.unityPath,
    ['-batchmode', '-nographics', '-quit', '-projectPath', root, '-executeMethod', method, '-maReportPath', reportRel],
    { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 2e6 }
  );

  if (proc.error?.code === 'ETIMEDOUT') {
    throw Object.assign(new Error('Unity batchmode timed out'), { code: 'CHECKER_TIMEOUT' });
  }
  if (!existsSync(reportFull)) {
    return {
      status: 'infrastructure_error',
      findings: [{
        code: 'UNITY_REPORT_MISSING',
        severity: 'error',
        path: reportRel,
        expected: 'JSON report produced by MagicArchiveBatchRunner',
        observed: `Exit code ${proc.status}`,
        suggestion: 'Ensure com.taverna.magicarchive.editor package is installed in project'
      }],
      limitations: ['Batchmode completed without report artifact.']
    };
  }

  const parsed = JSON.parse(readFileSync(reportFull, 'utf8'));
  return {
    status: parsed.status ?? 'infrastructure_error',
    findings: Array.isArray(parsed.findings) ? parsed.findings : [],
    limitations: Array.isArray(parsed.limitations) ? parsed.limitations : []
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
      inputSchema: { type: 'object', properties: { unityPath: { type: 'string' }, allowEditorSideEffects: { type: 'boolean' } } },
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
      inputSchema: { type: 'object', properties: { unityPath: { type: 'string' }, allowEditorSideEffects: { type: 'boolean' } } },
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
      inputSchema: { type: 'object', properties: { unityPath: { type: 'string' }, allowEditorSideEffects: { type: 'boolean' } } },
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
