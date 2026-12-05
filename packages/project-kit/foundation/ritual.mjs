import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash, id } from '../../domain/index.mjs';
import {
  prepareCandidate,
  installCandidate,
  rollbackCandidate,
  recoverPendingAcademyJournal,
  listAcademyJournal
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
  recordJournalPlannedAcademyOp,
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

function findOrphanAcademyOpsForFoundation(dataDir, projectId, record) {
  const academyJournal = listAcademyJournal(dataDir, projectId);
  const rolledBackIds = new Set(
    academyJournal.filter(x => x.type === 'rollback' || x.type === 'install_reverted' || x.type === 'install_recovered').map(x => x.targetOperationId)
  );
  const planned = Array.isArray(record.plannedAcademyOps) ? record.plannedAcademyOps : [];
  return academyJournal.filter(x => {
    if (x.type !== 'install' || rolledBackIds.has(x.operationId)) return false;
    if (x.foundationOperationId && x.foundationOperationId === record.operationId) return true;
    return planned.some(
      p => p.candidateId === x.candidateId && p.version === x.version && p.packageHash === x.packageHash && String(x.at) >= String(record.createdAt)
    );
  });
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
      findOrphanAcademyOps: rec => findOrphanAcademyOpsForFoundation(dataDir, projectId, rec),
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

export function reviseFoundationProposal(db, projectId, root, input = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found; run discovery/composition first');
  if (!['composition', 'approval', 'rolled_back'].includes(session.stage)) {
    throw new Error(`Cannot revise proposal from stage ${session.stage}`);
  }

  const currentVersion = Number(session.proposal.proposalVersion ?? 1);
  const currentHash = session.proposal.proposalHash ?? computeProposalHash(session.proposal);
  if (input.baseProposalHash && input.baseProposalHash !== currentHash) {
    const err = new Error('Base proposal hash mismatch; fetch latest proposal before revising');
    err.code = 'PROPOSAL_HASH_MISMATCH';
    throw err;
  }
  if (input.baseProposalVersion !== undefined && Number(input.baseProposalVersion) !== currentVersion) {
    const err = new Error('Base proposal version mismatch; fetch latest proposal before revising');
    err.code = 'PROPOSAL_VERSION_MISMATCH';
    throw err;
  }

  const summary = String(input.summary ?? '').trim();
  if (!summary) {
    throw new Error('Semantic revision requires a non-empty summary rationale');
  }
  const evidenceRefs = Array.isArray(input.evidenceRefs)
    ? input.evidenceRefs.map(x => String(x).trim()).filter(Boolean)
    : [];
  if (!evidenceRefs.length) {
    throw new Error('Semantic revision requires at least one evidenceRef');
  }

  const nextProposal = JSON.parse(JSON.stringify(session.proposal));
  const author = String(input.author ?? (nextProposal.colmeiaPreserved ? 'colmeia.rainha' : 'guild.archmage'));

  // 1. System groupings/merges/ignores
  for (const ref of Array.isArray(input.systemRefinements) ? input.systemRefinements : []) {
    const sysId = String(ref.systemId ?? '');
    if (!sysId) continue;
    if (ref.action === 'ignore') {
      nextProposal.architectureMap.nodes = nextProposal.architectureMap.nodes.filter(n => n.id !== sysId);
      nextProposal.architectureMap.edges = nextProposal.architectureMap.edges.filter(e => e.from !== sysId && e.to !== sysId);
      nextProposal.systemDossiers = nextProposal.systemDossiers.filter(d => d.systemId !== sysId);
      nextProposal.proposedSpecialists = nextProposal.proposedSpecialists.filter(
        s => !((s.systems ?? []).includes(sysId) && s.id === `artifice-${sysId}`)
      );
    } else if (ref.action === 'merge' && ref.targetSystemId) {
      const targetId = String(ref.targetSystemId);
      const sourceDos = nextProposal.systemDossiers.find(d => d.systemId === sysId);
      const targetDos = nextProposal.systemDossiers.find(d => d.systemId === targetId);
      if (sourceDos && targetDos) {
        targetDos.paths = [...new Set([...(targetDos.paths ?? []), ...(sourceDos.paths ?? [])])];
        targetDos.sampleFiles = [...new Set([...(targetDos.sampleFiles ?? []), ...(sourceDos.sampleFiles ?? [])])].slice(0, 12);
        targetDos.observedFacts = [...new Set([...(targetDos.observedFacts ?? []), ...(sourceDos.observedFacts ?? []), `Fundido por análise do Arquimago com "${sysId}"`])];
      }
      const targetSpec = nextProposal.proposedSpecialists.find(s => s.id === `artifice-${targetId}` || (s.systems ?? []).includes(targetId));
      if (targetSpec && sourceDos) {
        targetSpec.paths = [...new Set([...(targetSpec.paths ?? []), ...(sourceDos.paths ?? [])])];
        targetSpec.systems = [...new Set([...(targetSpec.systems ?? []), sysId])];
      }
      nextProposal.architectureMap.nodes = nextProposal.architectureMap.nodes.filter(n => n.id !== sysId);
      nextProposal.architectureMap.edges = nextProposal.architectureMap.edges
        .map(e => ({
          ...e,
          from: e.from === sysId ? targetId : e.from,
          to: e.to === sysId ? targetId : e.to
        }))
        .filter(e => e.from !== e.to);
      nextProposal.systemDossiers = nextProposal.systemDossiers.filter(d => d.systemId !== sysId);
      nextProposal.proposedSpecialists = nextProposal.proposedSpecialists.filter(s => s.id !== `artifice-${sysId}`);
    } else if (ref.action === 'update') {
      const node = nextProposal.architectureMap.nodes.find(n => n.id === sysId);
      if (node && ref.name) node.label = String(ref.name);
      const dos = nextProposal.systemDossiers.find(d => d.systemId === sysId);
      if (dos) {
        if (Array.isArray(ref.paths)) dos.paths = ref.paths.map(String);
        if (Array.isArray(ref.dependencies)) dos.dependencies.outgoing = ref.dependencies.map(String);
      }
    }
  }

  // 2. Specialist overrides (reuse, update, add, remove)
  for (const ov of Array.isArray(input.specialistOverrides) ? input.specialistOverrides : []) {
    const specId = String(ov.id ?? '').trim();
    const action = String(ov.action ?? 'update');
    if (!specId) continue;

    if (action === 'remove' || action === 'reuse') {
      nextProposal.proposedSpecialists = nextProposal.proposedSpecialists.filter(s => s.id !== specId);
      if (action === 'reuse' && ov.reuseExistingId) {
        const reused = nextProposal.reusedDefinitions.find(r => r.id === ov.reuseExistingId);
        if (reused && Array.isArray(ov.paths)) {
          reused.paths = [...new Set([...(reused.paths ?? []), ...ov.paths.map(String)])];
        }
      }
      continue;
    }

    const justification = String(ov.justification ?? '').trim();
    const ev = Array.isArray(ov.evidence) ? ov.evidence.map(String).filter(Boolean) : [];
    if (!justification || !ev.length) {
      throw new Error(`Specialist revision for "${specId}" requires justification and evidence`);
    }

    if (action === 'add') {
      if (ov.role === 'coordinator') {
        const err = new Error('Cannot add a second coordinator via foundation revision');
        err.code = 'DUPLICATE_COORDINATOR_BLOCKED';
        throw err;
      }
      if ((ov.role === 'narrative' || /narrat/i.test(specId)) && ov.allowNarrative !== true) {
        const err = new Error('Narrative specialist blocked by default unless explicitly justified and allowed');
        err.code = 'NARRATIVE_SPECIALIST_BLOCKED';
        throw err;
      }
      if (!nextProposal.proposedSpecialists.some(s => s.id === specId)) {
        nextProposal.proposedSpecialists.push({
          id: specId,
          family: String(ov.family ?? 'artifice'),
          role: String(ov.role ?? 'builder'),
          title: String(ov.title ?? `Artífice · ${specId}`),
          scope: 'project',
          origin: 'archmage-revision',
          entityKind: 'agent_definition',
          executionMode: 'specialist_definition',
          skillPath: `.agents/skills/${specId}/SKILL.md`,
          objective: justification,
          responsibilities: Array.isArray(ov.responsibilities) ? ov.responsibilities.map(String) : [justification],
          boundaries: Array.isArray(ov.boundaries) ? ov.boundaries.map(String) : ['Atuar exclusivamente nos caminhos aprovados.'],
          competencies: Array.isArray(ov.competencies) ? ov.competencies.map(String) : [specId],
          systems: Array.isArray(ov.systems) ? ov.systems.map(String) : [],
          paths: Array.isArray(ov.paths) ? ov.paths.map(String) : [],
          dependencies: Array.isArray(ov.dependencies) ? ov.dependencies.map(String) : [],
          relatedSkills: [specId],
          relatedDecrees: [],
          delegationCriteria: String(ov.delegationCriteria ?? 'Delegar quando escopo envolver arquivos do sistema.'),
          mandatoryCheckers: Array.isArray(ov.mandatoryCheckers) ? ov.mandatoryCheckers.map(String) : ['knowledge-integrity'],
          acceptanceCriteria: Array.isArray(ov.acceptanceCriteria) ? ov.acceptanceCriteria.map(String) : ['Verificadores aplicáveis executados após edição.'],
          dossier: ov.dossier ?? `docs/magicarchive/dossiers/${slugForDossierId(specId)}.md`,
          evidence: ev,
          hostAvailability: 'registered_not_confirmed_in_host',
          reusedFromExisting: false
        });
      }
    } else if (action === 'update') {
      const target = nextProposal.proposedSpecialists.find(s => s.id === specId);
      if (!target) throw new Error(`Unknown specialist in proposal: ${specId}`);
      if (ov.title) target.title = String(ov.title);
      if (ov.objective) target.objective = String(ov.objective);
      else target.objective = justification;
      if (Array.isArray(ov.responsibilities)) target.responsibilities = ov.responsibilities.map(String);
      if (Array.isArray(ov.boundaries)) target.boundaries = ov.boundaries.map(String);
      if (Array.isArray(ov.dependencies)) target.dependencies = ov.dependencies.map(String);
      if (Array.isArray(ov.paths)) target.paths = ov.paths.map(String);
      if (Array.isArray(ov.competencies)) target.competencies = ov.competencies.map(String);
      target.evidence = [...new Set([...(target.evidence ?? []), ...ev])];
      target.revisionJustification = justification;
    }
  }

  // 3. Dossier semantic refinements
  for (const dr of Array.isArray(input.dossierRefinements) ? input.dossierRefinements : []) {
    const dos = nextProposal.systemDossiers.find(d => d.systemId === dr.systemId);
    if (!dos) continue;
    if (Array.isArray(dr.observedFacts)) dos.observedFacts = dr.observedFacts.map(String);
    if (Array.isArray(dr.documentedIntentions)) dos.documentedIntentions = dr.documentedIntentions.map(String);
    if (Array.isArray(dr.hypotheses)) dos.hypotheses = dr.hypotheses.map(String);
    if (dr.dependencies && typeof dr.dependencies === 'object') {
      if (Array.isArray(dr.dependencies.outgoing)) dos.dependencies.outgoing = dr.dependencies.outgoing.map(String);
      if (Array.isArray(dr.dependencies.incoming)) dos.dependencies.incoming = dr.dependencies.incoming.map(String);
    }
  }

  nextProposal.proposalVersion = currentVersion + 1;
  nextProposal.revisions = [
    ...(nextProposal.revisions ?? []),
    {
      version: nextProposal.proposalVersion,
      baseProposalVersion: currentVersion,
      baseProposalHash: currentHash,
      author,
      summary,
      evidenceRefs,
      at: new Date().toISOString()
    }
  ];
  nextProposal.proposalHash = computeProposalHash(nextProposal);

  return saveSession(db, {
    ...session,
    projectRoot: root ? realpathSync(resolve(root)) : session.projectRoot,
    stage: 'composition',
    proposal: nextProposal,
    approval: null,
    stagesHistory: [
      ...session.stagesHistory,
      { stage: 'archmage_revision', at: new Date().toISOString(), author, proposalVersion: nextProposal.proposalVersion }
    ]
  });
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
    ? opts.approvedSpecialistIds.filter(x => typeof x === 'string' && allSpecIds.includes(x))
    : allSpecIds;
  const approvedDossiers = Array.isArray(opts.approvedDossierIds)
    ? opts.approvedDossierIds.filter(x => typeof x === 'string' && allDossierIds.includes(x))
    : allDossierIds;
  const approvedDecrees = Array.isArray(opts.approvedDecreeIds)
    ? opts.approvedDecreeIds.filter(x => typeof x === 'string' && allDecreeIds.includes(x))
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
    const materializedDefinitions = [];
    for (const spec of selectedSpecialists) {
      const skillRel = ensureSafeFoundationRelPath(absRoot, `.agents/skills/${spec.id}/SKILL.md`);
      const { fullPath: skillTarget } = resolveSafeProjectPath(absRoot, skillRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      let matVersion = 1;
      let matHash = null;
      if (existsSync(skillTarget)) {
        matHash = hash(readFileSync(skillTarget, 'utf8'));
      } else {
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
        recordJournalPlannedAcademyOp(dataDir, projectId, journal.operationId, {
          candidateId: spec.id,
          version: prep.manifest.version,
          packageHash: prep.manifest.packageHash,
          targetKind: 'skill'
        });
        const op = installCandidate(dataDir, projectId, absRoot, spec.id, {
          version: prep.manifest.version,
          expectedHash: prep.manifest.packageHash,
          foundationOperationId: journal.operationId,
          actor: session.approval.actor
        });
        if (typeof opts._afterAcademyInstall === 'function') {
          opts._afterAcademyInstall(spec.id, 'skill', op, journal.operationId);
        }
        recordJournalAcademyOp(dataDir, projectId, journal.operationId, op);
        academyOps.push(op.operationId);
        matVersion = prep.manifest.version;
        matHash = prep.manifest.packageHash;
        nextManagedHashes[skillRel] = hash(readFileSync(skillTarget, 'utf8'));
      }
      materializedDefinitions.push({
        id: spec.id,
        title: spec.title,
        targetKind: 'skill',
        skillPath: skillRel,
        version: matVersion,
        packageHash: matHash
      });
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
      recordJournalPlannedAcademyOp(dataDir, projectId, journal.operationId, {
        candidateId: dec.id,
        version: prep.manifest.version,
        packageHash: prep.manifest.packageHash,
        targetKind: 'rule'
      });
      const op = installCandidate(dataDir, projectId, absRoot, dec.id, {
        version: prep.manifest.version,
        expectedHash: prep.manifest.packageHash,
        foundationOperationId: journal.operationId,
        actor: session.approval.actor
      });
      if (typeof opts._afterAcademyInstall === 'function') {
        opts._afterAcademyInstall(dec.id, 'rule', op, journal.operationId);
      }
      recordJournalAcademyOp(dataDir, projectId, journal.operationId, op);
      academyOps.push(op.operationId);
      nextManagedHashes[ruleRel] = hash(readFileSync(ruleTarget, 'utf8'));
    }

    if (materializedDefinitions.length === 0) {
      const coord = session.proposal.colmeiaPreserved
        ? session.proposal.reusedDefinitions.find(r => r.role === 'coordinator') ?? { id: 'colmeia.rainha', title: 'Rainha da Colmeia' }
        : { id: 'guild.archmage', title: 'Arquimago' };
      materializedDefinitions.push({
        id: coord.id,
        title: coord.title,
        targetKind: 'primary_agent_role',
        skillPath: null,
        version: proposalVersion,
        packageHash: proposalHash
      });
    }

    finalizeFoundationJournal(dataDir, projectId, journal.operationId, 'completed', {
      writtenFiles,
      academyOperations: academyOps,
      materializedDefinitions
    });

    // Invalidate prior host confirmations if definition version or hash changed
    const priorConfirmMap = new Map(
      (session.activation?.confirmations ?? []).map(c => [c.id, c])
    );
    const validConfirmations = materializedDefinitions
      .map(def => {
        const prev = priorConfirmMap.get(def.id);
        if (prev && prev.confirmedVersion === def.version && prev.confirmedHash === def.packageHash) {
          return prev;
        }
        return null;
      })
      .filter(Boolean);
    const validConfirmedIds = new Set(validConfirmations.map(c => c.id));
    const resetSpecialists = session.proposal.proposedSpecialists.map(s => ({
      ...s,
      hostAvailability: validConfirmedIds.has(s.id) ? 'confirmed_in_host' : 'registered_not_confirmed_in_host'
    }));

    const matResult = {
      materializedAt: new Date().toISOString(),
      journalOperationId: journal.operationId,
      proposalVersion,
      proposalHash,
      writtenFiles,
      academyOperations: academyOps,
      totalDocsAndConfigs: plannedWrites.length,
      managedFileHashes: nextManagedHashes,
      materializedDefinitions
    };
    const nextStage = validConfirmations.length === 0
      ? 'awaiting_host_discovery'
      : validConfirmations.length < materializedDefinitions.length
      ? 'partially_confirmed'
      : 'completed';

    return saveSession(db, {
      ...session,
      stage: nextStage,
      proposal: { ...session.proposal, proposedSpecialists: resetSpecialists },
      materialization: matResult,
      activation: validConfirmations.length > 0
        ? {
            ...session.activation,
            confirmedHostIds: validConfirmations.map(c => c.id),
            confirmations: validConfirmations,
            requiredCount: materializedDefinitions.length,
            confirmedCount: validConfirmations.length,
            coverageRatio: materializedDefinitions.length ? validConfirmations.length / materializedDefinitions.length : 0
          }
        : null,
      rollbackConflicts: [],
      stagesHistory: [
        ...session.stagesHistory,
        { stage: 'materialization', at: matResult.materializedAt, count: academyOps.length, journalOperationId: journal.operationId, nextStage }
      ]
    });
  } catch (err) {
    const rb = rollbackFoundationJournal(dataDir, projectId, absRoot, journal.operationId, {
      findOrphanAcademyOps: rec => findOrphanAcademyOpsForFoundation(dataDir, projectId, rec),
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
}

export function confirmFoundationActivation(db, projectId, opts = {}) {
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found');
  if (!['activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed'].includes(session.stage)) {
    throw new Error(`Foundation must be materialized before activation (current stage: ${session.stage})`);
  }

  const rawConfirmations = Array.isArray(opts.confirmations)
    ? opts.confirmations
    : Array.isArray(opts.confirmedHostIds)
    ? opts.confirmedHostIds.map(hostId => ({
        id: hostId,
        evidence: opts.evidence,
        hostType: opts.hostType
      }))
    : [];

  if (rawConfirmations.length === 0) {
    const err = new Error('Discovery confirmation requires at least one materialized definition ID and evidence (zero IDs cannot complete the ritual)');
    err.code = 'EMPTY_CONFIRMATION';
    throw err;
  }

  const requiredDefs = session.materialization?.materializedDefinitions ?? [];
  const expectedMap = new Map();
  for (const def of requiredDefs) expectedMap.set(def.id, def);
  for (const uc of session.proposal.universalCore ?? []) {
    if (!expectedMap.has(uc.id)) {
      expectedMap.set(uc.id, {
        id: uc.id,
        title: uc.title,
        targetKind: uc.executionMode ?? 'primary_agent_role',
        version: 1,
        packageHash: session.materialization?.proposalHash ?? session.proposal.proposalHash ?? null
      });
    }
  }
  for (const rd of session.proposal.reusedDefinitions ?? []) {
    if (rd.entityKind !== 'skill_only' && !expectedMap.has(rd.id)) {
      expectedMap.set(rd.id, {
        id: rd.id,
        title: rd.title,
        targetKind: rd.executionMode ?? 'specialist_definition',
        version: 1,
        packageHash: null
      });
    }
  }

  const existingValid = new Map();
  for (const prev of session.activation?.confirmations ?? []) {
    const exp = expectedMap.get(prev.id);
    if (exp && prev.confirmedVersion === exp.version && (!exp.packageHash || prev.confirmedHash === exp.packageHash)) {
      existingValid.set(prev.id, prev);
    }
  }

  for (const raw of rawConfirmations) {
    const cid = String(raw?.id ?? '').trim();
    if (!cid || !expectedMap.has(cid)) {
      const err = new Error(`Unknown host definition ID cannot be confirmed: ${cid}`);
      err.code = 'UNKNOWN_HOST_DEFINITION';
      throw err;
    }
    const exp = expectedMap.get(cid);
    const ev = String(raw.evidence ?? opts.evidence ?? '').trim();
    if (!ev) {
      const err = new Error(`Confirmation for "${cid}" requires observable host discovery evidence`);
      err.code = 'EVIDENCE_REQUIRED';
      throw err;
    }
    if (raw.version !== undefined && Number(raw.version) !== Number(exp.version)) {
      const err = new Error(`Version mismatch confirming "${cid}": expected ${exp.version}, got ${raw.version}`);
      err.code = 'VERSION_MISMATCH';
      throw err;
    }
    if (raw.packageHash && exp.packageHash && raw.packageHash !== exp.packageHash) {
      const err = new Error(`Hash mismatch confirming "${cid}"`);
      err.code = 'HASH_MISMATCH';
      throw err;
    }
    const hostType = String(raw.hostType ?? exp.targetKind ?? 'skill');
    existingValid.set(cid, {
      id: cid,
      hostType,
      skillConfirmedInHost: hostType === 'skill',
      subagentConfirmed: hostType === 'subagent',
      primaryAgentConfirmed: hostType === 'primary_agent_role',
      confirmedVersion: exp.version,
      confirmedHash: exp.packageHash ?? null,
      evidence: ev,
      confirmedAt: new Date().toISOString()
    });
  }

  const confirmations = [...existingValid.values()];
  const confirmedSet = new Set(confirmations.map(c => c.id));
  const confirmedRequired = requiredDefs.filter(d => confirmedSet.has(d.id));
  const allConfirmed = requiredDefs.length > 0 && confirmedRequired.length === requiredDefs.length;
  const nextStage = allConfirmed ? 'completed' : 'partially_confirmed';

  const updatedSpecialists = session.proposal.proposedSpecialists.map(s => ({
    ...s,
    hostAvailability: confirmedSet.has(s.id) ? 'confirmed_in_host' : 'registered_not_confirmed_in_host'
  }));
  const activation = {
    at: new Date().toISOString(),
    confirmedHostIds: [...confirmedSet],
    confirmations,
    requiredCount: requiredDefs.length,
    confirmedCount: confirmedRequired.length,
    coverageRatio: requiredDefs.length ? confirmedRequired.length / requiredDefs.length : 0,
    note: String(
      opts.note ??
        (allConfirmed
          ? 'Todas as definições materializadas foram confirmadas no Antigravity com evidência.'
          : `${confirmedRequired.length}/${requiredDefs.length} definição(ões) confirmada(s) no host; descoberta restante pendente.`)
    )
  };
  return saveSession(db, {
    ...session,
    stage: nextStage,
    proposal: { ...session.proposal, proposedSpecialists: updatedSpecialists },
    activation,
    stagesHistory: [...session.stagesHistory, { stage: nextStage, at: activation.at, confirmedCount: confirmedRequired.length, requiredCount: requiredDefs.length }]
  });
}
