import {bindBoundaryContract,boundaryDescription,BOUNDARY_FILE} from './boundary-contracts.mjs';
import {assertRevisionSchema} from './revision-schema.mjs';
import {bindRevisionFiles} from './revision-evidence.mjs';
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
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
import { renderTemplate } from '../academy/templates.mjs';
import { fingerprintAssociatedPaths } from '../knowledge.mjs';
import { normalizeSafeRelPath, resolveSafeProjectPath, writeAtomicSafe } from '../safe-path.mjs';
import { discoverProject } from './discovery.mjs';
import { composeGuildProposal } from './guild-composer.mjs';
import {assertGuildPlanFresh} from './guild-plan.mjs';
import { applyModelRevision, projectProposalFromModel, validateGuildCoverageSelection, reconcileKnowledgeModelIntegrity, resolveLegacySupersession } from './knowledge-model.mjs';
import { evaluateFoundationQuality } from './quality-gates.mjs';
import { openRiskRegistry } from './risk-registry.mjs';
import {archiveLearning,learningInventory} from './learning-continuity.mjs';
import {initializePreviousProposalReview,inspectPreviousProposalReview,reconcilePreviousProposal,assertPreviousProposalReview} from './previous-proposal-review.mjs';
import { validateSemanticReviews, retainSemanticReviews, reuseProvenHistoricalReviews } from './semantic-review.mjs';
import {
  createFoundationJournal,
  finalizeFoundationJournal,
  listPendingFoundationJournals,
  markJournalFileApplied,
  recordJournalPlannedAcademyOp,
  recordJournalAcademyOp,
  rollbackFoundationJournal
} from './journal.mjs';

import {
  getFoundationSummary,
  getFoundationSection,
  getFoundationEntityDetail,
  getFoundationDiff,
  readCachedFoundationPreview,
  writeCachedFoundationPreview
} from './compact-views.mjs';

export { getFoundationSummary, getFoundationSection, getFoundationEntityDetail, getFoundationDiff };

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
  const investigationState = draft.investigationState ?? draft.dependencies?.investigationState ?? 'not_analyzed';

  const typedOut = draft.dependencies?.typedOutgoing ?? [];
  const typedIn = draft.dependencies?.typedIncoming ?? [];
  const unconfirmed = draft.dependencies?.unconfirmed ?? [];
  const keySymbols = draft.keySymbols ?? [];
  const responsibilities = draft.responsibilities ?? [];
  const flows = draft.flowsAndLifecycle ?? [];
  const designDecisions = draft.designDecisions ?? [];
  const risks = draft.risks ?? [];
  const tests = draft.tests ?? [];
  const contracts = draft.invariantsAndContracts ?? [];
  const evidenceIds = draft.evidenceIds ?? [];
  const openQuestions = draft.openQuestions ?? [];

  const fmtTypedRel = (r, dir) =>
    `- **${dir} \`${dir === 'Depende de' ? r.to : r.from}\`** (\`${r.kind}\`, confiança: \`${r.confidence}\`)${r.symbolFrom || r.symbolTo ? ` — \`${r.symbolFrom ?? '?'}\` -> \`${r.symbolTo ?? '?'}\`` : ''}${r.evidence ? ` (${r.evidence})` : ''}`;

  return [
    '---',
    `id: ${dossierId}`,
    'type: dossier',
    `system: ${draft.systemId}`,
    `title: ${JSON.stringify(draft.title)}`,
    `reviewedCommit: ${draft.reviewedCommit ?? 'nogit'}`,
    `investigationState: ${investigationState}`,
    'generatorVersion: "0.8.0"',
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
    `- **Estado da investigação:** \`${investigationState}\``,
    `- **Caminhos associados:** ${draft.paths.map(p => `\`${p}\``).join(', ')}`,
    '',
    '## Responsabilidades',
    ...(responsibilities.length ? responsibilities.map(x => `- ${x}`) : [`- Módulo responsável por \`${draft.systemId}\` em ${(draft.paths ?? []).join(', ')}.`]),
    '',
    '## Símbolos Principais',
    ...(keySymbols.length
      ? keySymbols.map(s => `- \`${s.name}\` (\`${s.kind}\`) em \`${s.path}${s.range?.startLine ? `:${s.range.startLine}` : ''}\`${s.baseTypes?.length || s.interfaces?.length ? ` : ${[...(s.baseTypes ?? []), ...(s.interfaces ?? [])].join(', ')}` : ''}`)
      : ['- (nenhum símbolo estrutural extraído no escopo analisado)']),
    '',
    '## Fluxos e Ciclo de Vida',
    ...(flows.length ? flows.map(x => `- ${x}`) : ['- (nenhum fluxo de ciclo de vida identificado)']),
    '',
    '## Integrações e Dependências',
    ...(typedOut.length ? typedOut.map(r => fmtTypedRel(r, 'Depende de')) : [`- **Depende de:** ${draft.dependencies?.outgoing?.length ? draft.dependencies.outgoing.join(', ') : `nenhuma relação confirmada (estado: ${investigationState})`}`]),
    ...(typedIn.length ? typedIn.map(r => fmtTypedRel(r, 'Consumido por')) : [`- **Consumido por:** ${draft.dependencies?.incoming?.length ? draft.dependencies.incoming.join(', ') : 'nenhum consumidor observado no escopo'}`]),
    ...(unconfirmed.length ? ['', '### Pistas Não Confirmadas (Heurística / Ambíguas)', ...unconfirmed.map(r => `- \`${r.from}\` -> \`${r.to}\` via \`${r.symbolTo ?? r.evidence}\` (\`${r.confidence}\`)`)] : []),
    '',
    '## Contratos e Invariantes Observáveis',
    ...(contracts.length
      ? contracts.map(c => `- \`${c.component}.${c.property}\` [\`${c.kind}\`, \`${c.bindingMode}\`]: ${c.reason} (${c.path})`)
      : ['- (nenhum invariante serializado automático proposto para este escopo)']),
    '',
    ...(draft.boundaryContracts?.length?['## Contratos entre Sistemas',...draft.boundaryContracts.map(c=>'- '+boundaryDescription(c)),'']:[]),
    '## Fatos Observados',
    ...(draft.observedFacts.length ? draft.observedFacts.map(x => `- ${x}`) : ['- (nenhum fato adicional)']),
    '',
    '## Intenções Documentadas',
    ...(draft.documentedIntentions.length ? draft.documentedIntentions.map(x => `- ${x}`) : ['- Nenhuma referência documental prévia identificada.']),
    '',
    '## Decisões de Design',
    ...(designDecisions.length ? designDecisions.map(x => `- ${x}`) : ['- (nenhuma decisão arquitetônica registrada ainda)']),
    '',
    '## Riscos e Testes',
    ...(risks.length ? risks.map(x => `- **Risco:** ${x}`) : ['- Sem riscos estruturais imediatos detectados.']),
    ...(tests.length ? tests.map(t => `- **Teste:** \`${t.path}\`${t.symbol ? ` (\`${t.symbol}\`)` : ''}`) : ['- **Testes:** Nenhum teste automatizado detectado neste escopo.']),
    '',
    '## Evidências Vinculadas',
    ...(evidenceIds.length ? evidenceIds.map(e => `- \`${e}\``) : ['- (sem IDs de evidência vinculados)']),
    '',
    '## Hipóteses e Lacunas de Conhecimento',
    ...(draft.hypotheses.length ? draft.hypotheses.map(x => `- **Hipótese:** ${x}`) : ['- Nenhuma lacuna imediata registrada.']),
    ...(openQuestions.length ? ['', '### Questões em Aberto', ...openQuestions.map(q => `- ${q}`)] : []),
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
    lifecycleState: d.lifecycleState ?? (d.reusedFromExisting ? 'reused' : 'active'),
    ...(d.state ? { state: d.state } : {}),
    ...(d.supersededBy ? { supersededBy: d.supersededBy } : {}),
    ...(d.routingEligible !== undefined ? { routingEligible: d.routingEligible } : {}),
    entityKind: d.entityKind ?? 'agent_definition',
    executionMode: d.executionMode ?? (d.id === 'guild.archmage' ? 'primary_agent_role' : 'specialist_definition'),
    skillPath: d.skillPath ?? (d.scope === 'general' ? null : `.agents/skills/${d.id}/SKILL.md`),
    description: d.objective,
    responsibilities: d.responsibilities ?? [],
    exclusions: d.boundaries ?? [],
    competencies: d.competencies ?? [],
    triggers: d.triggers ?? [],
    systems: d.systems ?? [],
    symbols: d.symbols ?? [],
    paths: d.paths ?? [],
    dependencies: d.dependencies ?? [],
    risks: d.risks ?? [],
    relatedSkills: d.relatedSkills ?? [],
    relatedDecrees: d.relatedDecrees ?? [],
    relatedKnowledge: d.relatedKnowledge ?? [],
    ...(d.grimoireLayers ? { grimoireLayers: d.grimoireLayers } : {}),
    ...(d.skillBindings ? { skillBindings: d.skillBindings } : {}),
    ...(d.inputs ? { inputs: d.inputs } : {}),
    ...(d.outputs ? { outputs: d.outputs } : {}),
    ...(d.executionEvidence ? { executionEvidence: d.executionEvidence } : {}),
    delegationCriteria: d.delegationCriteria ?? null,
    tests: d.mandatoryCheckers ?? [],
    dossier: d.dossier ?? null,
    evidenceIds: d.evidenceIds ?? [],
    hostAvailability: d.hostAvailability ?? (d.id === 'guild.archmage' ? 'primary_agent_role' : 'registered_not_confirmed_in_host')
  };
}

