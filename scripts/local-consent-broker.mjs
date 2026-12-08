import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import { id as assertId } from '../packages/domain/index.mjs';

export function requestLocalConsent({
  dataDir,
  projectId,
  rootPath,
  ttlSeconds = 900,
  action = null,
  proposalHash = null,
  previewHash = null
}) {
  assertId(projectId, 'projectId');
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    const req = activations.beginConsentRequest(projectId, rootPath, {
      ttlSeconds,
      action,
      proposalHash,
      previewHash
    });
    // Store non-secret display metadata only; NEVER store consentNonce on plaintext disk.
    const pendingPath = join(dataDir, 'activations', `${projectId}.pending.json`);
    mkdirSync(join(dataDir, 'activations'), { recursive: true });
    writeFileSync(pendingPath, JSON.stringify({
      projectId,
      rootPath: resolve(rootPath),
      action,
      proposalHash,
      previewHash,
      expiresAt: req.consentExpiresAt
    }, null, 2) + '\n', { mode: 0o600 });
    return { ...req, pendingPath };
  } finally {
    db.close();
  }
}

export function confirmLocalConsent({
  dataDir,
  projectId,
  rootPath,
  consentNonce,
  adminSecret = null,
  interactiveProof = false,
  expectedProposalHash = null,
  expectedPreviewHash = null,
  actor = 'unknown'
}) {
  assertId(projectId, 'projectId');
  if (interactiveProof !== true) {
    const err = Error('CONSENT_INTERACTIVE_REQUIRED: programmatic consent confirmation requires verified interactive local user proof');
    err.code = 'CONSENT_INTERACTIVE_REQUIRED';
    throw err;
  }
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    const result = activations.confirmConsentLocal(projectId, rootPath, {
      consentNonce,
      adminSecret,
      expectedProposalHash,
      expectedPreviewHash,
      actor
    });
    const pendingPath = join(dataDir, 'activations', `${projectId}.pending.json`);
    if (existsSync(pendingPath)) {
      rmSync(pendingPath, { force: true });
    }
    return result;
  } finally {
    db.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--confirm') || args.includes('--yes') || args.includes('--auto-confirm') || args.includes('--actor')) {
    console.error('CONSENT_HEADLESS_FORBIDDEN: interactive human confirmation via trusted local UI (MagicArchive-Setup.exe GUI or authenticated local dashboard) is required.');
    process.exit(4);
  }
  const flag = name => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const dataDir = flag('--data') || join(process.env.LOCALAPPDATA || '.', 'MagicArchive');
  const projectId = flag('--project-id');
  const rootPath = flag('--project');
  const action = flag('--action');
  const proposalHash = flag('--proposal-hash');
  if (!projectId || !rootPath) {
    console.error('Usage: local-consent-broker.mjs --project-id <id> --project <path> [--data <dir>] [--action <name>] [--proposal-hash <hash>]');
    process.exit(2);
  }
  const req = requestLocalConsent({ dataDir, projectId, rootPath, action, proposalHash });
  const { consentNonce: _hidden, ...publicOutput } = req;
  console.log(JSON.stringify(publicOutput, null, 2));
}
