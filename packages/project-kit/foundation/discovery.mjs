import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { loadCatalog } from '../importer.mjs';
import { isExcludedRelPath, stale } from '../knowledge.mjs';

const IGNORED_DIRS = new Set([
  'Library',
  'Temp',
  'Obj',
  'obj',
  'Build',
  'Builds',
  'Logs',
  'UserSettings',
  'node_modules',
  '.git',
  '.vs',
  '.idea',
  '.gradle',
  '__pycache__',
  'dist',
  'dist-release',
  '.utmp',
  'MemoryCaptures'
]);

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tga', '.psd',
  '.wav', '.mp3', '.ogg', '.mp4', '.mov', '.avi',
  '.fbx', '.obj', '.blend', '.glb', '.gltf', '.prefab', '.unity', '.asset', '.mat',
  '.dll', '.exe', '.so', '.dylib', '.pdb', '.mdb', '.zip', '.7z', '.gz',
  '.sqlite', '.sqlite-wal', '.sqlite-shm', '.db', '.ttf', '.otf', '.woff', '.woff2'
]);

const CODE_EXTS = new Set(['.cs', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.py', '.rs', '.go', '.cpp', '.h', '.java', '.gd']);
const DOC_EXTS = new Set(['.md', '.txt', '.rst', '.adoc']);

function isSensitiveRelPath(relPath) {
  const norm = String(relPath).replaceAll('\\', '/');
  if (isExcludedRelPath(norm)) return true;
  const lower = norm.toLowerCase();
  const base = lower.split('/').pop() ?? '';
  if (base.startsWith('.env')) return true;
  if (/(?:secret|token|credential|password|apikey|api_key|\.pem$|\.key$|\.pfx$)/.test(lower)) return true;
  return false;
}

function globToRegex(pattern) {
  let re = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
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
  return new RegExp(re + '$');
}

function compileGitignoreRules(dirPath, baseRelDir = '') {
  const p = join(dirPath, '.gitignore');
  if (!existsSync(p)) return [];
  let lines = [];
  try {
    lines = readFileSync(p, 'utf8').split(/\r?\n/);
  } catch {
    return [];
  }
  const rules = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const negated = trimmed.startsWith('!');
    let body = negated ? trimmed.slice(1).trim() : trimmed;
    if (!body) continue;
    const dirOnly = body.endsWith('/');
    if (dirOnly) body = body.slice(0, -1);
    const anchored = body.startsWith('/');
    if (anchored) body = body.slice(1);
    if (!body) continue;

    const hasSlash = body.includes('/');
    const basePrefix = baseRelDir ? baseRelDir.replace(/\/$/, '') + '/' : '';
    const fullPat = anchored || hasSlash ? basePrefix + body : (basePrefix ? basePrefix + '**/' + body : '**/' + body);
    const regex = globToRegex(fullPat);
    const subRegex = globToRegex(fullPat + '/**');
    const plainPrefix = fullPat.replace(/\/\*\*$/, '');
    rules.push({
      negated,
      dirOnly,
      anchored: anchored || hasSlash,
      baseRelDir,
      raw: trimmed,
      plainPrefix,
      match(relPath, isDir) {
        if (dirOnly && !isDir) {
          return subRegex.test(relPath);
        }
        return regex.test(relPath) || subRegex.test(relPath);
      }
    });
  }
  return rules;
}

function isGitignored(relPath, isDir, rules) {
  let ignored = false;
  for (const r of rules) {
    if (r.match(relPath, isDir)) {
      ignored = !r.negated;
    }
  }
  if (!ignored) return false;
  // If checking a directory, do not prune traversal if any negation rule could re-include children under relPath
  if (isDir) {
    const prefix = relPath.endsWith('/') ? relPath : relPath + '/';
    if (rules.some(r => r.negated && (r.plainPrefix.startsWith(prefix) || !r.anchored))) {
      return false;
    }
  }
  return true;
}

function readBounded(fullPath, state, maxBytesPerFile = 32768) {
  if (state.totalBytesRead >= state.maxTotalReadBytes) {
    state.budgetExhausted = true;
    state.filesSkippedByBudget++;
    return null;
  }
  let fd = null;
  try {
    const st = statSync(fullPath);
    if (st.size === 0) return '';
    const remaining = state.maxTotalReadBytes - state.totalBytesRead;
    const sliceLen = Math.min(st.size, maxBytesPerFile, remaining);
    if (sliceLen <= 0) {
      state.budgetExhausted = true;
      state.filesSkippedByBudget++;
      return null;
    }
    if (st.size > maxBytesPerFile || st.size > remaining) {
      state.truncatedByFileSize = true;
    }
    fd = openSync(fullPath, 'r');
    const buf = Buffer.allocUnsafe(sliceLen);
    const bytesRead = readSync(fd, buf, 0, sliceLen, 0);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    state.totalBytesRead += bytesRead;
    state.filesRead++;
    if (state.totalBytesRead >= state.maxTotalReadBytes) {
      state.budgetExhausted = true;
    }
    return text;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // ignore close errors
      }
    }
  }
}

