import {fairOrder,classifyPath,sampleRank} from './sampling.mjs';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, lstatSync, fstatSync, realpathSync, constants, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { randomUUID,createHash } from 'node:crypto';
import {normalizeSafeRelPath,resolveSafeProjectPath} from '../safe-path.mjs';
import {inspectGitHistory} from './git-history.mjs';
import { spawnSync } from 'node:child_process';
import { loadCatalog } from '../importer.mjs';
import { isExcludedRelPath, stale } from '../knowledge.mjs';
import { analyzeProjectEvidence } from './evidence-engine.mjs';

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

const SHADER_EXTS = new Set(['.shader', '.hlsl', '.cginc', '.glsl', '.wgsl']);
const CODE_EXTS = new Set(['.cs', '.ts', '.tsx', '.js', '.mjs', '.cjs', '.py', '.rs', '.go', '.cpp', '.h', '.java', '.gd', ...SHADER_EXTS]);
const DOC_EXTS = new Set(['.md', '.txt', '.rst', '.adoc']);

export function isSensitiveRelPath(relPath) {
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
    const st=lstatSync(p);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>65536)return [];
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
  if(state.replaySamples){
    const rel=relative(state.root,fullPath).split(sep).join('/');
    const sample=state.replaySamples.get(rel);
    if(!sample){state.filesSkippedByBudget++;return null;}
    // Replay reads the exact persisted prefix, once. Verify that the source
    // still has the recorded length and bytes; do not trust metadata alone.
    if(!state.replayCache.has(rel)){
      const saved=state.replaySamples;state.replaySamples=null;
      let content;
      try{content=readBounded(fullPath,state,sample.bytes);}
      finally{state.replaySamples=saved;}
      const observed=state.fileReads[rel];
      if(content===null||!observed||observed.sha256!==sample.sha256||observed.bytes!==sample.bytes||observed.complete!==sample.complete||observed.size!==sample.size)
        throw Error('INVESTIGATION_EVIDENCE_CHANGED: '+rel);
      state.replayCache.set(rel,observed);
    }
    const record=state.replayCache.get(rel),raw=state.replayRaw.get(rel);
    if(!raw)throw Error('INVESTIGATION_REPLAY_MISSING: '+rel);
    const prefix=raw.subarray(0,maxBytesPerFile);
    state.fileReads[rel]={...record,bytes:prefix.length,sha256:createHash('sha256').update(prefix).digest('hex'),complete:prefix.length===record.size};
    return prefix.toString('utf8');
  }
  if (state.totalBytesRead >= state.maxTotalReadBytes) {
    state.budgetExhausted = true;
    state.filesSkippedByBudget++;
    return null;
  }
  let fd = null;
  try {
    const rel=relative(state.root,fullPath).split(sep).join('/');
    const checked=resolveSafeProjectPath(state.root,rel,{allowMissingLeaf:false});
    const st=lstatSync(checked.fullPath);
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1)throw Error('Unsafe file');
    if (st.size === 0) {state.fileReads[rel]={sha256:createHash('sha256').update('').digest('hex'),bytes:0,complete:true,size:0};state.longestReads[rel]=state.fileReads[rel];if(state.replayRaw)state.replayRaw.set(rel,Buffer.alloc(0));state.filesRead++;return '';}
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
    fd = openSync(checked.fullPath,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
    const before=fstatSync(fd);if(before.dev!==st.dev||before.ino!==st.ino||before.size!==st.size)throw Error('File changed');
    const buf = Buffer.allocUnsafe(sliceLen);
    const bytesRead = readSync(fd, buf, 0, sliceLen, 0);
    const after=fstatSync(fd);resolveSafeProjectPath(state.root,rel,{allowMissingLeaf:false});const live=lstatSync(checked.fullPath);
    if(bytesRead!==sliceLen||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs||live.ino!==after.ino||live.dev!==after.dev||live.mtimeMs!==after.mtimeMs||live.ctimeMs!==after.ctimeMs)throw Error('File changed');
    const sample=buf.subarray(0,bytesRead);const text=sample.toString('utf8');if(state.replayRaw)state.replayRaw.set(rel,sample);
    state.fileReads[rel]={sha256:createHash('sha256').update(sample).digest('hex'),bytes:bytesRead,complete:bytesRead===st.size,size:st.size};
    if(!state.longestReads[rel]||state.longestReads[rel].bytes<=bytesRead)state.longestReads[rel]=state.fileReads[rel];
    state.totalBytesRead += bytesRead;
    state.filesRead++;
    if (state.totalBytesRead >= state.maxTotalReadBytes) {
      state.budgetExhausted = true;
    }
    return text;
  } catch {
    state.readErrors++;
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
  const head = spawnSync('git', ['-c', 'core.quotepath=false', '-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
  if (head.status !== 0) {
    return { available: false, branch: null, headCommit: null, recentCommitCount: 0, hotDirectories: [] };
  }
  const branch = spawnSync('git', ['-c', 'core.quotepath=false', '-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
  const log = spawnSync('git', ['-c', 'core.quotepath=false', '-C', root, 'log', '-n', '20', '--name-only', '--pretty=format:%H'], { encoding: 'utf8', timeout: 4000, maxBuffer:512*1024, windowsHide: true });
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
      if(isSensitiveRelPath(trimmed))continue;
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
  // Separate top-level Assets/Editor/ and nested Editor/ folders (P39 / M2)
  if (parts[0] === 'Assets' && parts[1] === 'Editor' && parts.length >= 3) {
    return {
      baseId: 'assets-editor',
      name: 'Assets Editor',
      rootPath: 'Assets/Editor',
      scopeKind: 'editor_tooling',
      runtimeTargetRoot: null
    };
  }
  const editorIdx = parts.findIndex((seg, idx) => idx >= 2 && seg === 'Editor');
  if (editorIdx >= 2) {
    const editorRoot = parts.slice(0, editorIdx + 1).join('/');
    const runtimeRoot = parts.slice(0, editorIdx).join('/');
    const runtimeBase = parts[editorIdx - 1].toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    return {
      baseId: `${runtimeBase}-editor`,
      name: `${parts[editorIdx - 1]} Editor`,
      rootPath: editorRoot,
      scopeKind: 'editor_tooling',
      runtimeTargetRoot: runtimeRoot
    };
  }
  if (parts[0] === 'Assets' && parts.length >= 3) {
    if (['Plugins', 'ThirdParty', 'External', 'Vendor'].includes(parts[1])) {
      return {
        baseId: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[1],
        rootPath: `Assets/${parts[1]}`,
        scopeKind: 'shared_infra'
      };
    }
    if (['Tests', 'EditorTests', 'PlayModeTests'].includes(parts[1])) {
      return {
        baseId: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[1],
        rootPath: `Assets/${parts[1]}`,
        scopeKind: 'shared_infra'
      };
    }
    if (['Scripts', 'Game', 'Piaaria', 'Core', 'Modules', 'Systems', 'Source'].includes(parts[1]) && parts.length >= 4) {
      return {
        baseId: parts[2].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[2],
        rootPath: `Assets/${parts[1]}/${parts[2]}`,
        scopeKind: 'runtime'
      };
    }
    if (!['Resources', 'StreamingAssets', 'Editor', 'Plugins', 'Prefabs', 'Scenes', 'Materials'].includes(parts[1])) {
      return {
        baseId: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: parts[1],
        rootPath: `Assets/${parts[1]}`,
        scopeKind: 'runtime'
      };
    }
  }
  if ((parts[0] === 'packages' || parts[0] === 'apps' || parts[0] === 'src') && parts.length >= 3) {
    return {
      baseId: parts[1].toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
      name: parts[1],
      rootPath: `${parts[0]}/${parts[1]}`,
      scopeKind: 'runtime'
    };
  }
  const rootPath = parts.length >= 3 ? parts.slice(0, 2).join('/') : parts.length === 2 ? parts[0] : '.';
  return {
    baseId: rootPath === '.' ? 'project-root' : rootPath.toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
    name: rootPath === '.' ? 'Project root' : (parts.length >= 3 ? parts[1] : parts[0]),
    rootPath,
    scopeKind: rootPath === '.' ? 'workspace_hygiene' : 'runtime'
  };
}

function loadDiscoveryCache(cacheFile) {
  if (!cacheFile || !existsSync(cacheFile)) return { version: 2, files: {} };
  try {
    const parsed = JSON.parse(readFileSync(cacheFile, 'utf8'));
    if (parsed?.version===3 && parsed.files && typeof parsed.files === 'object') return parsed;
  } catch {
    // ignore corrupt cache
  }
  return { version: 2, files: {} };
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
  const rawScopes=opts.rootScopes??[];
  if(!Array.isArray(rawScopes)||rawScopes.length>128)throw Error('rootScopes must have at most 128 entries');
  const rootScopes=rawScopes.map(scope=>{
    if(!scope||typeof scope!=='object'||Array.isArray(scope)||Object.keys(scope).some(k=>!['path','classification','reason','evidenceRefs','systemName'].includes(k)))throw Error('Invalid root scope');
    if(scope.path==='.')throw Error('Synthetic inventory root "." cannot be a rootScope; omit it and classify actual project-relative child directories.');
    const path=normalizeSafeRelPath(scope.path);
    if(isSensitiveRelPath(path)||!['authored_candidate','external_dependency','unknown','example','generated'].includes(scope.classification)||typeof scope.reason!=='string'||!scope.reason.trim()||scope.reason.length>1000||!Array.isArray(scope.evidenceRefs)||!scope.evidenceRefs.length||scope.evidenceRefs.length>16)throw Error('Root scope requires classification, rationale and evidence');
    const full=resolveSafeProjectPath(root,path,{allowMissingLeaf:false}).fullPath;
    if(!lstatSync(full).isDirectory())throw Error('Root scope must be a directory: '+path);
    const evidenceRefs=scope.evidenceRefs.map(p=>{const rel=normalizeSafeRelPath(p);if(isSensitiveRelPath(rel))throw Error('Unsafe scope evidence');resolveSafeProjectPath(root,rel,{allowMissingLeaf:false});return rel;});
    if(scope.systemName!==undefined&&(scope.classification!=='authored_candidate'||typeof scope.systemName!=='string'||!scope.systemName.trim()||scope.systemName.length>100))throw Error('Only author candidates can declare a systemName');
    return {path,classification:scope.classification,reason:scope.reason,evidenceRefs,...(scope.systemName?{systemName:scope.systemName}:{})};
  }).sort((a,b)=>b.path.length-a.path.length||a.path.localeCompare(b.path));
  if(new Set(rootScopes.map(s=>s.path.toLowerCase())).size!==rootScopes.length)throw Error('Duplicate root scope');
  const scopeFor=p=>rootScopes.find(s=>p===s.path||p.startsWith(s.path+'/'));
  const detect=p=>{
    const scope=scopeFor(p);
    if(scope?.systemName){
      const isEditor=/(?:^|\/)Editor(?:\/|$)/i.test(scope.path)||/(?:^|\/)Editor(?:\/|$)/i.test(p);
      const isShader=SHADER_EXTS.has(extname(p).toLowerCase())||/(?:^|\/)Shaders?(?:\/|$)/i.test(scope.path);
      return {
        rootPath:scope.path,
        baseId:scope.path.toLowerCase().replace(/[^a-z0-9_-]/g,'-'),
        name:scope.systemName,
        scopeKind:isEditor?'editor_tooling':isShader?'shaders_assets':'runtime'
      };
    }
    const det=detectSystemFromPath(p);
    if(det.scopeKind!=='editor_tooling'&&(SHADER_EXTS.has(extname(p).toLowerCase())||/(?:^|\/)Shaders?(?:\/|$)/i.test(det.rootPath))){
      return {...det,scopeKind:'shaders_assets'};
    }
    return det;
  };
  const focusPaths=opts.focusPaths??[];
  if(!Array.isArray(focusPaths)||focusPaths.length>32||focusPaths.some(p=>typeof p!=='string'))throw new Error('focusPaths must be an array of at most 32 project-relative paths');
  for(const path of focusPaths)resolveSafeProjectPath(root,path,{allowMissingLeaf:false});
  const focusRank=path=>focusPaths.some(p=>path===p||path.startsWith(p.replace(/\/$/,'')+'/'))?-1:0;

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
  const maxTotalReadBytes = opts.replayLedger ? Math.min(33554432,Math.max(128,opts.replayLedger.reduce((n,x)=>n+x.bytes,0)*2+131072)) : Math.min(2097152, Math.max(128, Number(opts.maxTotalReadBytes ?? 512000)));

  const state = {
    root, fileReads:Object.create(null),longestReads:Object.create(null),replaySamples:opts.replayLedger?new Map(opts.replayLedger.map(x=>[x.path,x])):null,replayCache:new Map(),replayRaw:opts.replayLedger?new Map():null,readErrors:0,unreadableDirectories:0,excludedCount:0,exclusions:Object.create(null),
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

  const cache = opts.useCache === false ? { version: 3, files: {} } : loadDiscoveryCache(opts.cacheFile);
  const exclude=reason=>{state.excludedCount++;state.exclusions[reason]=(state.exclusions[reason]??0)+1};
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
  const candidates=[]; const externalRoots=[]; const classifications={};
  const maxInventoryEntries=100000; let inventoryEntries=0;
  const stack = [{ dir: root, relDir: '', rules: rootRules }];
  while (stack.length && inventoryEntries < maxInventoryEntries) {
    const cur = stack.shift();
    let entries;
    try {
      entries = readdirSync(cur.dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      state.unreadableDirectories++;continue;
    }
    const localRules = cur.relDir ? [...cur.rules, ...compileGitignoreRules(cur.dir, cur.relDir)] : cur.rules;

    if(cur.relDir && entries.some(d=>/^license(?:\.|$)/i.test(d.name)) && entries.some(d=>d.name==='package.json'||d.name.endsWith('.asmdef')))externalRoots.push(cur.relDir);
    for (const d of entries) {
      if(++inventoryEntries>maxInventoryEntries)break;
      if (d.isSymbolicLink()) {exclude('link');continue;}
      if (d.isDirectory() && IGNORED_DIRS.has(d.name)) {exclude('generated_or_vendor_directory');continue;}
      const full = join(cur.dir, d.name);
      const rel = relative(root, full).split(sep).join('/');
      if (!rel || isSensitiveRelPath(rel)) {exclude('sensitive_or_excluded');continue;}
      // Installed MagicArchive implementation is not game source. Keep its skill
      // definitions discoverable for reuse; do not inspect or own its runtime.
      if (/^\.agents\/\.magicarchive-plugin-(?:stage|backup|install)/i.test(rel)){exclude('magicarchive_managed_infrastructure');continue;}
      if (/^\.agents\/plugins\/magicarchive\//i.test(rel)&&!/^\.agents\/plugins\/magicarchive\/skills(?:\/|$)/i.test(rel)){exclude('magicarchive_managed_infrastructure');continue;}
      const isDir = d.isDirectory();
      if (isGitignored(rel, isDir, localRules)) {exclude('gitignore');continue;}

      if (isDir) {
        stack.push({ dir: full, relDir: rel, rules: localRules });
        continue;
      }
      if (!d.isFile()) continue;
      const ext=extname(d.name).toLowerCase();
      extCounts.set(ext||'(none)',(extCounts.get(ext||'(none)')??0)+1);
      const topDir=rel.split('/').slice(0,2).join('/');
      const ds=dirSummaryMap.get(topDir)??{dir:topDir,files:0};ds.files++;dirSummaryMap.set(topDir,ds);
      if(BINARY_EXTS.has(ext)||ext==='.meta'){exclude('binary_or_unity_serialized_not_inspected');continue;}
      candidates.push(rel);
    }
  }
  const classify=p=>{
    const base=classifyPath(p,externalRoots),scope=scopeFor(p);
    if(!scope||['example','generated','documentation','test'].includes(base.classification))return base;
    return {classification:scope.classification,confidence:'archmage_declared_scope',evidence:[...base.evidence,{kind:'archmage_scope',path:scope.path,reason:scope.reason,evidenceRefs:scope.evidenceRefs}],authorshipVerified:false};
  };
  if(opts.inventoryOnly===true){
    const groups=new Map(),subdomains=new Map();
    for(const p of candidates){
      const rootPath=detect(p)?.rootPath??'.',c=classify(p),g=groups.get(rootPath)??{rootPath,eligibleFiles:0,codeFiles:0,classificationCounts:{},reviewHints:[],reviewHintCount:0,samplePaths:[],childDirectories:Object.create(null)};
      g.eligibleFiles++;if(CODE_EXTS.has(extname(p).toLowerCase()))g.codeFiles++;
      g.classificationCounts[c.classification]=(g.classificationCounts[c.classification]??0)+1;
      if(g.samplePaths.length<8)g.samplePaths.push(p);
      for(const hint of c.evidence.filter(e=>e.requiresReview===true)){g.reviewHintCount++;if(g.reviewHints.length<24)g.reviewHints.push(hint);}
      const tail=rootPath==='.'?p:p.slice(rootPath.length+1);const parts=tail.split('/');
      if(parts.length>1){const k=parts[0];g.childDirectories[k]=(g.childDirectories[k]??0)+1;}
      // Metadata leads, never semantic claims. Show deeper code-bearing directories
      // even when every Unity script belongs to a single physical assembly.
      if(CODE_EXTS.has(extname(p).toLowerCase())&&!['external_dependency','example','generated','test'].includes(c.classification)){
        for(let depth=1;depth<=Math.min(5,parts.length-1);depth++){
          const child=(rootPath==='.'?'':rootPath+'/')+parts.slice(0,depth).join('/');
          const key=rootPath+'\u0000'+child;
          if(!subdomains.has(key))subdomains.set(key,{parentRoot:rootPath,path:child,codeFiles:0,samplePaths:[]});
          const lead=subdomains.get(key);lead.codeFiles++;if(lead.samplePaths.length<4)lead.samplePaths.push(p);
        }
      }
      groups.set(rootPath,g);
    }
    const all=[...groups.values()].sort((a,b)=>b.codeFiles-a.codeFiles||a.rootPath.localeCompare(b.rootPath));
    const hintsByRoot=new Map();
    for(const lead of subdomains.values()){
      const parent=groups.get(lead.parentRoot);
      if(lead.codeFiles<2||lead.codeFiles>=parent.codeFiles)continue;
      const list=hintsByRoot.get(lead.parentRoot)??[];list.push(lead);hintsByRoot.set(lead.parentRoot,list);
    }
    const leadsFor=path=>{const allLeads=hintsByRoot.get(path)??[];const sorted=allLeads.sort((a,b)=>b.codeFiles-a.codeFiles||a.path.localeCompare(b.path)).slice(0,40);return {available:sorted.length>0,items:sorted,total:allLeads.length,truncated:allLeads.length>40,reason:sorted.length>0?null:'no_nested_subdomain_leads_detected',authority:'inventory_metadata_only',instruction:'Inspect evidence and responsibilities before declaring named rootScopes; leads may overlap and are not ownership.'};};
    const topSubdomainLeads=(()=>{const nested=[...subdomains.values()].filter(l=>l.codeFiles>=1&&!l.parentRoot.startsWith('.'));const fallback=nested.length?nested:all.filter(g=>g.rootPath!=='.'&&g.codeFiles>=1).map(g=>({parentRoot:g.rootPath.split('/').slice(0,-1).join('/')||'.',path:g.rootPath,codeFiles:g.codeFiles,samplePaths:g.samplePaths.slice(0,4)}));const sorted=fallback.sort((a,b)=>b.codeFiles-a.codeFiles||a.path.localeCompare(b.path));return {available:sorted.length>0,items:sorted.slice(0,60),total:sorted.length,truncated:sorted.length>60,reason:sorted.length>0?null:'no_subdomain_leads_in_inventory',authority:'inventory_metadata_only'};})();
    const page=Math.max(1,Math.min(10000,Math.floor(Number(opts.page)||1))),pageSize=Math.max(1,Math.min(100,Math.floor(Number(opts.pageSize)||50)));
    return {schemaVersion:1,phase:'inventory_only',classificationRequiresReview:true,inventoryHash:createHash('sha256').update(JSON.stringify({paths:[...candidates].sort(),inventoryEntries,exclusions:state.exclusions,unreadableDirectories:state.unreadableDirectories})).digest('hex'),rootScopes,subdomainLeads:topSubdomainLeads,groups:all.slice((page-1)*pageSize,page*pageSize).map(g=>({...g,subdomainLeads:leadsFor(g.rootPath),childDirectories:Object.entries(g.childDirectories).sort((a,b)=>b[1]-a[1]).slice(0,40).map(([path,files])=>({path,files}))})),pagination:{page,pageSize,total:all.length},completeness:{inventoryEntries,inventoryLimit:maxInventoryEntries,eligibleFiles:candidates.length,exclusions:{count:state.excludedCount,byReason:state.exclusions},unreadableDirectories:state.unreadableDirectories,truncated:inventoryEntries>=maxInventoryEntries||state.unreadableDirectories>0},metrics:{contextBytesRead:0,filesRead:0,durationMs:Date.now()-startedAt}};
  }
  const ordered=fairOrder(candidates,p=>detect(p)?.rootPath??p.split('/')[0],p=>focusRank(p)||sampleRank(classify(p)));
  if(opts.captureLedger){
    const previous=new Set(opts.captureLedger.previousPaths??[]);
    const sources=ordered.filter(p=>{
      const ext=extname(p).toLowerCase(),kind=classify(p).classification;
      return !previous.has(p)&&!['external_dependency','example','generated'].includes(kind)&&
        (CODE_EXTS.has(ext)||DOC_EXTS.has(ext)||['.json','.asmdef','.csproj','.sln','.yaml','.yml','.xml','.toml'].includes(ext));
    });
    for(const p of sources.slice(0,maxFiles)){
      if(state.totalBytesRead>=maxTotalReadBytes)break;
      const ext=extname(p).toLowerCase();
      const limit=p==='ProjectSettings/ProjectVersion.txt'?2048:CODE_EXTS.has(ext)?32768:DOC_EXTS.has(ext)?8192:32768;
      readBounded(join(root,p),state,limit);
    }
    const samples=Object.entries(state.longestReads).map(([path,observation])=>({path,...observation}));
    return {samples,eligibleUnobservedSources:sources.length-samples.length,bytesRead:state.totalBytesRead,readErrors:state.readErrors,readOperations:state.filesRead,inventoryEntries};
  }
  state.maxFilesReached=ordered.length>maxFiles||inventoryEntries>=maxInventoryEntries;
  for(const rel of ordered.slice(0,maxFiles)){
      state.filesScanned++;
      classifications[rel]=classify(rel);
      const ext=extname(rel).toLowerCase(); const d={name:rel.split('/').pop()};
      if(rel.startsWith('.agents/')||rel.startsWith('.agent/')||rel.startsWith('docs/magicarchive/agents/'))agentFiles.push(rel);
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

      if (DOC_EXTS.has(ext) && !rel.startsWith('docs/magicarchive/') && (rel.toLowerCase().includes('readme') || rel.toLowerCase().includes('gdd') || rel.toLowerCase().includes('arch') || rel.startsWith('docs/') || d.name === 'AGENTS.md' || d.name === 'CHANGELOG.md')) {
        docFiles.push(rel);
      }

      if (/\.(test|spec)\.|Tests\//i.test(rel) || rel.startsWith('tests/') || rel.includes('/Tests/')) {
        testFiles.push(rel);
      }

      if (CODE_EXTS.has(ext)) {
        allCodeFiles.push(rel);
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
  const ensureSystem = (rootPath, baseId, name, extra = {}) => {
    if (!systemsByRoot.has(rootPath)) {
      systemsByRoot.set(rootPath, {
        id: baseId,
        baseId,
        name,
        rootPath,
        scopeKind: extra.scopeKind ?? 'runtime',
        runtimeTargetRoot: extra.runtimeTargetRoot ?? null,
        files: [],
        entryPoints: [],
        asmdef: null,
        asmdefReferences: [],
        dependencies: [],
        testFiles: []
      });
    }
    return systemsByRoot.get(rootPath);
  };

  for (const codeRel of allCodeFiles) {
    const det = detect(codeRel);
    if (!det) continue;
    const sys = ensureSystem(det.rootPath, det.baseId, det.name, det);
    sys.files.push(codeRel);
    if (/(?:^|\/)(?:index|main|app|server|bootstrap|controller|manager)\./i.test(codeRel)) {
      sys.entryPoints.push(codeRel);
    }
  }

  for (const tRel of testFiles) {
    const det = detect(tRel);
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
      const det = detect(asmRel) ?? {
        baseId: String(def.name ?? asmRel).toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
        name: def.name ?? asmRel,
        rootPath: fallbackRoot
      };
      const sys = ensureSystem(det.rootPath, det.baseId, det.name, det);
      sys.asmdef = def.name;
      if (def.name) asmdefNameToSystemRoot.set(def.name, sys.rootPath);
      if (Array.isArray(def.references)) {
        for (const r of def.references) {
          if (typeof r === 'string' && !r.startsWith('Unity') && !r.startsWith('GUID:')) {
            sys.asmdefReferences.push(r);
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
  const fileToSystemId = new Map();
  for (const sys of sysList) {
    for (const f of sys.files) {
      fileToSystemId.set(f, sys.id);
    }
  }
  const git = inspectGit(root);
  git.history=inspectGitHistory(root,{allowedPaths:new Set([...allCodeFiles,...docFiles,...configFiles])});
  const inspectedRevision = git.headCommit ?? 'nogit';

  const edges = [];
  for (const r of rawEdges) {
    const targetRoot = asmdefNameToSystemRoot.get(r.toRef);
    const toId = targetRoot && systemsByRoot.has(targetRoot) ? systemsByRoot.get(targetRoot).id : r.toRef;
    const fromSys = systemsByRoot.get(r.fromRoot);
    if (fromSys) {
      fromSys.dependencies.push(toId);
      edges.push({
        from: fromSys.id,
        to: toId,
        kind: 'static_code_dependency',
        legacyKind: r.kind,
        confidence: targetRoot ? 'declared' : 'unresolved',
        resolution: targetRoot ? 'internal' : 'external_unresolved',
        discoveryMethod: 'asmdef_manifest',
        evidence: r.evidence,
        evidenceIds: []
      });
    }
  }

  const evidenceIndex = analyzeProjectEvidence(root, {
    allCodeFiles,
    classifications,
    focusPaths,
    docFiles,
    testFiles,
    systems: sysList,
    fileToSystemId,
    cache,
    nextCacheFiles,
    state,
    readBounded,
    maxBytesPerFile,
    inspectedRevision
  });

  for(const sys of sysList){const classes=sys.files.map(p=>classifications[p]).filter(Boolean);const substantive=classes.filter(c=>!['example','generated','documentation','test'].includes(c.classification));sys.classification=substantive.length&&substantive.every(c=>c.classification==='external_dependency')?'external_dependency':classes.length&&classes.every(c=>c.classification==='example')?'example':classes.length&&classes.every(c=>c.classification==='generated')?'generated':'authored_candidate';sys.classificationEvidence=classes.slice(0,4);}

  // Merge typed edges from semantic/structural evidence engine
  for (const te of evidenceIndex.typedEdges ?? []) {
    const targetSys = sysList.find(s => s.id === te.to);
    const fromSys = sysList.find(s => s.id === te.from);
    if (fromSys && targetSys && te.kind !== 'inferred_unconfirmed') {
      fromSys.dependencies.push(te.to);
    }
    if (!edges.some(e => e.from === te.from && e.to === te.to && e.kind === te.kind && e.symbolTo === te.symbolTo)) {
      edges.push(te);
    }
  }

  // M2: Detect loose-file parent containers (e.g. Assets/*.cs when Assets/Scripts/* exist, or src/*.ts when src/auth/* exist)
  // and classify loose files by observed dependencies, symbols & responsibilities instead of emitting broad catch-all directory scopes.
  const looseFileReassignments = [];
  const runtimeSystemRoots = sysList.filter(s => s.scopeKind !== 'editor_tooling' && s.rootPath && s.rootPath !== '.').map(s => s.rootPath);
  const isStrictAncestorRoot = rp => rp && rp !== '.' && runtimeSystemRoots.some(other => other !== rp && other.startsWith(rp + '/'));
  const childConcreteSystems = sysList.filter(s =>
    s.rootPath !== '.' &&
    !isStrictAncestorRoot(s.rootPath) &&
    !['external_dependency', 'example', 'generated'].includes(s.classification) &&
    s.scopeKind !== 'workspace_hygiene' &&
    s.scopeKind !== 'editor_tooling'
  );
  const tokenSplit = raw => String(raw ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 3 && !['script', 'scripts', 'assets', 'component', 'components', 'manager', 'controller', 'system', 'core', 'base', 'util', 'utils', 'helper', 'data', 'src'].includes(t));

  const sysTokensById = new Map(childConcreteSystems.map(cs => {
    const toks = new Set([
      ...tokenSplit(cs.id),
      ...tokenSplit(cs.name),
      ...tokenSplit(cs.rootPath.split('/').pop()),
      ...(evidenceIndex.symbols ?? []).filter(sym => sym.systemId === cs.id).flatMap(sym => tokenSplit(sym.name))
    ]);
    return [cs.id, toks];
  }));

  const emptyContainersToRemove = new Set();
  for (const parentSys of sysList) {
    if (!isStrictAncestorRoot(parentSys.rootPath)) continue;
    parentSys.looseParentContainer = true;
    parentSys.ownershipMode = 'explicit_files';
    const remainingFiles = [];

    for (const f of parentSys.files) {
      const candidateScores = new Map();
      const candidateReasons = new Map();
      const fileSymbols = (evidenceIndex.symbols ?? []).filter(sym => sym.path === f);
      const isInterfaceOnlySystem = cs => /(?:^|[-/])interfaces?$/i.test(String(cs.id ?? '')) || /(?:^|\/)Interfaces?$/i.test(String(cs.rootPath ?? ''));
      const isInterfaceFile = fileSymbols.length > 0 && fileSymbols.every(sym => sym.kind === 'interface');
      const eligibleTarget = targetId => {
        const cs = childConcreteSystems.find(c => c.id === targetId);
        if (!cs) return false;
        // Never move a concrete behavior/implementation script into an interfaces-only system just because it calls/implements an interface
        if (isInterfaceOnlySystem(cs) && !isInterfaceFile) return false;
        return true;
      };
      const addScore = (targetId, pts, reason) => {
        if (!targetId || targetId === parentSys.id) return;
        if (!eligibleTarget(targetId)) return;
        candidateScores.set(targetId, (candidateScores.get(targetId) ?? 0) + pts);
        const r = candidateReasons.get(targetId) ?? [];
        r.push(reason);
        candidateReasons.set(targetId, r);
      };

      // 1. Observed dependency references originating from this file
      for (const ev of evidenceIndex.evidences ?? []) {
        if (ev.type === 'dependency_reference' && ev.path === f && ev.details?.to) {
          addScore(ev.details.to, 30, `dependency_ref:${ev.details.to}`);
        }
      }
      // 2. Symbols declared in this file referenced by other concrete systems
      const fileSymNames = new Set(fileSymbols.flatMap(sym => [sym.name, sym.qualifiedName].filter(Boolean)));
      for (const ev of evidenceIndex.evidences ?? []) {
        if (ev.type === 'dependency_reference' && ev.details?.from && ev.details.from !== parentSys.id && ev.details?.symbolTo && fileSymNames.has(ev.details.symbolTo)) {
          addScore(ev.details.from, 25, `consumer_ref:${ev.details.from}`);
        }
      }
      // 3. Semantic token affinity between filename/symbols and concrete child systems
      const fileTokens = new Set([
        ...tokenSplit(f.split('/').pop().replace(/\.[^.]+$/, '')),
        ...fileSymbols.flatMap(sym => [
          ...tokenSplit(sym.name),
          ...(sym.baseTypes ?? []).flatMap(tokenSplit),
          ...(sym.interfaces ?? []).flatMap(tokenSplit)
        ])
      ]);
      for (const cs of childConcreteSystems) {
        const csToks = sysTokensById.get(cs.id);
        const hits = [...fileTokens].filter(t => csToks?.has(t));
        if (hits.length) {
          addScore(cs.id, Math.min(24, hits.length * 12), `semantic_tokens:${hits.slice(0, 3).join(',')}`);
        }
      }

      const ranked = [...candidateScores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const best = ranked[0];
      const runnerUp = ranked[1];
      const bestReasonCount = best ? (candidateReasons.get(best[0])?.length ?? 0) : 0;
      const clearWinner = best && best[1] >= 36 && bestReasonCount >= 2 && (!runnerUp || best[1] >= runnerUp[1] * 1.5);

      if (clearWinner) {
        const targetSys = childConcreteSystems.find(c => c.id === best[0]);
        targetSys.files.push(f);
        targetSys.explicitFiles = [...new Set([...(targetSys.explicitFiles ?? []), f])];
        fileToSystemId.set(f, targetSys.id);
        for (const sym of fileSymbols) sym.systemId = targetSys.id;
        for (const c of evidenceIndex.contractCandidates ?? []) {
          if (c.path === f && c.systemId === parentSys.id) c.systemId = targetSys.id;
        }
        looseFileReassignments.push({
          file: f,
          fromSystemId: parentSys.id,
          toSystemId: targetSys.id,
          score: best[1],
          reasons: [...new Set(candidateReasons.get(targetSys.id) ?? [])]
        });
      } else {
        remainingFiles.push(f);
      }
    }

    parentSys.files = remainingFiles;
    parentSys.explicitFiles = [...remainingFiles];
    if (remainingFiles.length === 0) {
      emptyContainersToRemove.add(parentSys.id);
    }
  }

  if (emptyContainersToRemove.size > 0) {
    for (let i = sysList.length - 1; i >= 0; i--) {
      if (emptyContainersToRemove.has(sysList[i].id)) {
        const removedId = sysList[i].id;
        sysList.splice(i, 1);
        for (let j = edges.length - 1; j >= 0; j--) {
          if (edges[j].from === removedId || edges[j].to === removedId) edges.splice(j, 1);
        }
      }
    }
  }

  // Link nested Editor tooling subsystems explicitly to their runtime domain (P39)
  for (const sys of sysList) {
    if (sys.scopeKind === 'editor_tooling' && sys.runtimeTargetRoot && systemsByRoot.has(sys.runtimeTargetRoot)) {
      const runtimeSys = systemsByRoot.get(sys.runtimeTargetRoot);
      if (runtimeSys && runtimeSys.id !== sys.id) {
        if (!edges.some(e => e.from === sys.id && e.to === runtimeSys.id && e.kind === 'editor_tooling_for')) {
          edges.push({
            from: sys.id,
            to: runtimeSys.id,
            kind: 'editor_tooling_for',
            confidence: 'observed_structural',
            verificationLevel: 'observed_static',
            discoveryMethod: 'nested_editor_directory',
            symbolFrom: sys.rootPath,
            symbolTo: runtimeSys.rootPath,
            evidence: sys.sampleFiles?.[0] ?? sys.rootPath,
            evidenceIds: []
          });
        }
      }
    }
  }

  // Reconcile investigation states considering all edges (including .asmdef manifest edges)
  for (const sys of sysList) {
    if (evidenceIndex.systemInvestigationStates?.[sys.id] === 'no_relations_in_scope') {
      if (edges.some(e => e.from === sys.id || e.to === sys.id)) {
        evidenceIndex.systemInvestigationStates[sys.id] = 'complete';
      }
    }
  }
  if (evidenceIndex.investigationState === 'no_relations_in_scope' && edges.length > 0) {
    evidenceIndex.investigationState = Object.values(evidenceIndex.systemInvestigationStates ?? {}).some(s => s === 'partial' || s === 'not_analyzed')
      ? 'partial'
      : 'complete';
  }

  // Merge documented dependencies (from docs mentioning multiple systems or explicit doc cues)
  for (const docInfo of evidenceIndex.docInsights ?? []) {
    if ((docInfo.mentionedSystems ?? []).length >= 2) {
      for (const mSys of docInfo.mentionedSystems) {
        const symMatch = evidenceIndex.evidences.find(e => e.type === 'documentation' && e.path === docInfo.path);
        const evId = symMatch?.id ? [symMatch.id] : [];
        // Attach documented mention metadata without inventing false code edges
        void evId;
      }
    }
  }

  if (opts.cacheFile && opts.useCache !== false) {
    saveDiscoveryCache(opts.cacheFile, { version: 3, updatedAt: new Date().toISOString(), files: nextCacheFiles });
  }

  const docs = docFiles.slice(0, 30).map(rel => {
    const insight = (evidenceIndex.docInsights ?? []).find(d => d.path === rel);
    const content = insight ? null : (readBounded(join(root, rel), state, Math.min(2048, maxBytesPerFile)) ?? '');
    const heading = insight?.headings?.[0]?.text ?? content?.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? rel.split('/').pop();
    return {
      path: rel,
      title: heading,
      kind: rel.toLowerCase().includes('gdd') ? 'gdd' : rel.toLowerCase().includes('readme') ? 'readme' : 'doc',
      bytesSampled: insight ? (insight.headings.length * 40) : Buffer.byteLength(content ?? '', 'utf8'),
      mentionedSystems: insight?.mentionedSystems ?? []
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

  // Enrich each discovered system with symbols, lifecycle hooks, serialized fields, invariants & prioritized sampleFiles
  const systems = sysList.map(s => {
    const sysSymbols = (evidenceIndex.symbols ?? []).filter(sym => sym.systemId === s.id);
    const sysInvariants = (evidenceIndex.contractCandidates ?? []).filter(c => c.systemId === s.id);
    const sysRuntimeInits = (evidenceIndex.evidences ?? []).filter(
      e => e.type === 'runtime_initialization' && s.files.includes(e.path)
    );
    const sysLifecycleHooks = [...new Set(sysSymbols.flatMap(sym => sym.lifecycleHooks ?? []))];
    const sysSerializedFields = sysSymbols.flatMap(sym =>
      (sym.serializedFields ?? []).map(f => ({
        component: sym.name,
        qualifiedComponent: sym.qualifiedName,
        name: f.name,
        type: f.type,
        isCollection: f.isCollection,
        path: sym.path,
        line: f.line
      }))
    );

    const priorityFileSet = new Set([
      ...s.entryPoints,
      ...sysInvariants.map(c => c.path),
      ...sysSymbols.filter(sym => (sym.baseTypes ?? []).length > 0 || (sym.interfaces ?? []).length > 0).map(sym => sym.path),
      ...sysSymbols.filter(sym => (sym.serializedFields ?? []).length > 0).map(sym => sym.path)
    ]);
    const prioritizedSamples = [
      ...priorityFileSet,
      ...s.files.filter(f => !priorityFileSet.has(f))
    ].slice(0, 12);

    return {
      ...s,
      fileCount: s.files.length,
      sampleFiles: prioritizedSamples,
      dependencies: [...new Set(s.dependencies)],
      investigationState: evidenceIndex.systemInvestigationStates?.[s.id] ?? 'not_analyzed',
      coverageAxes: evidenceIndex.systemCoverageAxes?.[s.id] ?? {
        readingState: 'unread',
        semanticUnderstanding: 'none',
        behavioralValidation: 'not_executed',
        operationalValidation: 'not_tested'
      },
      keySymbols: sysSymbols.slice(0, 20).map(sym => ({
        symbolId: sym.symbolId,
        name: sym.name,
        qualifiedName: sym.qualifiedName,
        kind: sym.kind,
        path: sym.path,
        range: sym.range,
        baseTypes: sym.baseTypes,
        interfaces: sym.interfaces
      })),
      lifecycleHooks: sysLifecycleHooks,
      serializedFields: sysSerializedFields.slice(0, 30),
      runtimeInits: sysRuntimeInits.slice(0, 20).map(e => ({
        symbol: e.symbol,
        path: e.path,
        summary: e.summary,
        evidenceId: e.id
      })),
      invariants: sysInvariants.slice(0, 20)
    };
  });

  const truncationReasons = [];
  if (state.maxFilesReached) truncationReasons.push(`maxFiles (${maxFiles}) atingido`);
  if(state.replaySamples){
    // All persisted samples must be revalidated, including files whose
    // extension has no structural parser. No unparsed source is claimed as analyzed.
    for(const [p,sample] of state.replaySamples)if(!state.replayCache.has(p))readBounded(join(root,p),state,sample.bytes);
    if(state.filesSkippedByBudget||[...state.replaySamples.values()].some(s=>!s.complete))truncationReasons.push('Investigação cumulativa ainda possui fontes não lidas ou prefixos parciais.');
  }
  if (state.budgetExhausted) truncationReasons.push(`maxTotalReadBytes (${maxTotalReadBytes}) esgotado`);
  if(state.readErrors||state.unreadableDirectories)truncationReasons.push('Leituras/diretórios indisponíveis: '+state.readErrors+'/'+state.unreadableDirectories);
  if (state.truncatedByFileSize) truncationReasons.push(`arquivo(s) truncado(s) em maxBytesPerFile (${maxBytesPerFile})`);
  const eligibleSet=new Set(candidates);
  const observations=Object.entries(state.longestReads).filter(([path])=>eligibleSet.has(path));
  const outsideInventoryReads=Object.keys(state.longestReads).length-observations.length;
  const candidatesByRoot=new Map(),observationsByRoot=new Map();
  for(const path of candidates){const rootPath=detect(path)?.rootPath;if(rootPath){const list=candidatesByRoot.get(rootPath)??[];list.push(path);candidatesByRoot.set(rootPath,list);}}
  for(const entry of observations){const rootPath=detect(entry[0])?.rootPath;if(rootPath){const list=observationsByRoot.get(rootPath)??[];list.push(entry);observationsByRoot.set(rootPath,list);}}
  const coverage={uniqueFilesRead:observations.length,completeFiles:observations.filter(([,v])=>v.complete).length,partialFiles:observations.filter(([,v])=>!v.complete).length,unreadEligibleFiles:candidates.length-observations.length,outsideInventoryReads,readOperations:state.filesRead,readBytes:state.totalBytesRead,bySystem:systems.map(s=>{const eligible=candidatesByRoot.get(s.rootPath)??[],read=observationsByRoot.get(s.rootPath)??[];return {systemId:s.id,eligibleFiles:eligible.length,selectedFiles:eligible.filter(p=>Object.hasOwn(classifications,p)).length,uniqueFilesRead:read.length,completeFiles:read.filter(([,v])=>v.complete).length,partialFiles:read.filter(([,v])=>!v.complete).length,unreadEligibleFiles:eligible.length-read.length,sampleBytes:read.reduce((n,[,v])=>n+v.bytes,0)};})};
  const completeness = {
    coverage,
    focusPaths, rootScopes, inventoryEntries, inventoryLimit:maxInventoryEntries, eligibleFiles:candidates.length, selectedFiles:state.filesScanned,
    classificationCounts: Object.values(classifications).reduce((a,c)=>(a[c.classification]=(a[c.classification]??0)+1,a),{}),
    truncated: truncationReasons.length > 0,
    truncationReasons,
    filesSkippedByBudget: state.filesSkippedByBudget,
    maxFilesReached: state.maxFilesReached,
    budgetExhausted: state.budgetExhausted,
    truncatedByFileSize: state.truncatedByFileSize,
    totalSystemsDiscovered: systems.length,
    exclusions:{count:state.excludedCount,byReason:state.exclusions},readErrors:state.readErrors,unreadableDirectories:state.unreadableDirectories,
    investigationState: evidenceIndex.investigationState
  };

  const risksAndGaps = [];
  if (completeness.truncated) {
    risksAndGaps.push({
      id: 'gap:partial-discovery',
      severity: 'medium',
      summary: `Inventário parcial: ${truncationReasons.join('; ')}. Use paginação ou aumente limites com cautela.`
    });
  }
  const hasDetectedTestCases = (evidenceIndex.evidences ?? []).some(e => e.type === 'test_case');
  if (systems.length > 0 && testFiles.length === 0 && !hasDetectedTestCases) {
    risksAndGaps.push({
      id: 'gap:no-tests',
      severity: 'medium',
      summary: 'Nenhuma suíte de testes automatizados foi localizada dentro do escopo analisado; não prova ausência de testes.'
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
    if (sys.investigationState === 'partial' || sys.investigationState === 'not_analyzed') {
      risksAndGaps.push({
        id: `gap:investigation:${sys.id}`,
        severity: 'low',
        summary: `Sistema "${sys.name}" com investigação ${sys.investigationState} devido a limites de leitura ou ausência de código analisável.`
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

  const directorySummary = [...dirSummaryMap.values()].sort((a, b) => b.files - a.files).slice(0, 25);
  const workspaceHygieneFiles = Object.entries(classifications)
    .filter(([, c]) => c.scopeKind === 'workspace_hygiene')
    .map(([path]) => path)
    .sort();
  const focusedInvestigationTasks = systems
    .filter(s => ['not_analyzed', 'partial'].includes(s.investigationState) && s.classification !== 'external_dependency')
    .map(s => ({
      taskId: `investigate:${s.id}`,
      systemId: s.id,
      rootPath: s.rootPath,
      investigationState: s.investigationState,
      readingState: s.coverageAxes?.readingState ?? 'unread',
      priority: s.investigationState === 'not_analyzed' ? 'high' : 'medium',
      suggestedFocusPaths: [s.rootPath],
      reason: `System "${s.name}" is ${s.investigationState}; run focused investigation before finalizing guild ownership.`
    }));
  const fullSubdomainLeads = (() => {
    const items = systems
      .filter(s => s.rootPath !== '.' && s.fileCount >= 1)
      .map(s => ({
        parentRoot: s.rootPath.split('/').slice(0, -1).join('/') || '.',
        path: s.rootPath,
        codeFiles: s.fileCount,
        scopeKind: s.scopeKind,
        samplePaths: s.sampleFiles.slice(0, 4)
      }));
    return {
      available: items.length > 0,
      items: items.slice(0, 60),
      total: items.length,
      truncated: items.length > 60,
      reason: items.length > 0 ? null : 'no_subdomain_leads_detected',
      authority: 'inventory_metadata_only'
    };
  })();

  return {
    schemaVersion: 3,
    discoveredAt: new Date().toISOString(),
    projectRoot: root,
    isEmptyProject: state.filesScanned === 0,
    completeness,
    subdomainLeads: fullSubdomainLeads,
    workspaceHygieneFiles,
    focusedInvestigationTasks,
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
      detectedTestCasesCount: (evidenceIndex.evidences ?? []).filter(e => e.type === 'test_case').length,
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
      investigationState: evidenceIndex.investigationState,
      nodes: systems.map(s => ({
        id: s.id,
        label: s.name,
        rootPath: s.rootPath,
        fileCount: s.fileCount,
        investigationState: s.investigationState,
        keySymbols: (s.keySymbols ?? []).slice(0, 8).map(k => k.qualifiedName)
      })),
      edges
    },
    evidenceIndex,
    looseFileReassignments,
    inventory:{schemaVersion:1,coverage:'bounded_read_samples',files:Object.entries(state.longestReads).map(([path,v])=>({path,...v,classification:classifications[path]??classify(path)})),exclusions:state.exclusions,complete:!completeness.truncated},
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
        evidenceStats: report.evidenceIndex?.stats ?? null,
        investigationState: report.evidenceIndex?.investigationState ?? null,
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
    case 'evidence': {
      const start = (page - 1) * pageSize;
      const evidences = report.evidenceIndex?.evidences ?? [];
      return {
        investigationState: report.evidenceIndex?.investigationState ?? 'not_analyzed',
        stats: report.evidenceIndex?.stats ?? null,
        evidences: evidences.slice(start, start + pageSize),
        contractCandidates: report.evidenceIndex?.contractCandidates ?? [],
        page,
        pageSize,
        totalEvidences: evidences.length,
        totalPages: Math.max(1, Math.ceil(evidences.length / pageSize))
      };
    }
    case 'git':
      return { git: report.git };
    case 'risks':
      return { risksAndGaps: report.risksAndGaps, testsAndTools: report.testsAndTools, completeness: report.completeness };
    default:
      return report;
  }
}