function mergeExistingCatalog(absRoot, rel, generated) {
  const { fullPath } = resolveSafeProjectPath(absRoot, rel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
  if (!existsSync(fullPath)) return generated;
  const old = JSON.parse(readFileSync(fullPath, 'utf8'));
  if (!Array.isArray(old.agents)) throw Error('Existing catalog cannot be safely merged: ' + rel);
  const incoming = new Map(generated.agents.map(a => [a.id, a]));
  const activeBuilders = generated.agents.filter(
    a => ['builder', 'specialist', 'constructor'].includes(a.role) && a.lifecycleState === 'active'
  );
  const agents = [];
  for (const a of old.agents) {
    const next = incoming.get(a.id);
    if (next) {
      incoming.delete(a.id);
      const preservedHuman = {};
      for (const hk of ['customNotes', 'humanNotes', 'manualOverrides', 'humanApproved']) {
        if (Object.hasOwn(a, hk)) preservedHuman[hk] = a[hk];
      }
      agents.push({ ...a, ...next, ...preservedHuman });
      continue;
    }
    const isSentinelOrGuardian =
      /sentinela|sentinel|guardiao|guardian/i.test(String(a.id ?? '')) ||
      ['reviewer', 'checker', 'council'].includes(a.role);
    if (!isSentinelOrGuardian && ['builder', 'specialist', 'constructor'].includes(a.role)) {
      const resolution = resolveLegacySupersession(a, activeBuilders);
      if (resolution.supersededBy) {
        agents.push({
          ...a,
          lifecycleState: 'superseded',
          supersededBy: resolution.supersededBy,
          supersededByAll: resolution.supersededByAll,
          supersessionRelation: resolution.relation,
          routingEligible: false
        });
        continue;
      }
    }
    agents.push({
      ...a,
      ...(a.lifecycleState ? { lifecycleState: a.lifecycleState } : {}),
      ...(a.routingEligible === false ? { routingEligible: false } : {})
    });
  }
  return { ...old, ...generated, agents: [...agents, ...incoming.values()] };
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
      ...proposal.reusedDefinitions.filter(d => !String(d.origin ?? '').startsWith('.agents/') && !proposal.knowledgeModel?.guildPlan?.reuseProofs?.[d.id]),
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
      content: JSON.stringify(mergeExistingCatalog(absRoot,'docs/magicarchive/guild-catalog.json',{
        schemaVersion: 1,
        generatedBy: 'magicarchive-foundation',
        libraryProfile: proposal.libraryProfile,
        reviewedCommit: proposal.architectureMap.reviewedCommit,
        agents: combinedAgents
      }), null, 2) + '\n'
    });
  } else {
    const extAgentsRaw = [
      ...proposal.reusedDefinitions.filter(d => d.origin === 'docs/magicarchive/guild-extensions.json'&&!proposal.knowledgeModel?.guildPlan?.reuseProofs?.[d.id]),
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
        content: JSON.stringify(mergeExistingCatalog(absRoot,'docs/magicarchive/guild-extensions.json',{
          schemaVersion: 1,
          generatedBy: 'magicarchive-foundation-extensions',
          preservesBaseCatalog: 'docs/colmeia/catalogo.json',
          libraryProfile: proposal.libraryProfile,
          reviewedCommit: proposal.architectureMap.reviewedCommit,
          agents: extAgents
        }), null, 2) + '\n'
      });
    }
  }

  const proposedContracts = (proposal.proposedContracts ?? []).filter(c => c.status !== 'rejected');
  if (proposedContracts.length > 0) {
    plannedWrites.push({
      relativePath: ensureSafeFoundationRelPath(absRoot, 'docs/magicarchive/proposed-contracts.json'),
      content: JSON.stringify({
        schemaVersion: 2,
        generatedBy: 'magicarchive-foundation',
        note: 'Propostas de contrato derivadas de invariantes observáveis. Requerem revisão antes de ativação em ProjectSettings/MagicArchiveRequiredReferences.json.',
        contracts: proposedContracts
      }, null, 2) + '\n'
    });
  }

  if((proposal.proposedBoundaryContracts??[]).length||existsSync(join(absRoot,BOUNDARY_FILE)))plannedWrites.push({relativePath:ensureSafeFoundationRelPath(absRoot,BOUNDARY_FILE),content:JSON.stringify({schemaVersion:1,generatedBy:'magicarchive-foundation',note:'Contratos de fronteira revisáveis; evidência estática não comprova transporte/serialização em runtime.',contracts:proposal.proposedBoundaryContracts??[]},null,2)+'\n'});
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

function skillTemplateSpec(spec, proposal) {
  const skillContract = (proposal.proposedSkills ?? []).find(sk => sk.id === spec.id) ?? null;
  return {
            candidateId: spec.id,
            role: spec.role,
            targetKind: 'skill',
            title: spec.title,
            description: skillContract?.objective ?? spec.objective,
            competencies: spec.competencies,
            grimoireLayers: skillContract?.grimoireLayers ?? spec.grimoireLayers ?? null,
            skillBindings: skillContract?.skillBindings ?? spec.skillBindings ?? [],
            intellectualProfile: skillContract?.intellectualProfile ?? null,
            architecturalContext: skillContract?.architecturalContext ?? [],
            extensionStrategy: skillContract?.extensionStrategy ?? [],
            knownPitfalls: skillContract?.knownPitfalls ?? [],
            relatedReusedDefinitions: spec.relatedReusedDefinitions ?? [],
            triggers: spec.triggers,
            whenToUse: skillContract?.whenToUse ?? spec.triggers,
            whenNotToUse: skillContract?.whenNotToUse ?? [],
            exclusions: spec.boundaries,
            systems: spec.systems,
            keySymbols: skillContract?.allowedScope?.keySymbols ?? spec.symbols,
            knowledgeToConsult: skillContract?.knowledgeToConsult ?? (spec.dossier ? [spec.dossier] : []),
            preconditions: skillContract?.preconditions ?? [],
            procedure: skillContract?.procedure ?? [],
            concreteScenarios: skillContract?.concreteScenarios ?? [],
            contractsToPreserve: skillContract?.contractsToPreserve ?? [],
            requiredVerifications: skillContract?.requiredVerifications ?? spec.mandatoryCheckers,
            limitationsAndEscalation: skillContract?.limitationsAndEscalation ?? [],
            evidenceIds: skillContract?.evidenceIds ?? spec.evidenceIds ?? [],
            dossier: spec.dossier,
            paths: spec.paths,
            acceptanceCriteria: skillContract?.acceptanceCriteria ?? spec.acceptanceCriteria,
            acceptance: skillContract?.acceptanceCriteria ?? spec.acceptanceCriteria,
            rollbackPlan: skillContract?.rollbackPlan
          };
}
function ruleTemplateSpec(dec) {
  return {
          candidateId: dec.id,
          role: 'decree',
          targetKind: 'rule',
          title: dec.title,
          description: dec.reason,
          rationale: dec.rationale ?? dec.reason,
          trigger: dec.trigger,
          hostTriggerMode: dec.hostTriggerMode ?? dec.trigger,
          globs: dec.globs,
          scopeText: dec.scope,
          paths: dec.paths,
          expectedBehavior: dec.expectedBehavior,
          violations: dec.violations,
          exceptions: dec.exceptions,
          concreteExamples: dec.concreteExamples,
          verification: dec.verification,
          evidenceIds: dec.evidenceIds,
          rollbackPlan: dec.rollbackPlan
        };
}
// Only deterministic template output is cached; catalog merges, dossier
// fingerprints, destination paths and every current-file hash stay live.
const previewTemplateCache=new Map();
let previewTemplateBytes=0;
function renderPreviewTemplate(spec){
 const k=hash(JSON.stringify(spec));
 if(previewTemplateCache.has(k)){const v=previewTemplateCache.get(k);previewTemplateCache.delete(k);previewTemplateCache.set(k,v);return v;}
 const value=renderTemplate(spec).files[0].content,bytes=Buffer.byteLength(value);
 if(bytes<=4*1024*1024){
  while(previewTemplateCache.size>=256||previewTemplateBytes+bytes>4*1024*1024){const first=previewTemplateCache.keys().next().value;previewTemplateBytes-=Buffer.byteLength(previewTemplateCache.get(first));previewTemplateCache.delete(first);}
  previewTemplateCache.set(k,value);previewTemplateBytes+=bytes;
 }
 return value;
}
function previewContent(text) {
  if (text == null) return null;
  // Local authenticated preview; bounded per artifact, never an arbitrary source file.
  return text.length > 16000 ? text.slice(0,16000) + '\n[prévia truncada]' : text;
}