function inspectGit(root) {
  if (!existsSync(join(root, '.git'))) {
    return { available: false, branch: null, headCommit: null, recentCommitCount: 0, hotDirectories: [] };
  }
  const head = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 3000 });
  if (head.status !== 0) {
    return { available: false, branch: null, headCommit: null, recentCommitCount: 0, hotDirectories: [] };
  }
  const branch = spawnSync('git', ['-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', timeout: 3000 });
  const log = spawnSync('git', ['-C', root, 'log', '-n', '20', '--name-only', '--pretty=format:%H'], { encoding: 'utf8', timeout: 4000 });
  const dirCounts = new Map();
  let commits = 0;
  if (log.status === 0 && log.stdout) {
    for (const line of log.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^[a-f0-9]{40}$/.test(trimmed)) {
        commits++;
        continue;
      }
      const top = trimmed.split('/').slice(0, 2).join('/');
      if (top) dirCounts.set(top, (dirCounts.get(top) ?? 0) + 1);
    }
  }
  const hotDirectories = [...dirCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([dir, touches]) => ({ dir, touches }));

  return {
    available: true,
    branch: branch.status === 0 ? branch.stdout.trim() : null,
    headCommit: head.stdout.trim(),
    recentCommitCount: commits,
    hotDirectories
  };
}

function detectSystemFromPath(relPath) {
  const norm = relPath.replaceAll('\\', '/');
  const parts = norm.split('/');
  if (parts[0] === 'Assets' && parts.length >= 3) {
    if (['Scripts', 'Game', 'Piaaria', 'Core', 'Modules', 'Systems', 'Source'].includes(parts[1]) && parts.length >= 4) {
      return {
        baseId: parts[2].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[2],
        rootPath: `Assets/${parts[1]}/${parts[2]}`
      };
    }
    if (!['Resources', 'StreamingAssets', 'Editor', 'Plugins', 'Prefabs', 'Scenes', 'Materials'].includes(parts[1])) {
      return {
        baseId: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[1],
        rootPath: `Assets/${parts[1]}`
      };
    }
  }
  if ((parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'src') && parts.length >= 3) {
    return {
      baseId: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
      name: parts[1],
      rootPath: `${parts[0]}/${parts[1]}`
    };
  }
  return null;
}

function loadDiscoveryCache(cacheFile) {
  if (!cacheFile || !existsSync(cacheFile)) return { version: 1, files: {} };
  try {
    const parsed = JSON.parse(readFileSync(cacheFile, 'utf8'));
    if (parsed && typeof parsed.files === 'object') return parsed;
  } catch {
    // ignore corrupt cache
  }
  return { version: 1, files: {} };
}

