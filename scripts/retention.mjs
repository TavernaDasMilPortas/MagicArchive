import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { project } from '../packages/domain/index.mjs';
import {ensureProjectScope} from '../apps/local-service/services/scopes.mjs';
import {getSchemaVersion} from '../apps/local-service/migrations.mjs';
import {assertServiceStopped,acquireServiceLock} from './service-lock.mjs';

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

  if(!Number.isSafeInteger(days)||days<1||!Number.isFinite(now))throw Error('Invalid retention interval');
  if(apply)assertServiceStopped(dataDir,'event retention');
  const cutoffIso = new Date(now - days * 86400_000).toISOString();
  let coreLock=null,demoLock=null,db=null;
  try {
    if(apply){coreLock=acquireServiceLock(dataDir,{port:null});demoLock=acquireServiceLock(dataDir,{demo:true,port:null});}
    db=new DatabaseSync(dbPath,{readOnly:!apply});
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
    const scoped=getSchemaVersion(db)>=7;
    const rows = db.prepare('SELECT cursor, project, event_id, body'+(scoped?', scope_id':'')+' FROM events WHERE project IS NOT NULL ORDER BY cursor ASC').all();
    const referenced=scoped?new Set(db.prepare('SELECT event_id FROM evidence WHERE event_id IS NOT NULL').all().map(x=>x.event_id)):new Set();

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
      if (PROTECTED_EVENT_TYPES.has(evt.eventType) || evt.authority || evt.schemaVersion!==1 || referenced.has(r.event_id) || (scoped&&r.scope_id!=='project:'+r.project)) continue;

      const activeRuns = activeRunKeysByProject.get(r.project) ?? new Set();
      const runKey = `${evt.sessionId ?? 'unattributed'}::${evt.runId ?? 'unattributed'}`;
      // Never purge events that belong to an active (non-closed) run
      if (evt.runId && evt.runId !== 'unattributed' && activeRuns.has(runKey)) continue;

      candidates.push({ cursor: r.cursor, project: r.project, eventId: r.event_id, body:r.body });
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
      schemaVersion: 2,
      cutoffIso,
      exportedAt: new Date(now).toISOString(),
      count: candidates.length,
      events: candidates
    };
    const payloadJson = JSON.stringify(payloadObj, null, 2) + '\n';
    const archiveSha256 = sha256(payloadJson);
    writeFileSync(archivePath, payloadJson, {encoding:'utf8',flag:'wx',mode:0o600});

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
      const del = db.prepare('DELETE FROM events WHERE cursor=? AND project=? AND event_id=? AND body=?');
      for (const c of candidates) if(del.run(c.cursor,c.project,c.eventId,c.body).changes!==1)throw Error('Retention candidate changed before purge');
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
    try{db?.close()}finally{demoLock?.release();coreLock?.release()}
  }
}

export function rollbackRetention({
  archivePath, expectedSha256, confirm=false,
  dataDir = process.env.MAGICARCHIVE_DATA ?? join(process.env.LOCALAPPDATA ?? homedir(), 'MagicArchive')
} = {}) {
  if(!archivePath||!existsSync(archivePath))throw Error('Retention archive not found');
  const raw=readFileSync(archivePath,'utf8'),hash=sha256(raw);
  const parsed=JSON.parse(raw);
  if(![1,2].includes(parsed.schemaVersion)||!Array.isArray(parsed.events)||parsed.count!==parsed.events.length)throw Error('Invalid retention archive');
  const seenIds=new Set(),seenCursors=new Set();
  const records=parsed.events.map(evt=>{
    const {cursor,project:pid,eventId,...rest}=evt;
    const body=parsed.schemaVersion===2?evt.body:JSON.stringify({eventId,projectId:pid,...rest});
    const e=JSON.parse(body);
    if(!Number.isSafeInteger(cursor)||cursor<1||typeof pid!=='string'||!pid||typeof eventId!=='string'||!eventId||e.eventId!==eventId||e.projectId!==pid||e.schemaVersion!==1||e.authority||PROTECTED_EVENT_TYPES.has(e.eventType)||seenIds.has(eventId)||seenCursors.has(cursor))throw Error('Invalid retention record');
    seenIds.add(eventId);seenCursors.add(cursor);return {cursor,pid,eventId,body};
  });
  if(!confirm)return {dryRun:true,archivePath,archiveSha256:hash,count:records.length};
  if(expectedSha256!==hash)throw Error('Exact retention archive SHA-256 confirmation required');
  const dbPath=join(dataDir,'events.sqlite');
  if(!existsSync(dbPath))throw Error('Events database not found');
  assertServiceStopped(dataDir,'retention restore');
  let coreLock=null,demoLock=null,db=null;
  try {
    coreLock=acquireServiceLock(dataDir,{port:null});demoLock=acquireServiceLock(dataDir,{demo:true,port:null});
    db=new DatabaseSync(dbPath);db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
    db.exec('BEGIN IMMEDIATE');
    try{
      const scoped=getSchemaVersion(db)>=7;
      const ins=db.prepare(scoped?'INSERT INTO events(cursor,project,scope_id,event_id,body) VALUES(?,?,?,?,?)':'INSERT INTO events(cursor,project,event_id,body) VALUES(?,?,?,?)');
      const lookup=db.prepare('SELECT cursor,project,event_id,body'+(scoped?',scope_id':'')+' FROM events WHERE cursor=? OR event_id=?');
      let restored=0,alreadyPresent=0;
      for(const {cursor,pid,eventId,body} of records){
        const existing=lookup.all(cursor,eventId);
        if(existing.length){
          if(existing.length!==1||existing[0].cursor!==cursor||existing[0].project!==pid||existing[0].event_id!==eventId||existing[0].body!==body||(scoped&&existing[0].scope_id!=='project:'+pid))throw Error('Retention restore conflict; existing event preserved');
          alreadyPresent++;continue;
        }
        if(scoped)ins.run(cursor,pid,ensureProjectScope(db,pid),eventId,body);else ins.run(cursor,pid,eventId,body);
        restored++;
      }
      if(db.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Retention restore integrity check failed');
      db.exec('COMMIT');return {restored,alreadyPresent,archivePath,archiveSha256:hash,dryRun:false};
    }catch(err){db.exec('ROLLBACK');throw err}
  }finally{try{db?.close()}finally{demoLock?.release();coreLock?.release()}}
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
