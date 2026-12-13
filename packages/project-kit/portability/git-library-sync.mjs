import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, fail } from '../../domain/commands.mjs';
import { resolveSafeProjectPath, writeAtomicSafe } from '../safe-path.mjs';

export const PORTABLE_LIBRARY_CATEGORIES = Object.freeze([
  'mages',
  'custom-agents',
  'skills',
  'dossiers',
  'contracts',
  'decrees',
  'guardians',
  'knowledge',
  'mission-experiences',
  'memories'
]);

const LIBRARY_PREFIX = 'docs/magicarchive/library/';

const FORBIDDEN_KEY_RE =
  /(?:token|secret|password|credential|cookie|session|privatekey|authheader|runningprocess|localpid)/i;

const SECRET_VALUE_PATTERNS = [
  { name: 'bearer_token', re: /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/ },
  { name: 'github_pat', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/ },
  { name: 'api_key_prefix', re: /\bsk-[A-Za-z0-9]{16,}/ },
  { name: 'aws_access_key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'google_api_key', re: /\bAIza[0-9A-Za-z_-]{20,}/ },
  { name: 'private_key_block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'ma_session_cookie', re: /\bma_session=[a-f0-9]{16,}/i },
  { name: 'private_home_credential_path', re: /(?:[A-Za-z]:\\Users\\[^\\]+|\.ssh|\.gemini\\token|token\.json|credentials\.json)/i }
];

/**
 * Recursively scans exported artifact values AND keys for embedded secrets, tokens,
 * session cookies, private account credentials, or local process state.
 * Never exposes matched secret bytes in findings.
 */
export function scanPortableContent(value, label = 'artifact') {
  const findings = [];

  function walk(node, path) {
    if (node === null || node === undefined) return;
    if (typeof node === 'string') {
      for (const pat of SECRET_VALUE_PATTERNS) {
        if (pat.re.test(node)) {
          findings.push({ path, rule: pat.name });
        }
      }
      return;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], `${path}[${i}]`);
      }
      return;
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        const nextPath = `${path}.${k}`;
        if (FORBIDDEN_KEY_RE.test(k)) {
          findings.push({ path: nextPath, rule: 'forbidden_key_name' });
        }
        walk(v, nextPath);
      }
    }
  }

  walk(value, label);
  return {
    safe: findings.length === 0,
    findings
  };
}

/**
 * Resolves Git Library synchronization policy:
 * - explicit disable respected
 * - new projects enabled by default (transparent)
 * - existing legacy projects without established consent require assisted migration first
 */
export function resolveGitSyncPolicy({ config = {}, isNewProject = false } = {}) {
  if (config?.gitLibrarySync === 'disabled' || config?.gitLibrarySync === false) {
    return { enabled: false, mode: 'disabled_by_user', requiresConsent: false };
  }
  if (config?.gitLibrarySync === 'enabled' || config?.gitLibrarySync === true) {
    return { enabled: true, mode: 'enabled', requiresConsent: false };
  }
  if (isNewProject === true) {
    return { enabled: true, mode: 'enabled_default', requiresConsent: false };
  }
  return { enabled: false, mode: 'migration_required', requiresConsent: true };
}

