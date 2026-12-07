import { lstatSync, realpathSync, existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { normalizeSafeRelPath } from '../../safe-path.mjs';

export const WRITABLE_AUTHORITY_MODES = new Set(['primary_exclusive', 'explicit_shared', 'read_only']);
export const SCOPE_KINDS = new Set(['runtime', 'editor_tooling', 'shared_infra', 'workspace_hygiene']);

function fail(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}

function globToRegExp(glob, { caseInsensitive = false } = {}) {
  let pat = String(glob ?? '').replaceAll('\\', '/').trim();
  if (pat === '.' || pat === './' || pat === '*' || pat === '**' || pat === '**/*') {
    fail('OWNERSHIP_ROOT_CATCHALL', 'Unrestricted root catch-all "." or "**" is forbidden in OwnershipScope');
  }
  if (pat.startsWith('/') || /^[A-Za-z]:/.test(pat) || pat.includes('..')) {
    fail('OWNERSHIP_PATH_TRAVERSAL', `Unsafe path or traversal in OwnershipScope: ${glob}`);
  }
  if (pat.endsWith('/')) pat = `${pat}**`;
  let re = '^';
  for (let i = 0; i < pat.length; i++) {
    const ch = pat[i];
    if (ch === '*') {
      if (pat[i + 1] === '*') {
        if (pat[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else {
      re += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(re + '$', caseInsensitive ? 'i' : '');
}

function assertNoSymlinkEscape(projectRoot, pattern) {
  if (!projectRoot || !existsSync(projectRoot)) return;
  const staticPrefix = String(pattern).replace(/[*?].*$/, '').replace(/\/+$/, '');
  if (!staticPrefix) return;
  let absRoot;
  try {
    absRoot = realpathSync(resolve(projectRoot));
  } catch {
    return;
  }
  const segments = staticPrefix.split('/').filter(Boolean);
  let cur = absRoot;
  for (const seg of segments) {
    if (seg === '.' || seg === '..') fail('OWNERSHIP_PATH_TRAVERSAL', `Traversal segment forbidden: ${pattern}`);
    cur = join(cur, seg);
    if (!existsSync(cur)) break;
    const st = lstatSync(cur);
    if (st.isSymbolicLink()) fail('OWNERSHIP_SYMLINK_REJECTED', `Symlink/junction forbidden in OwnershipScope: ${pattern}`);
    const realCur = realpathSync(cur);
    if (realCur !== absRoot && !realCur.startsWith(absRoot + sep)) {
      fail('OWNERSHIP_PATH_ESCAPE', `Resolved path escapes project root: ${pattern}`);
    }
  }
}

export function normalizeOwnershipScope(scope, { projectRoot = null } = {}) {
  if (!scope || typeof scope !== 'object' || Array.isArray(scope)) {
    fail('INVALID_OWNERSHIP_SCOPE', 'OwnershipScope must be an object');
  }
  const scopeKind = SCOPE_KINDS.has(scope.scopeKind) ? scope.scopeKind : 'runtime';
  const writableAuthority = WRITABLE_AUTHORITY_MODES.has(scope.writableAuthority)
    ? scope.writableAuthority
    : (scopeKind === 'workspace_hygiene' ? 'read_only' : 'primary_exclusive');

  const primaryOwner = scopeKind === 'workspace_hygiene'
    ? (scope.primaryOwner ?? null)
    : (typeof scope.primaryOwner === 'string' && scope.primaryOwner.trim() ? scope.primaryOwner.trim() : fail('OWNERSHIP_OWNER_REQUIRED', 'primaryOwner is required for non-hygiene scopes'));

  const include = Array.isArray(scope.include) ? scope.include : [];
  const exclude = Array.isArray(scope.exclude) ? scope.exclude : [];
  if (!include.length) fail('OWNERSHIP_EMPTY_INCLUDE', 'OwnershipScope requires at least one include path/glob');

  const normInclude = include.map(raw => {
    const s = String(raw ?? '').replaceAll('\\', '/').trim();
    if (!s || s === '.' || s === './') fail('OWNERSHIP_ROOT_CATCHALL', 'Root "." is forbidden in OwnershipScope.include');
    if (s.includes('*') || s.includes('?')) {
      globToRegExp(s);
      assertNoSymlinkEscape(projectRoot, s);
      return s;
    }
    let clean;
    try {
      clean = normalizeSafeRelPath(s);
    } catch (e) {
      fail('OWNERSHIP_PATH_TRAVERSAL', e.message);
    }
    if (clean === '.') fail('OWNERSHIP_ROOT_CATCHALL', 'Root "." is forbidden in OwnershipScope.include');
    assertNoSymlinkEscape(projectRoot, clean);
    return clean;
  });

  const normExclude = exclude.map(raw => {
    const s = String(raw ?? '').replaceAll('\\', '/').trim();
    if (!s || s === '.') fail('OWNERSHIP_INVALID_EXCLUDE', 'Invalid exclude pattern');
    if (s.includes('*') || s.includes('?')) {
      globToRegExp(s);
      return s;
    }
    return normalizeSafeRelPath(s);
  });

  return {
    schemaVersion: 1,
    systemId: scope.systemId ?? null,
    primaryOwner,
    collaborators: [...new Set((scope.collaborators ?? []).filter(x => typeof x === 'string' && x.trim()))],
    dependsOn: [...new Set((scope.dependsOn ?? []).filter(x => typeof x === 'string' && x.trim()))],
    include: [...new Set(normInclude)],
    exclude: [...new Set(normExclude)],
    writableAuthority,
    scopeKind
  };
}

export function resolveOwnershipUniverse(scope, filesUniverse = [], { platform = process.platform, projectRoot = null } = {}) {
  const norm = normalizeOwnershipScope(scope, { projectRoot });
  const caseInsensitive = platform === 'win32';
  const matchPattern = (pattern, filePath) => {
    const fp = String(filePath).replaceAll('\\', '/');
    if (pattern.includes('*') || pattern.includes('?')) {
      return globToRegExp(pattern, { caseInsensitive }).test(fp);
    }
    const a = caseInsensitive ? fp.toLowerCase() : fp;
    const b = caseInsensitive ? pattern.toLowerCase() : pattern;
    return a === b || a.startsWith(b + '/');
  };

  const resolvedFiles = [];
  for (const f of filesUniverse) {
    const included = norm.include.some(p => matchPattern(p, f));
    if (!included) continue;
    const excluded = norm.exclude.some(p => matchPattern(p, f));
    if (excluded) continue;
    resolvedFiles.push(f);
  }
  return { ...norm, resolvedFiles: resolvedFiles.sort() };
}

export function validateOwnershipScopes(scopes = [], { filesUniverse = [], projectRoot = null, platform = process.platform } = {}) {
  const caseInsensitive = platform === 'win32';
  const resolved = scopes.map(s => resolveOwnershipUniverse(s, filesUniverse, { platform, projectRoot }));
  const writableOwnersByFile = new Map();
  const conflicts = [];

  for (const s of resolved) {
    if (s.writableAuthority === 'read_only' || s.scopeKind === 'workspace_hygiene') continue;
    for (const f of s.resolvedFiles) {
      const key = caseInsensitive ? f.toLowerCase() : f;
      const list = writableOwnersByFile.get(key) ?? [];
      list.push({ file: f, owner: s.primaryOwner, writableAuthority: s.writableAuthority, scopeKind: s.scopeKind });
      writableOwnersByFile.set(key, list);
    }
  }

  for (const [, claims] of writableOwnersByFile.entries()) {
    const distinctOwners = [...new Set(claims.map(c => c.owner))];
    if (distinctOwners.length > 1) {
      const allShared = claims.every(c => c.writableAuthority === 'explicit_shared');
      if (!allShared) {
        conflicts.push({
          code: 'OWNERSHIP_WRITE_CONFLICT',
          file: claims[0].file,
          owners: distinctOwners,
          message: `Multiple exclusive/mixed write owners claim ${claims[0].file}: ${distinctOwners.join(', ')}`
        });
      }
    }
  }

  return {
    valid: conflicts.length === 0,
    resolved,
    conflicts
  };
}
