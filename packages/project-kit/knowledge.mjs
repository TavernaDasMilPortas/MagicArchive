import { readFileSync, readdirSync, statSync, realpathSync, existsSync, writeFileSync, mkdirSync, lstatSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { hash, id } from '../domain/index.mjs';
import {resolveSafeProjectPath,ensureSafeDirectory,writeAtomicSafe} from './safe-path.mjs';
import { readCompetency, searchCompetencies } from './grimoires/registry.mjs';

const SECRET_FILE_RE = /^(?:\.env|mcp[_-]?config|credentials?|secrets?|tokens?)(?:[._-]|$)|\.(?:pem|key|pfx|p12)$/i;
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'Library', 'Temp', 'obj', 'Logs', 'Build', 'Builds']);

export function safe(root, path) {
  const r = realpathSync(root);
  const p = realpathSync(resolve(r, path));
  if (p !== r && !p.startsWith(r + sep)) throw new Error('Path outside project');
  return p;
}

function loadIgnoreRules(root) {
  const f = join(root, '.magicarchiveignore');
  if (!existsSync(f)) return [];
  try {
    return readFileSync(f, 'utf8')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('#'));
  } catch {
    return [];
  }
}

export function isExcludedRelPath(relPath, extraExcludes = []) {
  const clean = relPath.replaceAll('\\', '/');
  const base = clean.split('/').pop() ?? '';
  if (SECRET_FILE_RE.test(base)) return true;
  for (const seg of clean.split('/')) {
    if (IGNORED_DIRS.has(seg)) return true;
  }
  for (const rule of extraExcludes) {
    const r = String(rule).replaceAll('\\', '/').replace(/\/+$/, '');
    if (!r) continue;
    if (clean === r || clean.startsWith(r + '/') || base === r) return true;
  }
  return false;
}

function walk(root, dir, max = 1000, extraExcludes = []) {
  if (!existsSync(dir)) return [];
  const out = [];
  let initial;try{initial=resolveSafeProjectPath(root,relative(root,dir).split(sep).join('/'),{allowMissingLeaf:false}).fullPath;}catch{return [];}
  const queue = [initial];
  while (queue.length && out.length < max) {
    const cur = queue.shift();
    for (const d of readdirSync(cur, { withFileTypes: true })) {
      if (d.isSymbolicLink() || IGNORED_DIRS.has(d.name) || SECRET_FILE_RE.test(d.name)) continue;
      const p = join(d.parentPath ?? d.path, d.name);
      const rel = relative(root, p).split(sep).join('/');
      if (isExcludedRelPath(rel, extraExcludes)) continue;
      if (d.isDirectory()) {
        queue.push(p);
      } else if (d.isFile() && /\.(md|json)$/i.test(p)) {
        try {
          const resolved=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath;if(lstatSync(resolved).nlink===1)out.push(resolved);
        } catch {
          // Ignore broken/escaping entries
        }
      }
      if (out.length >= max) break;
    }
  }
  return out.sort();
}

