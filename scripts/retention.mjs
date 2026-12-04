import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

export function runRetention({
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive'),
  days = 90,
  exportDir = null,
  apply = false,
  now = Date.now()
} = {}) {
  const dbPath = join(dataDir, 'events.sqlite');
  if (!existsSync(dbPath)) return { purged: 0, exported: 0, dryRun: !apply, reason: 'No events database found' };

  const cutoffIso = new Date(now - days * 86400_000).toISOString();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    const rows = db.prepare('SELECT cursor, project, event_id, body FROM events ORDER BY cursor ASC').all();
    const candidates = [];
    for (const r of rows) {
      const evt = JSON.parse(r.body);
      const ts = evt.receivedAt ?? evt.occurredAt ?? '';
      // Never purge plan definitions or active checkpoints needed for state projection unless exported
      if (ts && ts < cutoffIso && !['plan.registered', 'decree.changed', 'candidate.activated'].includes(evt.eventType)) {
        candidates.push({ cursor: r.cursor, project: r.project, eventId: r.event_id, event: evt });
      }
    }

    if (!apply || !candidates.length) {
      return { dryRun: true, cutoffIso, eligibleCount: candidates.length, purged: 0 };
    }
    if (!exportDir) {
      throw new Error('Refusing to purge events without verified --export-dir archive');
    }

    mkdirSync(exportDir, { recursive: true });
    const archivePath = join(exportDir, `retention-archive-${new Date(now).toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(archivePath, JSON.stringify({
      cutoffIso,
      exportedAt: new Date(now).toISOString(),
      count: candidates.length,
      events: candidates.map(c => c.event)
    }, null, 2) + '\n');

    if (!existsSync(archivePath)) throw new Error('Failed to verify pre-purge export archive');

    db.exec('BEGIN IMMEDIATE');
    try {
      const del = db.prepare('DELETE FROM events WHERE cursor = ?');
      for (const c of candidates) del.run(c.cursor);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return { dryRun: false, cutoffIso, archivePath, exported: candidates.length, purged: candidates.length };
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
