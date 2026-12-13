import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { digest, fail } from '../domain/commands.mjs';
import { getUnityPortalReadiness, portalProjectFingerprint } from './capabilities.mjs';

const DOC_CANDIDATES = ['README.md', 'AGENTS.md', 'docs/README.md', 'docs/architecture.md'];
const UNITY_VERSION_RE = /\b(?:20\d{2}|6000)\.\d+\.\d+[a-z]\d+\b/g;

function normalizeRealPath(p) {
  const real = realpathSync.native(String(p));
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

/**
 * Inspects standard documentation files read-only to report Unity Editor version drift
 * without ever modifying user documentation.
 */
export function detectUnityDocDivergences(root, actualVersion) {
  if (!root || !actualVersion) return [];
  const divergences = [];
  for (const rel of DOC_CANDIDATES) {
    const full = join(root, ...rel.split('/'));
    if (!existsSync(full)) continue;
    let text = '';
    try {
      text = readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    const matches = [...new Set(text.match(UNITY_VERSION_RE) ?? [])];
    for (const found of matches) {
      if (found !== actualVersion) {
        divergences.push({
          file: rel,
          documentedVersion: found,
          actualVersion
        });
      }
    }
  }
  return divergences;
}

/**
 * Binds running Unity Editor instances cleanly to the active workspace root,
 * isolating foreign instances so builds/tests never target the wrong project.
 */
export function bindUnityEditorInstance({ root, instances = [] } = {}) {
  const targetNorm = normalizeRealPath(root);
  const valid = Array.isArray(instances) ? instances.filter(i => i && typeof i.projectPath === 'string') : [];
  const matches = [];
  const foreignInstances = [];

  for (const inst of valid) {
    let instNorm = null;
    try {
      instNorm = existsSync(inst.projectPath)
        ? normalizeRealPath(inst.projectPath)
        : (process.platform === 'win32' ? inst.projectPath.toLowerCase() : inst.projectPath);
    } catch {
      instNorm = inst.projectPath;
    }
    if (instNorm === targetNorm) {
      matches.push(inst);
    } else {
      foreignInstances.push(inst);
    }
  }

  return {
    matched: matches.length === 1,
    boundInstance: matches.length >= 1 ? matches[0] : null,
    foreignInstances,
    ambiguous: matches.length > 1
  };
}

/**
 * Performs comprehensive, non-blocking Unity inspection for any workspace.
 */
export function inspectUnityEnvironment({ root, runningInstances = [], runner = undefined } = {}) {
  if (!root) fail('INVALID_INPUT', 'Workspace root required for Unity inspection');
  const canonicalRoot = realpathSync.native(root);
  const pvPath = join(canonicalRoot, 'ProjectSettings', 'ProjectVersion.txt');
  const assetsPath = join(canonicalRoot, 'Assets');

  if (!existsSync(pvPath) && !existsSync(assetsPath)) {
    return {
      isUnityProject: false,
      blockingMissions: false,
      status: 'non_unity_workspace',
      mode: 'not_applicable',
      editorVersion: null,
      upmBridgePresent: false,
      docVersionDivergences: [],
      binding: { matched: false, boundInstance: null, foreignInstances: [], ambiguous: false },
      assistedSetupPlan: null
    };
  }

  let editorVersion = null;
  if (existsSync(pvPath)) {
    const pv = readFileSync(pvPath, 'utf8');
    editorVersion = pv.match(/^m_EditorVersion:\s*([\w.+-]{1,64})/m)?.[1] ?? null;
  }

  let upmBridgePresent = false;
  const manifestPath = join(canonicalRoot, 'Packages', 'manifest.json');
  if (existsSync(manifestPath)) {
    try {
      const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
      upmBridgePresent = Boolean(m?.dependencies?.['com.taverna.magicarchive.editor']);
    } catch {}
  }

  const lockfilePresent = existsSync(join(canonicalRoot, 'Temp', 'UnityLockfile'));
  const portalReadiness = getUnityPortalReadiness(canonicalRoot, runner ? { runner } : {});
  const docVersionDivergences = detectUnityDocDivergences(canonicalRoot, editorVersion);
  const binding = bindUnityEditorInstance({ root: canonicalRoot, instances: runningInstances });

  const editorActive = binding.matched || lockfilePresent || portalReadiness.editorConnected;
  const mode = binding.ambiguous
    ? 'ambiguous_multiple_editors'
    : editorActive
      ? 'editor_connected'
      : 'degraded_editor_closed';

  const cliAvailable = portalReadiness.actions?.compile !== 'unavailable' || Boolean(portalReadiness.cliVersion);
  const recommendedSteps = [];
  if (!upmBridgePresent) {
    recommendedSteps.push('Adicionar pacote UPM local com.taverna.magicarchive.editor ao Packages/manifest.json (opcional para ponte direta no Editor).');
  }
  if (!cliAvailable) {
    recommendedSteps.push('Instalar ou expor Unity CLI compatível no PATH para recompilação e testes headless.');
  }
  if (mode === 'degraded_editor_closed') {
    recommendedSteps.push('Modo degradado ativo (Editor fechado): inspeção estática e planejamento disponíveis; abra o Unity Editor neste projeto para PlayMode/ponte ao vivo.');
  }
  if (docVersionDivergences.length) {
    recommendedSteps.push(`Atualizar referência de versão na documentação (${docVersionDivergences.map(d => d.file).join(', ')}) sem alterar o projeto silenciosamente.`);
  }

  return {
    isUnityProject: true,
    blockingMissions: false,
    status: mode,
    mode,
    editorVersion,
    upmBridgePresent,
    lockfilePresent,
    cliAvailable,
    portalReadiness,
    docVersionDivergences,
    binding,
    assistedSetupPlan: {
      needsUpmBridge: !upmBridgePresent,
      needsCli: !cliAvailable,
      needsEditorOpen: mode === 'degraded_editor_closed',
      recommendedSteps
    }
  };
}

/**
 * Authorizes a Unity compile / EditMode / PlayMode operation strictly bound to the
 * canonical workspace root, blocking wrong-project targeting and requiring local confirmation.
 */
export function authorizeUnityOperation({
  root,
  operation,
  targetProjectPath = root,
  runningInstances = [],
  confirm = false,
  runner = undefined
} = {}) {
  if (confirm !== true) {
    fail('LOCAL_CONFIRMATION_REQUIRED', 'Unity operation authorization requires explicit local confirmation', 403);
  }
  if (!['compile', 'editmode', 'playmode'].includes(operation)) {
    fail('INVALID_INPUT', `Unsupported Unity operation: ${String(operation)}`);
  }

  const rootNorm = normalizeRealPath(root);
  const targetNorm = normalizeRealPath(targetProjectPath);
  if (rootNorm !== targetNorm) {
    fail('UNITY_WRONG_PROJECT_BLOCKED', 'Unity operation targets a different project workspace', 403);
  }

  const env = inspectUnityEnvironment({ root, runningInstances, runner });
  if (!env.isUnityProject) {
    fail('NOT_A_UNITY_PROJECT', 'Workspace is not a Unity project', 422);
  }

  const projectRootFingerprint = portalProjectFingerprint(root);
  const receiptPayload = {
    operation,
    projectRootFingerprint,
    editorVersion: env.editorVersion,
    mode: env.mode,
    authorizedAt: new Date().toISOString()
  };

  return {
    authorized: true,
    operation,
    projectRootFingerprint,
    editorVersion: env.editorVersion,
    mode: env.mode,
    boundInstance: env.binding.boundInstance,
    degraded: env.mode === 'degraded_editor_closed',
    receiptHash: digest(receiptPayload)
  };
}
