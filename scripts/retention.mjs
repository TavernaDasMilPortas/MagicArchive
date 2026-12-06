import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { project } from '../packages/domain/index.mjs';
import {ensureProjectScope} from '../apps/local-service/services/scopes.mjs';
import {getSchemaVersion} from '../apps/local-service/migrations.mjs';
import {assertServiceStopped} from './service-lock.mjs';

const PROTECTED_EVENT_TYPES = new Set([
  'plan.registered',
  'decree.changed',
  'candidate.proposed',
  'candidate.trialed',
  'candidate.reviewed',
  'candidate.approved',
  'candidate.installed',
  'candidate.activated',
  'candidate.rejected',
  'candidate.retired',
  'candidate.deferred',
  'candidate.consolidated',
  'candidate.install_failed',
  'candidate.rolled_back',
  'question.opened',
  'question.answered',
  'question.acknowledged',
  'question.dismissed',
  'question.deferred',
  'question.closed',
  'help.requested',
  'help.opinion_recorded',
  'help.resolved',
  'incident.reported',
  'dossier.reviewed',
  'checker.completed','checkpoint.reported','entity.used','delegation.recorded'
]);

function sha256(str) {
  return createHash('sha256').update(str).digest('hex');
}

export function runRetention({
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive'),
  days = 90,
  exportDir = null,
  apply = false,
  now = Date.now()
} = {}) {
  const dbPath = join(dataDir, 'events.sqlite');
  if (!existsSync(dbPath)) return { purged: 0, exported: 0, dryRun: !apply, reason: 'No events database found' };

  if(apply)assertServiceStopped(dataDir,'event retention');
  const cutoffIso = new Date(now - days * 86400_000).toISOString();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    const rows = db.prepare('SELECT cursor, project, event_id, body FROM events WHERE project IS NOT NULL ORDER BY cursor ASC').all();

    // Group events by project so we can evaluate active state projection accurately
    const byProject = new Map();
    for (const r of rows) {
      const evt = JSON.parse(r.body);
      if (!byProject.has(r.project)) byProject.set(r.project, []);
      byProject.get(r.project).push({ cursor: r.cursor, project: r.project, eventId: r.event_id, body: r.body, event: evt });
    }

    const isActiveRun = (r, openQRuns) =>
      !['reported_finished', 'failed'].includes(r.state) &&
      (r.state !== 'unknown' || r.plan !== null || openQRuns.has(`${r.sessionId}::${r.id}`));

    const openQRunsByProject = new Map();
    const activeRunKeysByProject = new Map();
    for (const [proj, pRows] of byProject.entries()) {
      const snap = project(pRows.map(x => x.event));
      const openQRuns = new Set(
        snap.questions
          .filter(q => !['closed', 'dismissed'].includes(q.state))
          .map(q => `${q.sessionId}::${q.runId}`)
      );
      openQRunsByProject.set(proj, openQRuns);
      const activeRuns = new Set(
        snap.runs
          .filter(r => isActiveRun(r, openQRuns))
          .map(r => `${r.sessionId}::${r.id}`)
      );
      activeRunKeysByProject.set(proj, activeRuns);
    }

    const candidates = [];
    for (const r of rows) {
      const evt = JSON.parse(r.body);
      const ts = evt.receivedAt ?? evt.occurredAt ?? '';
      if (!ts || ts >= cutoffIso) continue;
      if (PROTECTED_EVENT_TYPES.has(evt.eventType) || evt.authority || evt.schemaVersion===2) continue;

      const activeRuns = activeRunKeysByProject.get(r.project) ?? new Set();
      const runKey = `${evt.sessionId ?? 'unattributed'}::${evt.runId ?? 'unattributed'}`;
      // Never purge events that belong to an active (non-closed) run
      if (evt.runId && evt.runId !== 'unattributed' && activeRuns.has(runKey)) continue;

      candidates.push({ cursor: r.cursor, project: r.project, eventId: r.event_id, event: evt });
    }

    if (apply && !exportDir) {
      throw new Error('Refusing to purge events without verified --export-dir archive');
    }
    if (!apply || !candidates.length) {
      return { dryRun: true, cutoffIso, eligibleCount: candidates.length, purged: 0 };
    }

    const candidateCursors = new Set(candidates.map(c => c.cursor));
    // Verify active projections remain invariant after removing candidate rows
    for (const [proj, pRows] of byProject.entries()) {
      const before = project(pRows.map(x => x.event));
      const remaining = pRows.filter(x => !candidateCursors.has(x.cursor)).map(x => x.event);
      const after = project(remaining);
      const openQRuns = openQRunsByProject.get(proj) ?? new Set();
      const activeBefore = before.runs.filter(r => isActiveRun(r, openQRuns));
      const activeAfter = after.runs.filter(r => isActiveRun(r, openQRuns));
      if (JSON.stringify(activeBefore) !== JSON.stringify(activeAfter)) {
        throw new Error(`Retention aborted: candidate purge would alter active run state in project ${proj}`);
      }
      if (JSON.stringify(before.candidates) !== JSON.stringify(after.candidates) ||
          JSON.stringify(before.decrees) !== JSON.stringify(after.decrees) ||
          JSON.stringify(before.questions) !== JSON.stringify(after.questions)) {
        throw new Error(`Retention aborted: candidate purge would alter governance state in project ${proj}`);
      }
    }

    mkdirSync(exportDir, { recursive: true });
    const archivePath = join(exportDir, `retention-archive-${new Date(now).toISOString().replace(/[:.]/g, '-')}.json`);
    const payloadObj = {
      schemaVersion: 1,
      cutoffIso,
      exportedAt: new Date(now).toISOString(),
      count: candidates.length,
      events: candidates.map(c => ({ cursor: c.cursor, project: c.project, eventId: c.eventId, ...c.event }))
    };
    const payloadJson = JSON.stringify(payloadObj, null, 2) + '\n';
    const archiveSha256 = sha256(payloadJson);
    writeFileSync(archivePath, payloadJson, 'utf8');

    // Verify written archive before touching DB
    if (!existsSync(archivePath)) throw new Error('Failed to verify pre-purge export archive');
    const verifiedText = readFileSync(archivePath, 'utf8');
    if (sha256(verifiedText) !== archiveSha256) {
      throw new Error('Archive checksum verification failed before purge');
    }
    const parsedArchive = JSON.parse(verifiedText);
    if (parsedArchive.count !== candidates.length) {
      throw new Error('Archive count mismatch before purge');
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const del = db.prepare('DELETE FROM events WHERE cursor = ?');
      for (const c of candidates) del.run(c.cursor);
      const ic = db.prepare('PRAGMA integrity_check').get();
      if (ic?.integrity_check !== 'ok') {
        throw new Error('Post-retention integrity_check failed');
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return { dryRun: false, cutoffIso, archivePath, archiveSha256, exported: candidates.length, purged: candidates.length };
  } finally {
    db.close();
  }
}

export function rollbackRetention({
  archivePath,
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive')
} = {}) {
  if (!archivePath || !existsSync(archivePath)) throw new Error('Retention archive not found');
  const dbPath = join(dataDir, 'events.sqlite');
  if (!existsSync(dbPath)) throw new Error('Events database not found');
  assertServiceStopped(dataDir,'retention restore');
  const parsed = JSON.parse(readFileSync(archivePath, 'utf8'));
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    db.exec('BEGIN IMMEDIATE');
    const scoped=getSchemaVersion(db)>=7;
    const ins = db.prepare(scoped?'INSERT OR IGNORE INTO events(cursor,project,scope_id,event_id,body) VALUES(?,?,?,?,?)':'INSERT OR IGNORE INTO events(cursor, project, event_id, body) VALUES(?, ?, ?, ?)');
    let restored = 0;
    try {
      for (const evt of parsed.events ?? []) {
        const { cursor, project: proj, eventId, ...rest } = evt;
        const body = JSON.stringify({ eventId, projectId: proj ?? rest.projectId, ...rest });
        const pid=proj??rest.projectId;
        const r=scoped?ins.run(cursor,pid,ensureProjectScope(db,pid),eventId,body):ins.run(cursor,pid,eventId,body);
        restored += Number(r.changes ?? 0);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { restored, archivePath };
  } finally {
    db.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const res = runRetention({
    dataDir: getArg('--data'),
    days: Number(getArg('--days') ?? 90),
    exportDir: getArg('--export-dir'),
    apply: args.includes('--apply')
  });
  console.log(JSON.stringify(res, null, 2));
}
