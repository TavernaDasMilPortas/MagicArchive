import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { verifyOperationalCompetencyDelivery } from '../packages/project-kit/foundation/operational-rubric.mjs';

/**
 * Read-only deterministic reproduction & audit of Foundation proposal context packs.
 * Opens SQLite strictly read-only, never touches service.lock, and never mutates state.
 */
export function auditProposalContextPacksReadOnly({ dataDir, projectId, maxBytes = 24000 } = {}) {
  const dbPath = join(resolve(dataDir), 'events.sqlite');
  if (!existsSync(dbPath)) {
    throw Error(`AUDIT_DB_NOT_FOUND: ${dbPath}`);
  }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const row = db.prepare('SELECT body FROM foundation_sessions WHERE project_id = ?').get(projectId);
    if (!row?.body) {
      throw Error(`AUDIT_SESSION_NOT_FOUND: ${projectId}`);
    }
    const session = JSON.parse(row.body);
    const proposal = session.proposal;
    if (!proposal) {
      throw Error(`AUDIT_PROPOSAL_NOT_FOUND: ${projectId}`);
    }
    const operationalDelivery = verifyOperationalCompetencyDelivery(proposal, { maxBytes });
    return {
      readOnly: true,
      coreLockTouched: false,
      projectId,
      sessionId: session.sessionId ?? null,
      proposalVersion: proposal.proposalVersion ?? null,
      proposalHash: proposal.proposalHash ?? null,
      reviewedCommit: proposal.knowledgeModel?.reviewedCommit ?? proposal.architectureMap?.reviewedCommit ?? null,
      discoveryHeadCommit: session.discovery?.git?.headCommit ?? null,
      operationalDelivery
    };
  } finally {
    db.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = name => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
  };
  try {
    const res = auditProposalContextPacksReadOnly({
      dataDir: flag('--data') || resolve(process.env.LOCALAPPDATA || '.', 'MagicArchive', 'data'),
      projectId: flag('--project-id'),
      maxBytes: Number(flag('--max-bytes') || 24000)
    });
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exit(1);
  }
}
