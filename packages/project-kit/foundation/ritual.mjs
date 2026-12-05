import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import { prepareCandidate, installCandidate, rollbackCandidate } from '../academy/staging.mjs';
import { loadCatalog } from '../importer.mjs';
import { discoverProject } from './discovery.mjs';
import { composeGuildProposal } from './guild-composer.mjs';

const ALLOWED_WRITE_PREFIXES = ['docs/magicarchive/', '.agents/'];

function ensureSafeFoundationRelPath(relPath) {
  const norm = String(relPath ?? '').replaceAll('\\', '/');
  if (!norm || norm.includes('..') || norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) {
    throw new Error(`Unsafe foundation write path: ${relPath}`);
  }
  if (!ALLOWED_WRITE_PREFIXES.some(p => norm.startsWith(p))) {
    throw new Error(`Foundation writes restricted to config/docs/definitions (${ALLOWED_WRITE_PREFIXES.join(', ')}); refused ${norm}`);
  }
  return norm;
}

export function ensureFoundationTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS foundation_sessions (
      project_id TEXT PRIMARY KEY,
      stage TEXT NOT NULL,
      body TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function loadSession(db, projectId) {
  ensureFoundationTable(db);
  const row = db.prepare('SELECT stage, body, updated_at FROM foundation_sessions WHERE project_id = ?').get(id(projectId, 'projectId'));
  if (!row) return null;
  return JSON.parse(row.body);
}

function saveSession(db, session) {
  ensureFoundationTable(db);
  const now = new Date().toISOString();
  const next = { ...session, updatedAt: now };
  db.prepare(
    'INSERT INTO foundation_sessions(project_id, stage, body, updated_at) VALUES(?, ?, ?, ?) ON CONFLICT(project_id) DO UPDATE SET stage=excluded.stage, body=excluded.body, updated_at=excluded.updated_at'
  ).run(next.projectId, next.stage, JSON.stringify(next), now);
  return next;
}

function formatDossierMarkdown(draft) {
  return [
    `# ${draft.title}`,
    '',
    `- **Sistema:** \`${draft.systemId}\``,
    `- **Revisão Git inspecionada:** \`${draft.reviewedCommit}\``,
    `- **Caminhos associados:** ${draft.paths.map(p => `\`${p}\``).join(', ')}`,
    '',
    '## Fatos Observados',
    ...(draft.observedFacts.length ? draft.observedFacts.map(x => `- ${x}`) : ['- (nenhum fato adicional)']),
    '',
    '## Intenções Documentadas',
    ...(draft.documentedIntentions.length ? draft.documentedIntentions.map(x => `- ${x}`) : ['- Nenhuma referência documental prévia identificada.']),
    '',
    '## Dependências e Contratos',
    `- **Depende de:** ${draft.dependencies.outgoing.length ? draft.dependencies.outgoing.join(', ') : 'nenhum declarado'}`,
    `- **Consumido por:** ${draft.dependencies.incoming.length ? draft.dependencies.incoming.join(', ') : 'nenhum observado'}`,
    '',
    '## Hipóteses e Lacunas de Conhecimento',
    ...(draft.hypotheses.length ? draft.hypotheses.map(x => `- ${x}`) : ['- Nenhuma lacuna imediata registrada.']),
    '',
    '## Amostra de Arquivos Associados',
    ...(draft.sampleFiles.length ? draft.sampleFiles.map(f => `- \`${f}\``) : ['- (nenhum arquivo de código amostrado)']),
    ''
  ].join('\n');
}

export function getFoundationStatus(db, projectId) {
  const session = loadSession(db, projectId);
  if (!session) {
    return {
      exists: false,
      projectId,
      stage: 'not_started',
      session: null
    };
  }
  return {
    exists: true,
    projectId,
    stage: session.stage,
    session
  };
}

