import {migrateV7} from './migration-v7.mjs';
import {migrateV8} from './migration-v8.mjs';
import {migrateV9} from './migration-v9.mjs';
import {migrateV10} from './migration-v10.mjs';
import {migrateV11} from './migration-v11.mjs';
import {migrateV12} from './migration-v12.mjs';
import {migrateV13} from './migration-v13.mjs';
import {migrateV14} from './migration-v14.mjs';
import {migrateV15} from './migration-v15.mjs';
import {migrateV16} from './migration-v16.mjs';
import {migrateV17} from './migration-v17.mjs';
import {migrateV18} from './migration-v18.mjs';
import {migrateV19} from './migration-v19.mjs';
import {migrateV20} from './migration-v20.mjs';
import {migrateV21} from './migration-v21.mjs';
import {migrateV22} from './migration-v22.mjs';
import {migrateV23} from './migration-v23.mjs';
import {migrateV24} from './migration-v24.mjs';
import {migrateV25} from './migration-v25.mjs';
import {migrateV26} from './migration-v26.mjs';
import {migrateV27} from './migration-v27.mjs';
import {migrateV28} from './migration-v28.mjs';
import {migrateV29} from './migration-v29.mjs';
import {migrateV30} from './migration-v30.mjs';
import {migrateV31} from './migration-v31.mjs';
import {migrateV32} from './migration-v32.mjs';
import {migrateV33} from './migration-v33.mjs';
import {migrateV34} from './migration-v34.mjs';
import {migrateV35} from './migration-v35.mjs';
import {migrateV36} from './migration-v36.mjs';
import {migrateV37} from './migration-v37.mjs';
import {migrateV38} from './migration-v38.mjs';
import {migrateV39} from './migration-v39.mjs';
import {migrateV40} from './migration-v40.mjs';
import {migrateV41,verifyV41} from './migration-v41.mjs';
import {migrateV42,verifyV42} from './migration-v42.mjs';
import {migrateV43,verifyV43} from './migration-v43.mjs';
import {migrateV44,verifyV44} from './migration-v44.mjs';
import {migrateV45,verifyV45} from './migration-v45.mjs';
export const LATEST_SCHEMA_VERSION = 45;