export function buildFoundationPreview(root, session, selection = {}, artifactReader = null, opts = {}) {
  const absRoot = realpathSync(resolve(root));
  const useCache = Boolean(opts?.db) && !opts?.forceRecompute && Object.keys(selection ?? {}).length === 0;
  if (useCache) {
    const cached = readCachedFoundationPreview(opts.db, absRoot, session);
    if (cached) {
      if (artifactReader?.path && Object.hasOwn(cached.artifacts, artifactReader.path)) {
        artifactReader.capture(cached.artifacts[artifactReader.path]);
      }
      return { ...cached.manifest, cached: true, regenerated: false };
    }
  }
  const { plannedWrites, selectedSpecialists, selectedDecrees } = computePlannedDocWrites(absRoot, session, selection);
  const decisions = selection?.reconciliationDecisions && typeof selection.reconciliationDecisions === 'object'
    ? selection.reconciliationDecisions
    : {};
  const fileDecisions = decisions.fileDecisions && typeof decisions.fileDecisions === 'object' ? decisions.fileDecisions : {};
  const archiveSupersededSkills = new Set(Array.isArray(decisions.archiveSupersededSkills) ? decisions.archiveSupersededSkills : []);
  const upgradeSkillSet = new Set(Array.isArray(decisions.upgradeSkillIds) ? decisions.upgradeSkillIds : []);
  const upgradeRuleSet = new Set(Array.isArray(decisions.upgradeRuleIds) ? decisions.upgradeRuleIds : []);
  const applyAgentsMd = decisions.applyAgentsMd === true || fileDecisions['AGENTS.md'] === 'apply_proposed';
  const managedHashes = session.materialization?.managedFileHashes ?? {};
  const priorAcademyOwned = new Set(Object.keys(managedHashes));

  const baseHashes = {};
  const files = [];
  const conflicts = [];
  const artifactsByPath = useCache ? {} : null;

  for (const w of plannedWrites) {
    const { fullPath, normalizedRel } = resolveSafeProjectPath(absRoot, w.relativePath, {
      allowedPrefixes: ALLOWED_WRITE_PREFIXES
    });
    const existed = existsSync(fullPath);
    const currentText = existed ? readFileSync(fullPath, 'utf8') : null;
    const baseHash = currentText !== null ? hash(currentText) : null;
    const explicitDecision = fileDecisions[normalizedRel] ?? null;
    const effectiveContent = explicitDecision === 'preserve_existing' && currentText !== null ? currentText : w.content;
    const nextHash = hash(effectiveContent);
    baseHashes[normalizedRel] = baseHash;

    const knownManagedHash = managedHashes[normalizedRel] ?? null;
    const customizedExternally =
      existed &&
      ((knownManagedHash !== null && baseHash !== knownManagedHash && baseHash !== nextHash) ||
        (knownManagedHash === null && baseHash !== nextHash));

    let action = 'unchanged';
    if (!existed) action = 'create';
    else if (explicitDecision === 'preserve_existing') action = 'preserve_existing_doc';
    else if (explicitDecision === 'apply_proposed') action = 'apply_approved_reconciliation';
    else if (customizedExternally) action = 'conflict_customized';
    else if (baseHash !== nextHash) action = 'update';

    if(artifactReader?.path===normalizedRel)artifactReader.capture(effectiveContent);
    if (artifactsByPath) artifactsByPath[normalizedRel] = effectiveContent;
    const entry = {
      relativePath: normalizedRel,
      kind: 'document_or_config',
      action,
      ...(explicitDecision ? { reconciliationDecision: explicitDecision } : {}),
      baseHash,
      managedHash: knownManagedHash,
      nextHash,
      customizedExternally: explicitDecision ? false : customizedExternally,
      diffSummary: summarizeTextDiff(currentText, effectiveContent),
      beforeText: previewContent(currentText), afterText: previewContent(effectiveContent)
    };
    files.push(entry);
    if (customizedExternally && !explicitDecision) conflicts.push(entry);
  }

  for (const spec of selectedSpecialists) {
    const rel = ensureSafeFoundationRelPath(absRoot, `.agents/skills/${spec.id}/SKILL.md`);
    const { fullPath } = resolveSafeProjectPath(absRoot, rel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
    const existed = existsSync(fullPath);
    const currentText = existed ? readFileSync(fullPath,'utf8') : null;
    const baseHash = currentText===null ? null : hash(currentText);
    const nextText = renderPreviewTemplate(skillTemplateSpec(spec, session.proposal));
    const applySkillUpgrade = existed && (upgradeSkillSet.has(spec.id) || fileDecisions[rel] === 'apply_proposed');
    if(artifactReader?.path===rel)artifactReader.capture(nextText);
    if (artifactsByPath) artifactsByPath[rel] = nextText;
    const nextHash = hash(nextText);
    const knownManaged = managedHashes[rel] ?? null;
    const customized = existed && ((knownManaged && baseHash !== knownManaged) || (!knownManaged && !priorAcademyOwned.has(rel)));
    baseHashes[rel] = baseHash;
    files.push({
      relativePath: rel,
      kind: 'academy_skill',
      candidateId: spec.id,
      action: existed ? (applySkillUpgrade ? 'update_approved_skill' : (customized ? 'preserve_existing_skill' : 'unchanged')) : 'create',
      baseHash,
      managedHash: knownManaged,
      nextHash,
      customizedExternally: false,
      beforeText: previewContent(currentText), afterText: previewContent(nextText),
      diffSummary: existed ? (applySkillUpgrade ? 'Atualização aprovada da skill via Academia' : 'Skill existente: regeneração pode atualizar após revisão') : 'Nova skill via Academia'
    });
  }

  for (const dec of selectedDecrees) {
    const rel = ensureSafeFoundationRelPath(absRoot, `.agents/rules/${dec.id}.md`);
    const { fullPath } = resolveSafeProjectPath(absRoot, rel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
    const existed = existsSync(fullPath);
    const currentText = existed ? readFileSync(fullPath,'utf8') : null;
    const baseHash = currentText===null ? null : hash(currentText);
    const nextText = renderPreviewTemplate(ruleTemplateSpec(dec));
    const applyRuleUpgrade = existed && (upgradeRuleSet.has(dec.id) || fileDecisions[rel] === 'apply_proposed');
    if(artifactReader?.path===rel)artifactReader.capture(nextText);
    if (artifactsByPath) artifactsByPath[rel] = nextText;
    const nextHash = hash(nextText);
    baseHashes[rel] = baseHash;
    files.push({
      relativePath: rel,
      kind: 'academy_rule',
      candidateId: dec.id,
      action: existed ? (applyRuleUpgrade ? 'update_approved_rule' : 'preserve_existing_rule') : 'create',
      baseHash,
      managedHash: managedHashes[rel] ?? null,
      nextHash,
      customizedExternally: false,
      beforeText: previewContent(currentText), afterText: previewContent(nextText),
      diffSummary: existed ? (applyRuleUpgrade ? 'Atualização aprovada de decreto via Academia' : 'Regra existente: regeneração pode atualizar após revisão') : 'Nova regra via Academia'
    });
  }

  const proposalVersion = Number(session.proposal.proposalVersion ?? 1);
  const proposalHash = session.proposal.proposalHash ?? computeProposalHash(session.proposal);

  // M7: Non-destructive AGENTS.md reconciliation advisory (only written when human explicitly approves)
  const agentsMdPath = join(absRoot, 'AGENTS.md');
  const agentsMdExists = existsSync(agentsMdPath);
  const currentAgentsMd = agentsMdExists ? readFileSync(agentsMdPath, 'utf8') : null;
  const activeSpecialistLines = selectedSpecialists.map(s => `- \`${s.id}\`: ${s.title} (${(s.paths ?? []).join(', ')})`);
  const proposedAgentsSnippet = [
    '# MagicArchive — Guia Operacional da Guilda',
    '',
    '## Papéis Universais (Agente Principal / Serviço Local)',
    ...(session.proposal.universalCore ?? []).map(u => `- \`${u.id}\` (${u.executionMode}): ${u.title}`),
    '',
    '## Especialistas Ativos',
    ...(activeSpecialistLines.length ? activeSpecialistLines : ['- (nenhum especialista ativo proposto)']),
    '',
    '## Decretos e Verificação',
    ...selectedDecrees.map(d => `- \`.agents/rules/${d.id}.md\`: ${d.title}`),
    '- Recuperar competências sob demanda via `ler_conhecimento(id)` sem duplicar regras globais.',
    ''
  ].join('\n');
  const mergedAgentsAdvisory = currentAgentsMd
    ? (currentAgentsMd.includes('## Especialistas Ativos')
        ? currentAgentsMd
        : `${currentAgentsMd.trimEnd()}\n\n${proposedAgentsSnippet}`)
    : proposedAgentsSnippet;
  if (artifactReader?.path === 'AGENTS.md') artifactReader.capture(mergedAgentsAdvisory);
  if (artifactsByPath) artifactsByPath['AGENTS.md'] = mergedAgentsAdvisory;
  const agentsEntry = {
    relativePath: 'AGENTS.md',
    kind: applyAgentsMd ? 'reconciliation_approved' : 'reconciliation_advisory',
    action: applyAgentsMd
      ? (agentsMdExists ? 'apply_approved_reconciliation' : 'create_approved')
      : (agentsMdExists ? 'reconcile_requires_decision' : 'propose_create'),
    requiresHumanDecision: !applyAgentsMd,
    baseHash: currentAgentsMd !== null ? hash(currentAgentsMd) : null,
    managedHash: managedHashes['AGENTS.md'] ?? null,
    nextHash: hash(mergedAgentsAdvisory),
    customizedExternally: agentsMdExists,
    beforeText: previewContent(currentAgentsMd),
    afterText: previewContent(mergedAgentsAdvisory),
    diffSummary: agentsMdExists
      ? summarizeTextDiff(currentAgentsMd, mergedAgentsAdvisory) + (applyAgentsMd ? ' (aprovado para reconciliação)' : ' (preserva conteúdo humano; requer revisão)')
      : `+${mergedAgentsAdvisory.split(/\r?\n/).length} linhas (proposta de AGENTS.md para decisão humana)`
  };
  if (applyAgentsMd) {
    baseHashes['AGENTS.md'] = agentsEntry.baseHash;
    files.push(agentsEntry);
  }

  const supersededLegacyEntities = (session.proposal.reusedDefinitions ?? [])
    .filter(r => r.lifecycleState === 'superseded')
    .map(r => ({
      id: r.id,
      supersededBy: r.supersededBy ?? null,
      supersededByAll: r.supersededByAll ?? (r.supersededBy ? [r.supersededBy] : []),
      supersessionRelation: r.supersessionRelation ?? '1:1',
      skillPath: r.skillPath ?? null
    }));

  // Operational host deactivation & reversible archival plan for superseded skills discovered in .agents/skills/
  const legacyDeactivationPlan = [];
  for (const leg of supersededLegacyEntities) {
    const hostRel = ensureSafeFoundationRelPath(absRoot, leg.skillPath ?? `.agents/skills/${leg.id}/SKILL.md`);
    const { fullPath: hostFull } = resolveSafeProjectPath(absRoot, hostRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
    const hostExists = existsSync(hostFull);
    const hostContent = hostExists ? readFileSync(hostFull, 'utf8') : null;
    const hostHash = hostContent !== null ? hash(hostContent) : null;
    const archiveRel = ensureSafeFoundationRelPath(absRoot, `docs/magicarchive/archived-skills/${leg.id}/SKILL.md`);
    const metadataRel = ensureSafeFoundationRelPath(absRoot, `docs/magicarchive/archived-skills/${leg.id}/metadata.json`);
    const approvedForDeactivation = archiveSupersededSkills.has(leg.id);
    const restoreProcedure = `Copiar ${archiveRel} de volta para ${hostRel} e reativar ${leg.id} em docs/magicarchive/guild-catalog.json.`;
    legacyDeactivationPlan.push({
      entityId: leg.id,
      supersededBy: leg.supersededBy,
      supersededByAll: leg.supersededByAll,
      supersessionRelation: leg.supersessionRelation,
      hostDiscoveryPath: hostRel,
      archivePath: archiveRel,
      archiveMetadataPath: metadataRel,
      hostCompetitionActive: hostExists,
      baseHash: hostHash,
      provenance: {
        source: 'host_agents_skills',
        supersededAtProposalVersion: proposalVersion,
        supersededAtProposalHash: proposalHash
      },
      requiresHumanApproval: true,
      reversible: true,
      approvedForDeactivation,
      restoreProcedure
    });
    if (hostExists && approvedForDeactivation) {
      const metadataJson = JSON.stringify({
        schemaVersion: 1,
        entityId: leg.id,
        supersededBy: leg.supersededBy,
        supersededByAll: leg.supersededByAll,
        supersessionRelation: leg.supersessionRelation,
        originalHostPath: hostRel,
        archivePath: archiveRel,
        contentHash: hostHash,
        provenance: {
          source: 'host_agents_skills',
          proposalVersion,
          proposalHash
        },
        reversible: true,
        restoreProcedure
      }, null, 2) + '\n';
      if (artifactReader?.path === archiveRel) artifactReader.capture(hostContent);
      if (artifactReader?.path === metadataRel) artifactReader.capture(metadataJson);
      if (artifactsByPath) {
        artifactsByPath[archiveRel] = hostContent;
        artifactsByPath[metadataRel] = metadataJson;
      }
      baseHashes[archiveRel] = existsSync(resolveSafeProjectPath(absRoot, archiveRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES }).fullPath)
        ? hash(readFileSync(resolveSafeProjectPath(absRoot, archiveRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES }).fullPath, 'utf8'))
        : null;
      baseHashes[metadataRel] = existsSync(resolveSafeProjectPath(absRoot, metadataRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES }).fullPath)
        ? hash(readFileSync(resolveSafeProjectPath(absRoot, metadataRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES }).fullPath, 'utf8'))
        : null;
      baseHashes[hostRel] = hostHash;
      files.push({
        relativePath: archiveRel,
        kind: 'legacy_skill_archive',
        candidateId: leg.id,
        action: 'archive_superseded_skill',
        baseHash: baseHashes[archiveRel],
        nextHash: hostHash,
        customizedExternally: false,
        beforeText: null,
        afterText: previewContent(hostContent),
        diffSummary: `Arquivar skill legada substituída por ${leg.supersededBy}`
      });
      files.push({
        relativePath: metadataRel,
        kind: 'legacy_skill_archive_metadata',
        candidateId: leg.id,
        action: 'archive_superseded_metadata',
        baseHash: baseHashes[metadataRel],
        nextHash: hash(metadataJson),
        customizedExternally: false,
        beforeText: null,
        afterText: previewContent(metadataJson),
        diffSummary: 'Metadados de procedência, hash e restauração da skill arquivada'
      });
      files.push({
        relativePath: hostRel,
        kind: 'legacy_host_deactivation',
        candidateId: leg.id,
        action: 'deactivate_from_host_discovery',
        baseHash: hostHash,
        nextHash: null,
        archivePath: archiveRel,
        reversible: true,
        customizedExternally: false,
        beforeText: previewContent(hostContent),
        afterText: null,
        diffSummary: `Desativar ${hostRel} da descoberta do host após arquivamento em ${archiveRel}`
      });
    }
  }

  const preservedHumanCustomizations = [
    ...files
      .filter(f => ['preserve_existing_rule', 'preserve_existing_skill', 'preserve_existing_doc', 'conflict_customized'].includes(f.action))
      .map(f => ({ relativePath: f.relativePath, action: f.action, diffSummary: f.diffSummary })),
    ...(agentsMdExists && !applyAgentsMd ? [{ relativePath: 'AGENTS.md', action: 'reconcile_requires_decision', diffSummary: agentsEntry.diffSummary }] : [])
  ];
  const pendingHumanDecisions = [
    ...conflicts.map(c => ({ relativePath: c.relativePath, action: c.action, diffSummary: c.diffSummary })),
    ...files
      .filter(f => ['preserve_existing_rule', 'preserve_existing_skill'].includes(f.action))
      .map(f => ({ relativePath: f.relativePath, action: f.action, diffSummary: f.diffSummary })),
    ...(!applyAgentsMd ? [{ relativePath: 'AGENTS.md', action: agentsEntry.action, diffSummary: agentsEntry.diffSummary }] : []),
    ...legacyDeactivationPlan
      .filter(p => p.hostCompetitionActive && !p.approvedForDeactivation)
      .map(p => ({
        relativePath: p.hostDiscoveryPath,
        action: 'deactivate_superseded_skill_requires_approval',
        entityId: p.entityId,
        supersededBy: p.supersededBy,
        archivePath: p.archivePath,
        diffSummary: `Skill legada ativa em ${p.hostDiscoveryPath}; aprovar arquivamento reversível em ${p.archivePath}`
      }))
  ];

  const previewHash = hash(JSON.stringify({ proposalVersion, proposalHash, files: files.map(f => [f.relativePath, f.baseHash, f.nextHash, f.action]) }));
  const truncatedFiles = files
    .filter(f => typeof f.afterText === 'string' && /truncated/i.test(f.afterText))
    .map(f => ({ relativePath: f.relativePath, nextHash: f.nextHash }));

  const preview = {
    schemaVersion: 1,
    projectId: session.projectId,
    proposalVersion,
    proposalHash,
    previewHash,
    baseHashes,
    files,
    conflicts,
    hasConflicts: conflicts.length > 0,
    paginatedFullRead: {
      tool: 'read_foundation_preview_artifact',
      readOnly: true,
      requiresMaterialization: false,
      truncatedCount: truncatedFiles.length,
      truncatedFiles
    },
    reconciliation: {
      advisories: [agentsEntry],
      preservedHumanCustomizations,
      supersededLegacyEntities,
      legacyDeactivationPlan,
      pendingHumanDecisions,
      reconciliationDecisionsApplied: {
        applyAgentsMd,
        archiveSupersededSkills: [...archiveSupersededSkills],
        fileDecisions,
        upgradeSkillIds: [...upgradeSkillSet],
        upgradeRuleIds: [...upgradeRuleSet]
      }
    }
  };
  if (useCache && artifactsByPath) {
    writeCachedFoundationPreview(opts.db, preview, artifactsByPath);
    return { ...preview, cached: false, regenerated: true };
  }
  return preview;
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
  if (opts.dataDir && opts.root && opts.recover !== false) {
    recoverPendingFoundationJournals(db, opts.dataDir, projectId, opts.root);
  }
  if (opts.view === 'compact') {
    return getFoundationSummary(db, projectId, opts);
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

export function canRecomposeMigratedFoundation(session){
 return Boolean(session?.requiresV5Recomposition===true&&session.stage==='composition'&&!session.materialization&&!session.approval&&!session.rollbackConflicts?.length&&!['reject','defer'].includes(session.humanDecision?.decision));
}
export function startOrResumeFoundation(db, dataDir, projectId, root, opts = {}) {
  id(projectId, 'projectId');
  const absRoot = realpathSync(resolve(root));
  const prior = loadSession(db, projectId);
  if(opts.recover===false&&opts.forceRediscover&&!opts.isRegeneration&&(prior?.approval||prior?.materialization))throw Error('FOUNDATION_APPROVAL_PROTECTED: use reviewed regeneration or recovery');
  const recovery = opts.recover === false ? {recoveredFoundation:[],recoveredAcademy:[],conflicts:[],deferredToCoreRecovery:true} : recoverPendingFoundationJournals(db, dataDir, projectId, absRoot);
  const existing = loadSession(db, projectId);
  if (
    existing &&
    !opts.forceRediscover &&
    ['composition', 'approval', 'materialization', 'activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed', 'rollback_incomplete'].includes(existing.stage)
  ) {
    return { resumed: true, recovery, session: existing };
  }

  const migrated=existing?.requiresV5Recomposition===true;
  const v5=opts.guidance?.qualityProfile==='v5_operational_entities_v1'||(opts.isRegeneration&&(migrated||existing?.proposal?.qualityProfile==='v5_operational_entities_v1'));
  if(migrated&&!opts.isRegeneration&&(!v5||!canRecomposeMigratedFoundation(existing)||opts.migrationRecomposition?.baselineSessionHash!==hash(JSON.stringify(existing))))throw Error('V5_RECOMPOSITION_REQUIRED: locally authorize a fresh guided Foundation with requireQualityRubric:true');
  if(existing?.proposal?.qualityProfile==='v5_operational_entities_v1'&&!v5)throw Error('V5_GUIDANCE_REQUIRED: rediscovery cannot remove the V5 quality profile');
  if(existing&&opts.forceRediscover&&['reject','defer'].includes(existing.humanDecision?.decision))throw Error('FOUNDATION_HUMAN_DECISION_PENDING: reopen locally before rediscovery');
  const discovery = discoverProject(absRoot, opts);
  if(opts.guildPlan)assertGuildPlanFresh(absRoot,discovery,opts.guildPlan);
  const existingCatalog = loadCatalog(absRoot);
  const rawProposal = composeGuildProposal(discovery, existingCatalog, opts);
  const nextVersion = existing?.proposal?.proposalVersion ? existing.proposal.proposalVersion + 1 : 1;
  const proposal = {
    ...rawProposal,
    ...((opts.guidance||v5||opts.isRegeneration&&existing?.proposal?.semanticReviewPolicy==='guided_entities_v1')?{semanticReviewPolicy:'guided_entities_v1'}:{}),
    ...(v5?{qualityProfile:'v5_operational_entities_v1'}:{}),
    proposalVersion: nextVersion,
    revisions: []
  };
  proposal.proposalHash = computeProposalHash(proposal);
  const qualityReport = evaluateFoundationQuality(absRoot, { discovery, proposal });

  const session = {
    schemaVersion: 2,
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
    qualityReport,
    ...(opts.guidance?{guidance:opts.guidance}:opts.isRegeneration&&existing?.guidance?{guidance:{...existing.guidance,historicalAfterRegeneration:true}}:{}),
    approval: null,
    decisionHistory: existing?.decisionHistory??[],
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

  if(existing?.previousProposalArchiveId&&!existing.materialization&&!migrated)throw Error('PREVIOUS_PROPOSAL_REVIEW_REQUIRED: revise the existing migrated proposal rather than rediscovering or regenerating');
  if(migrated&&!opts.isRegeneration){
    db.exec('SAVEPOINT migrated_foundation_archive');
    try{
      if(hash(JSON.stringify(loadSession(db,projectId)))!==opts.migrationRecomposition.baselineSessionHash)throw Error('GUIDANCE_BASELINE_CHANGED');
      const continuity=archiveLearning(db,projectId,absRoot,existing,{planId:'migration-'+randomUUID(),learningInventory:learningInventory(db,projectId,absRoot),learningReviews:[],entityPlan:[]},[]);
      const migratedSession={...session,previousProposalArchiveId:continuity.archiveId};
      migratedSession.previousProposalReview=initializePreviousProposalReview(db,migratedSession);
      migratedSession.qualityReport=evaluateFoundationQuality(absRoot,migratedSession);
      const saved=saveSession(db,migratedSession);
      db.exec('RELEASE migrated_foundation_archive');
      return {resumed:false,recovery,session:saved};
    }catch(error){db.exec('ROLLBACK TO migrated_foundation_archive; RELEASE migrated_foundation_archive');throw error;}
  }
  const saved = saveSession(db, session);
  try {
    const reg = openRiskRegistry(db);
    reg.seedFromProposal(projectId, saved.proposal);
    reg.syncDeterministicFindings(projectId, saved.qualityReport, {
      proposalVersion: saved.proposal?.proposalVersion ?? 1,
      proposalHash: saved.proposal?.proposalHash ?? null
    });
  } catch { /* ignore if legacy DB lacks foundation_risks table */ }
  return { resumed: false, recovery, session: saved };
}

export function reviseFoundationProposal(db, projectId, root, input = {}, execution = {}) {
  const started=performance.now(), timings={};
  let checkpoint=started;
  const mark=name=>{const now=performance.now();timings[name]=Math.round(now-checkpoint);checkpoint=now;execution.onProgress?.({phase:name,timings:{...timings},elapsedMs:Math.round(now-started)});};
  assertRevisionSchema(input);
  const session = loadSession(db, projectId);
  if (!session) throw new Error('Foundation session not found; run discovery/composition first');
  if(session.requiresV5Recomposition)throw Error('V5_RECOMPOSITION_REQUIRED: refresh guided Foundation with requireQualityRubric:true');
  if (!['composition', 'approval', 'rolled_back'].includes(session.stage)) {
    throw new Error(`Cannot revise proposal from stage ${session.stage}`);
  }

  if(['reject','defer'].includes(session.humanDecision?.decision))throw Error('FOUNDATION_HUMAN_DECISION_PENDING: reopen locally before revising');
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

  if (!session.proposal.knowledgeModel) { const error = new Error('Legacy proposal requires safe regeneration before semantic revision; original session is preserved'); error.code='LEGACY_REGENERATION_REQUIRED'; throw error; }
  const author = String(input.author ?? (session.proposal.colmeiaPreserved ? 'colmeia.rainha' : 'guild.archmage'));
  let nextProposal;
  const operations=[];

  if (session.proposal.knowledgeModel) {
    let nextModel = session.proposal.knowledgeModel;
    for(const key of ['systemRefinements','specialistOverrides','dossierRefinements','relationRefinements','skillRefinements','contractRefinements','boundaryContractRefinements','verifierRefinements','decreeRefinements','designDecisions']){
      for(const [index,operation] of (input[key]??[]).entries()){
        const before=hash(JSON.stringify(nextModel));
        const entityIds=model=>Object.fromEntries(['systems','specialists','skills','dossiers','boundaryContracts'].map(k=>[k,new Set((model[k]??[]).map(e=>e.id))]));
        const priorIds=entityIds(nextModel);
        nextModel=applyModelRevision(nextModel,{[key]:[operation],evidenceRefs:input.evidenceRefs});
        if(key==='systemRefinements'){
          const sourceRoot=root??session.projectRoot;
          if(operation.action==='add'||(operation.action==='update'&&operation.files)){
            const system=nextModel.systems.find(s=>s.id===operation.systemId);
            system.semanticSourceHashes=bindRevisionFiles(sourceRoot,system.files);
          }else if(operation.action==='split'){
            for(const part of operation.parts??[]){
              const system=nextModel.systems.find(s=>s.id===part.systemId);
              system.semanticSourceHashes=bindRevisionFiles(sourceRoot,system.files);
            }
          }else if(operation.action==='merge'){
            const system=nextModel.systems.find(s=>s.id===operation.targetSystemId);
            if(system.semanticSourceHashes||system.discoveryMethod==='archmage_semantic_review'){
              // A merge does not refresh old source evidence implicitly; explicit review/update is required.
              system.semanticSourceHashes=system.semanticSourceHashes??null;
            }
          }
        }
        if(key==='boundaryContractRefinements'&&operation.action!=='remove'){const idx=nextModel.boundaryContracts.findIndex(c=>c.id===operation.id);nextModel.boundaryContracts[idx]=bindBoundaryContract(root??session.projectRoot,nextModel.boundaryContracts[idx],nextModel.systems);}
        const afterIds=entityIds(nextModel),effects=Object.fromEntries(Object.keys(priorIds).map(k=>[k,{removed:[...priorIds[k]].filter(id=>!afterIds[k].has(id)),added:[...afterIds[k]].filter(id=>!priorIds[k].has(id))}]).filter(([,v])=>v.removed.length||v.added.length));
        operations.push({path:key+'['+index+']',action:operation.action??'update',status:before===hash(JSON.stringify(nextModel))?'no_change':'applied',effects});
      }
    }
    const projected = projectProposalFromModel(nextModel);
    nextProposal = {
      ...session.proposal,
      ...projected,
      proposalVersion: currentVersion + 1,
      revisions: [
        ...(session.proposal.revisions ?? []),
        {
          version: currentVersion + 1,
          baseProposalVersion: currentVersion,
          baseProposalHash: currentHash,
          author,
          summary,
          evidenceRefs,
          at: new Date().toISOString()
        }
      ]
    };
  } else {
    nextProposal = JSON.parse(JSON.stringify(session.proposal));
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
          .map(e => ({ ...e, from: e.from === sysId ? targetId : e.from, to: e.to === sysId ? targetId : e.to }))
          .filter(e => e.from !== e.to);
        nextProposal.systemDossiers = nextProposal.systemDossiers.filter(d => d.systemId !== sysId);
        nextProposal.proposedSpecialists = nextProposal.proposedSpecialists.filter(s => s.id !== `artifice-${sysId}`);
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
  }
  mark('modelRecompositionMs');
  const sameModel=hash(JSON.stringify(nextProposal.knowledgeModel))===hash(JSON.stringify(session.proposal.knowledgeModel));
  const reviewImpact=retainSemanticReviews(session.proposal,nextProposal);
  const priorReviews=reviewImpact.retained;
  const newReviews=input.semanticReviews!==undefined?validateSemanticReviews(root?realpathSync(resolve(root)):session.projectRoot,nextProposal,session.discovery,input.semanticReviews):[];
  // Review in batches without silently refreshing evidence for unchanged records.
  const combined=new Map(priorReviews.map(record=>[record.entityId,record]));
  for(const record of newReviews)combined.set(record.entityId,record);
  nextProposal.semanticReviewRecords=[...combined.values()];
  if (reviewImpact.invalidatedRecords?.length) {
    nextProposal.invalidatedSemanticReviewHistory = [
      ...(session.proposal.invalidatedSemanticReviewHistory ?? []),
      ...reviewImpact.invalidatedRecords
    ];
  }
  const reviewImpactReceipt={retained:priorReviews.map(r=>r.entityId).filter(id=>!newReviews.some(r=>r.entityId===id)),invalidated:reviewImpact.invalidated,removed:reviewImpact.removed,migrated:reviewImpact.migrated?.map(m=>m.entityId)??[],reviewed:newReviews.map(r=>r.entityId)};
  mark('semanticValidationMs');
  if(sameModel&&hash(JSON.stringify(nextProposal.semanticReviewRecords))===hash(JSON.stringify(session.proposal.semanticReviewRecords??[]))){
    const preview=buildFoundationPreview(root??session.projectRoot,session);mark('previewMs');
    const qualityReport=input.dryRun?evaluateFoundationQuality(root??session.projectRoot,session):session.qualityReport;mark('qualityMs');
    const revisionReceipt={status:'no_change',operations,reviewImpact:reviewImpactReceipt,baseProposalHash:currentHash,proposalHash:currentHash,modelHash:hash(JSON.stringify(session.proposal.knowledgeModel)),previewHash:preview.previewHash,timings:{...timings,totalMs:Math.round(performance.now()-started)}};
    if(input.dryRun)return {dryRun:true,revisionReceipt,proposal:session.proposal,qualityReport,preview};
    return {...session,revisionReceipt};
  }
  nextProposal.proposalHash = computeProposalHash(nextProposal);
  const absRoot = root ? realpathSync(resolve(root)) : session.projectRoot;
  const qualityReport = evaluateFoundationQuality(absRoot, { ...session, approval:null, proposal: nextProposal });

  mark('qualityMs');
  const preview=buildFoundationPreview(absRoot,{...session,proposal:nextProposal});mark('previewMs');
  const revisionReceipt={status:input.dryRun?'validated_not_persisted':'applied',operations,reviewImpact:reviewImpactReceipt,baseProposalHash:currentHash,proposalHash:nextProposal.proposalHash,modelHash:hash(JSON.stringify(nextProposal.knowledgeModel)),previewHash:preview.previewHash,timings:{...timings,totalMs:Math.round(performance.now()-started)}};
  if (input.dryRun) return {dryRun:true, revisionReceipt, proposal:nextProposal, qualityReport, preview};
  const revisedSession = {
    ...session,
    humanDecision: session.humanDecision?.decision==='request_changes'?null:session.humanDecision,
    revisionReceipt,
    projectRoot: absRoot,
    stage: 'composition',
    proposal: nextProposal,
    qualityReport,
    approval: null,
    stagesHistory: [
      ...session.stagesHistory,
      { stage: 'archmage_revision', at: new Date().toISOString(), author, proposalVersion: nextProposal.proposalVersion }
    ]
  };
  revisedSession.updatedAt=new Date().toISOString();
  const persist=()=>{const saved=db.prepare('UPDATE foundation_sessions SET stage=?,body=?,updated_at=? WHERE project_id=? AND body=?').run(revisedSession.stage,JSON.stringify(revisedSession),revisedSession.updatedAt,projectId,JSON.stringify(session));
    if(saved.changes!==1){const error=new Error('Foundation changed concurrently; reload proposal');error.code='PROPOSAL_CAS_CONFLICT';throw error;}};
  if(execution.commitRevision)execution.commitRevision(revisedSession,persist);else persist();
  try {
    openRiskRegistry(db).syncDeterministicFindings(projectId, revisedSession.qualityReport, {
      proposalVersion: revisedSession.proposal?.proposalVersion ?? null,
      proposalHash: revisedSession.proposal?.proposalHash ?? null
    });
  } catch { /* ignore if legacy DB lacks foundation_risks table */ }
  return revisedSession;
}

export function assertRecoveryAllowed(session, opts = {}) {
  if (!session) {
    const err = new Error('Foundation session not found; nothing to recover');
    err.code = 'FOUNDATION_NOT_STARTED';
    throw err;
  }
  if (!session.proposal?.knowledgeModel) {
    const err = new Error('Legacy proposal without knowledgeModel requires safe regeneration');
    err.code = 'LEGACY_REGENERATION_REQUIRED';
    throw err;
  }
  if ((session.stage === 'materialized' || Boolean(session.materialization)) && opts.allowMaterialized !== true) {
    const err = new Error('Foundation session is already materialized; use reconciliation or regeneration rather than session recovery');
    err.code = 'RECOVERY_BLOCKED_MATERIALIZED';
    throw err;
  }
  if ((session.stage === 'approval' || Boolean(session.approval)) && opts.invalidateApproval !== true) {
    const err = new Error('Foundation session has an active human approval; explicit invalidateApproval:true is required before recovery');
    err.code = 'RECOVERY_BLOCKED_APPROVED';
    throw err;
  }
  if (['reject', 'defer'].includes(session.humanDecision?.decision)) {
    const err = new Error('FOUNDATION_HUMAN_DECISION_PENDING: reopen locally before recovering');
    err.code = 'FOUNDATION_HUMAN_DECISION_PENDING';
    throw err;
  }
}

export function recoverFoundationSession(db, projectId, root, opts = {}, execution = {}) {
  const startedAt = performance.now();
  const phaseTimingsMs = {};
  let currentPhase = 'loading_session';
  let phaseStart = startedAt;
  const enterPhase = nextPhase => {
    const nowMs = performance.now();
    if (currentPhase) {
      phaseTimingsMs[currentPhase] = Math.round(nowMs - phaseStart);
    }
    currentPhase = nextPhase;
    phaseStart = nowMs;
    execution.onProgress?.({
      phase: nextPhase,
      phaseTimingsMs: { ...phaseTimingsMs },
      elapsedMs: Math.round(nowMs - startedAt)
    });
  };

  execution.onProgress?.({ phase: 'loading_session', phaseTimingsMs: {}, elapsedMs: 0 });
  const session = loadSession(db, projectId);
  assertRecoveryAllowed(session, opts);

  const absRoot = root ? realpathSync(resolve(root)) : session.projectRoot;
  const currentVersion = Number(session.proposal.proposalVersion ?? 1);
  const currentHash = session.proposal.proposalHash ?? computeProposalHash(session.proposal);
  if (opts.expectedProposalHash && opts.expectedProposalHash !== currentHash) {
    const err = new Error('Foundation proposal hash mismatch; reload latest proposal before recovery');
    err.code = 'PROPOSAL_HASH_MISMATCH';
    throw err;
  }

  enterPhase('reconciling_knowledge_model');
  const prevModel = session.proposal.knowledgeModel;
  const activeOwnerIds = new Set([
    ...(prevModel.specialists ?? []).map(s => s.id),
    ...(prevModel.reusedDefinitions ?? []).map(r => r.id)
  ]);
  const removedGhostOwners = [...new Set(
    (prevModel.ownershipScopes ?? [])
      .filter(sc => sc.scopeKind !== 'workspace_hygiene' && sc.primaryOwner && !activeOwnerIds.has(sc.primaryOwner))
      .map(sc => sc.primaryOwner)
  )];

  const nextModel = structuredClone(prevModel);
  reconcileKnowledgeModelIntegrity(nextModel, prevModel, { projectRoot: absRoot });

  enterPhase('projecting_entities');
  const projected = projectProposalFromModel(nextModel);

  const summary = String(opts.summary ?? 'Recuperação e recomposição transacional da Fundação após atualização do Core (sem reinício nem perda de histórico).').trim();
  const nextProposal = {
    ...session.proposal,
    ...projected,
    proposalVersion: currentVersion + 1,
    revisions: [
      ...(session.proposal.revisions ?? []),
      {
        version: currentVersion + 1,
        baseProposalVersion: currentVersion,
        baseProposalHash: currentHash,
        author: 'core.recovery',
        summary,
        evidenceRefs: ['core:recovery'],
        at: new Date().toISOString()
      }
    ]
  };

  enterPhase('preserving_reviews');
  const reviewImpact = retainSemanticReviews(session.proposal, nextProposal);
  nextProposal.semanticReviewRecords = reviewImpact.retained;
  let historicalReuse = { reused: [], reusedCount: 0, rejected: [], rejectedCount: 0 };
  const historicalSourcesChecked = [];
  if (opts.reuseHistoricalReviews !== false) {
    const collectedSources = [];
    const seenHistHashes = new Set();
    const pushSource = (srcProjectId, srcSessionId, srcProposal) => {
      if (!srcProposal || !Array.isArray(srcProposal.semanticReviewRecords) || !srcProposal.semanticReviewRecords.length) return;
      const key = `${srcProjectId ?? ''}:${srcSessionId ?? ''}:${srcProposal.proposalHash ?? ''}`;
      if (seenHistHashes.has(key)) return;
      seenHistHashes.add(key);
      collectedSources.push({ projectId: srcProjectId ?? null, sessionId: srcSessionId ?? null, proposal: srcProposal });
      historicalSourcesChecked.push({ projectId: srcProjectId ?? null, sessionId: srcSessionId ?? null, proposalHash: srcProposal.proposalHash ?? null, reviewCount: srcProposal.semanticReviewRecords.length });
    };
    if (Array.isArray(opts.historicalProposals)) {
      for (const hp of opts.historicalProposals) {
        pushSource(hp?.projectId ?? null, hp?.sessionId ?? null, hp?.proposal ?? hp);
      }
    }
    const explicitHistIds = new Set(Array.isArray(opts.historicalProjectIds) ? opts.historicalProjectIds.map(String) : []);
    try {
      const siblingRows = db.prepare('SELECT project_id, body FROM foundation_sessions WHERE project_id != ?').all(projectId);
      for (const row of siblingRows) {
        try {
          const sib = JSON.parse(row.body);
          if (!sib?.proposal?.semanticReviewRecords?.length) continue;
          const isExplicit = explicitHistIds.has(row.project_id);
          let sameWorkspace = false;
          if (!isExplicit && sib.projectRoot && absRoot) {
            try {
              sameWorkspace = realpathSync(resolve(sib.projectRoot)).toLowerCase() === absRoot.toLowerCase();
            } catch {
              sameWorkspace = String(sib.projectRoot).toLowerCase() === String(absRoot).toLowerCase();
            }
          }
          if (isExplicit || sameWorkspace) {
            pushSource(row.project_id, sib.sessionId ?? null, sib.proposal);
          }
        } catch {
          // ignore malformed sibling session rows
        }
      }
    } catch {
      // ignore if db query unavailable
    }
    if (collectedSources.length) {
      historicalReuse = reuseProvenHistoricalReviews(absRoot, nextProposal, collectedSources);
      if (historicalReuse.reused.length) {
        nextProposal.semanticReviewRecords = [...nextProposal.semanticReviewRecords, ...historicalReuse.reused];
      }
    }
  }
  if (reviewImpact.invalidatedRecords?.length) {
    nextProposal.invalidatedSemanticReviewHistory = [
      ...(session.proposal.invalidatedSemanticReviewHistory ?? []),
      ...reviewImpact.invalidatedRecords
    ];
  }
  nextProposal.proposalHash = computeProposalHash(nextProposal);

  const qualityReport = evaluateFoundationQuality(
    absRoot,
    { ...session, approval: null, proposal: nextProposal },
    {
      onPhase: qPhase => enterPhase(qPhase)
    }
  );

  enterPhase('building_preview');
  const preview = buildFoundationPreview(absRoot, { ...session, proposal: nextProposal });

  const prePersistNow = performance.now();
  phaseTimingsMs[currentPhase] = Math.round(prePersistNow - phaseStart);
  currentPhase = null;

  const migrationReceipt = {
    schemaVersion: 2,
    migrationId: `mig-${randomUUID()}`,
    kind: 'core_foundation_recovery',
    fromProposalVersion: currentVersion,
    toProposalVersion: nextProposal.proposalVersion,
    fromProposalHash: currentHash,
    toProposalHash: nextProposal.proposalHash,
    previewHash: preview.previewHash,
    removedGhostOwners,
    reconciledScopesCount: (nextModel.ownershipScopes ?? []).length,
    beforeBlockingCount: session.qualityReport?.deterministicValidation?.blockingCount ?? null,
    afterBlockingCount: qualityReport.deterministicValidation.blockingCount,
    preservedGuidanceId: session.guidance?.guidanceId ?? null,
    preservedGuidanceHash: session.guidance?.guidanceHash ?? null,
    preservedDiscoveryFilesRead: session.discovery?.metrics?.filesRead ?? null,
    preservedSemanticReviewsCount: nextProposal.semanticReviewRecords.length,
    historicalSourcesChecked,
    reusedHistoricalReviewsCount: historicalReuse.reusedCount,
    reusedHistoricalReviewIds: historicalReuse.reused.map(r => r.entityId),
    rejectedHistoricalReviewsCount: historicalReuse.rejectedCount,
    migratedSemanticReviewsCount: (reviewImpact.migrated ?? []).length,
    migratedSemanticReviews: (reviewImpact.migrated ?? []).map(m => m.entityId),
    invalidatedSemanticReviews: reviewImpact.invalidated,
    invalidatedSemanticReviewHistoryCount: (nextProposal.invalidatedSemanticReviewHistory ?? []).length,
    invalidatedPriorApprovalHash: session.approval?.proposalHash ?? null,
    humanApprovalRequired: true,
    dryRun: Boolean(opts.dryRun),
    phaseTimingsMs: { ...phaseTimingsMs },
    totalDurationMs: Math.round(prePersistNow - startedAt),
    at: new Date().toISOString()
  };

  if (opts.dryRun) {
    return { dryRun: true, migrationReceipt, proposal: nextProposal, qualityReport, preview };
  }

  enterPhase('persisting_result');
  const recoveredSession = {
    ...session,
    projectRoot: absRoot,
    stage: 'composition',
    proposal: nextProposal,
    qualityReport,
    approval: null,
    coreMigrations: [...(session.coreMigrations ?? []), migrationReceipt],
    stagesHistory: [
      ...(session.stagesHistory ?? []),
      { stage: 'core_recovery', at: migrationReceipt.at, migrationId: migrationReceipt.migrationId, proposalVersion: nextProposal.proposalVersion }
    ],
    updatedAt: migrationReceipt.at
  };

  const persist = () => {
    const saved = db.prepare('UPDATE foundation_sessions SET stage=?,body=?,updated_at=? WHERE project_id=? AND body=?')
      .run(recoveredSession.stage, JSON.stringify(recoveredSession), recoveredSession.updatedAt, projectId, JSON.stringify(session));
    if (saved.changes !== 1) {
      const err = new Error('Foundation changed concurrently during recovery; reload session');
      err.code = 'PROPOSAL_CAS_CONFLICT';
      throw err;
    }
  };

  const syncRisks = () => {
    try {
      return openRiskRegistry(db).syncDeterministicFindings(projectId, qualityReport, {
        proposalVersion: nextProposal.proposalVersion,
        proposalHash: nextProposal.proposalHash
      });
    } catch {
      return null;
    }
  };

  const finishTiming = () => {
    const endMs = performance.now();
    phaseTimingsMs.persisting_result = Math.round(endMs - phaseStart);
    migrationReceipt.phaseTimingsMs = { ...phaseTimingsMs };
    migrationReceipt.totalDurationMs = Math.round(endMs - startedAt);
  };

  if (execution.commitRecovery) {
    finishTiming();
    recoveredSession.coreMigrations[recoveredSession.coreMigrations.length - 1] = migrationReceipt;
    const compactOutcome = {
      dryRun: false,
      migrationReceipt,
      qualityDimensions: qualityReport.qualityDimensions,
      foundationSummary: qualityReport.foundationSummary,
      previewHash: preview.previewHash
    };
    execution.commitRecovery(compactOutcome, persist, syncRisks);
    return compactOutcome;
  }

  persist();
  const riskSync = syncRisks();
  finishTiming();
  return { dryRun: false, migrationReceipt, riskSync, session: recoveredSession, qualityReport, preview };
}

// Local-human decision is deliberately distinct from the proposal hash and
// does not mutate the proposed files. CAS binds both artifact view and decision revision.
export function decideFoundationProposal(db,projectId,root,input={}){
 const session=loadSession(db,projectId);
 if(!session||!['composition','approval','rolled_back'].includes(session.stage))throw Error('FOUNDATION_DECISION_STAGE_INVALID');
 const {decision,reason,expectedProposalHash,expectedPreviewHash,expectedDecisionRevision}=input;
 if(!['request_changes','defer','reject','reopen'].includes(decision)||typeof reason!=='string'||!reason.trim()||reason.length>2000)throw Error('FOUNDATION_DECISION_INVALID');
 const preview=buildFoundationPreview(root,session);
 const rev=session.decisionHistory?.at(-1)?.revision??session.humanDecision?.revision??0;
 if(expectedProposalHash!==preview.proposalHash||expectedPreviewHash!==preview.previewHash||expectedDecisionRevision!==rev){const e=Error('Foundation decision changed; refresh proposal and preview');e.code='PROPOSAL_CAS_CONFLICT';throw e;}
 if(decision==='reopen'&&!['request_changes','defer','reject'].includes(session.humanDecision?.decision))throw Error('FOUNDATION_REOPEN_REQUIRES_PRIOR_DECISION');
 const record={revision:rev+1,decision,reason:reason.trim(),proposalHash:preview.proposalHash,previewHash:preview.previewHash,actor:'local-user',at:new Date().toISOString()};
 const next={...session,stage:'composition',approval:null,humanDecision:record,decisionHistory:[...(session.decisionHistory??[]),record],updatedAt:record.at};
 const changed=db.prepare('UPDATE foundation_sessions SET stage=?,body=?,updated_at=? WHERE project_id=? AND body=?').run(next.stage,JSON.stringify(next),next.updatedAt,projectId,JSON.stringify(session));
 if(changed.changes!==1){const e=Error('Foundation decision changed concurrently');e.code='PROPOSAL_CAS_CONFLICT';throw e;}
 return next;
}
export function readPreviousFoundationReview(db,projectId,offset,limit){
 return inspectPreviousProposalReview(db,loadSession(db,projectId),offset,limit);
}
export function submitPreviousFoundationReview(db,projectId,input){
 const session=loadSession(db,projectId);
 const previousProposalReview=reconcilePreviousProposal(db,session,input);
 const next={...session,previousProposalReview,updatedAt:new Date().toISOString()};
 next.qualityReport=evaluateFoundationQuality(session.projectRoot,next);
 const saved=db.prepare('UPDATE foundation_sessions SET body=?,updated_at=? WHERE project_id=? AND body=?').run(JSON.stringify(next),next.updatedAt,projectId,JSON.stringify(session));
 if(saved.changes!==1)throw Error('PREVIOUS_PROPOSAL_REVIEW_CHANGED');
 return inspectPreviousProposalReview(db,next,0,1);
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

  if(session.humanDecision?.proposalHash===currentHash&&['request_changes','defer','reject'].includes(session.humanDecision.decision))throw Error('FOUNDATION_HUMAN_DECISION_PENDING: revise requested changes or reopen locally');
  if(session.proposal.qualityProfile==='v5_operational_entities_v1'&&(!opts.expectedProposalHash||!opts.expectedPreviewHash||opts.expectedVersion===undefined))throw Error('FOUNDATION_APPROVAL_HASHES_REQUIRED');
  assertPreviousProposalReview(db,session,opts.expectedPreviousReviewHash);
  const gate=evaluateFoundationQuality(opts.projectRoot ?? session.projectRoot,session);
  if(!gate.foundationSummary.eligibleForApproval){const e=new Error('Foundation approval blocked: deterministic validation or semantic review incomplete');e.code='QUALITY_GATE_BLOCKED';e.qualityReport=gate;throw e;}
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

  if(session.proposal.knowledgeModel?.guildPlan){
    // Approval selection is part of coverage, not merely the original proposal.
    const coverage=validateGuildCoverageSelection(session.proposal.knowledgeModel,{
      approvedSpecialistIds:approvedSpecialists,
      approvedDossierIds:approvedDossiers
    });
    if(coverage.blockingSystemIds.length){
      throw Error('V4 approval would omit a significant system owner or dossier: '+coverage.blockingSystemIds[0]);
    }
  }
  const targetRoot = opts.projectRoot ?? session.projectRoot;
  const reconciliationDecisions = opts.reconciliationDecisions && typeof opts.reconciliationDecisions === 'object'
    ? opts.reconciliationDecisions
    : {};
  const preview = buildFoundationPreview(targetRoot, session, {
    approvedSpecialists,
    approvedDossiers,
    approvedDecrees,
    reconciliationDecisions
  });

  if(opts.expectedPreviewHash!==undefined&&opts.expectedPreviewHash!==preview.previewHash){const e=new Error('Preview changed since inspection; reload before approving');e.code='PREVIEW_HASH_MISMATCH';throw e;}
  const approval = {
    approvedAt: new Date().toISOString(),
    actor: opts.actor ?? 'local-user',
    note: String(opts.note ?? 'Aprovação inicial da Guilda e Biblioteca'),
    proposalVersion: currentVersion,
    proposalHash: currentHash,
    previewHash: preview.previewHash,
    ...(session.previousProposalArchiveId?{previousReviewHash:opts.expectedPreviousReviewHash}:{}),
    baseHashes: preview.baseHashes,
    approvedSpecialists,
    approvedDossiers,
    approvedDecrees,
    reconciliationDecisions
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
  if(session.requiresV5Recomposition)throw Error('V5_RECOMPOSITION_REQUIRED: refresh guided Foundation with requireQualityRubric:true');
  if (session.stage === 'rollback_incomplete') {
    const err = new Error('Foundation has incomplete rollback conflicts that require manual inspection before retrying');
    err.code = 'ROLLBACK_INCOMPLETE';
    throw err;
  }
  if (!session.approval || !['approval', 'materialization', 'activation', 'awaiting_host_discovery', 'partially_confirmed', 'completed'].includes(session.stage)) {
    throw new Error('Foundation proposal must be explicitly approved before materialization');
  }

  assertPreviousProposalReview(db,session,session.approval.previousReviewHash);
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

  const reconciliationDecisions = opts.reconciliationDecisions ?? session.approval.reconciliationDecisions ?? {};
  const fileDecisions = reconciliationDecisions.fileDecisions && typeof reconciliationDecisions.fileDecisions === 'object'
    ? reconciliationDecisions.fileDecisions
    : {};
  const selection = {
    approvedSpecialists: session.approval.approvedSpecialists,
    approvedDossiers: session.approval.approvedDossiers,
    approvedDecrees: session.approval.approvedDecrees,
    reconciliationDecisions
  };
  const { plannedWrites: rawPlannedWrites, selectedSpecialists, selectedDecrees } = computePlannedDocWrites(absRoot, session, selection);
  const preview = buildFoundationPreview(absRoot, session, selection);
  if (session.stage === 'approval' && session.approval.baseHashes) {
    for (const file of preview.files) {
      if (!Object.hasOwn(session.approval.baseHashes,file.relativePath) || session.approval.baseHashes[file.relativePath] !== file.baseHash) {
        const err = new Error('File changed since approval: ' + file.relativePath);
        err.code = 'FOUNDATION_BASE_CHANGED'; throw err;
      }
    }
  }

  if(session.stage==='approval'&&session.approval.previewHash!==preview.previewHash){
    const e=new Error('Approved preview differs from the actual planned bytes; review again');e.code='PREVIEW_HASH_MISMATCH';throw e;
  }
  const unauthorizedConflicts = preview.conflicts.filter(c => opts.approvedDocConflicts
    ? !Object.hasOwn(opts.approvedDocConflicts, c.relativePath) || opts.approvedDocConflicts[c.relativePath] !== c.baseHash
    : opts.overwriteConflicts !== true);
  if (unauthorizedConflicts.length) {
    const err = new Error(
      'Customization conflict detected on managed foundation files: ' +
        unauthorizedConflicts.map(c => c.relativePath).join(', ')
    );
    err.code = 'CUSTOMIZATION_CONFLICT';
    err.conflicts = preview.conflicts;
    throw err;
  }

  const qualityReport = evaluateFoundationQuality(absRoot, session);
  if (!qualityReport.foundationSummary.eligibleForApproval) {
    const err = new Error(
      'Foundation quality gate blocked materialization: ' +
        qualityReport.deterministicValidation.findings
          .filter(f => f.classification === 'blocking')
          .map(f => `[${f.code}] ${f.message}`)
          .join('; ')
    );
    err.code = 'QUALITY_GATE_BLOCKED';
    err.qualityReport = qualityReport;
    throw err;
  }
  if(session.proposal.knowledgeModel?.guildPlan){
    const coverage=validateGuildCoverageSelection(session.proposal.knowledgeModel,{
      approvedSpecialistIds:session.approval.approvedSpecialists,
      approvedDossierIds:session.approval.approvedDossiers
    });
    if(coverage.blockingSystemIds.length){
      throw Error('V4 approval would omit a significant system owner or dossier: '+coverage.blockingSystemIds[0]);
    }
  }

  // Filter out docs explicitly marked preserve_existing and append approved AGENTS.md & legacy archive/deactivation ops
  const plannedWrites = rawPlannedWrites.filter(w => fileDecisions[w.relativePath] !== 'preserve_existing');
  const applyAgentsMd = reconciliationDecisions.applyAgentsMd === true || fileDecisions['AGENTS.md'] === 'apply_proposed';
  let capturedAgentsContent = null;
  if (applyAgentsMd) {
    buildFoundationPreview(absRoot, session, selection, { path: 'AGENTS.md', capture: txt => { capturedAgentsContent = txt; } });
    if (typeof capturedAgentsContent === 'string') {
      plannedWrites.push({ relativePath: 'AGENTS.md', content: capturedAgentsContent });
    }
  }
  const approvedLegacyDeactivations = (preview.reconciliation?.legacyDeactivationPlan ?? [])
    .filter(p => p.hostCompetitionActive && p.approvedForDeactivation);
  const legacyArchiveOps = [];
  for (const leg of approvedLegacyDeactivations) {
    let archivedSkillText = null;
    let archivedMetaText = null;
    buildFoundationPreview(absRoot, session, selection, { path: leg.archivePath, capture: txt => { archivedSkillText = txt; } });
    buildFoundationPreview(absRoot, session, selection, { path: leg.archiveMetadataPath, capture: txt => { archivedMetaText = txt; } });
    if (typeof archivedSkillText === 'string' && typeof archivedMetaText === 'string') {
      plannedWrites.push({ relativePath: leg.archivePath, content: archivedSkillText });
      plannedWrites.push({ relativePath: leg.archiveMetadataPath, content: archivedMetaText });
      plannedWrites.push({ relativePath: leg.hostDiscoveryPath, content: null, deactivate: true });
      legacyArchiveOps.push({ ...leg, archivedSkillText, archivedMetaText });
    }
  }

  const journal = createFoundationJournal(dataDir, projectId, absRoot, {
    plannedWrites,
    proposalVersion,
    proposalHash
  });

  const academyOps = [];
  const writtenFiles = [];
  const archivedLegacySkills = [];
  const nextManagedHashes = { ...(session.materialization?.managedFileHashes ?? {}) };

  try {
    for (let i = 0; i < plannedWrites.length; i++) {
      const w = plannedWrites[i];
      if (w.deactivate) continue;
      const allowedPrefixes = w.relativePath === 'AGENTS.md' ? ['AGENTS.md'] : ALLOWED_WRITE_PREFIXES;
      const { fullPath, normalizedRel } = resolveSafeProjectPath(absRoot, w.relativePath, {
        allowedPrefixes
      });
      const priorBytes = existsSync(fullPath) ? readFileSync(fullPath) : null;
      const priorHash = priorBytes ? hash(priorBytes) : null;
      const nextHash = hash(w.content);

      if (priorHash !== nextHash) {
        writeAtomicSafe(absRoot, normalizedRel, w.content, { allowedPrefixes });
        markJournalFileApplied(dataDir, projectId, journal.operationId, normalizedRel);
        writtenFiles.push(normalizedRel);
      }
      nextManagedHashes[normalizedRel] = nextHash;

      if (typeof opts._afterWriteFile === 'function') {
        opts._afterWriteFile(normalizedRel, i, journal.operationId);
      }
    }

    // Deactivate approved superseded legacy skills from host discovery ONLY AFTER verified archival
    for (const leg of legacyArchiveOps) {
      const { fullPath: archFull } = resolveSafeProjectPath(absRoot, leg.archivePath, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      const { fullPath: hostFull } = resolveSafeProjectPath(absRoot, leg.hostDiscoveryPath, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      if (!existsSync(archFull)) {
        throw new Error(`Archive verification failed before deactivation: ${leg.archivePath}`);
      }
      const archivedHash = hash(readFileSync(archFull, 'utf8'));
      if (archivedHash !== leg.baseHash) {
        throw new Error(`Archived content hash mismatch for ${leg.entityId}`);
      }
      if (existsSync(hostFull)) {
        rmSync(hostFull, { force: true });
        markJournalFileApplied(dataDir, projectId, journal.operationId, leg.hostDiscoveryPath);
        writtenFiles.push(leg.hostDiscoveryPath);
        const parentDir = resolve(hostFull, '..');
        try {
          if (existsSync(parentDir) && readdirSync(parentDir).length === 0) {
            rmSync(parentDir, { recursive: false });
          }
        } catch { /* keep non-empty directory */ }
      }
      delete nextManagedHashes[leg.hostDiscoveryPath];
      archivedLegacySkills.push({
        entityId: leg.entityId,
        supersededBy: leg.supersededBy,
        hostDiscoveryPath: leg.hostDiscoveryPath,
        archivePath: leg.archivePath,
        archiveMetadataPath: leg.archiveMetadataPath,
        contentHash: archivedHash,
        restoreProcedure: leg.restoreProcedure
      });
    }

    const upgradeSkillSet = new Set([
      ...(Array.isArray(opts.upgradeSkillIds) ? opts.upgradeSkillIds : []),
      ...(Array.isArray(reconciliationDecisions.upgradeSkillIds) ? reconciliationDecisions.upgradeSkillIds : []),
      ...selectedSpecialists
        .filter(spec => fileDecisions[ensureSafeFoundationRelPath(absRoot, `.agents/skills/${spec.id}/SKILL.md`)] === 'apply_proposed')
        .map(spec => spec.id)
    ]);
    const upgradeRuleSet = new Set([
      ...(Array.isArray(opts.upgradeRuleIds) ? opts.upgradeRuleIds : []),
      ...(Array.isArray(reconciliationDecisions.upgradeRuleIds) ? reconciliationDecisions.upgradeRuleIds : []),
      ...selectedDecrees
        .filter(dec => fileDecisions[ensureSafeFoundationRelPath(absRoot, `.agents/rules/${dec.id}.md`)] === 'apply_proposed')
        .map(dec => dec.id)
    ]);

    const existingCatalog = loadCatalog(absRoot);
    const materializedDefinitions = [];
    for (const spec of selectedSpecialists) {
      const skillRel = ensureSafeFoundationRelPath(absRoot, `.agents/skills/${spec.id}/SKILL.md`);
      const { fullPath: skillTarget } = resolveSafeProjectPath(absRoot, skillRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      let matVersion = 1;
      let matHash = null;
      if (existsSync(skillTarget) && !upgradeSkillSet.has(spec.id)) {
        const actual=hash(readFileSync(skillTarget));
        const previous=session.materialization?.materializedDefinitions?.find(d=>d.id===spec.id&&d.targetKind==='skill');
        const trusted=previous?.artifactHash===actual||session.materialization?.managedFileHashes?.[skillRel]===actual;
        if(nextManagedHashes[skillRel]!==actual)delete nextManagedHashes[skillRel];
        matVersion=trusted&&previous?previous.version:1;
        matHash=trusted&&previous?previous.packageHash:actual;
      } else {
        const prep = prepareCandidate(
          dataDir,
          projectId,
          absRoot,
          skillTemplateSpec(spec, session.proposal),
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
          actor: session.approval.actor,
          overwriteConflicts: upgradeSkillSet.has(spec.id)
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
        artifactHash: hash(readFileSync(skillTarget)),
        version: matVersion,
        packageHash: matHash
      });
    }

    for (const dec of selectedDecrees) {
      const ruleRel = ensureSafeFoundationRelPath(absRoot, `.agents/rules/${dec.id}.md`);
      const { fullPath: ruleTarget } = resolveSafeProjectPath(absRoot, ruleRel, { allowedPrefixes: ALLOWED_WRITE_PREFIXES });
      if (existsSync(ruleTarget) && !upgradeRuleSet.has(dec.id)) {
        // Retention is not installation. Bind the exact retained bytes, without
        // claiming a new Academy package or silently adopting human edits.
        const actual=hash(readFileSync(ruleTarget));
        const previous=session.materialization?.materializedDefinitions?.find(d=>d.id===dec.id&&d.targetKind==='rule');
        const trusted=previous?.artifactHash===actual||session.materialization?.managedFileHashes?.[ruleRel]===actual;
        materializedDefinitions.push({id:dec.id,title:dec.title,targetKind:'rule',skillPath:null,rulePath:ruleRel,artifactHash:actual,retained:true,version:trusted&&previous?previous.version:1,packageHash:trusted&&previous?previous.packageHash:actual});
        if(nextManagedHashes[ruleRel]!==actual)delete nextManagedHashes[ruleRel];
        continue;
      }
      const prep = prepareCandidate(
        dataDir,
        projectId,
        absRoot,
        ruleTemplateSpec(dec),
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
        actor: session.approval.actor,
        overwriteConflicts: upgradeRuleSet.has(dec.id)
      });
      if (typeof opts._afterAcademyInstall === 'function') {
        opts._afterAcademyInstall(dec.id, 'rule', op, journal.operationId);
      }
      recordJournalAcademyOp(dataDir, projectId, journal.operationId, op);
      academyOps.push(op.operationId);
      nextManagedHashes[ruleRel] = hash(readFileSync(ruleTarget, 'utf8'));
      materializedDefinitions.push({id:dec.id,title:dec.title,targetKind:'rule',skillPath:null,rulePath:ruleRel,artifactHash:nextManagedHashes[ruleRel],retained:false,version:prep.manifest.version,packageHash:prep.manifest.packageHash});
    }

    // Decrees alone do not establish a primary agent in an empty project.
    if (!materializedDefinitions.some(d=>d.targetKind!=='rule')) {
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
      archivedLegacySkills,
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
        if (prev && prev.hostType===def.targetKind && typeof prev.evidence==='string' && prev.evidence.trim() && prev.confirmedVersion === def.version && prev.confirmedHash === def.packageHash) {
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
      archivedLegacySkills,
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
  const foldedIds=new Set();
  for (const def of requiredDefs) {
    const folded=String(def.id??'').toLowerCase();
    if(!folded||foldedIds.has(folded)){const e=Error('Ambiguous materialized definition identity');e.code='AMBIGUOUS_DEFINITION_ID';throw e;}
    foldedIds.add(folded);expectedMap.set(def.id,def);
  }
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
    if (exp && prev.hostType===exp.targetKind && typeof prev.evidence==='string' && prev.evidence.trim() && prev.confirmedVersion === exp.version && (!exp.packageHash || prev.confirmedHash === exp.packageHash)) {
      existingValid.set(prev.id, prev);
    }
  }

  const submitted=new Set();
  for (const raw of rawConfirmations) {
    const cid = String(raw?.id ?? '').trim();
    if(submitted.has(cid)){const e=Error('Duplicate host confirmation');e.code='DUPLICATE_CONFIRMATION';throw e;}
    submitted.add(cid);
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
    // A materialized skill is not a Custom Agent. Human report must match the
    // exact artifact kind and must never be represented as observed execution.
    if(['skill','subagent','primary_agent_role','rule'].includes(exp.targetKind)&&hostType!==exp.targetKind){const err=Error('Host type does not match materialized definition');err.code='HOST_TYPE_MISMATCH';throw err;}
    existingValid.set(cid, {
      id: cid,
      hostType,
      skillConfirmedInHost: hostType === 'skill',
      subagentConfirmed: hostType === 'subagent',
      primaryAgentConfirmed: hostType === 'primary_agent_role',
      ruleConfirmedInHost: hostType === 'rule',
      confirmedVersion: exp.version,
      confirmedHash: exp.packageHash ?? null,
      evidence: ev,
      evidenceAuthority:'human_report',
      hostExecutionVerified:false,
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


// Read only exact proposed artifacts, never arbitrary workspace paths.
export function readFoundationPreviewArtifact(root,session,{path,expectedProposalHash,expectedPreviewHash,offset=0,limit=12000,reconciliationDecisions=null,selection=null,db=null}={}){
 if(!/^[a-f0-9]{64}$/.test(expectedProposalHash??'')||!/^[a-f0-9]{64}$/.test(expectedPreviewHash??''))throw Error('PREVIEW_ARTIFACT_HASHES_REQUIRED');
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<2||limit>16000)throw Error('PREVIEW_ARTIFACT_PAGE_INVALID');
 const rel=normalizeSafeRelPath(path);
 if(rel!==path)throw Error('PREVIEW_ARTIFACT_PATH_INVALID');
 let content=null;
 const effectiveSelection=selection&&typeof selection==='object'&&Object.keys(selection).length
  ? selection
  : (reconciliationDecisions&&typeof reconciliationDecisions==='object'&&Object.keys(reconciliationDecisions).length
      ? {reconciliationDecisions}
      : {});
 const preview=buildFoundationPreview(root,session,effectiveSelection, {path:rel,capture:value=>{content=value;}}, db ? {db} : {});
 if(preview.proposalHash!==expectedProposalHash||preview.previewHash!==expectedPreviewHash)throw Error('PREVIEW_CHANGED: reload hashes before reading another page');
 const entry=preview.files.find(f=>f.relativePath===rel)
  ?? (rel==='AGENTS.md'?preview.reconciliation?.advisories?.find(f=>f.relativePath==='AGENTS.md'):null);
 if(!entry||content===null||hash(content)!==entry.nextHash)throw Error('PREVIEW_ARTIFACT_NOT_FOUND');
 if(offset>content.length||(offset>0&&/[\uDC00-\uDFFF]/.test(content[offset]??'')))throw Error('PREVIEW_ARTIFACT_OFFSET_INVALID');
 let end=Math.min(content.length,offset+limit);
 if(end<content.length&&/[\uDC00-\uDFFF]/.test(content[end]))end--;
 return {path:rel,proposalHash:preview.proposalHash,previewHash:preview.previewHash,artifactHash:entry.nextHash,offset,nextOffset:end<content.length?end:null,totalCharacters:content.length,offsetUnit:'utf16_code_units',content:content.slice(offset,end),readOnly:true,fromImmutableCache:preview.cached===true};
}