export function startOrResumeFoundation(db, dataDir, projectId, root, opts = {}) {
  id(projectId, 'projectId');
  const existing = loadSession(db, projectId);
  if (existing && !opts.forceRediscover && ['composition', 'approval', 'materialization', 'activation', 'completed'].includes(existing.stage)) {
    return { resumed: true, session: existing };
  }

  const discovery = discoverProject(root, opts);
  const existingCatalog = loadCatalog(root);
  const proposal = composeGuildProposal(discovery, existingCatalog, opts);

  const session = {
    schemaVersion: 1,
    sessionId: existing?.sessionId ?? ('fnd-' + randomUUID().slice(0, 12)),
    projectId,
    projectRoot: resolve(root),
    stage: 'composition',
    stagesHistory: [
      { stage: 'discovery', at: discovery.discoveredAt, contextBytesRead: discovery.metrics.contextBytesRead, durationMs: discovery.metrics.durationMs },
      { stage: 'analysis', at: discovery.discoveredAt },
      { stage: 'composition', at: proposal.generatedAt }
    ],
    discovery,
    proposal,
    approval: existing?.approval ?? null,
    materialization: existing?.materialization ?? null,
    activation: existing?.activation ?? null,
    observableCosts: {
      discoveryBytesRead: discovery.metrics.contextBytesRead,
      discoveryDurationMs: discovery.metrics.durationMs,
      filesScanned: discovery.metrics.filesScanned,
      tokenCountStatus: 'unavailable_not_fabricated'
    },
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const saved = saveSession(db, session);
  return { resumed: false, session: saved };
}

export function approveFoundationProposal(db, projectId, opts = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found; run discovery/composition first');
  if (!['composition', 'approval', 'rolled_back'].includes(session.stage)) {
    throw new Error(`Cannot approve proposal from stage ${session.stage}`);
  }

  const allSpecIds = session.proposal.proposedSpecialists.map(s => s.id);
  const allDossierIds = session.proposal.systemDossiers.map(d => d.systemId);
  const allDecreeIds = session.proposal.proposedDecrees.map(d => d.id);

  const approvedSpecialists = Array.isArray(opts.approvedSpecialistIds)
    ? opts.approvedSpecialistIds.filter(x => allSpecIds.includes(x))
    : allSpecIds;
  const approvedDossiers = Array.isArray(opts.approvedDossierIds)
    ? opts.approvedDossierIds.filter(x => allDossierIds.includes(x))
    : allDossierIds;
  const approvedDecrees = Array.isArray(opts.approvedDecreeIds)
    ? opts.approvedDecreeIds.filter(x => allDecreeIds.includes(x))
    : allDecreeIds;

  const approval = {
    approvedAt: new Date().toISOString(),
    actor: opts.actor ?? 'local-user',
    note: String(opts.note ?? 'Aprovação inicial da Guilda e Biblioteca'),
    approvedSpecialists,
    approvedDossiers,
    approvedDecrees
  };

  const next = saveSession(db, {
    ...session,
    stage: 'approval',
    approval,
    stagesHistory: [...session.stagesHistory, { stage: 'approval', at: approval.approvedAt, actor: approval.actor }]
  });
  return next;
}

export function materializeFoundation(db, dataDir, projectId, root, opts = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found');
  if (!session.approval || !['approval', 'materialization', 'activation', 'completed'].includes(session.stage)) {
    throw new Error('Foundation proposal must be explicitly approved before materialization');
  }

  const absRoot = resolve(root);
  const { proposal, approval } = session;
  const selectedSpecialists = proposal.proposedSpecialists.filter(s => approval.approvedSpecialists.includes(s.id));
  const selectedDossiers = proposal.systemDossiers.filter(d => approval.approvedDossiers.includes(d.systemId));
  const selectedDecrees = proposal.proposedDecrees.filter(d => approval.approvedDecrees.includes(d.id));

  const plannedWrites = [];

  // 1. Architecture dependency map
  plannedWrites.push({
    relativePath: ensureSafeFoundationRelPath('docs/magicarchive/architecture-map.json'),
    content: JSON.stringify(proposal.architectureMap, null, 2) + '\n'
  });

  // 2. System dossiers
  for (const draft of selectedDossiers) {
    plannedWrites.push({
      relativePath: ensureSafeFoundationRelPath(draft.dossierPath),
      content: formatDossierMarkdown(draft)
    });
  }

  // 3. Project Guild Catalog (only if Colmeia does not exist; never overwrite Colmeia!)
  if (!proposal.colmeiaPreserved) {
    const rawAgents = [
      ...proposal.reusedDefinitions.filter(d => !d.origin.startsWith('.agents/')),
      ...proposal.universalCore,
      ...selectedSpecialists
    ];
    const seenAgentIds = new Set();
    const combinedAgents = rawAgents
      .filter(d => {
        if (seenAgentIds.has(d.id)) return false;
        seenAgentIds.add(d.id);
        return true;
      })
      .map(d => ({
      id: d.id,
      family: d.family,
      role: d.role,
      title: d.title,
      scope: d.scope,
      description: d.objective,
      competencies: d.competencies,
      paths: d.paths,
      dependencies: d.dependencies,
      tests: d.mandatoryCheckers,
      dossier: d.dossier,
      hostAvailability: d.hostAvailability
    }));

    plannedWrites.push({
      relativePath: ensureSafeFoundationRelPath('docs/magicarchive/guild-catalog.json'),
      content: JSON.stringify({
        schemaVersion: 1,
        generatedBy: 'magicarchive-foundation',
        libraryProfile: proposal.libraryProfile,
        reviewedCommit: proposal.architectureMap.reviewedCommit,
        agents: combinedAgents
      }, null, 2) + '\n'
    });
  }

  // Backup prior state for full rollback on failure
  const fileBackups = [];
  const academyOps = [];
  const writtenFiles = [];

  try {
    for (let i = 0; i < plannedWrites.length; i++) {
      const w = plannedWrites[i];
      const full = resolve(absRoot, w.relativePath);
      if (!full.startsWith(absRoot + sep)) throw new Error('Path escape detected');
      const existed = existsSync(full);
      const priorBytes = existed ? readFileSync(full) : null;
      const priorHash = priorBytes ? hash(priorBytes) : null;
      const nextHash = hash(w.content);

      fileBackups.push({ relativePath: w.relativePath, full, existed, priorBytes });
      if (priorHash !== nextHash) {
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, w.content, 'utf8');
        writtenFiles.push(w.relativePath);
      }
      if (typeof opts._afterWriteFile === 'function') {
        opts._afterWriteFile(w.relativePath, i);
      }
    }

    // 4. Materialize approved specialists & decrees via Academy staging/install
    const existingCatalog = loadCatalog(absRoot);
    for (const spec of selectedSpecialists) {
      const skillTarget = join(absRoot, '.agents', 'skills', spec.id, 'SKILL.md');
      if (existsSync(skillTarget)) continue; // idempotent: already materialized
      const prep = prepareCandidate(dataDir, projectId, absRoot, {
        candidateId: spec.id,
        role: spec.role,
        targetKind: 'skill',
        title: spec.title,
        description: spec.objective,
        competencies: spec.competencies,
        paths: spec.paths,
        acceptance: spec.acceptanceCriteria
      }, existingCatalog.agents);
      const op = installCandidate(dataDir, projectId, absRoot, spec.id, {
        version: prep.manifest.version,
        expectedHash: prep.manifest.packageHash,
        actor: approval.actor
      });
      academyOps.push(op.operationId);
    }

    for (const dec of selectedDecrees) {
      const ruleTarget = join(absRoot, '.agents', 'rules', `${dec.id}.md`);
      if (existsSync(ruleTarget)) continue; // idempotent
      const prep = prepareCandidate(dataDir, projectId, absRoot, {
        candidateId: dec.id,
        role: 'decree',
        targetKind: 'rule',
        title: dec.title,
        description: dec.reason,
        paths: dec.paths
      }, existingCatalog.agents);
      const op = installCandidate(dataDir, projectId, absRoot, dec.id, {
        version: prep.manifest.version,
        expectedHash: prep.manifest.packageHash,
        actor: approval.actor
      });
      academyOps.push(op.operationId);
    }
  } catch (err) {
    // Full transactional rollback: undo Academy installs & revert all written files
    for (const opId of academyOps.reverse()) {
      try {
        rollbackCandidate(dataDir, projectId, absRoot, opId, { reason: 'Foundation materialization rollback', force: true });
      } catch {
        // best effort rollback
      }
    }
    for (const bak of fileBackups.reverse()) {
      if (bak.existed && bak.priorBytes) {
        mkdirSync(dirname(bak.full), { recursive: true });
        writeFileSync(bak.full, bak.priorBytes);
      } else if (!bak.existed && existsSync(bak.full)) {
        rmSync(bak.full, { force: true });
      }
    }
    saveSession(db, {
      ...session,
      stage: 'rolled_back',
      stagesHistory: [...session.stagesHistory, { stage: 'rolled_back', at: new Date().toISOString(), error: err.message }]
    });
    throw err;
  }

  const matResult = {
    materializedAt: new Date().toISOString(),
    writtenFiles,
    academyOperations: academyOps,
    totalDocsAndConfigs: plannedWrites.length
  };
  return saveSession(db, {
    ...session,
    stage: 'activation',
    materialization: matResult,
    stagesHistory: [...session.stagesHistory, { stage: 'materialization', at: matResult.materializedAt, count: academyOps.length }]
  });
}

export function confirmFoundationActivation(db, projectId, opts = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found');
  if (!['activation', 'completed'].includes(session.stage)) {
    throw new Error(`Foundation must be materialized before activation (current stage: ${session.stage})`);
  }
  const confirmedSet = new Set(Array.isArray(opts.confirmedHostIds) ? opts.confirmedHostIds : []);
  const updatedSpecialists = session.proposal.proposedSpecialists.map(s => ({
    ...s,
    hostAvailability: confirmedSet.has(s.id) ? 'confirmed_in_host' : 'registered_not_confirmed_in_host'
  }));
  const activation = {
    at: new Date().toISOString(),
    confirmedHostIds: [...confirmedSet],
    note: String(opts.note ?? (confirmedSet.size ? 'Discovery confirmado no Antigravity.' : 'Definições registradas localmente; discovery real no host pendente.'))
  };
  return saveSession(db, {
    ...session,
    stage: 'completed',
    proposal: { ...session.proposal, proposedSpecialists: updatedSpecialists },
    activation,
    stagesHistory: [...session.stagesHistory, { stage: 'completed', at: activation.at, confirmedCount: confirmedSet.size }]
  });
}