function extractSections(content, isJson) {
  if (isJson) {
    try {
      const obj = JSON.parse(content);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        return Object.keys(obj).map(k => ({
          title: k,
          content: JSON.stringify(obj[k], null, 2)
        }));
      }
    } catch {
      return [];
    }
    return [];
  }
  const lines = content.split(/\r?\n/);
  const sections = [];
  let current = { title: 'overview', lines: [] };
  for (const line of lines) {
    const m = line.match(/^#{1,3}\s+(.+)$/);
    if (m) {
      if (current.lines.length) sections.push({ title: current.title, content: current.lines.join('\n') });
      current = { title: m[1].trim(), lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.length) sections.push({ title: current.title, content: current.lines.join('\n') });
  return sections;
}

export function fingerprintAssociatedPaths(root, paths = []) {
  const rootReal = realpathSync(root);
  const entries = [];
  const seen = new Set();

  function collectFile(absPath) {
    try {
      if (lstatSync(absPath).isSymbolicLink()) return;
      const real = realpathSync(absPath);
      if (real !== rootReal && !real.startsWith(rootReal + sep)) return;
      const rel = relative(rootReal, real).split(sep).join('/');
      if (isExcludedRelPath(rel) || seen.has(rel)) return;
      seen.add(rel);
      const st = statSync(real);
      if (st.size > 512000) {
        entries.push(`${rel}:size:${st.size}:${Math.floor(st.mtimeMs)}`);
      } else {
        entries.push(`${rel}:${hash(readFileSync(real))}`);
      }
    } catch {
      // ignore missing/inaccessible
    }
  }

  for (const raw of paths) {
    if (typeof raw !== 'string' || !raw.trim() || raw.includes('..')) continue;
    const candidate = resolve(rootReal, raw);
    if (candidate !== rootReal && !candidate.startsWith(rootReal + sep)) continue;
    if (!existsSync(candidate)) {
      entries.push(`missing:${raw.replaceAll('\\', '/')}`);
      continue;
    }
    try {
      if (lstatSync(candidate).isSymbolicLink()) continue;
      const st = statSync(candidate);
      if (st.isFile()) {
        collectFile(candidate);
      } else if (st.isDirectory()) {
        const stack = [candidate];
        while (stack.length && seen.size < 500) {
          const d = stack.pop();
          for (const dirent of readdirSync(d, { withFileTypes: true })) {
            if (dirent.isSymbolicLink() || IGNORED_DIRS.has(dirent.name) || SECRET_FILE_RE.test(dirent.name)) continue;
            const child = join(d, dirent.name);
            if (dirent.isDirectory()) stack.push(child);
            else if (dirent.isFile()) collectFile(child);
          }
        }
      }
    } catch {
      // ignore
    }
  }
  entries.sort();
  return hash(entries.join('\n'));
}

function loadCatalogDossierMappings(root) {
  const mapped = [];
  for (const rel of ['docs/colmeia/catalogo.json', 'docs/magicarchive/guild-extensions.json', 'docs/magicarchive/guild-catalog.json']) {
    try {
      const p = join(root, rel);
      if (existsSync(p)) {
        const target=resolveSafeProjectPath(root,rel,{allowMissingLeaf:false}).fullPath,st=lstatSync(target);if(!st.isFile()||st.nlink!==1||st.size>1024*1024)continue;
        const doc = JSON.parse(readFileSync(target, 'utf8'));
        if (Array.isArray(doc.agents)) mapped.push(...doc.agents);
      }
    } catch {
      // ignore malformed optional catalog
    }
  }
  return mapped;
}

function parseFrontmatter(content) {
  const m = String(content).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return {};
  const meta = {};
  const lines = m[1].split(/\r?\n/);
  let currentListKey = null;
  for (const rawLine of lines) {
    const listMatch = rawLine.match(/^\s+-\s*(.+)$/);
    if (listMatch && currentListKey) {
      let val = listMatch[1].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!Array.isArray(meta[currentListKey])) meta[currentListKey] = [];
      meta[currentListKey].push(val);
      continue;
    }
    const kv = rawLine.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) {
      currentListKey = null;
      continue;
    }
    const key = kv[1];
    const rawVal = kv[2].trim();
    if (rawVal === '') {
      currentListKey = key;
      meta[key] = [];
    } else if (rawVal === '[]') {
      currentListKey = null;
      meta[key] = [];
    } else {
      currentListKey = null;
      let val = rawVal;
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        try {
          val = val.startsWith('"') ? JSON.parse(val) : val.slice(1, -1);
        } catch {
          val = val.slice(1, -1);
        }
      }
      meta[key] = val;
    }
  }
  return meta;
}

