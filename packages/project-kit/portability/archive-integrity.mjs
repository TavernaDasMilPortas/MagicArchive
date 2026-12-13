// A past archive is terminal. Never silently recreate a closure or its evidence.
export function verifyArchiveIntegrity(db){
 const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t=>t.name));
 if(!tables.has('missions')||!tables.has('events'))return;
 const broken=db.prepare(`
 SELECT 1 FROM events e LEFT JOIN missions m ON m.project_id=e.project AND m.mission_id=json_extract(e.body,'$.missionId')
 WHERE json_valid(e.body) AND json_extract(e.body,'$.eventType')='mission.state_changed'
 AND json_extract(e.body,'$.provenance')='core_mission_journal' AND json_extract(e.body,'$.payload.to')='archived'
 AND (m.state IS NOT 'archived' OR m.revision<json_extract(e.body,'$.payload.revision')
 OR json_extract(m.body,'$.archive.closureKind') IS NOT json_extract(e.body,'$.payload.closureKind')) LIMIT 1`).get();
 if(broken)throw Error('ARCHIVE_HISTORY_MISMATCH');
}