function saveDiscoveryCache(cacheFile, cacheData) {
  if (!cacheFile) return;
  try {
    mkdirSync(dirname(cacheFile), { recursive: true });
    const tmp = `${cacheFile}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(cacheData, null, 2) + '\n', 'utf8');
    renameSync(tmp, cacheFile);
  } catch {
    // ignore cache write failures
  }
}

export function discoverProject(root, opts = {}) {
  const startedAt = Date.now();

  if (opts.maxFiles !== undefined && (!Number.isFinite(Number(opts.maxFiles)) || Number(opts.maxFiles) < 1)) {
    throw new Error('Invalid discovery budget parameter: maxFiles must be >= 1');
  }
  if (opts.maxBytesPerFile !== undefined && (!Number.isFinite(Number(opts.maxBytesPerFile)) || Number(opts.maxBytesPerFile) < 64)) {
    throw new Error('Invalid discovery budget parameter: maxBytesPerFile must be >= 64');
  }
  if (opts.maxTotalReadBytes !== undefined && (!Number.isFinite(Number(opts.maxTotalReadBytes)) || Number(opts.maxTotalReadBytes) < 128)) {
    throw new Error('Invalid discovery budget parameter: maxTotalReadBytes must be >= 128');
  }

  const maxFiles = Math.min(20000, Math.max(1, Number(opts.maxFiles ?? 4000)));
  const maxBytesPerFile = Math.min(131072, Math.max(64, Number(opts.maxBytesPerFile ?? 32768)));
  const maxTotalReadBytes = Math.min(2097152, Math.max(128, Number(opts.maxTotalReadBytes ?? 512000)));

  const state = {
    filesScanned: 0,
    filesRead: 0,
    totalBytesRead: 0,
    maxTotalReadBytes,
    budgetExhausted: false,
    filesSkippedByBudget: 0,
    truncatedByFileSize: false,
    maxFilesReached: false,
    cacheHits: 0,
    cacheMisses: 0
  };

  if (!root || !existsSync(root)) {
    throw new Error('Project root does not exist: ' + root);
  }

  const cache = opts.useCache === false ? { version: 1, files: {} } : loadDiscoveryCache(opts.cacheFile);
  const nextCacheFiles = {};

  const dirSummaryMap = new Map();
  const extCounts = new Map();
  const allCodeFiles = [];
  const asmdefFiles = [];
  const packageJsonFiles = [];
  const docFiles = [];
  const configFiles = [];
  const testFiles = [];
  const agentFiles = [];

  const rootRules = compileGitignoreRules(root, '');
  const stack = [{ dir: root, relDir: '', rules: rootRules }];
  while (stack.length && state.filesScanned < maxFiles) {
    const cur = stack.pop();
    let entries;
    try {
      entries = readdirSync(cur.dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      continue;
    }
    const localRules = cur.relDir ? [...cur.rules, ...compileGitignoreRules(cur.dir, cur.relDir)] : cur.rules;

    for (const d of entries) {
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory() && IGNORED_DIRS.has(d.name)) continue;
      const full = join(cur.dir, d.name);
      const rel = relative(root, full).split(sep).join('/');
      if (!rel || isSensitiveRelPath(rel)) continue;
      const isDir = d.isDirectory();
      if (isGitignored(rel, isDir, localRules)) continue;

      if (isDir) {
        stack.push({ dir: full, relDir: rel, rules: localRules });
        continue;
      }
      if (!d.isFile()) continue;
      if (state.filesScanned >= maxFiles) {
        state.maxFilesReached = true;
        break;
      }
      state.filesScanned++;

      const ext = extname(d.name).toLowerCase();
      extCounts.set(ext || '(none)', (extCounts.get(ext || '(none)') ?? 0) + 1);

      const topDir = rel.split('/').slice(0, 2).join('/');
      const ds = dirSummaryMap.get(topDir) ?? { dir: topDir, files: 0 };
      ds.files++;
      dirSummaryMap.set(topDir, ds);

      if (rel.startsWith('.agents/') || rel.startsWith('.agent/') || rel.startsWith('docs/magicarchive/agents/')) {
        agentFiles.push(rel);
      }

      if (BINARY_EXTS.has(ext)) continue;

      if (d.name === 'package.json') {
        packageJsonFiles.push(rel);
        configFiles.push(rel);
      } else if (d.name.endsWith('.asmdef')) {
        asmdefFiles.push(rel);
        configFiles.push(rel);
      } else if (
        ['tsconfig.json', 'ProjectVersion.txt', 'manifest.json'].includes(d.name) ||
        rel.startsWith('.github/workflows/') ||
        rel.startsWith('ProjectSettings/')
      ) {
        configFiles.push(rel);
      }

      if (DOC_EXTS.has(ext) && (rel.toLowerCase().includes('readme') || rel.toLowerCase().includes('gdd') || rel.toLowerCase().includes('arch') || rel.startsWith('docs/') || d.name === 'AGENTS.md' || d.name === 'CHANGELOG.md')) {
        docFiles.push(rel);
      }

      if (/\.(test|spec)\.|Tests\//i.test(rel) || rel.startsWith('tests/') || rel.includes('/Tests/')) {
        testFiles.push(rel);
      }

      if (CODE_EXTS.has(ext)) {
        allCodeFiles.push(rel);
      }
    }
    if (stack.length && state.filesScanned >= maxFiles) {
      state.maxFilesReached = true;
      break;
    }
  }

  // Detect engines, languages, frameworks & dependencies
  const languages = new Set();
  for (const [ext, cnt] of extCounts.entries()) {
    if (cnt === 0) continue;
    if (ext === '.cs') languages.add('csharp');
    if (ext === '.ts' || ext === '.tsx') languages.add('typescript');
    if (ext === '.js' || ext === '.mjs' || ext === '.cjs') languages.add('javascript');
    if (ext === '.py') languages.add('python');
    if (ext === '.rs') languages.add('rust');
    if (ext === '.go') languages.add('go');
    if (ext === '.gd') languages.add('gdscript');
  }

  const engines = [];
  const frameworks = new Set();
  const dependencies = [];

  const unityVerPath = join(root, 'ProjectSettings', 'ProjectVersion.txt');
  let unityVersion = null;
  if (existsSync(unityVerPath)) {
    const txt = readBounded(unityVerPath, state, Math.min(2048, maxBytesPerFile));
    unityVersion = txt?.match(/^m_EditorVersion:\s*([^\r\n]+)/m)?.[1]?.trim() ?? 'unknown';
    engines.push({ name: 'unity', version: unityVersion });
  }

  const unityManifestPath = join(root, 'Packages', 'manifest.json');
  if (existsSync(unityManifestPath)) {
    const raw = readBounded(unityManifestPath, state, maxBytesPerFile);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        for (const [dep, ver] of Object.entries(parsed.dependencies ?? {})) {
          dependencies.push({ name: dep, version: String(ver), ecosystem: 'upm' });
          if (dep.includes('netcode')) frameworks.add('netcode-for-gameobjects');
          if (dep.includes('render-pipelines.universal')) frameworks.add('urp');
          if (dep.includes('cinemachine')) frameworks.add('cinemachine');
          if (dep.includes('test-framework')) frameworks.add('unity-test-framework');
        }
      } catch {
        // ignore invalid manifest
      }
    }
  }

  for (const pkgRel of packageJsonFiles.slice(0, 6)) {
    const raw = readBounded(join(root, pkgRel), state, maxBytesPerFile);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (!engines.some(e => e.name === 'node')) {
        engines.push({ name: 'node', version: parsed.engines?.node ?? 'declared' });
      }
      for (const [dep, ver] of Object.entries({ ...(parsed.dependencies ?? {}), ...(parsed.devDependencies ?? {}) })) {
        dependencies.push({ name: dep, version: String(ver), ecosystem: 'npm' });
        if (dep === 'react') frameworks.add('react');
        if (dep === 'vite') frameworks.add('vite');
        if (dep === 'typescript') frameworks.add('typescript');
        if (dep === 'vitest') frameworks.add('vitest');
        if (dep === 'playwright') frameworks.add('playwright');
      }
    } catch {
      // ignore invalid package.json
    }
  }

  // Group systems strictly by rootPath first so homonymous directories across roots never collide
  const systemsByRoot = new Map();
  const ensureSystem = (rootPath, baseId, name) => {
    if (!systemsByRoot.has(rootPath)) {
      systemsByRoot.set(rootPath, {
        id: baseId,
        baseId,
        name,
        rootPath,
        files: [],
        entryPoints: [],
        asmdef: null,
        dependencies: [],
        testFiles: []
      });
    }
    return systemsByRoot.get(rootPath);
  };

  for (const codeRel of allCodeFiles) {
    const det = detectSystemFromPath(codeRel);
    if (!det) continue;
    const sys = ensureSystem(det.rootPath, det.baseId, det.name);
    sys.files.push(codeRel);
    if (/(?:^|\/)(?:index|main|app|server|bootstrap|controller|manager)\./i.test(codeRel)) {
      sys.entryPoints.push(codeRel);
    }
  }

  for (const tRel of testFiles) {
    const det = detectSystemFromPath(tRel);
    if (det && systemsByRoot.has(det.rootPath)) {
      systemsByRoot.get(det.rootPath).testFiles.push(tRel);
    }
  }

  // Parse .asmdef dependencies keyed cleanly by rootPath
  const asmdefNameToSystemRoot = new Map();
  const rawEdges = [];
  for (const asmRel of asmdefFiles) {
    const raw = readBounded(join(root, asmRel), state, maxBytesPerFile);
    if (!raw) continue;
    try {
      const def = JSON.parse(raw);
      const fallbackRoot = asmRel.split('/').slice(0, -1).join('/');
      const det = detectSystemFromPath(asmRel) ?? {
        baseId: String(def.name ?? asmRel).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: def.name ?? asmRel,
        rootPath: fallbackRoot
      };
      const sys = ensureSystem(det.rootPath, det.baseId, det.name);
      sys.asmdef = def.name;
      if (def.name) asmdefNameToSystemRoot.set(def.name, sys.rootPath);
      if (Array.isArray(def.references)) {
        for (const r of def.references) {
          if (typeof r === 'string' && !r.startsWith('Unity') && !r.startsWith('GUID:')) {
            rawEdges.push({ fromRoot: sys.rootPath, toRef: r, kind: 'asmdef_reference', evidence: asmRel });
          }
        }
      }
    } catch {
      // ignore invalid asmdef
    }
  }

  // Disambiguate colliding baseIds across distinct rootPaths
  const countByBaseId = new Map();
  for (const sys of systemsByRoot.values()) {
    countByBaseId.set(sys.baseId, (countByBaseId.get(sys.baseId) ?? 0) + 1);
  }
  for (const sys of systemsByRoot.values()) {
    if ((countByBaseId.get(sys.baseId) ?? 0) > 1) {
      sys.id = sys.rootPath.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^-+|-+$/g, '');
      sys.name = sys.rootPath;
    }
  }

  // Prioritize entrypoints when sampling cross-system references (with optional selective stat cache)
  const sysList = [...systemsByRoot.values()];
  const edges = [];
  for (const r of rawEdges) {
    const targetRoot = asmdefNameToSystemRoot.get(r.toRef);
    const toId = targetRoot && systemsByRoot.has(targetRoot) ? systemsByRoot.get(targetRoot).id : r.toRef;
    const fromSys = systemsByRoot.get(r.fromRoot);
    if (fromSys) {
      fromSys.dependencies.push(toId);
      edges.push({ from: fromSys.id, to: toId, kind: r.kind, evidence: r.evidence });
    }
  }

  for (const sys of sysList) {
    const orderedFiles = [
      ...sys.entryPoints,
      ...sys.files.filter(f => !sys.entryPoints.includes(f))
    ];
    for (const fileRel of orderedFiles.slice(0, 6)) {
      const fullPath = join(root, fileRel);
      let st;
      try {
        st = statSync(fullPath);
      } catch {
        continue;
      }
      const cached = cache.files?.[fileRel];
      let matchedTargetIds = null;
      if (cached && cached.mtimeMs === Math.floor(st.mtimeMs) && cached.size === st.size && Array.isArray(cached.imports)) {
        state.cacheHits++;
        matchedTargetIds = cached.imports;
      } else {
        state.cacheMisses++;
        const content = readBounded(fullPath, state, Math.min(8192, maxBytesPerFile));
        if (content === null) continue;
        matchedTargetIds = [];
        for (const other of sysList) {
          if (other.id === sys.id) continue;
          const shortName = other.name.split('/').pop();
          const escaped = shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const refRegex = new RegExp(`(?:using\\s+[^;]*\\b${escaped}\\b|(?:from|import)\\s+['"][^'"]*/${escaped}(?:/|['"]))`, 'i');
          if (refRegex.test(content)) {
            matchedTargetIds.push(other.id);
          }
        }
      }
      nextCacheFiles[fileRel] = { mtimeMs: Math.floor(st.mtimeMs), size: st.size, imports: matchedTargetIds };

      for (const targetId of matchedTargetIds) {
        if (!edges.some(e => e.from === sys.id && e.to === targetId)) {
          sys.dependencies.push(targetId);
          edges.push({ from: sys.id, to: targetId, kind: 'source_import', evidence: fileRel });
        }
      }
    }
  }

  if (opts.cacheFile && opts.useCache !== false) {
    saveDiscoveryCache(opts.cacheFile, { version: 1, updatedAt: new Date().toISOString(), files: nextCacheFiles });
  }

  const docs = docFiles.slice(0, 30).map(rel => {
    const content = readBounded(join(root, rel), state, Math.min(2048, maxBytesPerFile)) ?? '';
    const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? rel.split('/').pop();
    return {
      path: rel,
      title: heading,
      kind: rel.toLowerCase().includes('gdd') ? 'gdd' : rel.toLowerCase().includes('readme') ? 'readme' : 'doc',
      bytesSampled: Buffer.byteLength(content, 'utf8')
    };
  });

  let catalogInfo = { origin: 'general', agents: [], spells: [], dossiers: [], warnings: [], conflicts: [] };
  try {
    catalogInfo = loadCatalog(root);
  } catch {
    // keep default empty if malformed
  }

  const installedSkills = agentFiles.filter(f => f.endsWith('/SKILL.md'));
  const installedRules = agentFiles.filter(f => f.startsWith('.agents/rules/'));
  const installedWorkflows = agentFiles.filter(f => f.startsWith('.agents/workflows/'));
  const colmeiaPresent = existsSync(join(root, 'docs', 'colmeia', 'catalogo.json'));

  let staleInfo = { dossiers: [], changedFiles: [] };
  try {
    staleInfo = stale(root);
  } catch {
    // ignore if git unavailable
  }

  const systems = sysList.map(s => ({
    ...s,
    fileCount: s.files.length,
    sampleFiles: [...s.entryPoints, ...s.files.filter(f => !s.entryPoints.includes(f))].slice(0, 8),
    dependencies: [...new Set(s.dependencies)]
  }));

  const truncationReasons = [];
  if (state.maxFilesReached) truncationReasons.push(`maxFiles (${maxFiles}) atingido`);
  if (state.budgetExhausted) truncationReasons.push(`maxTotalReadBytes (${maxTotalReadBytes}) esgotado`);
  if (state.truncatedByFileSize) truncationReasons.push(`arquivo(s) truncado(s) em maxBytesPerFile (${maxBytesPerFile})`);
  const completeness = {
    truncated: truncationReasons.length > 0,
    truncationReasons,
    filesSkippedByBudget: state.filesSkippedByBudget,
    maxFilesReached: state.maxFilesReached,
    budgetExhausted: state.budgetExhausted,
    truncatedByFileSize: state.truncatedByFileSize,
    totalSystemsDiscovered: systems.length
  };

  const risksAndGaps = [];
  if (completeness.truncated) {
    risksAndGaps.push({
      id: 'gap:partial-discovery',
      severity: 'medium',
      summary: `Inventário parcial: ${truncationReasons.join('; ')}. Use paginação ou aumente limites com cautela.`
    });
  }
  if (systems.length > 0 && testFiles.length === 0) {
    risksAndGaps.push({
      id: 'gap:no-tests',
      severity: 'medium',
      summary: 'Nenhuma suíte de testes automatizados foi localizada no repositório.'
    });
  }
  for (const sys of systems) {
    const hasDoc = docs.some(d => d.path.toLowerCase().includes(sys.id) || d.title?.toLowerCase().includes(sys.name.toLowerCase()));
    if (!hasDoc && sys.fileCount >= 2) {
      risksAndGaps.push({
        id: `gap:doc:${sys.id}`,
        severity: 'low',
        summary: `Sistema "${sys.name}" (${sys.fileCount} arquivos) ainda não possui dossiê dedicado.`
      });
    }
  }
  for (const sd of staleInfo.dossiers ?? []) {
    if (sd.needsReview) {
      risksAndGaps.push({
        id: `gap:stale:${sd.id}`,
        severity: 'medium',
        summary: `Dossiê ${sd.path} marcado para revisão após alterações em caminhos associados.`
      });
    }
  }

  const git = inspectGit(root);
  const directorySummary = [...dirSummaryMap.values()].sort((a, b) => b.files - a.files).slice(0, 25);

  return {
    schemaVersion: 2,
    discoveredAt: new Date().toISOString(),
    projectRoot: root,
    isEmptyProject: state.filesScanned === 0,
    completeness,
    stack: {
      languages: [...languages],
      engines,
      frameworks: [...frameworks],
      dependencies: dependencies.slice(0, 60)
    },
    directorySummary,
    systems,
    docs,
    configs: configFiles.slice(0, 40),
    testsAndTools: {
      testFilesCount: testFiles.length,
      sampleTests: testFiles.slice(0, 15),
      hasCiWorkflows: configFiles.some(c => c.startsWith('.github/workflows/'))
    },
    existingAgents: {
      colmeiaPresent,
      catalogOrigin: catalogInfo.origin,
      catalogAgents: catalogInfo.agents.filter(a => a.scope === 'project'),
      installedSkills,
      installedRules,
      installedWorkflows,
      agentConfigFiles: agentFiles
    },
    git,
    dependencyGraph: {
      nodes: systems.map(s => ({ id: s.id, label: s.name, rootPath: s.rootPath, fileCount: s.fileCount })),
      edges
    },
    risksAndGaps,
    metrics: {
      filesScanned: state.filesScanned,
      filesRead: state.filesRead,
      contextBytesRead: state.totalBytesRead,
      filesSkippedByBudget: state.filesSkippedByBudget,
      cacheHits: state.cacheHits,
      cacheMisses: state.cacheMisses,
      durationMs: Date.now() - startedAt,
      tokenCountStatus: 'unavailable_not_fabricated'
    }
  };
}

export function getDiscoveryStage(report, stage = 'overview', opts = {}) {
  if (!report) return null;
  const page = Math.max(1, Number(opts.page ?? 1) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(opts.pageSize ?? 20) || 20));

  switch (stage) {
    case 'overview':
      return {
        isEmptyProject: report.isEmptyProject,
        completeness: report.completeness,
        stack: report.stack,
        directorySummary: report.directorySummary.slice(0, 12),
        systemsCount: report.systems.length,
        docsCount: report.docs.length,
        colmeiaPresent: report.existingAgents.colmeiaPresent,
        metrics: report.metrics
      };
    case 'systems': {
      const start = (page - 1) * pageSize;
      const sliced = report.systems.slice(start, start + pageSize);
      return {
        systems: sliced,
        page,
        pageSize,
        totalSystems: report.systems.length,
        totalPages: Math.max(1, Math.ceil(report.systems.length / pageSize)),
        completeness: report.completeness
      };
    }
    case 'docs':
      return { docs: report.docs, configs: report.configs };
    case 'agents':
      return { existingAgents: report.existingAgents };
    case 'dependencies':
      return { dependencyGraph: report.dependencyGraph };
    case 'git':
      return { git: report.git };
    case 'risks':
      return { risksAndGaps: report.risksAndGaps, testsAndTools: report.testsAndTools, completeness: report.completeness };
    default:
      return report;
  }
}
