import { DatabaseSync } from 'node:sqlite';
import {hash} from '../domain/index.mjs';
import { index, readKnowledge, readExactIndexedDocument, stale, searchIncidents } from './knowledge.mjs';
import { searchCompetencies, readCompetency } from './grimoires/registry.mjs';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openKnowledge(file, { ttl = 3000 } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS knowledge(
      project TEXT NOT NULL,
      id TEXT NOT NULL,
      hash TEXT NOT NULL DEFAULT '',
      mtime_ms INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL,
      PRIMARY KEY(project, id)
    );
    CREATE TABLE IF NOT EXISTS scans(
      project TEXT PRIMARY KEY,
      root TEXT NOT NULL,
      at INTEGER NOT NULL
    );
  `);

  // Backward-compatible column check if opening a v0.2 knowledge DB
  const cols = db.prepare('PRAGMA table_info(knowledge)').all().map(c => c.name);
  if (!cols.includes('hash')) db.exec("ALTER TABLE knowledge ADD COLUMN hash TEXT NOT NULL DEFAULT ''");
  if (!cols.includes('mtime_ms')) db.exec('ALTER TABLE knowledge ADD COLUMN mtime_ms INTEGER NOT NULL DEFAULT 0');

  let hasFts = false;
  try {
    db.exec('CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5(project UNINDEXED, id UNINDEXED, title, path, tags, system, content)');
    hasFts = true;
  } catch {
    hasFts = false;
  }

  const scan = db.prepare('SELECT root, at FROM scans WHERE project = ?');
  const existingMeta = db.prepare('SELECT id, hash, mtime_ms FROM knowledge WHERE project = ?');
  const rows = db.prepare('SELECT body FROM knowledge WHERE project = ? ORDER BY id');
  const replaceRow = db.prepare('INSERT OR REPLACE INTO knowledge(project, id, hash, mtime_ms, body) VALUES(?, ?, ?, ?, ?)');
  const deleteRow = db.prepare('DELETE FROM knowledge WHERE project = ? AND id = ?');
  const mark = db.prepare('INSERT INTO scans(project, root, at) VALUES(?, ?, ?) ON CONFLICT(project) DO UPDATE SET root=excluded.root, at=excluded.at');
  const ftsDel = hasFts ? db.prepare('DELETE FROM knowledge_fts WHERE project = ? AND id = ?') : null;
  const ftsIns = hasFts ? db.prepare('INSERT INTO knowledge_fts(project, id, title, path, tags, system, content) VALUES(?, ?, ?, ?, ?, ?, ?)') : null;

  function refresh(project, root, force = false) {
    const previous = scan.get(project);
    if (!force && previous?.root === root && Date.now() - previous.at < ttl) return { updated: 0, removed: 0, skipped: true };

    const items = index(root);
    const oldMap = new Map(existingMeta.all(project).map(r => [r.id, r]));
    const newIds = new Set(items.map(x => x.id));
    let updated = 0;
    let removed = 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const oldId of oldMap.keys()) {
        if (!newIds.has(oldId)) {
          deleteRow.run(project, oldId);
          if (hasFts) ftsDel.run(project, oldId);
          removed++;
        }
      }
      for (const x of items) {
        const prev = oldMap.get(x.id);
        if (prev && prev.hash === x.hash && prev.mtime_ms === (x.mtimeMs ?? 0)) continue;
        replaceRow.run(project, x.id, x.hash, x.mtimeMs ?? 0, JSON.stringify(x));
        if (hasFts) {
          ftsDel.run(project, x.id);
          ftsIns.run(project, x.id, x.title, x.path, (x.tags ?? []).join(' '), x.system ?? '', x.content);
        }
        updated++;
      }
      mark.run(project, root, Date.now());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { updated, removed, total: items.length, hasFts };
  }

  function search(project, root, q = '', limit = 8, filters = {}) {
    refresh(project, root, filters.force === true);
    const words = String(q).slice(0, 500).toLowerCase().split(/\s+/).filter(Boolean);
    const paths = Array.isArray(filters.paths) ? filters.paths.filter(p => typeof p === 'string' && p.length <= 500).slice(0, 20) : [];
    const types = Array.isArray(filters.types) ? filters.types : [];
    const systemFilter = filters.system ? String(filters.system).toLowerCase() : null;
    const statusFilter = filters.status ? String(filters.status).toLowerCase() : null;
    const scopeFilter = filters.scope ? String(filters.scope).toLowerCase() : null;
    const cappedLimit = Math.min(20, Math.max(1, Number(limit) || 8));

    const staleMap = new Map();
    try {
      for (const d of stale(root).dossiers) staleMap.set(d.id, d.needsReview);
    } catch {
      // ignore if git fails
    }

    const localFormatted = rowsResult => rowsResult.map(({ content, ...x }) => ({
      ...x,
      description: String(x.description).slice(0, 300),
      nextAction: x.needsReview === true ? 'Review dossier against recent Git changes' : 'Read bounded sections via ler_conhecimento'
    }));

    const wantsGrimoire =
      types.includes('grimoire_competency') ||
      types.includes('competency') ||
      filters.includeGrimoire === true ||
      /(?:^|\s)(?:universal|tech|domain):/i.test(String(q ?? '')) ||
      /\b(?:grimoire|grimorio|csharp|unity-lifecycle|unity-editor-tooling|competencia)\b/i.test(String(q ?? ''));
    const includeGrimoire = wantsGrimoire && !paths.length && !systemFilter && (!statusFilter || statusFilter === 'active');
    const grimoireMatches = includeGrimoire
      ? searchCompetencies(q, cappedLimit, { types, scope: scopeFilter }).map(g => ({ ...g, needsReview: null }))
      : [];

    const localItems = localFormatted(
      rows.all(project)
        .map(r => JSON.parse(r.body))
        .filter(x =>
          (!types.length || types.includes(x.type)) &&
          (!systemFilter || String(x.system ?? '').toLowerCase() === systemFilter) &&
          (!statusFilter || String(x.status ?? '').toLowerCase() === statusFilter) &&
          (!scopeFilter || String(x.scope ?? '').toLowerCase() === scopeFilter) &&
          (filters.includeRetired || !['retired', 'superseded'].includes(x.status))
        )
        .map(x => {
          const pathMatches = paths.filter(p => [x.path, ...(x.paths ?? [])].some(a => a === p || p.startsWith(a.replace(/\/$/, '') + '/') || a.startsWith(p.replace(/\/$/, '') + '/')));
          const pathScore = pathMatches.length * 8;
          const sysScore = systemFilter && String(x.system ?? '').toLowerCase() === systemFilter ? 6 : 0;
          const titleTagHay = (x.title + ' ' + (x.tags ?? []).join(' ') + ' ' + (x.aliases ?? []).join(' ')).toLowerCase();
          const bodyHay = (x.path + ' ' + x.description + ' ' + x.content).toLowerCase();
          const titleScore = words.reduce((n, w) => n + (titleTagHay.includes(w) ? 4 : 0), 0);
          const bodyScore = words.reduce((n, w) => n + (bodyHay.includes(w) ? 1 : 0), 0);
          const needsReview = staleMap.get(x.id);
          const stalePenalty = needsReview === true ? -2 : 0;
          const rawScore = pathScore + sysScore + titleScore + bodyScore;
          const score = rawScore > 0 ? Math.max(1, rawScore + stalePenalty) : 0;
          const matchReason = pathScore ? 'associated path' : titleScore ? 'title/tags match' : 'text match';
          const snippet = words.length
            ? (() => {
                const idx = x.content.toLowerCase().indexOf(words[0]);
                if (idx < 0) return x.description;
                return x.content.slice(Math.max(0, idx - 60), Math.min(x.content.length, idx + 180)).replace(/\s+/g, ' ').trim();
              })()
            : x.description;
          return { ...x, needsReview: needsReview ?? null, score, matchReason, snippet: String(snippet).slice(0, 300) };
        })
        .filter(x => (!words.length && !paths.length) || x.score > 0)
    );

    return [...localItems, ...grimoireMatches]
      .sort((a, b) => b.score - a.score || String(a.path).localeCompare(String(b.path)))
      .slice(0, cappedLimit);
  }

  function read(project, root, key, version, opts = {}) {
    const grimoireDoc = readCompetency(key, { version, ...opts });
    if (grimoireDoc) return grimoireDoc;
    refresh(project, root, true);
    const x = readKnowledge(root, key, opts);
    if (version && String(version) !== String(x.version)) {
      throw new Error('Knowledge version changed; search again');
    }
    return x;
  }

  function getSystemContext(project, root, opts = {}) {
    const maxBytes = Math.min(24576, Math.max(512, Number(opts.maxBytes ?? 12288)));
    const paths = Array.isArray(opts.paths) ? opts.paths : [];
    const system = opts.system ?? '';
    const matches = search(project, root, system, 12, { paths, force: true });
    const incidents = opts.includeIncidents === false ? { provenFixes: [], hypotheses: [] } : searchIncidents(root, system);

    const entries = [];
    let bytesUsed = 0;
    let truncated = false;

    for (const m of matches) {
      const full = read(project, root, m.id, undefined, { maxBytes: Math.min(4096, maxBytes - bytesUsed) });
      const entry = {
        id: full.id,
        type: full.type,
        title: full.title,
        path: full.path,
        version: full.version,
        needsReview: m.needsReview,
        matchReason: m.matchReason,
        excerpt: full.content
      };
      const size = Buffer.byteLength(JSON.stringify(entry), 'utf8');
      if (bytesUsed + size > maxBytes) {
        truncated = true;
        break;
      }
      entries.push(entry);
      bytesUsed += size;
    }

    return {
      project,
      system: system || null,
      paths,
      entries,
      provenFixes: incidents.provenFixes.slice(0, 3),
      hypotheses: incidents.hypotheses.slice(0, 3),
      bytesUsed,
      maxBytes,
      truncated,
      hasFts
    };
  }

  function catalog(project,root){
    refresh(project,root);
    const records=db.prepare("SELECT id,hash,json_remove(body,'$.content') AS metadata FROM knowledge WHERE project=? ORDER BY id LIMIT 5001").all(project);
    return {items:records.slice(0,5000).map(r=>{const x=JSON.parse(r.metadata);if(x.id!==r.id||x.hash!==r.hash)throw Error('Knowledge index metadata mismatch');return x}),truncated:records.length>5000,coverage:'indexed_allowlisted_documents'};
  }
  const normalize=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  function contentMatches(project,root,terms){
    refresh(project,root);
    const records=db.prepare("SELECT id,hash,body FROM knowledge WHERE project=? ORDER BY id LIMIT 5001").iterate(project),matches=[];let inspected=0,bytes=0,truncated=false;
    for(const r of records){
      bytes+=Buffer.byteLength(r.body,'utf8');if(++inspected>5000||bytes>64*1024*1024){truncated=true;break;}
      const x=JSON.parse(r.body);if(x.id!==r.id||x.hash!==r.hash||typeof x.content!=='string'||hash(x.content)!==r.hash)throw Error('Knowledge index content mismatch');
      const body=normalize(x.content),hits=terms.filter(t=>body.includes(t));if(!hits.length)continue;
      const pos=body.indexOf(hits[0]),snippet=x.content.slice(Math.max(0,pos-50),Math.max(0,pos)+170).replace(/\s+/g,' ').trim();
      matches.push({id:x.id,hash:x.hash,score:hits.length,matched:hits,snippet});
    }
    return {items:matches,truncated};
  }
  function readExact(project,root,id,expectedHash,version,opts){
    refresh(project,root);
    const r=db.prepare("SELECT id,hash,json_remove(body,'$.content') AS metadata FROM knowledge WHERE project=? AND id=?").get(project,id);
    if(!r||r.hash!==expectedHash)throw Error('Indexed document changed; refresh library');
    const x=JSON.parse(r.metadata);if(x.id!==id||x.hash!==expectedHash||String(x.version)!==String(version))throw Error('Knowledge version changed');
    return readExactIndexedDocument(root,x,opts);
  }
  return { search, read, refresh, getSystemContext, catalog, contentMatches, readExact, hasFts, close: () => db.close() };
}

export function suggestedCheckers(paths = []) {
  const ids = ['knowledge-integrity'];
  if (paths.some(p => p.startsWith('Assets/') || p.startsWith('ProjectSettings/'))) {
    ids.push('unity-duplicate-guid', 'unity-contract-json', 'unity-asmdef-dependencies');
  }
  if (paths.some(p => p.endsWith('.cs'))) {
    ids.push('unity-serialization-signals', 'unity-lifecycle-signals');
  }
  return [...new Set(ids)];
}