function stableSortItems(items) {
  if (!Array.isArray(items)) return [];
  return [...items]
    .filter(item => item && typeof item === 'object' && typeof item.id === 'string' && item.id.trim())
    .map(item => ({ ...item, id: item.id.trim() }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function writeIfChanged(root, relPath, text) {
  const { fullPath } = resolveSafeProjectPath(root, relPath, { allowedPrefixes: [LIBRARY_PREFIX] });
  const existing = existsSync(fullPath) ? readFileSync(fullPath, 'utf8') : null;
  if (existing === text) return false;
  writeAtomicSafe(root, relPath, text, { allowedPrefixes: [LIBRARY_PREFIX] });
  return true;
}

/**
 * Exports all 10 portable library categories canonically under docs/magicarchive/library/
 * after deep content inspection and preventive backup. Never runs git commit/push.
 */
export function exportPortableLibrary({
  root,
  dataDir = null,
  projectId,
  portableId = null,
  libraryData = {},
  policy = null,
  confirmMigration = false,
  computerId = 'local'
} = {}) {
  if (!root || !projectId) {
    fail('INVALID_INPUT', 'root and projectId required for portable library export');
  }
  const effectivePolicy = policy ?? resolveGitSyncPolicy({ isNewProject: false });
  if (effectivePolicy.mode === 'disabled_by_user') {
    return { exported: false, reason: 'disabled_by_user', filesWritten: [] };
  }
  if (effectivePolicy.mode === 'migration_required' && confirmMigration !== true) {
    return { exported: false, reason: 'migration_consent_required', filesWritten: [] };
  }

  // Deep content validation across all 10 categories BEFORE any backup or disk write
  const normalizedCategories = {};
  for (const cat of PORTABLE_LIBRARY_CATEGORIES) {
    const sorted = stableSortItems(libraryData?.[cat] ?? []);
    const scan = scanPortableContent(sorted, `library.${cat}`);
    if (!scan.safe) {
      fail(
        'PORTABLE_SECRET_CONTENT_BLOCKED',
        `Portable export blocked: forbidden secret or private state matched rule '${scan.findings[0].rule}' at '${scan.findings[0].path}'`,
        422
      );
    }
    normalizedCategories[cat] = sorted;
  }

  // Preventive backup of existing portable library before overwriting
  let backupPath = null;
  const manifestRel = `${LIBRARY_PREFIX}manifest.json`;
  const { fullPath: existingManifestFull } = resolveSafeProjectPath(root, manifestRel, {
    allowedPrefixes: [LIBRARY_PREFIX]
  });
  if (dataDir && existsSync(existingManifestFull)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = join(dataDir, 'git-library-backups', projectId, stamp);
    mkdirSync(backupPath, { recursive: true });
    copyFileSync(existingManifestFull, join(backupPath, 'manifest.json'));
    for (const cat of PORTABLE_LIBRARY_CATEGORIES) {
      const catRel = `${LIBRARY_PREFIX}${cat}.json`;
      const { fullPath } = resolveSafeProjectPath(root, catRel, { allowedPrefixes: [LIBRARY_PREFIX] });
      if (existsSync(fullPath)) {
        copyFileSync(fullPath, join(backupPath, `${cat}.json`));
      }
    }
  }

  const filesWritten = [];
  const fileDigests = {};
  for (const cat of PORTABLE_LIBRARY_CATEGORIES) {
    const catRel = `${LIBRARY_PREFIX}${cat}.json`;
    const body = {
      schemaVersion: 1,
      category: cat,
      items: normalizedCategories[cat]
    };
    const text = JSON.stringify({ ...body, categoryHash: digest(body) }, null, 2) + '\n';
    fileDigests[catRel] = digest(text);
    if (writeIfChanged(root, catRel, text)) {
      filesWritten.push(catRel);
    }
  }

  const manifestCore = {
    schemaVersion: 1,
    projectId,
    portableId: portableId ?? null,
    originComputer: String(computerId || 'local'),
    categories: [...PORTABLE_LIBRARY_CATEGORIES],
    fileDigests,
    counts: Object.fromEntries(PORTABLE_LIBRARY_CATEGORIES.map(c => [c, normalizedCategories[c].length]))
  };
  const manifest = {
    ...manifestCore,
    manifestHash: digest(manifestCore)
  };
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';
  if (writeIfChanged(root, manifestRel, manifestText)) {
    filesWritten.push(manifestRel);
  }

  return {
    exported: true,
    idempotent: filesWritten.length === 0,
    backupPath,
    manifestPath: manifestRel,
    filesWritten,
    categoriesExported: PORTABLE_LIBRARY_CATEGORIES.length,
    manifest
  };
}

/**
 * Safely reconciles Git-synced portable library artifacts with local state.
 * Never silently overwrites divergent edits created on two different computers.
 */
export function reconcilePortableLibrary({ root, localData = {}, baseHashes = {} } = {}) {
  if (!root) fail('INVALID_INPUT', 'root required for library reconciliation');

  const manifestRel = `${LIBRARY_PREFIX}manifest.json`;
  const { fullPath: manifestFull } = resolveSafeProjectPath(root, manifestRel, {
    allowedPrefixes: [LIBRARY_PREFIX]
  });
  if (!existsSync(manifestFull)) {
    return {
      ok: true,
      hasConflicts: false,
      imported: [],
      updatedFromRemote: [],
      keptLocal: [],
      unchanged: [],
      conflicts: [],
      merged: Object.fromEntries(PORTABLE_LIBRARY_CATEGORIES.map(c => [c, stableSortItems(localData?.[c] ?? [])]))
    };
  }

  const imported = [];
  const updatedFromRemote = [];
  const keptLocal = [];
  const unchanged = [];
  const conflicts = [];
  const merged = {};

  for (const cat of PORTABLE_LIBRARY_CATEGORIES) {
    const catRel = `${LIBRARY_PREFIX}${cat}.json`;
    const { fullPath: catFull } = resolveSafeProjectPath(root, catRel, {
      allowedPrefixes: [LIBRARY_PREFIX]
    });
    const remoteRaw = existsSync(catFull) ? JSON.parse(readFileSync(catFull, 'utf8')) : { items: [] };
    const remoteItems = stableSortItems(remoteRaw.items ?? []);
    const localItems = stableSortItems(localData?.[cat] ?? []);

    // Verify remote pulled content doesn't smuggle prohibited secret patterns
    const scan = scanPortableContent(remoteItems, `remote.${cat}`);
    if (!scan.safe) {
      fail(
        'PORTABLE_SECRET_CONTENT_BLOCKED',
        `Remote library category '${cat}' rejected due to prohibited secret content (${scan.findings[0].rule})`,
        422
      );
    }

    const remoteById = new Map(remoteItems.map(i => [i.id, i]));
    const localById = new Map(localItems.map(i => [i.id, i]));
    const allIds = [...new Set([...remoteById.keys(), ...localById.keys()])].sort();

    const mergedCat = [];
    for (const itemId of allIds) {
      const rItem = remoteById.get(itemId);
      const lItem = localById.get(itemId);
      const baseKey = `${cat}:${itemId}`;
      const baseHash = baseHashes[baseKey] ?? null;

      if (rItem && !lItem) {
        mergedCat.push(rItem);
        imported.push({ category: cat, itemId, hash: digest(rItem) });
      } else if (!rItem && lItem) {
        mergedCat.push(lItem);
        keptLocal.push({ category: cat, itemId, hash: digest(lItem), reason: 'local_only' });
      } else if (rItem && lItem) {
        const rHash = digest(rItem);
        const lHash = digest(lItem);
        if (rHash === lHash) {
          mergedCat.push(lItem);
          unchanged.push({ category: cat, itemId, hash: lHash });
        } else if (baseHash && baseHash === lHash) {
          // Only remote changed since common base
          mergedCat.push(rItem);
          updatedFromRemote.push({ category: cat, itemId, fromHash: lHash, toHash: rHash });
        } else if (baseHash && baseHash === rHash) {
          // Only local changed since common base
          mergedCat.push(lItem);
          keptLocal.push({ category: cat, itemId, hash: lHash, reason: 'remote_unchanged' });
        } else {
          // Divergent edits across two computers -> preserve local & report explicit conflict
          mergedCat.push(lItem);
          conflicts.push({
            category: cat,
            itemId,
            localHash: lHash,
            remoteHash: rHash,
            localItem: lItem,
            remoteItem: rItem,
            resolution: 'pending_human_decision'
          });
        }
      }
    }
    merged[cat] = mergedCat;
  }

  return {
    ok: conflicts.length === 0,
    hasConflicts: conflicts.length > 0,
    imported,
    updatedFromRemote,
    keptLocal,
    unchanged,
    conflicts,
    merged
  };
}
