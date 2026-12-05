import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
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

function loadGitignorePatterns(root) {
  const p = join(root, '.gitignore');
  if (!existsSync(p)) return [];
  try {
    return readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('#') && !l.startsWith('!'));
  } catch {
    return [];
  }
}

function matchesGitignore(relPath, patterns) {
  const norm = relPath.replaceAll('\\', '/');
  const segments = norm.split('/');
  for (const raw of patterns) {
    const pat = raw.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!pat) continue;
    if (pat.startsWith('*.')) {
      if (norm.endsWith(pat.slice(1))) return true;
    } else if (segments.includes(pat) || norm === pat || norm.startsWith(pat + '/')) {
      return true;
    }
  }
  return false;
}

function readBounded(fullPath, state, maxBytesPerFile = 32768) {
  if (state.totalBytesRead >= state.maxTotalReadBytes) return null;
  try {
    const st = statSync(fullPath);
    if (st.size === 0) return '';
    const sliceLen = Math.min(st.size, maxBytesPerFile, state.maxTotalReadBytes - state.totalBytesRead);
    const buf = readFileSync(fullPath);
    const text = buf.subarray(0, sliceLen).toString('utf8');
    state.totalBytesRead += Buffer.byteLength(text, 'utf8');
    state.filesRead++;
    return text;
  } catch {
    return null;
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
        id: parts[2].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[2],
        rootPath: `Assets/${parts[1]}/${parts[2]}`
      };
    }
    if (!['Resources', 'StreamingAssets', 'Editor', 'Plugins', 'Prefabs', 'Scenes', 'Materials'].includes(parts[1])) {
      return { id: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'), name: parts[1], rootPath: `Assets/${parts[1]}` };
    }
  }
  if ((parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'src') && parts.length >= 3) {
    return { id: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'), name: parts[1], rootPath: `${parts[0]}/${parts[1]}` };
  }
  return null;
}