export function index(root, opts = {}) {
  const items = [];
  const extraExcludes = [...loadIgnoreRules(root), ...(opts.exclude ?? [])];
  const mapped = loadCatalogDossierMappings(root);

  const defaultDirs = ['.agents', '.agent', 'docs/magicarchive', 'docs/colmeia', 'docs/gdd'];
  const dirs = Array.isArray(opts.allowDirs) && opts.allowDirs.length ? opts.allowDirs : defaultDirs;

  for (const dir of dirs) {
    for (const path of walk(root, join(root, dir), 1000, extraExcludes)) {
      const st = statSync(path);
      if (st.size > 128000) continue;
      const content = readFileSync(path, 'utf8');
      const rel = relative(root, path).split(sep).join('/');
      if (rel.startsWith('docs/magicarchive/dossier-reviews/')) continue;

      let meta = {};
      if (path.endsWith('.json')) {
        try { meta = JSON.parse(content); } catch { /* leave empty */ }
      } else if (path.endsWith('.md')) {
        meta = parseFrontmatter(content);
      }
      const imported = mapped.find(a => a.dossier === rel);
      if (imported) {
        meta = {
          ...meta,
          type: 'dossier',
          paths: meta.paths?.length ? meta.paths : imported.paths,
          reviewedCommit: meta.reviewedCommit ?? imported.reviewed_commit,
          status: imported.status ?? meta.status
        };
      }
      const title = String(meta.title ?? meta.name ?? content.match(/^#\s+(.+)$/m)?.[1] ?? rel);
      const inferredType = meta.type ?? (rel.includes('incident') ? 'incident' : rel.includes('dossier') ? 'dossier' : rel.includes('skill') ? 'spell' : 'document');
      const sections = extractSections(content, path.endsWith('.json'));
      const skillSlug = rel.endsWith('/SKILL.md') ? rel.split('/').slice(-2, -1)[0] : null;
      const stableId = meta.id ?? meta.name ?? skillSlug ?? hash(rel).slice(0, 20);
      const aliases = [...new Set([meta.id, meta.name, skillSlug, rel].filter(Boolean).map(String))];

      items.push({
        id: hash(rel).slice(0, 20),
        stableId,
        aliases,
        type: inferredType,
        title,
        path: rel,
        scope: meta.scope ?? 'project',
        system: meta.system ?? null,
        tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
        triggers: Array.isArray(meta.triggers) ? meta.triggers.map(String) : [],
        dependsOn: Array.isArray(meta.dependsOn) ? meta.dependsOn.map(String) : [],
        version: meta.version ?? hash(content).slice(0, 12),
        hash: hash(content),
        associatedFilesFingerprint: meta.associatedFilesFingerprint ?? null,
        mtimeMs: Math.floor(st.mtimeMs),
        origin: rel,
        status: meta.status ?? 'unknown',
        reviewedCommit: meta.reviewedCommit ?? null,
        paths: Array.isArray(meta.paths) ? meta.paths.filter(p => typeof p === 'string') : [],
        description: String(meta.description ?? content.slice(0, 240)),
        sections: sections.map(s => s.title),
        content
      });
    }
  }
  return items;
}

export function search(root, query = '', limit = 8, filters = {}) {
  const qRaw = String(query ?? '');
  const q = qRaw.toLowerCase().split(/\s+/).filter(Boolean);
  const capped = Math.min(25, Math.max(1, Number(limit) || 8));
  const local = index(root)
    .map(x => {
      const hay = (x.title + ' ' + x.path + ' ' + x.description + ' ' + x.content + ' ' + (x.aliases ?? []).join(' ')).toLowerCase();
      return {
        ...x,
        score: q.reduce((n, w) => n + (hay.includes(w) ? 1 : 0) + (x.title.toLowerCase().includes(w) ? 2 : 0), 0)
      };
    })
    .filter(x => !q.length || x.score > 0);
  const types = Array.isArray(filters.types) ? filters.types : [];
  const wantsGrimoire =
    types.includes('grimoire_competency') ||
    types.includes('competency') ||
    filters.includeGrimoire === true ||
    /(?:^|\s)(?:universal|tech|domain):/i.test(qRaw) ||
    /\b(?:grimoire|grimorio|csharp|unity-lifecycle|unity-editor-tooling|competencia)\b/i.test(qRaw);
  const grimoire = wantsGrimoire ? searchCompetencies(query, capped, filters) : [];
  return [...local, ...grimoire]
    .sort((a, b) => b.score - a.score || String(a.path).localeCompare(String(b.path)))
    .slice(0, capped)
    .map(({ content, ...x }) => x);
}

function boundedUtf8(text,maxBytes){let b=Buffer.from(text,'utf8');if(b.length<=maxBytes)return text;let end=maxBytes;while(end>0&&(b[end]&0xc0)===0x80)end--;return b.subarray(0,end).toString('utf8');}
export function readExactIndexedDocument(root,meta,{section,maxBytes=4096}={}){
 const rel=meta.path,dirs=['.agents','.agent','docs/magicarchive','docs/colmeia','docs/gdd'];
 if(typeof rel!=='string'||isExcludedRelPath(rel,loadIgnoreRules(root))||rel.startsWith('docs/magicarchive/dossier-reviews/'))throw Error('Document excluded from knowledge scope');
 const target=resolveSafeProjectPath(root,rel,{allowedPrefixes:dirs,allowMissingLeaf:false}).fullPath,st=lstatSync(target);
 if(!st.isFile()||st.nlink!==1||st.size>128000||!/\.(md|json)$/i.test(rel))throw Error('Document is not an eligible regular file');
 const content=readFileSync(target,'utf8');if(hash(content)!==meta.hash)throw Error('Knowledge bytes changed; search again');
 const sections=extractSections(content,rel.endsWith('.json'));let selected=content;
 if(section!==undefined){const matches=sections.filter(x=>x.title===section);if(matches.length!==1)throw Error('Exact unique section required');selected=matches[0].content;}
 const text=boundedUtf8(selected,maxBytes);return {id:meta.id,version:meta.version,hash:meta.hash,path:rel,sectionMatched:section??null,content:text,bytesReturned:Buffer.byteLength(text,'utf8'),truncated:Buffer.byteLength(text,'utf8')<Buffer.byteLength(selected,'utf8')};
}
export function readKnowledge(root, key, opts = {}) {
  const grimoireDoc = readCompetency(key, opts);
  if (grimoireDoc) return grimoireDoc;
  const item = index(root).find(x => x.id === key || x.stableId === key || (x.aliases ?? []).includes(key));
  if (!item) throw new Error('Unknown knowledge ID');
  const maxBytes = Math.min(12288, Math.max(256, Number(opts.maxBytes ?? 12000)));
  let text = item.content;
  let sectionMatched = null;
  if (opts.section) {
    const sections = extractSections(item.content, item.path.endsWith('.json'));
    const sec = sections.find(s => s.title.toLowerCase().includes(String(opts.section).toLowerCase()));
    if (sec) {
      text = sec.content;
      sectionMatched = sec.title;
    }
  }
  const sliced = boundedUtf8(text,maxBytes);
  return {
    ...item,
    content: sliced,
    bytesReturned: Buffer.byteLength(sliced, 'utf8'),
    truncated: Buffer.byteLength(text,'utf8')>Buffer.byteLength(sliced,'utf8'),
    sectionMatched
  };
}

export function gitChanges(root, base = 'HEAD') {
  if (!/^[a-zA-Z0-9._/~^-]{1,100}$/.test(base) || base.startsWith('-')) throw new Error('Invalid revision');
  const args = ['-C', root];
  const diff = spawnSync('git', [...args, 'diff', '--name-status', '-z', base, '--'], { encoding: 'utf8', timeout: 10000, maxBuffer: 2e6 });
  const untracked = spawnSync('git', [...args, 'ls-files', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', timeout: 10000, maxBuffer: 2e6 });
  if (diff.status !== 0 || untracked.status !== 0) {
    return { status: 'unavailable', paths: [], renamedPairs: [], deletedPaths: [] };
  }
  const fields = diff.stdout.split('\0');
  const paths = [];
  const renamedPairs = [];
  const deletedPaths = [];
  while (fields.length) {
    const status = fields.shift();
    if (!status) break;
    const p1 = fields.shift();
    if (p1) paths.push(p1);
    if (status.startsWith('D') && p1) deletedPaths.push(p1);
    if (/^[RC]/.test(status)) {
      const p2 = fields.shift();
      if (p2) {
        paths.push(p2);
        renamedPairs.push({ from: p1, to: p2 });
      }
    }
  }
  paths.push(...untracked.stdout.split('\0').filter(Boolean));
  return {
    status: 'observed',
    paths: [...new Set(paths.filter(Boolean))],
    renamedPairs,
    deletedPaths
  };
}

function readSidecarReview(root, dossierId) {
  const p = join(root, 'docs', 'magicarchive', 'dossier-reviews', dossierId + '.json');
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(safe(root, relative(root, p)), 'utf8'));
  } catch {
    return null;
  }
}

export function stale(root, base) {
  const changes = gitChanges(root, base ?? 'HEAD');
  const dossiersRaw = index(root).filter(x => x.type === 'dossier');

  const direct = dossiersRaw.map(({ content, ...x }) => {
    const sidecar = readSidecarReview(root, x.id);
    const reviewRev = base ?? sidecar?.revision ?? x.reviewedCommit ?? 'HEAD';
    const observed = reviewRev === (base ?? 'HEAD') ? changes : gitChanges(root, reviewRev);

    if (observed.status !== 'observed' && !x.associatedFilesFingerprint) {
      return {
        ...x,
        needsReview: null,
        reviewState: 'unknown',
        stalenessKind: 'unknown',
        propagationNote: 'Git baseline e fingerprint indisponíveis para este dossiê.',
        reviewReason: 'Git baseline unavailable'
      };
    }

    const pathMatch = p => observed.paths.some(c => c === p || c.startsWith(p.replace(/\/$/, '') + '/') || p.startsWith(c.replace(/\/$/, '') + '/'));
    const directlyChanged = observed.status === 'observed' ? x.paths.some(pathMatch) : false;
    const fpNow = fingerprintAssociatedPaths(root, x.paths);
    const baselineFpMatches = x.associatedFilesFingerprint ? fpNow === x.associatedFilesFingerprint : !directlyChanged;
    const reviewCoversDossier = sidecar && sidecar.dossierHash === x.hash;
    const reviewCoversFiles = sidecar && (!sidecar.associatedFilesFingerprint || sidecar.associatedFilesFingerprint === fpNow);

    let needsReview = directlyChanged || (x.associatedFilesFingerprint ? fpNow !== x.associatedFilesFingerprint : false);
    let stalenessKind = directlyChanged
      ? 'direct_change'
      : !baselineFpMatches
      ? 'fingerprint_changed'
      : 'current';
    let reviewReason = directlyChanged
      ? 'Associated paths changed since baseline'
      : !baselineFpMatches
      ? 'Associated files fingerprint changed since dossier generation'
      : 'No associated changes detected';

    if (sidecar && !base) {
      if (reviewCoversDossier && reviewCoversFiles) {
        needsReview = false;
        stalenessKind = 'current';
        reviewReason = 'Matches reviewed baseline and file fingerprints';
      } else if (!reviewCoversFiles) {
        needsReview = true;
        stalenessKind = 'fingerprint_changed';
        reviewReason = 'Associated files modified after dossier review';
      } else if (!reviewCoversDossier) {
        needsReview = true;
        stalenessKind = 'direct_change';
        reviewReason = 'Dossier content changed after review';
      }
    }

    return {
      ...x,
      needsReview,
      reviewState: needsReview ? 'needs_review' : 'current',
      stalenessKind,
      propagationNote: needsReview
        ? 'Fingerprint alterado indica necessidade de inspeção proporcional, não invalidação automática de todo o conhecimento.'
        : 'Conhecimento alinhado ao baseline atual.',
      reviewReason,
      lastReviewedRevision: sidecar?.revision ?? x.reviewedCommit ?? null
    };
  });

  // Dependency propagation (bounded depth, cycle-safe)
  const byKey = new Map();
  for (const d of direct) {
    byKey.set(d.id, d);
    byKey.set(d.path, d);
    if (d.stableId) byKey.set(d.stableId, d);
    if (d.system) {
      byKey.set(d.system, d);
      byKey.set(`dossier-${d.system}`, d);
    }
  }

  function hasStaleDep(d, depth = 0, visited = new Set()) {
    if (depth >= 5) return null;
    for (const depRef of d.dependsOn ?? []) {
      const target = byKey.get(depRef);
      if (!target || visited.has(target.id)) continue;
      visited.add(target.id);
      if (target.needsReview === true) return { title: target.title, id: target.stableId ?? target.id };
      const nested = hasStaleDep(target, depth + 1, visited);
      if (nested) return nested;
    }
    return null;
  }

  const dossiers = direct.map(d => {
    if (d.needsReview === true || d.needsReview === null) return d;
    const dep = hasStaleDep(d, 0, new Set([d.id]));
    if (dep) {
      return {
        ...d,
        needsReview: true,
        reviewState: 'needs_review',
        stalenessKind: 'propagated_dependency',
        affectedDependencies: [dep.id],
        propagationNote: 'Sinal propagado proporcionalmente de dependência alterada; verificar apenas contratos compartilhados.',
        reviewReason: `Propagated from dependency dossier: ${dep.title}`
      };
    }
    return d;
  });

  return { ...changes, dossiers };
}

export function check(root, checkerId) {
  const start = Date.now();
  const findings = [];
  let status = 'passed';
  if (checkerId === 'knowledge-integrity') {
    for (const x of index(root)) {
      if (x.path.endsWith('.json')) {
        try { JSON.parse(x.content); } catch { findings.push({ path: x.path, message: 'Invalid JSON' }); }
      }
    }
  } else if (checkerId === 'unity-duplicate-guid') {
    const assets = join(root, 'Assets');
    if (!existsSync(assets)) {
      status = 'not_executed';
    } else {
      const seen = new Map();
      const stack = [assets];
      while (stack.length) {
        const dir = stack.pop();
        for (const d of readdirSync(dir, { withFileTypes: true })) {
          const p = join(dir, d.name);
          if (d.isSymbolicLink()) continue;
          if (d.isDirectory()) stack.push(p);
          else if (d.name.endsWith('.meta') && statSync(p).size < 1000000) {
            const guid = readFileSync(p, 'utf8').match(/^guid:\s*([a-f0-9]{32})\s*$/m)?.[1];
            if (guid) {
              if (seen.has(guid)) findings.push({ path: relative(root, p), message: 'Duplicate GUID with ' + seen.get(guid) });
              else seen.set(guid, relative(root, p));
            }
          }
        }
      }
    }
  } else if (checkerId === 'unity-contract-json') {
    const candidates = ['ProjectSettings/MagicArchiveRequiredReferences.json', 'ProjectSettings/ColmeiaRequiredReferences.json'];
    const p = candidates.find(c => existsSync(join(root, c)));
    if (!p) status = 'not_executed';
    else {
      try {
        const obj = JSON.parse(readFileSync(safe(root, p), 'utf8'));
        if (!obj || typeof obj !== 'object' || (!Array.isArray(obj.contracts) && !Array.isArray(obj.rules))) {
          findings.push({ path: p, message: 'Invalid reference contract JSON' });
        }
      } catch {
        findings.push({ path: p, message: 'Invalid or inaccessible reference contract JSON' });
      }
    }
  } else {
    throw new Error('Unknown checker');
  }
  if (findings.length) status = 'failed';
  return {
    checkerId,
    version: 1,
    status,
    findings: findings.slice(0, 100),
    totalFindings: findings.length,
    durationMs: Date.now() - start,
    limitations: ['Static check only; does not prove Unity compilation or prefab integration.']
  };
}

export function incident(root, record) {
  id(record.id);
  const allowed = ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed', 'not_reproduced'];
  if (!allowed.includes(record.status)) throw new Error('Unknown incident status');
  if (['cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed'].includes(record.status) && !record.evidence?.length) {
    throw new Error('Evidence required');
  }
  const rel='docs/magicarchive/incidents/'+record.id+'.json';
  const p=resolveSafeProjectPath(root,rel,{allowedPrefixes:['docs/magicarchive/incidents']}).fullPath;
  const previous = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
  const order = ['reported', 'investigating', 'cause_confirmed', 'fix_verified', 'prevention_reviewed', 'closed'];
  if (!previous && record.status !== 'reported') throw new Error('New incident must begin as reported');
  if (previous && record.status !== previous.status && record.status !== 'reported' && record.status !== 'not_reproduced' && order.indexOf(record.status) !== order.indexOf(previous.status) + 1) {
    throw new Error('Invalid incident transition');
  }

  const occurrences = Array.isArray(previous?.occurrences) ? [...previous.occurrences] : [];
  if (record.occurrence && typeof record.occurrence === 'object') {
    const fp = String(record.occurrence.fingerprint ?? hash(JSON.stringify(record.occurrence)).slice(0, 16));
    const occId = record.occurrence.occurrenceId ?? fp;
    if (!occurrences.some(o => o.fingerprint === fp || o.occurrenceId === occId)) {
      occurrences.push({
        occurrenceId: occId,
        fingerprint: fp,
        steps: record.occurrence.steps ?? null,
        expected: record.occurrence.expected ?? null,
        observed: record.occurrence.observed ?? null,
        environment: record.occurrence.environment ?? null,
        revision: record.occurrence.revision ?? null,
        at: new Date().toISOString()
      });
    }
  }

  const next = {
    ...previous,
    ...record,
    type: 'incident',
    version: (previous?.version ?? 0) + 1,
    occurrences,
    recurrenceCount: Math.max(occurrences.length, previous?.recurrenceCount ?? 0, record.status === 'reported' && previous ? (previous.recurrenceCount ?? 1) + (record.occurrence ? 0 : 1) : 1),
    causeHypothesis: record.causeHypothesis ?? previous?.causeHypothesis ?? null,
    causeConfirmed: record.causeConfirmed ?? previous?.causeConfirmed ?? null,
    fix: record.fix ?? previous?.fix ?? null,
    test: record.test ?? previous?.test ?? null,
    prevention: record.prevention ?? previous?.prevention ?? null,
    linkedDecrees: record.linkedDecrees ?? previous?.linkedDecrees ?? [],
    linkedCheckers: record.linkedCheckers ?? previous?.linkedCheckers ?? [],
    linkedDossiers: record.linkedDossiers ?? previous?.linkedDossiers ?? [],
    history: [
      ...(previous?.history ?? []),
      ...(previous ? [{ status: previous.status, evidence: previous.evidence, at: previous.updatedAt }] : [])
    ],
    updatedAt: new Date().toISOString()
  };
  if(Buffer.byteLength(JSON.stringify(next),'utf8')>60000)throw Error('Incident exceeds legacy event budget; preserve existing record');
  writeAtomicSafe(root,rel,JSON.stringify(next,null,2)+'\n',{allowedPrefixes:['docs/magicarchive/incidents']});
  return next;
}

export function searchIncidents(root, query = '', filters = {}) {
  const dir = join(root, 'docs', 'magicarchive', 'incidents');
  if (!existsSync(dir)) return { items: [], provenFixes: [], hypotheses: [] };
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const all = readdirSync(dir)
    .filter(n => n.endsWith('.json'))
    .map(n => JSON.parse(readFileSync(safe(root, join('docs/magicarchive/incidents', n)), 'utf8')))
    .filter(x => (!filters.status || x.status === filters.status) && (!filters.dossier || (x.linkedDossiers ?? []).includes(filters.dossier)))
    .filter(x => !words.length || words.every(w => JSON.stringify(x).toLowerCase().includes(w)));

  const provenFixes = all
    .filter(x => ['fix_verified', 'prevention_reviewed', 'closed'].includes(x.status) && x.evidence?.length && x.fix)
    .map(x => ({ id: x.id, title: x.title, fix: x.fix, test: x.test, version: x.version, evidence: x.evidence, verified: true }));
  const hypotheses = all
    .filter(x => x.causeHypothesis && !provenFixes.some(p => p.id === x.id))
    .map(x => ({ id: x.id, title: x.title, hypothesis: x.causeHypothesis, verified: false, label: 'Unverified hypothesis' }));

  return { items: all, provenFixes, hypotheses };
}
