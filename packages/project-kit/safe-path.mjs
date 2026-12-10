import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

export function normalizeSafeRelPath(relPath) {
  if (typeof relPath !== 'string' || !relPath.trim() || relPath!==relPath.trim() || relPath.includes('\0')) {
    const err = new Error(`Invalid relative path: ${relPath}`);
    err.code = 'UNSAFE_PATH';
    throw err;
  }
  const norm = relPath.trim().replaceAll('\\', '/').replace(/^\.\//, '');
  if (!norm || norm.startsWith('/') || norm.startsWith('//') || /^[a-zA-Z]:/.test(norm)) {
    const err = new Error(`Absolute path not allowed: ${relPath}`);
    err.code = 'UNSAFE_PATH';
    throw err;
  }
  const segs = norm.split('/').filter(Boolean);
  if (
    !segs.length ||
    segs.some(
      s =>
        s === '.' ||
        s === '..' ||
        /[<>:"|?*%\x00-\x1f\x7f]/.test(s) ||
        /[ .]$/.test(s) ||
        /~[1-9]\d*(?:\.|$)/.test(s) ||
        /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s)
    )
  ) {
    const err = new Error(`Path traversal segment not allowed: ${relPath}`);
    err.code = 'UNSAFE_PATH';
    throw err;
  }
  return segs.join('/');
}

function assertNotSymlinkOrOutside(candidatePath, rootReal, originalRel) {
  let st = null;
  try {
    st = lstatSync(candidatePath);
  } catch (err) {
    if (err?.code === 'ENOENT') return false;
    throw err;
  }
  if (st.isSymbolicLink()) {
    const err = new Error(`Symbolic link / junction blocked at path segment: ${originalRel}`);
    err.code = 'SYMLINK_ESCAPE';
    throw err;
  }
  const real = realpathSync(candidatePath);
  if (real !== rootReal && !real.startsWith(rootReal + sep)) {
    const err = new Error(`Canonical path escapes project root: ${originalRel}`);
    err.code = 'PATH_ESCAPE';
    throw err;
  }
  return true;
}

export function resolveSafeProjectPath(projectRoot, relPath, opts = {}) {
  const norm = normalizeSafeRelPath(relPath);
  const caseFold = opts.caseInsensitive ?? process.platform === 'win32';
  const fold = s => (caseFold ? s.toLowerCase() : s);
  if (Array.isArray(opts.allowedPrefixes) && opts.allowedPrefixes.length > 0) {
    const fn = fold(norm);
    if (!opts.allowedPrefixes.some(p => {
      const fp = fold(p.replace(/\/+$/, ''));
      return fn === fp || fn.startsWith(fp + '/');
    })) {
      const err = new Error(`Path outside allowed prefixes (${opts.allowedPrefixes.join(', ')}): ${norm}`);
      err.code = 'PREFIX_DENIED';
      throw err;
    }
  }

  const rootReal = realpathSync(projectRoot);
  const full = resolve(rootReal, norm);
  if (full !== rootReal && !full.startsWith(rootReal + sep)) {
    const err = new Error(`Target path escapes project root: ${norm}`);
    err.code = 'PATH_ESCAPE';
    throw err;
  }

  const parts = relative(rootReal, full).split(sep).filter(Boolean);
  let cur = rootReal;
  for (const part of parts) {
    cur = join(cur, part);
    assertNotSymlinkOrOutside(cur, rootReal, norm);
  }

  if (opts.allowMissingLeaf === false && !existsSync(full)) {
    const err = new Error(`Required path does not exist: ${norm}`);
    err.code = 'ENOENT';
    throw err;
  }

  return {
    rootReal,
    fullPath: full,
    normalizedRel: norm
  };
}

export function ensureSafeDirectory(projectRoot, relDir, opts = {}) {
  const norm = normalizeSafeRelPath(relDir);
  if (Array.isArray(opts.allowedPrefixes) && opts.allowedPrefixes.length > 0) {
    const dirWithSlash = norm + '/';
    if (!opts.allowedPrefixes.some(p => dirWithSlash.startsWith(p.replace(/\/+$/, '') + '/') || (p.replace(/\/+$/, '') + '/').startsWith(dirWithSlash))) {
      const err = new Error(`Directory outside allowed prefixes: ${norm}`);
      err.code = 'PREFIX_DENIED';
      throw err;
    }
  }
  const rootReal = realpathSync(projectRoot);
  const segs = norm.split('/');
  let cur = rootReal;
  for (const seg of segs) {
    cur = join(cur, seg);
    const exists = assertNotSymlinkOrOutside(cur, rootReal, norm);
    if (!exists) {
      mkdirSync(cur);
      assertNotSymlinkOrOutside(cur, rootReal, norm);
    }
  }
  return cur;
}

export function writeAtomicSafe(projectRoot, relPath, content, opts = {}) {
  const { fullPath, normalizedRel } = resolveSafeProjectPath(projectRoot, relPath, opts);
  const parentRel = dirname(normalizedRel).replaceAll('\\', '/');
  if (parentRel && parentRel !== '.') {
    ensureSafeDirectory(projectRoot, parentRel, opts);
  }
  // Re-validate full chain immediately before writing
  resolveSafeProjectPath(projectRoot, normalizedRel, opts);
  const tmp = fullPath + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, content, typeof content === 'string' ? 'utf8' : undefined);
  renameSync(tmp, fullPath);
  return fullPath;
}

export function validateSafeBatchPaths(projectRoot, relPaths = [], opts = {}) {
  if (!Array.isArray(relPaths) || relPaths.length === 0) {
    const err = new Error('relPaths must be a non-empty array');
    err.code = 'UNSAFE_PATH';
    throw err;
  }
  const seen = new Set();
  const resolved = [];
  for (const raw of relPaths) {
    const res = resolveSafeProjectPath(projectRoot, raw, opts);
    const key = res.normalizedRel.toLowerCase();
    if (seen.has(key)) {
      const err = new Error(`Duplicate canonical path collision: ${res.normalizedRel}`);
      err.code = 'PATH_COLLISION';
      throw err;
    }
    seen.add(key);
    resolved.push(res);
  }
  return resolved;
}