export function discoverProject(root, opts = {}) {
  const startedAt = Date.now();
  const maxFiles = opts.maxFiles ?? 4000;
  const maxBytesPerFile = opts.maxBytesPerFile ?? 32768;
  const state = {
    filesScanned: 0,
    filesRead: 0,
    totalBytesRead: 0,
    maxTotalReadBytes: opts.maxTotalReadBytes ?? 512000
  };

  if (!root || !existsSync(root)) {
    throw new Error('Project root does not exist: ' + root);
  }

  const gitignore = loadGitignorePatterns(root);
  const dirSummaryMap = new Map();
  const extCounts = new Map();
  const allCodeFiles = [];
  const asmdefFiles = [];
  const packageJsonFiles = [];
  const docFiles = [];
  const configFiles = [];
  const testFiles = [];
  const agentFiles = [];

  const stack = [root];
  while (stack.length && state.filesScanned < maxFiles) {
    const cur = stack.pop();
    let entries;
    try {
      entries = readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const d of entries) {
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory() && IGNORED_DIRS.has(d.name)) continue;
      const full = join(cur, d.name);
      const rel = relative(root, full).split(sep).join('/');
      if (!rel || isSensitiveRelPath(rel) || matchesGitignore(rel, gitignore)) continue;

      if (d.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!d.isFile()) continue;
      state.filesScanned++;
      if (state.filesScanned >= maxFiles) break;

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
    const txt = readBounded(unityVerPath, state, 2048);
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

  // Build system clusters and parse dependency edges
  const systemsMap = new Map();
  const ensureSystem = (sysId, name, rootPath) => {
    if (!systemsMap.has(sysId)) {
      systemsMap.set(sysId, {
        id: sysId,
        name,
        rootPath,
        files: [],
        entryPoints: [],
        asmdef: null,
        dependencies: [],
        testFiles: []
      });
    }
    return systemsMap.get(sysId);
  };

  for (const codeRel of allCodeFiles) {
    const det = detectSystemFromPath(codeRel);
    if (!det) continue;
    const sys = ensureSystem(det.id, det.name, det.rootPath);
    sys.files.push(codeRel);
    if (/(?:^|\/)(?:index|main|app|server|bootstrap|controller|manager)\./i.test(codeRel)) {
      sys.entryPoints.push(codeRel);
    }
  }

  for (const tRel of testFiles) {
    const det = detectSystemFromPath(tRel);
    if (det && systemsMap.has(det.id)) {
      systemsMap.get(det.id).testFiles.push(tRel);
    }
  }

  // Parse .asmdef dependencies and C#/JS cross-system references
  const asmdefNameToSystemId = new Map();
  const edges = [];
  for (const asmRel of asmdefFiles) {
    const raw = readBounded(join(root, asmRel), state, maxBytesPerFile);
    if (!raw) continue;
    try {
      const def = JSON.parse(raw);
      const det = detectSystemFromPath(asmRel) ?? {
        id: String(def.name ?? asmRel).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: def.name ?? asmRel,
        rootPath: asmRel.split('/').slice(0, -1).join('/')
      };
      const sys = ensureSystem(det.id, det.name, det.rootPath);
      sys.asmdef = def.name;
      if (def.name) asmdefNameToSystemId.set(def.name, sys.id);
      if (Array.isArray(def.references)) {
        for (const r of def.references) {
          if (typeof r === 'string' && !r.startsWith('Unity') && !r.startsWith('GUID:')) {
            sys.dependencies.push(r);
            edges.push({ from: sys.id, to: r, kind: 'asmdef_reference', evidence: asmRel });
          }
        }
      }
    } catch {
      // ignore invalid asmdef
    }
  }

  // Lightweight bounded scan of code entrypoints for cross-system imports / using
  const sysNames = [...systemsMap.values()];
  for (const sys of sysNames) {
    for (const fileRel of sys.files.slice(0, 6)) {
      const content = readBounded(join(root, fileRel), state, 8192);
      if (!content) continue;
      for (const other of sysNames) {
        if (other.id === sys.id) continue;
        const escaped = other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const refRegex = new RegExp(`(?:using\\s+[^;]*\\b${escaped}\\b|(?:from|import)\\s+['"][^'"]*/${escaped}(?:/|['"]))`, 'i');
        if (refRegex.test(content) && !edges.some(e => e.from === sys.id && e.to === other.id)) {
          sys.dependencies.push(other.id);
          edges.push({ from: sys.id, to: other.id, kind: 'source_import', evidence: fileRel });
        }
      }
    }
  }

  // Normalize asmdef target names to discovered system IDs where matched
  const normalizedEdges = edges.map(e => ({
    ...e,
    to: asmdefNameToSystemId.get(e.to) ?? e.to
  }));

  // Summarize docs (bounded header/snippet only)
  const docs = docFiles.slice(0, 30).map(rel => {
    const content = readBounded(join(root, rel), state, 2048) ?? '';
    const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? rel.split('/').pop();
    return {
      path: rel,
      title: heading,
      kind: rel.toLowerCase().includes('gdd') ? 'gdd' : rel.toLowerCase().includes('readme') ? 'readme' : 'doc',
      bytesSampled: Buffer.byteLength(content, 'utf8')
    };
  });

  // Existing agents, skills, rules, workflows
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

  const systems = [...systemsMap.values()].map(s => ({
    ...s,
    fileCount: s.files.length,
    sampleFiles: s.files.slice(0, 8),
    dependencies: [...new Set(s.dependencies)]
  }));

  const risksAndGaps = [];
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
    schemaVersion: 1,
    discoveredAt: new Date().toISOString(),
    projectRoot: root,
    isEmptyProject: state.filesScanned === 0,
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
      edges: normalizedEdges
    },
    risksAndGaps,
    metrics: {
      filesScanned: state.filesScanned,
      filesRead: state.filesRead,
      contextBytesRead: state.totalBytesRead,
      durationMs: Date.now() - startedAt,
      tokenCountStatus: 'unavailable_not_fabricated'
    }
  };
}

export function getDiscoveryStage(report, stage = 'overview') {
  if (!report) return null;
  switch (stage) {
    case 'overview':
      return {
        isEmptyProject: report.isEmptyProject,
        stack: report.stack,
        directorySummary: report.directorySummary.slice(0, 12),
        systemsCount: report.systems.length,
        docsCount: report.docs.length,
        colmeiaPresent: report.existingAgents.colmeiaPresent,
        metrics: report.metrics
      };
    case 'systems':
      return { systems: report.systems };
    case 'docs':
      return { docs: report.docs, configs: report.configs };
    case 'agents':
      return { existingAgents: report.existingAgents };
    case 'dependencies':
      return { dependencyGraph: report.dependencyGraph };
    case 'git':
      return { git: report.git };
    case 'risks':
      return { risksAndGaps: report.risksAndGaps, testsAndTools: report.testsAndTools };
    default:
      return report;
  }
}
