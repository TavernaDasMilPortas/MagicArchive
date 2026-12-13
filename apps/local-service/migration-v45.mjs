import { DatabaseSync } from 'node:sqlite';

const sql = `
CREATE TABLE IF NOT EXISTS native_interactions (
  project_id TEXT NOT NULL,
  interaction_id TEXT NOT NULL,
  mission_id TEXT,
  idempotency_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  surface TEXT NOT NULL,
  risk_tier TEXT NOT NULL,
  proposal_revision INTEGER NOT NULL,
  proposal_hash TEXT NOT NULL,
  state TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at TEXT,
  body TEXT NOT NULL,
  body_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (project_id, interaction_id),
  UNIQUE (project_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS native_interaction_audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL,
  interaction_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor_kind TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  payload TEXT NOT NULL,
  at TEXT NOT NULL
);
`;

function tableSig(db, table) {
  return {
    cols: db.prepare(`SELECT name,type,"notnull",pk FROM pragma_table_info('${table}') ORDER BY cid`).all(),
    indexes: db.prepare(`SELECT name,origin,partial FROM pragma_index_list('${table}') WHERE "unique"=1 ORDER BY name`).all().map(x => ({
      origin: x.origin,
      partial: x.partial,
      columns: db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno').all(x.name).map(c => c.name)
    }))
  };
}

function signature(db) {
  return JSON.stringify({
    native_interactions: tableSig(db, 'native_interactions'),
    native_interaction_audit: tableSig(db, 'native_interaction_audit')
  });
}

export function verifyV45(db) {
  const expected = new DatabaseSync(':memory:');
  try {
    expected.exec(sql);
    if (signature(db) !== signature(expected)) {
      throw Error('Native interactions schema damaged; preserve database for inspection');
    }
  } finally {
    expected.close();
  }
}

export function migrateV45(db) {
  db.exec(sql);
  verifyV45(db);
}
