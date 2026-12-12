import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { id as assertId, hash } from '../../../packages/domain/index.mjs';

export const ACTIVATION_STATES = new Set(['unregistered', 'awaiting_local_consent', 'consented_active', 'expired']);

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a.length || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function readLocalAdminSecret(dataDir) {
  if (!dataDir) return null;
  const tokenPath = join(dataDir, 'token');
  if (!existsSync(tokenPath)) return null;
  const st = lstatSync(tokenPath);
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 4096) {
    throw Error('UNSAFE_LOCAL_ADMIN_TOKEN');
  }
  const secret = readFileSync(tokenPath, 'utf8').trim();
  if (!secret || secret.length < 16) throw Error('INVALID_LOCAL_ADMIN_TOKEN');
  return secret;
}

function canonicalRootPath(rootPath) {
  const resolved = resolve(rootPath);
  try {
    return realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

function computeConsentHmac(secret, payload) {
  if (!secret) return null;
  const canonical = JSON.stringify({
    schemaVersion: 2,
    projectId: payload.projectId,
    rootPath: canonicalRootPath(payload.rootPath),
    action: payload.action ?? null,
    proposalHash: payload.proposalHash ?? null,
    previewHash: payload.previewHash ?? null,
    grantedAt: payload.grantedAt,
    receiptDigest: payload.receiptDigest
  });
  return createHmac('sha256', secret).update(canonical).digest('hex');
}

export function openProjectActivations(db, { dataDir = null } = {}) {
  const getStmt = db.prepare('SELECT * FROM project_activations WHERE project_id = ?');
  const getByRootStmt = db.prepare('SELECT * FROM project_activations WHERE lower(root_path) = lower(?)');
  const listStmt = db.prepare('SELECT * FROM project_activations ORDER BY updated_at DESC');
  const getConsumedNonceStmt = db.prepare('SELECT nonce, project_id, used_at FROM project_consent_nonces WHERE nonce = ?');
  const insertConsumedNonceStmt = db.prepare('INSERT INTO project_consent_nonces(nonce, project_id, used_at) VALUES(?, ?, ?)');

  const format = row => {
    if (!row) return null;
    const expired = row.status === 'awaiting_local_consent' && row.consent_expires_at && Date.parse(row.consent_expires_at) < Date.now();
    return {
      projectId: row.project_id,
      rootPath: row.root_path,
      status: expired ? 'expired' : row.status,
      consentExpiresAt: row.consent_expires_at ?? null,
      consentGrantedAt: row.consent_granted_at ?? null,
      consentAction: row.consent_action ?? null,
      consentProposalHash: row.consent_proposal_hash ?? null,
      consentPreviewHash: row.consent_preview_hash ?? null,
      pluginVersion: row.plugin_version ?? null,
      corePort: row.core_port ?? null,
      resumeHint: row.last_resume_hint ?? (row.status === 'consented_active'
        ? 'Projeto ativo; abra /magicarchive-foundation ou /mission.'
        : 'Aguardando confirmação visual local interativa; abra a Biblioteca local ou MagicArchive-Setup.exe --consent.'),
      updatedAt: row.updated_at
    };
  };

  function getActivation(projectId, rootPath = null) {
    assertId(projectId, 'projectId');
    let row = getStmt.get(projectId);
    if (!row && rootPath) row = getByRootStmt.get(canonicalRootPath(rootPath));
    if (!row) {
      return {
        projectId,
        rootPath: rootPath ? canonicalRootPath(rootPath) : null,
        status: 'unregistered',
        consentExpiresAt: null,
        consentGrantedAt: null,
        consentAction: null,
        consentProposalHash: null,
        consentPreviewHash: null,
        resumeHint: 'Projeto ainda não ativado; solicite autorização local sem expor tokens.'
      };
    }
    return format(row);
  }

  function beginConsentRequest(projectId, rootPath, {
    ttlSeconds = 900,
    action = null,
    proposalHash = null,
    previewHash = null,
    pluginVersion = null,
    corePort = null
  } = {}) {
    assertId(projectId, 'projectId');
    const cleanRoot = canonicalRootPath(rootPath);
    const nonce = randomBytes(24).toString('hex');
    const now = new Date().toISOString();
    const boundedTtl = Math.max(60, Math.min(3600, ttlSeconds));
    const expiresAt = new Date(Date.now() + boundedTtl * 1000).toISOString();
    const existing = getStmt.get(projectId);
    if(existing&&((process.platform==='win32'?canonicalRootPath(existing.root_path).toLowerCase():canonicalRootPath(existing.root_path))!==(process.platform==='win32'?cleanRoot.toLowerCase():cleanRoot)))throw Object.assign(Error('CONSENT_PROJECT_MISMATCH: existing activation belongs to another root'),{code:'CONSENT_PROJECT_MISMATCH'});
    const matches=db.prepare('SELECT project_id FROM project_activations WHERE lower(root_path)=lower(?) AND project_id<>? LIMIT 1').get(cleanRoot,projectId);
    if(matches)throw Object.assign(Error('CONSENT_PROJECT_MISMATCH: root already belongs to another project'),{code:'CONSENT_PROJECT_MISMATCH'});
    const nextStatus = existing?.status === 'consented_active' && !action ? 'consented_active' : 'awaiting_local_consent';
    const hint = nextStatus === 'consented_active'
      ? 'Autorização local ativa.'
      : `Confirme localmente este projeto no painel autenticado ou GUI MagicArchive-Setup.exe --consent (expira em ${boundedTtl}s).`;

    db.prepare(`
      INSERT INTO project_activations(
        project_id, root_path, status, consent_nonce, consent_expires_at, consent_granted_at,
        consent_action, consent_proposal_hash, consent_preview_hash,
        plugin_version, core_port, last_resume_hint, updated_at
      )
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(project_id) DO UPDATE SET
        root_path = excluded.root_path,
        status = CASE WHEN project_activations.status = 'consented_active' AND excluded.consent_action IS NULL THEN 'consented_active' ELSE excluded.status END,
        consent_nonce = excluded.consent_nonce,
        consent_expires_at = excluded.consent_expires_at,
        consent_action = excluded.consent_action,
        consent_proposal_hash = excluded.consent_proposal_hash,
        consent_preview_hash = excluded.consent_preview_hash,
        plugin_version = COALESCE(excluded.plugin_version, project_activations.plugin_version),
        core_port = COALESCE(excluded.core_port, project_activations.core_port),
        last_resume_hint = excluded.last_resume_hint,
        updated_at = excluded.updated_at
    `).run(
      projectId,
      cleanRoot,
      nextStatus,
      nonce,
      expiresAt,
      existing?.consent_granted_at ?? null,
      action,
      proposalHash,
      previewHash,
      pluginVersion,
      corePort,
      hint,
      now
    );

    return {
      ...format(getStmt.get(projectId)),
      consentNonce: nonce
    };
  }

  function confirmConsentLocal(projectId, rootPath, {
    consentNonce,
    actor = 'unknown',
    adminSecret = null,
    expectedProposalHash = null,
    expectedPreviewHash = null,
    pluginVersion = null,
    corePort = null
  } = {}) {
    if (actor !== 'local_user') {
      const err = Error('CONSENT_ACTOR_FORBIDDEN: only the local user (not an agent) may confirm project consent');
      err.code = 'CONSENT_ACTOR_FORBIDDEN';
      throw err;
    }
    assertId(projectId, 'projectId');
    const localToken = readLocalAdminSecret(dataDir);
    if (localToken && !safeEqualHex(String(adminSecret ?? ''), localToken)) {
      const err = Error('CONSENT_ADMIN_SECRET_INVALID: local Core admin secret is required to seal consent receipt');
      err.code = 'CONSENT_ADMIN_SECRET_INVALID';
      throw err;
    }

    const cleanRoot = canonicalRootPath(rootPath);
    if (!consentNonce || typeof consentNonce !== 'string') {
      const err = Error('CONSENT_NONCE_INVALID: missing consent nonce');
      err.code = 'CONSENT_NONCE_INVALID';
      throw err;
    }
    const replayed = getConsumedNonceStmt.get(consentNonce);
    if (replayed) {
      const err = Error('CONSENT_NONCE_REPLAYED: consent nonce was already consumed');
      err.code = 'CONSENT_NONCE_REPLAYED';
      throw err;
    }

    const row = getStmt.get(projectId);
    if (!row || canonicalRootPath(row.root_path).toLowerCase() !== cleanRoot.toLowerCase()) {
      const err = Error('CONSENT_PROJECT_MISMATCH: project root does not match pending activation');
      err.code = 'CONSENT_PROJECT_MISMATCH';
      throw err;
    }
    if (!row.consent_nonce || !safeEqualHex(row.consent_nonce, consentNonce)) {
      const err = Error('CONSENT_NONCE_INVALID: invalid or already consumed consent nonce');
      err.code = 'CONSENT_NONCE_INVALID';
      throw err;
    }
    if (row.consent_expires_at && Date.parse(row.consent_expires_at) < Date.now()) {
      const err = Error('CONSENT_EXPIRED: consent request expired; generate a new consent request');
      err.code = 'CONSENT_EXPIRED';
      throw err;
    }
    if (row.consent_proposal_hash && expectedProposalHash && row.consent_proposal_hash !== expectedProposalHash) {
      const err = Error('CONSENT_PROPOSAL_STALE: proposal hash changed after consent request was issued');
      err.code = 'CONSENT_PROPOSAL_STALE';
      throw err;
    }
    if (row.consent_preview_hash && expectedPreviewHash && row.consent_preview_hash !== expectedPreviewHash) {
      const err = Error('CONSENT_PROPOSAL_STALE: preview hash changed after consent request was issued');
      err.code = 'CONSENT_PROPOSAL_STALE';
      throw err;
    }
    if (expectedProposalHash && !row.consent_proposal_hash && row.consent_action === 'approve_foundation') {
      const err = Error('CONSENT_PROPOSAL_STALE: pending approval request did not bind expectedProposalHash');
      err.code = 'CONSENT_PROPOSAL_STALE';
      throw err;
    }

    const now = new Date().toISOString();
    const receiptDigest = hash(`${projectId}:${cleanRoot}:${now}:${consentNonce}`).slice(0, 32);
    const signingKey = localToken ?? adminSecret ?? null;
    const receiptHmac = signingKey
      ? computeConsentHmac(signingKey, {
          projectId,
          rootPath: cleanRoot,
          action: row.consent_action ?? null,
          proposalHash: row.consent_proposal_hash ?? null,
          previewHash: row.consent_preview_hash ?? null,
          grantedAt: now,
          receiptDigest
        })
      : null;

    const hint = 'Projeto autorizado localmente; use /magicarchive-foundation ou /mission.';
    db.exec('BEGIN IMMEDIATE');
    try {
      insertConsumedNonceStmt.run(consentNonce, projectId, now);
      db.prepare(`
        UPDATE project_activations
        SET status = 'consented_active',
            consent_nonce = NULL,
            consent_granted_at = ?,
            consent_hmac = ?,
            plugin_version = COALESCE(?, plugin_version),
            core_port = COALESCE(?, core_port),
            last_resume_hint = ?,
            updated_at = ?
        WHERE project_id = ?
      `).run(now, receiptHmac, pluginVersion, corePort, hint, now, projectId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    if (dataDir) {
      const receiptsDir = join(dataDir, 'activations');
      mkdirSync(receiptsDir, { recursive: true });
      const receiptPath = join(receiptsDir, `${projectId}.json`);
      const tmp = `${receiptPath}.${randomBytes(8).toString('hex')}.tmp`;
      writeFileSync(tmp, JSON.stringify({
        schemaVersion: 2,
        projectId,
        rootPath: cleanRoot,
        status: 'consented_active',
        action: row.consent_action ?? null,
        proposalHash: row.consent_proposal_hash ?? null,
        previewHash: row.consent_preview_hash ?? null,
        grantedAt: now,
        receiptDigest,
        receiptHmac
      }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
      renameSync(tmp, receiptPath);
    }

    return { ...format(getStmt.get(projectId)), receiptDigest, receiptHmac };
  }

  function verifyActivationGrant(projectId, rootPath = null, { requireHmac = true } = {}) {
    assertId(projectId, 'projectId');
    const row = getStmt.get(projectId);
    if (!row || row.status !== 'consented_active') {
      const err = Error('PROJECT_ACTIVATION_REQUIRED: local project consent is not active');
      err.code = 'PROJECT_ACTIVATION_REQUIRED';
      throw err;
    }
    if (rootPath && canonicalRootPath(row.root_path).toLowerCase() !== canonicalRootPath(rootPath).toLowerCase()) {
      const err = Error('CONSENT_PROJECT_MISMATCH: activation root does not match project root');
      err.code = 'CONSENT_PROJECT_MISMATCH';
      throw err;
    }
    if (dataDir) {
      const receiptPath = join(dataDir, 'activations', `${projectId}.json`);
      if (!existsSync(receiptPath)) {
        const err = Error('CONSENT_RECEIPT_MISSING: local activation receipt not found on disk');
        err.code = 'CONSENT_RECEIPT_MISSING';
        throw err;
      }
      const st = lstatSync(receiptPath);
      if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > 65536) {
        const err = Error('CONSENT_RECEIPT_TAMPERED: unsafe activation receipt file');
        err.code = 'CONSENT_RECEIPT_TAMPERED';
        throw err;
      }
      const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
      if (receipt.projectId !== projectId || receipt.status !== 'consented_active' || canonicalRootPath(receipt.rootPath).toLowerCase() !== canonicalRootPath(row.root_path).toLowerCase()) {
        const err = Error('CONSENT_RECEIPT_TAMPERED: activation receipt fields do not match database');
        err.code = 'CONSENT_RECEIPT_TAMPERED';
        throw err;
      }
      const localToken = readLocalAdminSecret(dataDir);
      if (localToken && requireHmac) {
        const expectedHmac = computeConsentHmac(localToken, {
          projectId: receipt.projectId,
          rootPath: receipt.rootPath,
          action: receipt.action ?? null,
          proposalHash: receipt.proposalHash ?? null,
          previewHash: receipt.previewHash ?? null,
          grantedAt: receipt.grantedAt,
          receiptDigest: receipt.receiptDigest
        });
        if (!receipt.receiptHmac || !row.consent_hmac || !safeEqualHex(receipt.receiptHmac, expectedHmac) || !safeEqualHex(row.consent_hmac, expectedHmac)) {
          const err = Error('CONSENT_RECEIPT_TAMPERED: activation HMAC verification failed');
          err.code = 'CONSENT_RECEIPT_TAMPERED';
          throw err;
        }
      }
    }
    return format(row);
  }

  function listActivations() {
    return listStmt.all().map(format);
  }

  return {
    getActivation,
    beginConsentRequest,
    confirmConsentLocal,
    verifyActivationGrant,
    listActivations
  };
}
