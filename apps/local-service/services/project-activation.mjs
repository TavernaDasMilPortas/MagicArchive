import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { id as assertId, hash } from '../../../packages/domain/index.mjs';

export const ACTIVATION_STATES = new Set(['unregistered', 'awaiting_local_consent', 'consented_active', 'expired']);

export function openProjectActivations(db, { dataDir = null } = {}) {
  const getStmt = db.prepare('SELECT * FROM project_activations WHERE project_id = ?');
  const getByRootStmt = db.prepare('SELECT * FROM project_activations WHERE lower(root_path) = lower(?)');
  const listStmt = db.prepare('SELECT * FROM project_activations ORDER BY updated_at DESC');

  const format = row => {
    if (!row) return null;
    const expired = row.status === 'awaiting_local_consent' && row.consent_expires_at && Date.parse(row.consent_expires_at) < Date.now();
    return {
      projectId: row.project_id,
      rootPath: row.root_path,
      status: expired ? 'expired' : row.status,
      consentExpiresAt: row.consent_expires_at ?? null,
      consentGrantedAt: row.consent_granted_at ?? null,
      pluginVersion: row.plugin_version ?? null,
      corePort: row.core_port ?? null,
      resumeHint: row.last_resume_hint ?? (row.status === 'consented_active'
        ? 'Projeto ativo; abra /magicarchive-foundation ou /mission.'
        : 'Aguardando confirmação visual local; execute MagicArchive-Setup.exe --consent.'),
      updatedAt: row.updated_at
    };
  };

  function getActivation(projectId, rootPath = null) {
    assertId(projectId, 'projectId');
    let row = getStmt.get(projectId);
    if (!row && rootPath) row = getByRootStmt.get(resolve(rootPath));
    if (!row) {
      return {
        projectId,
        rootPath: rootPath ? resolve(rootPath) : null,
        status: 'unregistered',
        consentExpiresAt: null,
        consentGrantedAt: null,
        resumeHint: 'Projeto ainda não ativado; solicite autorização local sem expor tokens.'
      };
    }
    return format(row);
  }

  function beginConsentRequest(projectId, rootPath, { ttlSeconds = 900, pluginVersion = null, corePort = null } = {}) {
    assertId(projectId, 'projectId');
    const cleanRoot = resolve(rootPath);
    const nonce = randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + Math.max(60, Math.min(3600, ttlSeconds)) * 1000).toISOString();
    const existing = getStmt.get(projectId);
    const nextStatus = existing?.status === 'consented_active' ? 'consented_active' : 'awaiting_local_consent';
    const hint = nextStatus === 'consented_active'
      ? 'Autorização local ativa.'
      : `Confirme localmente este projeto no diálogo do MagicArchive ou MagicArchive-Setup.exe --consent (expira em ${ttlSeconds}s).`;

    db.prepare(`
      INSERT INTO project_activations(project_id, root_path, status, consent_nonce, consent_expires_at, consent_granted_at, plugin_version, core_port, last_resume_hint, updated_at)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id) DO UPDATE SET
        root_path = excluded.root_path,
        status = CASE WHEN project_activations.status = 'consented_active' THEN 'consented_active' ELSE excluded.status END,
        consent_nonce = excluded.consent_nonce,
        consent_expires_at = excluded.consent_expires_at,
        plugin_version = COALESCE(excluded.plugin_version, project_activations.plugin_version),
        core_port = COALESCE(excluded.core_port, project_activations.core_port),
        last_resume_hint = excluded.last_resume_hint,
        updated_at = excluded.updated_at
    `).run(projectId, cleanRoot, nextStatus, nonce, expiresAt, existing?.consent_granted_at ?? null, pluginVersion, corePort, hint, now);

    return {
      ...format(getStmt.get(projectId)),
      consentNonce: nonce
    };
  }

  function confirmConsentLocal(projectId, rootPath, { consentNonce, actor = 'unknown', pluginVersion = null, corePort = null } = {}) {
    if (actor !== 'local_user') {
      const err = Error('CONSENT_ACTOR_FORBIDDEN: only the local user (not an agent) may confirm project consent');
      err.code = 'CONSENT_ACTOR_FORBIDDEN';
      throw err;
    }
    assertId(projectId, 'projectId');
    const cleanRoot = resolve(rootPath);
    const row = getStmt.get(projectId);
    if (!row || resolve(row.root_path).toLowerCase() !== cleanRoot.toLowerCase()) {
      const err = Error('CONSENT_PROJECT_MISMATCH: project root does not match pending activation');
      err.code = 'CONSENT_PROJECT_MISMATCH';
      throw err;
    }
    if (!row.consent_nonce || row.consent_nonce !== consentNonce) {
      const err = Error('CONSENT_NONCE_INVALID: invalid or already consumed consent nonce');
      err.code = 'CONSENT_NONCE_INVALID';
      throw err;
    }
    if (row.consent_expires_at && Date.parse(row.consent_expires_at) < Date.now()) {
      const err = Error('CONSENT_EXPIRED: consent request expired; generate a new consent request');
      err.code = 'CONSENT_EXPIRED';
      throw err;
    }

    const now = new Date().toISOString();
    const receiptDigest = hash(`${projectId}:${cleanRoot}:${now}:${consentNonce}`).slice(0, 32);
    const hint = 'Projeto autorizado localmente; use /magicarchive-foundation ou /mission.';
    db.prepare(`
      UPDATE project_activations
      SET status = 'consented_active',
          consent_nonce = NULL,
          consent_granted_at = ?,
          plugin_version = COALESCE(?, plugin_version),
          core_port = COALESCE(?, core_port),
          last_resume_hint = ?,
          updated_at = ?
      WHERE project_id = ?
    `).run(now, pluginVersion, corePort, hint, now, projectId);

    if (dataDir) {
      const receiptsDir = join(dataDir, 'activations');
      mkdirSync(receiptsDir, { recursive: true });
      writeFileSync(join(receiptsDir, `${projectId}.json`), JSON.stringify({
        schemaVersion: 1,
        projectId,
        rootPath: cleanRoot,
        status: 'consented_active',
        grantedAt: now,
        receiptDigest
      }, null, 2) + '\n', { mode: 0o600 });
    }

    return { ...format(getStmt.get(projectId)), receiptDigest };
  }

  function listActivations() {
    return listStmt.all().map(format);
  }

  return { getActivation, beginConsentRequest, confirmConsentLocal, listActivations };
}