const MIGRATIONS = [
  {
    version: 1,
    name: 'v1_events_base',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS events(
          cursor INTEGER PRIMARY KEY AUTOINCREMENT,
          project TEXT NOT NULL,
          event_id TEXT NOT NULL UNIQUE,
          body TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_project ON events(project, cursor);
        CREATE TABLE IF NOT EXISTS schema_migrations(
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );
      `);
    }
  },
  {
    version: 2,
    name: 'v2_delegations_and_migrations_audit',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations(
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS delegations(
          delegation_id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          mission_id TEXT NOT NULL,
          plan_version INTEGER NOT NULL,
          task_id TEXT NOT NULL,
          specialist_id TEXT NOT NULL,
          state TEXT NOT NULL,
          body TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_delegations_project ON delegations(project_id, state);
      `);
    }
  },
  {
    version: 3,
    name: 'v3_mechanical_metrics',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS metrics_outcomes (
          outcome_id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          body TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS metrics_telemetry (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          project_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          bytes INTEGER NOT NULL,
          run_id TEXT,
          at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_metrics_outcomes_project ON metrics_outcomes(project_id);
        CREATE INDEX IF NOT EXISTS idx_metrics_telemetry_project ON metrics_telemetry(project_id);
      `);
    }
  },
  {
    version: 4,
    name: 'v4_metrics_optin_and_world_layout',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS metrics_settings (
          project_id TEXT PRIMARY KEY,
          opt_in INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS world_layouts (
          project_id TEXT PRIMARY KEY,
          version INTEGER NOT NULL,
          seed INTEGER NOT NULL,
          revision INTEGER NOT NULL,
          body TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    }
  },
  {
    version: 5,
    name: 'v5_foundation_sessions',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS foundation_sessions (
          project_id TEXT PRIMARY KEY,
          stage TEXT NOT NULL,
          body TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    }
  },
  {
    version: 6,
    name: 'v6_world_layout_history',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS world_layout_history (
          project_id TEXT NOT NULL,
          revision INTEGER NOT NULL,
          seed INTEGER NOT NULL,
          cursor_at INTEGER NOT NULL DEFAULT 0,
          body TEXT NOT NULL,
          saved_at TEXT NOT NULL,
          PRIMARY KEY(project_id, revision)
        );
      `);
    }
  },
  { version: 7, name: 'v7_scopes_operations_and_receipts', up: migrateV7 },
  { version: 8, name: 'v8_missions_and_criteria', up: migrateV8 },
  { version: 9, name: 'v9_mission_questions', up: migrateV9 },
  { version: 10, name: 'v10_invocation_observations', up: migrateV10 },
  { version: 11, name: 'v11_evaluation_suites', up: migrateV11 },
  { version: 12, name: 'v12_creator_preferences', up: migrateV12 },
  { version: 13, name: 'v13_research_queue_and_budget', up: migrateV13 },
  { version: 14, name: 'v14_engineering_tool_versions', up: migrateV14 },
  { version: 15, name: 'v15_academy_entity_versions', up: migrateV15 },
  { version: 16, name: 'v16_evaluation_reproductions', up: migrateV16 },
  { version: 17, name: 'v17_assisted_quota_snapshots', up: migrateV17 },
  { version: 18, name: 'v18_contract_candidates', up: migrateV18 },
  { version: 19, name: 'v19_portal_capability_snapshots', up: migrateV19 },
  { version: 20, name: 'v20_engineering_tool_dispositions', up: migrateV20 },
  { version: 21, name: 'v21_global_guild_candidates', up: migrateV21 },
  { version: 22, name: 'v22_academy_experiments', up: migrateV22 },
  { version: 23, name: 'v23_managed_worktrees', up: migrateV23 },
  { version: 24, name: 'v24_experiment_chambers', up: migrateV24 },
  { version: 25, name: 'v25_entity_evolution', up: migrateV25 },
  { version: 26, name: 'v26_core_improvements', up: migrateV26 },
  { version: 27, name: 'v27_forge_sandbox_trials', up: migrateV27 },
  { version: 28, name: 'v28_controlled_experiments', up: migrateV28 },
  { version: 29, name: 'v29_forge_mission_use', up: migrateV29 },
  { version: 30, name: 'v30_academy_promotion_gate', up: migrateV30 },
  { version: 31, name: 'v31_guild_summary_approvals', up: migrateV31 },
  { version: 32, name: 'v32_guided_foundation_and_revision_jobs', up: migrateV32 },
  { version: 33, name: 'v33_portable_project_identity', up: migrateV33 },
  { version: 34, name: 'v34_shared_devices', up: migrateV34 },
  { version: 35, name: 'v35_learning_curation', up: migrateV35 },
  { version: 36, name: 'v36_foundation_jobs_cache_telemetry', up: migrateV36 },
  { version: 37, name: 'v37_foundation_risks_and_fingerprints', up: migrateV37 },
  { version: 38, name: 'v38_project_activations', up: migrateV38 },
  { version: 39, name: 'v39_consent_hmac_replay', up: migrateV39 },
  { version: 40, name: 'v40_learning_experiences_and_incremental_evolution', up: migrateV40 },
  { version: 41, name: 'v41_v6_coordination_and_authority_tables', up: migrateV41 },
  { version: 42, name: 'v42_native_human_intents', up: migrateV42 },
  { version: 43, name: 'v43_learning_arsenal_journals', up: migrateV43 },
  { version: 44, name: 'v44_project_operational_settings', up: migrateV44 },
  { version: 45, name: 'v45_native_interactions', up: migrateV45 }
];

export function getSchemaVersion(db) {
  const row = db.prepare('PRAGMA user_version').get();
  return Number(row?.user_version ?? 0);
}

export function listAppliedMigrations(db) {
  const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get();
  if (!hasTable) return [];
  return db.prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC').all();
}

export function applyMigrations(db) {
  db.exec('PRAGMA busy_timeout=5000;');
  const current = getSchemaVersion(db);
  if (current > LATEST_SCHEMA_VERSION) {
    throw new Error(`Database schema version ${current} is newer than supported ${LATEST_SCHEMA_VERSION}`);
  }

  // Reject damaged authority schemas before applying a later migration.
  if(current>=41)verifyV41(db);
  if(current>=42)verifyV42(db);
  if(current>=43)verifyV43(db);
  if(current>=44)verifyV44(db);
  if(current>=45)verifyV45(db);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      if (getSchemaVersion(db) >= m.version) { db.exec('COMMIT'); continue; }
      m.up(db);
      db.prepare('INSERT OR IGNORE INTO schema_migrations(version, name, applied_at) VALUES(?, ?, ?)').run(
        m.version,
        m.name,
        new Date().toISOString()
      );
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error(`Migration v${m.version} (${m.name}) failed: ${err.message}`);
    }
  }
  // Verify existing v41 stores too; do not recreate missing authority tables.
  verifyV41(db);
  verifyV42(db);
  verifyV43(db);
  verifyV44(db);
  verifyV45(db);
  return getSchemaVersion(db);
}
