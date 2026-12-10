import { DatabaseSync } from 'node:sqlite';

// Schema 41 adopts the V6 tables originally initialized by individual services.
// Their existing rows are preserved; no backfill invents authority or receipts.
// Legacy budget checkpoint storage is retained for backwards compatibility,
// not a new provider-quota feature.
const GROUPS = Object.freeze({
  "temporaryMages": "\n    CREATE TABLE IF NOT EXISTS temporary_mages (\n      project_id TEXT NOT NULL,\n      temporary_id TEXT NOT NULL,\n      mission_id TEXT NOT NULL,\n      state TEXT NOT NULL,\n      revision INTEGER NOT NULL DEFAULT 1,\n      body TEXT NOT NULL,\n      body_hash TEXT NOT NULL,\n      created_at TEXT NOT NULL,\n      updated_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, temporary_id)\n    );\n    CREATE TABLE IF NOT EXISTS temporary_mage_experiences (\n      project_id TEXT NOT NULL,\n      experience_id TEXT NOT NULL,\n      temporary_id TEXT NOT NULL,\n      mission_id TEXT NOT NULL,\n      run_id TEXT,\n      body TEXT NOT NULL,\n      body_hash TEXT NOT NULL,\n      created_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, experience_id)\n    );\n  ",
  "policyApprovals": "\n  CREATE TABLE IF NOT EXISTS policy_approvals (\n   project_id TEXT NOT NULL,\n   approval_id TEXT NOT NULL,\n   operation_kind TEXT NOT NULL,\n   target_hash TEXT NOT NULL,\n   plan_version INTEGER,\n   revision INTEGER NOT NULL DEFAULT 1,\n   state TEXT NOT NULL,\n   body TEXT NOT NULL,\n   body_hash TEXT NOT NULL,\n   created_at TEXT NOT NULL,\n   updated_at TEXT NOT NULL,\n   PRIMARY KEY (project_id, approval_id)\n  );\n ",
  "council": "\n    CREATE TABLE IF NOT EXISTS council_requests (\n      project_id TEXT NOT NULL,\n      request_id TEXT NOT NULL,\n      tier TEXT NOT NULL,\n      state TEXT NOT NULL,\n      revision INTEGER NOT NULL DEFAULT 1,\n      body TEXT NOT NULL,\n      body_hash TEXT NOT NULL,\n      created_at TEXT NOT NULL,\n      updated_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, request_id)\n    );\n    CREATE TABLE IF NOT EXISTS arcane_correspondence (\n      project_id TEXT NOT NULL,\n      correspondence_id TEXT NOT NULL,\n      target_owner_id TEXT NOT NULL,\n      state TEXT NOT NULL,\n      revision INTEGER NOT NULL DEFAULT 1,\n      body TEXT NOT NULL,\n      body_hash TEXT NOT NULL,\n      created_at TEXT NOT NULL,\n      updated_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, correspondence_id)\n    );\n  ",
  "dag": "\n    CREATE TABLE IF NOT EXISTS mission_compensations (\n      project_id TEXT NOT NULL,\n      compensation_id TEXT NOT NULL,\n      mission_id TEXT NOT NULL,\n      task_id TEXT NOT NULL,\n      plan_version INTEGER NOT NULL,\n      idempotency_key TEXT NOT NULL,\n      action_kind TEXT NOT NULL,\n      status TEXT NOT NULL,\n      receipt_json TEXT,\n      created_at TEXT NOT NULL,\n      updated_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, compensation_id),\n      UNIQUE (project_id, mission_id, idempotency_key)\n    );\n  ",
  "academyGraduation": "\n    CREATE TABLE IF NOT EXISTS academy_graduations (\n      project_id TEXT NOT NULL,\n      graduation_id TEXT NOT NULL,\n      entity_id TEXT NOT NULL,\n      from_version INTEGER NOT NULL,\n      to_version INTEGER NOT NULL,\n      state TEXT NOT NULL,\n      body TEXT NOT NULL,\n      body_hash TEXT NOT NULL,\n      created_at TEXT NOT NULL,\n      updated_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, graduation_id)\n    );\n  ",
  "continuousImprovement": "\n    CREATE TABLE IF NOT EXISTS foundation_academy_links (\n      project_id TEXT NOT NULL,\n      link_id TEXT NOT NULL,\n      evolution_id TEXT NOT NULL,\n      signal_kind TEXT NOT NULL,\n      evidence_refs_json TEXT NOT NULL,\n      status TEXT NOT NULL,\n      created_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, link_id)\n    );\n  ",
  "budgetCheckpoints": "\n  CREATE TABLE IF NOT EXISTS budget_checkpoints (\n   project_id TEXT NOT NULL,\n   checkpoint_id TEXT NOT NULL,\n   mission_id TEXT NOT NULL,\n   state TEXT NOT NULL,\n   body TEXT NOT NULL,\n   body_hash TEXT NOT NULL,\n   created_at TEXT NOT NULL,\n   PRIMARY KEY (project_id, checkpoint_id)\n  );\n ",
  "unityCoordination": "\n    CREATE TABLE IF NOT EXISTS unity_asset_locks (\n      project_id TEXT NOT NULL,\n      normalized_path TEXT NOT NULL,\n      paired_meta_path TEXT,\n      owner_run_id TEXT NOT NULL,\n      owner_specialist TEXT NOT NULL,\n      mission_id TEXT NOT NULL,\n      lock_mode TEXT NOT NULL,\n      acquired_at TEXT NOT NULL,\n      expires_at INTEGER NOT NULL,\n      PRIMARY KEY (project_id, normalized_path)\n    );\n  ",
  "adapterDispatch": "\n    CREATE TABLE IF NOT EXISTS adapter_dispatches (\n      project_id TEXT NOT NULL,\n      dispatch_id TEXT NOT NULL,\n      mission_id TEXT NOT NULL,\n      run_id TEXT NOT NULL,\n      task_id TEXT,\n      instance_id TEXT,\n      specialist_id TEXT NOT NULL,\n      target_kind TEXT NOT NULL,\n      execution_mode TEXT NOT NULL,\n      status TEXT NOT NULL,\n      programmatic_invocation INTEGER NOT NULL,\n      prompt_digest TEXT,\n      acceptance_receipt_json TEXT,\n      completion_receipt_json TEXT,\n      cancel_receipt_json TEXT,\n      created_at TEXT NOT NULL,\n      updated_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, dispatch_id)\n    );\n  ",
  "adapterBindings": "\n    CREATE TABLE IF NOT EXISTS adapter_explicit_bindings (\n      project_id TEXT NOT NULL,\n      session_id TEXT NOT NULL,\n      mission_id TEXT NOT NULL,\n      run_id TEXT,\n      task_id TEXT,\n      instance_id TEXT,\n      bound_at TEXT NOT NULL,\n      PRIMARY KEY (project_id, session_id)\n    );\n    CREATE TABLE IF NOT EXISTS adapter_hook_events (\n      project_id TEXT NOT NULL,\n      event_id TEXT NOT NULL,\n      session_id TEXT NOT NULL,\n      mission_id TEXT,\n      run_id TEXT NOT NULL,\n      task_id TEXT,\n      instance_id TEXT,\n      hook_name TEXT NOT NULL,\n      sequence_num INTEGER,\n      occurred_at TEXT NOT NULL,\n      body TEXT NOT NULL,\n      PRIMARY KEY (project_id, event_id)\n    );\n  "
});
export const V6_SCHEMA_TABLES = Object.freeze(["temporary_mages","temporary_mage_experiences","policy_approvals","council_requests","arcane_correspondence","mission_compensations","academy_graduations","foundation_academy_links","budget_checkpoints","unity_asset_locks","adapter_dispatches","adapter_explicit_bindings","adapter_hook_events"]);
export function ensureV6SchemaGroup(db,group) {
  if(!Object.hasOwn(GROUPS,group))throw Error('Unknown V6 schema group');
  db.exec(GROUPS[group]);
}

function signature(db,table) {
  const columns=db.prepare('SELECT name,type,"notnull",dflt_value,pk FROM pragma_table_info(?) ORDER BY cid').all(table).map(x=>({...x}));
  const unique=db.prepare('SELECT name,origin,partial FROM pragma_index_list(?) WHERE "unique"=1').all(table)
    .map(x=>({origin:x.origin,partial:x.partial,columns:db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno').all(x.name).map(y=>y.name)}))
    .map(x=>JSON.stringify(x)).sort();
  return JSON.stringify({columns,unique});
}

// The version flag is not evidence that every required table is intact.
 // Verify before service constructors can silently recreate a lost table.
export function verifyV41(db) {
  const expected = new DatabaseSync(':memory:');
  try {
    for(const group of Object.keys(GROUPS))ensureV6SchemaGroup(expected,group);
    for(const name of V6_SCHEMA_TABLES) {
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)||signature(db,name)!==signature(expected,name))throw Error('Incompatible existing V6 table: '+name+'; preserve database for review');
    }
  } finally { expected.close(); }
}
export function migrateV41(db) {
  for(const group of Object.keys(GROUPS))ensureV6SchemaGroup(db,group);
  verifyV41(db);
}
