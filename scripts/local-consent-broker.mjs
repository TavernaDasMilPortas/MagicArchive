import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '../apps/local-service/migrations.mjs';
import { openProjectActivations } from '../apps/local-service/services/project-activation.mjs';
import { id as assertId } from '../packages/domain/index.mjs';

export function requestLocalConsent({ dataDir, projectId, rootPath, ttlSeconds = 900 }) {
  assertId(projectId, 'projectId');
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    const req = activations.beginConsentRequest(projectId, rootPath, { ttlSeconds });
    // Store non-secret UI prompt descriptor locally; never inside the project workspace.
    const pendingPath = join(dataDir, 'activations', `${projectId}.pending.json`);
    mkdirSync(join(dataDir, 'activations'), { recursive: true });
    writeFileSync(pendingPath, JSON.stringify({
      projectId,
      rootPath: resolve(rootPath),
      consentNonce: req.consentNonce,
      expiresAt: req.consentExpiresAt
    }, null, 2) + '\n', { mode: 0o600 });
    return { ...req, pendingPath };
  } finally {
    db.close();
  }
}

export function confirmLocalConsent({ dataDir, projectId, rootPath, consentNonce = null, actor = 'local_user' }) {
  assertId(projectId, 'projectId');
  const db = new DatabaseSync(join(dataDir, 'events.sqlite'));
  try {
    applyMigrations(db);
    const activations = openProjectActivations(db, { dataDir });
    let nonce = consentNonce;
    const pendingPath = join(dataDir, 'activations', `${projectId}.pending.json`);
    if (!nonce && existsSync(pendingPath)) {
      const pending = JSON.parse(readFileSync(pendingPath, 'utf8'));
      nonce = pending.consentNonce;
    }
    const result = activations.confirmConsentLocal(projectId, rootPath, { consentNonce: nonce, actor });
    if (existsSync(pendingPath)) {
      rmSync(pendingPath, { force: true });
    }
    return result;
  } finally {
    db.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(pathToFileURL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const args = process.argv.slice(2);
  const flag = name => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : null;
  };
  const dataDir = flag('--data') || join(process.env.LOCALAPPDATA || '.', 'MagicArchive');
  const projectId = flag('--project-id');
  const rootPath = flag('--project');
  const action = args.includes('--confirm') ? 'confirm' : 'request';
  if (!projectId || !rootPath) {
    console.error('Usage: local-consent-broker.mjs --project-id <id> --project <path> [--data <dir>] [--confirm --nonce <n>]');
    process.exit(2);
  }
  const res = action === 'confirm'
    ? confirmLocalConsent({ dataDir, projectId, rootPath, consentNonce: flag('--nonce'), actor: 'local_user' })
    : requestLocalConsent({ dataDir, projectId, rootPath });
  console.log(JSON.stringify(res, null, 2));
}
