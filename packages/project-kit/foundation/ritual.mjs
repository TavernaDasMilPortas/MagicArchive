import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import {
  prepareCandidate,
  installCandidate,
  rollbackCandidate,
  recoverPendingAcademyJournal
} from '../academy/staging.mjs';
import { loadCatalog } from '../importer.mjs';
import { fingerprintAssociatedPaths } from '../knowledge.mjs';
import { resolveSafeProjectPath, writeAtomicSafe } from '../safe-path.mjs';
import { discoverProject } from './discovery.mjs';
import { composeGuildProposal } from './guild-composer.mjs';
import {
  createFoundationJournal,
  finalizeFoundationJournal,
  listPendingFoundationJournals,
  markJournalFileApplied,
  recordJournalAcademyOp,
  rollbackFoundationJournal
} from './journal.mjs';

const ALLOWED_WRITE_PREFIXES = ['docs/magicarchive/', '.agents/'];

function ensureSafeFoundationRelPath(projectRoot, relPath) {
  const { normalizedRel } = resolveSafeProjectPath(projectRoot, relPath, {
    allowedPrefixes: ALLOWED_WRITE_PREFIXES
  });
  return normalizedRel;
}

export function computeProposalHash(proposal) {
  if (!proposal || typeof proposal !== 'object') return null;
  const { generatedAt: _g, proposalHash: _h, ...stable } = proposal;
  return hash(JSON.stringify(stable));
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

function slugForDossierId(text) {
  return String(text ?? 'sistema').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sistema';
}

function formatDossierMarkdown(draft, absRoot = null) {
  const dossierId = `dossier-${draft.slug ?? slugForDossierId(draft.systemId)}`;
  const fp = absRoot ? fingerprintAssociatedPaths(absRoot, draft.paths ?? []) : '';
  const depIds = (draft.dependencies?.outgoing ?? []).map(dep => `dossier-${slugForDossierId(dep)}`);
  const yamlPaths = (draft.paths ?? []).length ? draft.paths.map(p => `  - ${p}`) : ['  - .'];
  const yamlDeps = depIds.length ? depIds.map(d => `  - ${d}`) : [];

  return [
    '---',
    `id: ${dossierId}`,
    'type: dossier',
    `system: ${draft.systemId}`,
    `title: ${JSON.stringify(draft.title)}`,
    `reviewedCommit: ${draft.reviewedCommit ?? 'nogit'}`,
    ...(fp ? [`associatedFilesFingerprint: ${fp}`] : []),
    'paths:',
    ...yamlPaths,
    ...(yamlDeps.length ? ['dependsOn:', ...yamlDeps] : ['dependsOn: []']),
    '---',
    '',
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

function serializeAgentForCatalog(d) {
  return {
    id: d.id,
    family: d.family,
    role: d.role,
    title: d.title,
    scope: d.scope,
    entityKind: d.entityKind ?? 'agent_definition',
    executionMode: d.executionMode ?? (d.id === 'guild.archmage' ? 'primary_agent_role' : 'specialist_definition'),
    skillPath: d.skillPath ?? (d.scope === 'general' ? null : `.agents/skills/${d.id}/SKILL.md`),
    description: d.objective,
    competencies: d.competencies,
    paths: d.paths,
    dependencies: d.dependencies,
    tests: d.mandatoryCheckers,
    dossier: d.dossier,
    hostAvailability: d.hostAvailability ?? (d.id === 'guild.archmage' ? 'primary_agent_role' : 'registered_not_confirmed_in_host')
  };
}

function computePlannedDocWrites(absRoot, session, selection = {}) {
  const { proposal } = session;
  const approvedSpecIds = Array.isArray(selection.approvedSpecialists)
    ? selection.approvedSpecialists
    : proposal.proposedSpecialists.map(s => s.id);
  const approvedDossierIds = Array.isArray(selection.approvedDossiers)
    ? selection.approvedDossiers
    : proposal.systemDossiers.map(d => d.systemId);
  const approvedDecreeIds = Array.isArray(selection.approvedDecrees)
    ? selection.approvedDecrees
    : proposal.proposedDecrees.map(d => d.id);

  const selectedSpecialists = proposal.proposedSpecialists.filter(s => approvedSpecIds.includes(s.id));
  const selectedDossiers = proposal.systemDossiers.filter(d => approvedDossierIds.includes(d.systemId));
  const selectedDecrees = proposal.proposedDecrees.filter(d => approvedDecreeIds.includes(d.id));

  const plannedWrites = [];
  plannedWrites.push({
    relativePath: ensureSafeFoundationRelPath(absRoot, 'docs/magicarchive/architecture-map.json'),
    content: JSON.stringify(proposal.architectureMap, null, 2) + '\n'
  });

  for (const draft of selectedDossiers) {
    plannedWrites.push({
      relativePath: ensureSafeFoundationRelPath(absRoot, draft.dossierPath),
      content: formatDossierMarkdown(draft, absRoot)
    });
  }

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
      .map(serializeAgentForCatalog);

    plannedWrites.push({
      relativePath: ensureSafeFoundationRelPath(absRoot, 'docs/magicarchive/guild-catalog.json'),
      content: JSON.stringify({
        schemaVersion: 1,
        generatedBy: 'magicarchive-foundation',
        libraryProfile: proposal.libraryProfile,
        reviewedCommit: proposal.architectureMap.reviewedCommit,
        agents: combinedAgents
      }, null, 2) + '\n'
    });
  } else {
    const extAgentsRaw = [
      ...proposal.reusedDefinitions.filter(d => d.origin === 'docs/magicarchive/guild-extensions.json'),
      ...selectedSpecialists.filter(s => s.role !== 'coordinator')
    ];
    if (extAgentsRaw.length > 0) {
      const seenExt = new Set();
      const extAgents = extAgentsRaw
        .filter(d => {
          if (seenExt.has(d.id)) return false;
          seenExt.add(d.id);
          return true;
        })
        .map(serializeAgentForCatalog);
      plannedWrites.push({
        relativePath: ensureSafeFoundationRelPath(absRoot, 'docs/magicarchive/guild-extensions.json'),
        content: JSON.stringify({
          schemaVersion: 1,
          generatedBy: 'magicarchive-foundation-extensions',
          preservesBaseCatalog: 'docs/colmeia/catalogo.json',
          libraryProfile: proposal.libraryProfile,
          reviewedCommit: proposal.architectureMap.reviewedCommit,
          agents: extAgents
        }, null, 2) + '\n'
      });
    }
  }

  return { plannedWrites, selectedSpecialists, selectedDossiers, selectedDecrees };
}

function summarizeTextDiff(beforeText, afterText) {
  if (beforeText === null) {
    const lines = afterText.split(/\r?\n/).length;
    return `+${lines} linhas (novo arquivo)`;
  }
  if (beforeText === afterText) return 'sem alterações';
  const beforeLines = new Set(beforeText.split(/\r?\n/));
  const afterLines = new Set(afterText.split(/\r?\n/));
  let added = 0;
  let removed = 0;
  for (const l of afterLines) if (!beforeLines.has(l)) added++;
  for (const l of beforeLines) if (!afterLines.has(l)) removed++;
  return `+${added} / -${removed} linha(s)`;
}

export function buildFoundationPreview(root, session, selection = {}) {
  const absRoot = realpathSync(resolve(root));
  const { plannedWrites, selectedSpecialists, selectedDecrees } = computePlannedDocWrites(absRoot, session, selection);
  const managedHashes = session.materialization?.managedFileHashes ?? {};
  const priorAcademyOwned = new Set(Object.keys(managedHashes));

  const baseHashes = {};
  const files = [];
  const conflicts = [];

  for (const w of plannedWrites) {
    const { fullPath, normalizedRel } = resolveSafeProjectPath(absRoot, w.relativePath, {
      allowedPrefixes: ALLOWED_WRITE_PREFIXES
    });
    const existed = existsSync(fullPath);
    const currentText = existed ? readFileSync(fullPath, 'utf8') : null;
    const baseHash = currentText !== null ? hash(currentText) : null;
    const nextHash = hash(w.content);
    baseHashes[normalizedRel] = baseHash;

    const knownManagedHash = managedHashes[normalizedRel] ?? null;
    const customizedExternally =
      existed &&
      ((knownManagedHash !== null && baseHash !== knownManagedHash && baseHash !== nextHash) ||
        (knownManagedHash === null && baseHash !== nextHash));

    let action = 'unchanged';
    if (!existed) action = 'create';
    else if (customizedExternally) action = 'conflict_customized';
    else if (baseHash !== nextHash) action = 'update';

    const entry = {
      relativePath: normalizedRel,
      kind: 'document_or_config',
      action,
      baseHash,
      managedHash: knownManagedHash,
      nextHash,
      customizedExternally,
      diffSummary: summarizeTextDiff(currentText, w.content)
    };
    files.push(entry);
    if (customizedExternally) conflicts.push(entry);
  }

  for (const spec of selectedSpecialists) {
    const rel = ensureSafeFoundationRelPath(absRoot, `.agents/skills/${spec.id}/SKILL.md`);
    const { fullPath } = resolveSafeProjectPath(absRoot, rel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
    const existed = existsSync(fullPath);
    const baseHash = existed ? hash(readFileSync(fullPath, 'utf8')) : null;
    const knownManaged = managedHashes[rel] ?? null;
    const customized = existed && ((knownManaged && baseHash !== knownManaged) || (!knownManaged && !priorAcademyOwned.has(rel)));
    baseHashes[rel] = baseHash;
    files.push({
      relativePath: rel,
      kind: 'academy_skill',
      candidateId: spec.id,
      action: existed ? (customized ? 'preserve_existing_skill' : 'unchanged') : 'create',
      baseHash,
      managedHash: knownManaged,
      nextHash: null,
      customizedExternally: false,
      diffSummary: existed ? 'Skill já existente preservada' : 'Nova skill via Academia'
    });
  }

  for (const dec of selectedDecrees) {
    const rel = ensureSafeFoundationRelPath(absRoot, `.agents/rules/${dec.id}.md`);
    const { fullPath } = resolveSafeProjectPath(absRoot, rel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
    const existed = existsSync(fullPath);
    const baseHash = existed ? hash(readFileSync(fullPath, 'utf8')) : null;
    baseHashes[rel] = baseHash;
    files.push({
      relativePath: rel,
      kind: 'academy_rule',
      candidateId: dec.id,
      action: existed ? 'preserve_existing_rule' : 'create',
      baseHash,
      managedHash: managedHashes[rel] ?? null,
      nextHash: null,
      customizedExternally: false,
      diffSummary: existed ? 'Regra já existente preservada' : 'Nova regra via Academia'
    });
  }

  const proposalVersion = Number(session.proposal.proposalVersion ?? 1);
  const proposalHash = session.proposal.proposalHash ?? computeProposalHash(session.proposal);
  const previewHash = hash(JSON.stringify({ proposalVersion, proposalHash, files: files.map(f => [f.relativePath, f.nextHash, f.action]) }));

  return {
    schemaVersion: 1,
    projectId: session.projectId,
    proposalVersion,
    proposalHash,
    previewHash,
    baseHashes,
    files,
    conflicts,
    hasConflicts: conflicts.length > 0
  };
}

export function recoverPendingFoundationJournals(db, dataDir, projectId, root) {
  if (!dataDir || !root || !existsSync(root)) return { recoveredFoundation: [], recoveredAcademy: [], conflicts: [] };
  const absRoot = realpathSync(resolve(root));
  const recoveredAcademy = recoverPendingAcademyJournal(dataDir, projectId, absRoot);
  const pending = listPendingFoundationJournals(dataDir, projectId);
  if (!pending.length) {
    return { recoveredFoundation: [], recoveredAcademy, conflicts: [] };
  }

  const recoveredFoundation = [];
  const allConflicts = [];
  for (const j of pending) {
    const rb = rollbackFoundationJournal(dataDir, projectId, absRoot, j.operationId, {
      rollbackAcademyOp: opId => rollbackCandidate(dataDir, projectId, absRoot, opId, { reason: 'Recovering interrupted foundation journal', force: false })
    });
    recoveredFoundation.push(rb);
    if (!rb.completed) allConflicts.push(...rb.conflicts);
  }

  const session = loadSession(db, projectId);
  if (session) {
    const allCompleted = allConflicts.length === 0;
    const nextStage = allCompleted ? 'rolled_back' : 'rollback_incomplete';
    saveSession(db, {
      ...session,
      stage: nextStage,
      rollbackConflicts: allConflicts,
      stagesHistory: [
        ...session.stagesHistory,
        {
          stage: nextStage,
          at: new Date().toISOString(),
          recoveredFromCrash: true,
          conflictsCount: allConflicts.length
        }
      ]
    });
  }

  return { recoveredFoundation, recoveredAcademy, conflicts: allConflicts };
}

export function getFoundationStatus(db, projectId, opts = {}) {
  if (opts.dataDir && opts.root) {
    recoverPendingFoundationJournals(db, opts.dataDir, projectId, opts.root);
  }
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
  const absRoot = realpathSync(resolve(root));
  const recovery = recoverPendingFoundationJournals(db, dataDir, projectId, absRoot);
  const existing = loadSession(db, projectId);
  if (
    existing &&
    !opts.forceRediscover &&
    ['composition', 'approval', 'materialization', 'activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed', 'rollback_incomplete'].includes(existing.stage)
  ) {
    return { resumed: true, recovery, session: existing };
  }

  const discovery = discoverProject(absRoot, opts);
  const existingCatalog = loadCatalog(absRoot);
  const rawProposal = composeGuildProposal(discovery, existingCatalog, opts);
  const nextVersion = existing?.proposal?.proposalVersion ? existing.proposal.proposalVersion + 1 : 1;
  const proposal = {
    ...rawProposal,
    proposalVersion: nextVersion,
    revisions: existing?.proposal?.revisions ?? []
  };
  proposal.proposalHash = computeProposalHash(proposal);

  const session = {
    schemaVersion: 1,
    sessionId: existing?.sessionId ?? ('fnd-' + randomUUID().slice(0, 12)),
    projectId,
    projectRoot: absRoot,
    stage: 'composition',
    stagesHistory: [
      { stage: 'discovery', at: discovery.discoveredAt, contextBytesRead: discovery.metrics.contextBytesRead, durationMs: discovery.metrics.durationMs },
      { stage: 'analysis', at: discovery.discoveredAt },
      { stage: 'composition', at: proposal.generatedAt, proposalVersion: proposal.proposalVersion, proposalHash: proposal.proposalHash }
    ],
    discovery,
    proposal,
    approval: null,
    materialization: existing?.materialization ?? null,
    activation: existing?.activation ?? null,
    rollbackConflicts: [],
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
  return { resumed: false, recovery, session: saved };
}

export function approveFoundationProposal(db, projectId, opts = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found; run discovery/composition first');
  if (!['composition', 'approval', 'rolled_back'].includes(session.stage)) {
    throw new Error(`Cannot approve proposal from stage ${session.stage}`);
  }

  const currentVersion = Number(session.proposal.proposalVersion ?? 1);
  const currentHash = session.proposal.proposalHash ?? computeProposalHash(session.proposal);
  if (opts.expectedProposalHash && opts.expectedProposalHash !== currentHash) {
    const err = new Error('Proposal changed since preview; review refreshed proposal before approving');
    err.code = 'PROPOSAL_HASH_MISMATCH';
    throw err;
  }
  if (opts.expectedVersion !== undefined && Number(opts.expectedVersion) !== currentVersion) {
    const err = new Error('Proposal version mismatch; refresh proposal before approving');
    err.code = 'PROPOSAL_VERSION_MISMATCH';
    throw err;
  }

  const allSpecIds = session.proposal.proposedSpecialists.map(s => s.id);
  const allDossierIds = session.proposal.systemDossiers.map(d => d.systemId);
  const allDecreeIds = session.proposal.proposedDecrees.map(d => d.id);

  const approvedSpecialists = Array.isArray(opts.approvedSpecialistIds)
    ? opts.approvedSpecialistIds.filter(x => allSpecIds.includes(x))
    : allSpecIds;
  const approvedDossiers = Array.isArray(opts.approvedDossierIds)
    ? opts.approvedDossiers.filter(x => allDossierIds.includes(x))
    : allDossierIds;
  const approvedDecrees = Array.isArray(opts.approvedDecreeIds)
    ? opts.approvedDecreeIds.filter(x => allDecreeIds.includes(x))
    : allDecreeIds;

  const targetRoot = opts.projectRoot ?? session.projectRoot;
  const preview = buildFoundationPreview(targetRoot, session, {
    approvedSpecialists,
    approvedDossiers,
    approvedDecrees
  });

  const approval = {
    approvedAt: new Date().toISOString(),
    actor: opts.actor ?? 'local-user',
    note: String(opts.note ?? 'Aprovação inicial da Guilda e Biblioteca'),
    proposalVersion: currentVersion,
    proposalHash: currentHash,
    previewHash: preview.previewHash,
    baseHashes: preview.baseHashes,
    approvedSpecialists,
    approvedDossiers,
    approvedDecrees
  };

  const next = saveSession(db, {
    ...session,
    stage: 'approval',
    approval,
    rollbackConflicts: [],
    stagesHistory: [...session.stagesHistory, { stage: 'approval', at: approval.approvedAt, actor: approval.actor, proposalVersion: currentVersion }]
  });
  return next;
}

export function materializeFoundation(db, dataDir, projectId, root, opts = {}) {
  const absRoot = realpathSync(resolve(root));
  const recovery = recoverPendingFoundationJournals(db, dataDir, projectId, absRoot);
  if (recovery.conflicts.length > 0) {
    const err = new Error('Previous interrupted foundation has unresolved rollback conflicts');
    err.code = 'ROLLBACK_INCOMPLETE';
    err.conflicts = recovery.conflicts;
    throw err;
  }

  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found');
  if (session.stage === 'rollback_incomplete') {
    const err = new Error('Foundation has incomplete rollback conflicts that require manual inspection before retrying');
    err.code = 'ROLLBACK_INCOMPLETE';
    throw err;
  }
  if (!session.approval || !['approval', 'materialization', 'activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed'].includes(session.stage)) {
    throw new Error('Foundation proposal must be explicitly approved before materialization');
  }

  const proposalVersion = Number(session.proposal.proposalVersion ?? 1);
  const proposalHash = session.proposal.proposalHash ?? computeProposalHash(session.proposal);
  if (session.approval.proposalHash && session.approval.proposalHash !== proposalHash) {
    const err = new Error('Approved proposal hash does not match current proposal');
    err.code = 'PROPOSAL_HASH_MISMATCH';
    throw err;
  }
  if (session.approval.proposalVersion !== undefined && Number(session.approval.proposalVersion) !== proposalVersion) {
    const err = new Error('Approved proposal version does not match current proposal');
    err.code = 'PROPOSAL_VERSION_MISMATCH';
    throw err;
  }

  const selection = {
    approvedSpecialists: session.approval.approvedSpecialists,
    approvedDossiers: session.approval.approvedDossiers,
    approvedDecrees: session.approval.approvedDecrees
  };
  const { plannedWrites, selectedSpecialists, selectedDecrees } = computePlannedDocWrites(absRoot, session, selection);
  const preview = buildFoundationPreview(absRoot, session, selection);

  if (preview.hasConflicts && opts.overwriteConflicts !== true) {
    const err = new Error(
      'Customization conflict detected on managed foundation files: ' +
        preview.conflicts.map(c => c.relativePath).join(', ')
    );
    err.code = 'CUSTOMIZATION_CONFLICT';
    err.conflicts = preview.conflicts;
    throw err;
  }

  const journal = createFoundationJournal(dataDir, projectId, absRoot, {
    plannedWrites,
    proposalVersion,
    proposalHash
  });

  const academyOps = [];
  const writtenFiles = [];
  const nextManagedHashes = { ...(session.materialization?.managedFileHashes ?? {}) };

  try {
    for (let i = 0; i < plannedWrites.length; i++) {
      const w = plannedWrites[i];
      const { fullPath, normalizedRel } = resolveSafeProjectPath(absRoot, w.relativePath, {
        allowedPrefixes: ALLOWED_WRITE_PREFIXES
      });
      const priorBytes = existsSync(fullPath) ? readFileSync(fullPath) : null;
      const priorHash = priorBytes ? hash(priorBytes) : null;
      const nextHash = hash(w.content);

      if (priorHash !== nextHash) {
        writeAtomicSafe(absRoot, normalizedRel, w.content, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
        markJournalFileApplied(dataDir, projectId, journal.operationId, normalizedRel);
        writtenFiles.push(normalizedRel);
      }
      nextManagedHashes[normalizedRel] = nextHash;

      if (typeof opts._afterWriteFile === 'function') {
        opts._afterWriteFile(normalizedRel, i, journal.operationId);
      }
    }

    const existingCatalog = loadCatalog(absRoot);
    for (const spec of selectedSpecialists) {
      const skillRel = ensureSafeFoundationRelPath(absRoot, `.agents/skills/${spec.id}/SKILL.md`);
      const { fullPath: skillTarget } = resolveSafeProjectPath(absRoot, skillRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      if (existsSync(skillTarget)) continue;
      const prep = prepareCandidate(
        dataDir,
        projectId,
        absRoot,
        {
          candidateId: spec.id,
          role: spec.role,
          targetKind: 'skill',
          title: spec.title,
          description: spec.objective,
          competencies: spec.competencies,
          paths: spec.paths,
          acceptance: spec.acceptanceCriteria
        },
        existingCatalog.agents
      );
      if (typeof opts._beforeAcademyInstall === 'function') {
        opts._beforeAcademyInstall(spec.id, 'skill', journal.operationId);
      }
      const op = installCandidate(dataDir, projectId, absRoot, spec.id, {
        version: prep.manifest.version,
        expectedHash: prep.manifest.packageHash,
        actor: session.approval.actor
      });
      recordJournalAcademyOp(dataDir, projectId, journal.operationId, op);
      academyOps.push(op.operationId);
      nextManagedHashes[skillRel] = hash(readFileSync(skillTarget, 'utf8'));
    }

    for (const dec of selectedDecrees) {
      const ruleRel = ensureSafeFoundationRelPath(absRoot, `.agents/rules/${dec.id}.md`);
      const { fullPath: ruleTarget } = resolveSafeProjectPath(absRoot, ruleRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      if (existsSync(ruleTarget)) continue;
      const prep = prepareCandidate(
        dataDir,
        projectId,
        absRoot,
        {
          candidateId: dec.id,
          role: 'decree',
          targetKind: 'rule',
          title: dec.title,
          description: dec.reason,
          paths: dec.paths
        },
        existingCatalog.agents
      );
      if (typeof opts._beforeAcademyInstall === 'function') {
        opts._beforeAcademyInstall(dec.id, 'rule', journal.operationId);
      }
      const op = installCandidate(dataDir, projectId, absRoot, dec.id, {
        version: prep.manifest.version,
        expectedHash: prep.manifest.packageHash,
        actor: session.approval.actor
      });
      recordJournalAcademyOp(dataDir, projectId, journal.operationId, op);
      academyOps.push(op.operationId);
      nextManagedHashes[ruleRel] = hash(readFileSync(ruleTarget, 'utf8'));
    }

    finalizeFoundationJournal(dataDir, projectId, journal.operationId, 'completed', {
      writtenFiles,
      academyOperations: academyOps
    });
  } catch (err) {
    const rb = rollbackFoundationJournal(dataDir, projectId, absRoot, journal.operationId, {
      rollbackAcademyOp: opId =>
        rollbackCandidate(dataDir, projectId, absRoot, opId, {
          reason: 'Foundation materialization rollback',
          force: false
        })
    });
    const nextStage = rb.completed ? 'rolled_back' : 'rollback_incomplete';
    saveSession(db, {
      ...session,
      stage: nextStage,
      rollbackConflicts: rb.conflicts,
      stagesHistory: [
        ...session.stagesHistory,
        { stage: nextStage, at: new Date().toISOString(), error: err.message, conflictsCount: rb.conflicts.length }
      ]
    });
    if (!rb.completed) {
      err.rollbackIncomplete = true;
      err.rollbackConflicts = rb.conflicts;
    }
    throw err;
  }

  const matResult = {
    materializedAt: new Date().toISOString(),
    journalOperationId: journal.operationId,
    proposalVersion,
    proposalHash,
    writtenFiles,
    academyOperations: academyOps,
    totalDocsAndConfigs: plannedWrites.length,
    managedFileHashes: nextManagedHashes
  };
  return saveSession(db, {
    ...session,
    stage: 'activation',
    materialization: matResult,
    rollbackConflicts: [],
    stagesHistory: [...session.stagesHistory, { stage: 'materialization', at: matResult.materializedAt, count: academyOps.length, journalOperationId: journal.operationId }]
  });
}

export function confirmFoundationActivation(db, projectId, opts = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found');
  if (!['activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed'].includes(session.stage)) {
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
