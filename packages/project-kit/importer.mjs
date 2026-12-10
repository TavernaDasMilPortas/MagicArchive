import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { safe } from './knowledge.mjs';
import { id, hash } from '../domain/index.mjs';
import { buildAgentDefinition, buildAgentProjection, detectCatalogCollisions } from '../domain/mages.mjs';

const generic = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));
const families = {
  rainha: 'Arquimago',
  mestra: 'Conselho',
  construtora: 'Artífice',
  relatora: 'Arauto',
  escriva: 'Escrivã',
  guardiao: 'Guardião',
  combatente: 'Guardião'
};
const genericRoles = {
  rainha: 'coordinator',
  mestra: 'discipline',
  construtora: 'builder',
  relatora: 'reporter',
  guardiao: 'checker',
  combatente: 'checker'
};

function defaultTitle(a) {
  if (a.title) return a.title;
  if (a.id === 'abelha-rainha') return 'Arquimago';
  if (a.id === 'abelha-relatora') return 'Arauto';
  if (a.id === 'escriva-cronista') return 'Cronista';
  if (a.id === 'escriva-cartografa') return 'Cartógrafa';
  return (families[a.family] ?? a.family ?? 'Mago') + ' · ' + a.id.replace(/^[^-]+-/, '').replaceAll('-', ' ');
}

function defaultExecutionMode(entryId, role, raw) {
  if (raw.executionMode) return String(raw.executionMode);
  if (raw.entityKind === 'skill_only') return 'skill_reference_only';
  if (entryId === 'guild.archmage') return 'primary_agent_role';
  if (role === 'coordinator') return 'colmeia_coordinator';
  return 'specialist_definition';
}

function normalizeEntry(raw, { origin, scope, roleFallback, layer, projectId = null, root = null, hostDiscoveries = null }) {
  const entryId = id(raw.id);
  const role = raw.role ?? genericRoles[raw.family] ?? roleFallback ?? 'specialist';
  const aliases = Array.isArray(raw.aliases) ? raw.aliases.map(x => id(x, 'alias')) : [];
  if (entryId === 'abelha-rainha' && !aliases.includes('guild.archmage')) aliases.push('guild.archmage');
  if (entryId === 'abelha-relatora' && !aliases.includes('guild.herald')) aliases.push('guild.herald');
  if (entryId === 'escriva-cronista' && !aliases.includes('guild.chronicler')) aliases.push('guild.chronicler');
  if (entryId === 'escriva-cartografa' && !aliases.includes('guild.cartographer')) aliases.push('guild.cartographer');

  const entityKind = String(raw.entityKind ?? 'agent_definition');
  const executionMode = defaultExecutionMode(entryId, role, raw);
  const skillPath = raw.skillPath ?? (entityKind === 'skill_only' || (raw.scope ?? scope) === 'project' ? `.agents/skills/${entryId}/SKILL.md` : null);
  const agentPath = raw.agentPath ?? null;
  const hostAvailability = String(
    raw.hostAvailability ??
      (executionMode === 'primary_agent_role' ? 'primary_agent_role' : 'registered_not_confirmed_in_host')
  );
  const diskSkillExists = Boolean(root && skillPath && existsSync(join(root, skillPath)));
  const diskAgentExists = Boolean(root && agentPath && existsSync(join(root, agentPath)));
  const effectiveExecutionMode = diskSkillExists && !diskAgentExists && executionMode === 'native_subagent'
    ? 'skill_reference_only'
    : executionMode;

  const normalized = {
    id: entryId,
    family: String(raw.family ?? role),
    role,
    title: defaultTitle(raw),
    scope: raw.scope ?? scope,
    origin,
    layer: raw.layer ?? layer ?? scope,
    entityKind,
    executionMode: effectiveExecutionMode,
    skillPath,
    ...(agentPath ? { agentPath } : {}),
    hostAvailability,
    ...(projectId && (raw.scope ?? scope) === 'project' ? { projectId } : {}),
    ...(raw.lifecycleKind ? { lifecycleKind: String(raw.lifecycleKind) } : {}),
    ...(raw.ownershipMode ? { ownershipMode: String(raw.ownershipMode) } : {}),
    version: raw.version ?? 1,
    description: String(raw.description ?? ''),
    responsibilities: Array.isArray(raw.responsibilities) ? raw.responsibilities.map(String) : [],
    competencies: Array.isArray(raw.competencies) ? raw.competencies.map(String) : [],
    triggers: Array.isArray(raw.triggers) ? raw.triggers.map(String) : [],
    exclusions: Array.isArray(raw.exclusions) ? raw.exclusions.map(String) : [],
    expectedPermissions: Array.isArray(raw.expectedPermissions) ? raw.expectedPermissions.map(String) : ['read-only'],
    systems: Array.isArray(raw.systems) ? raw.systems.map(String) : [],
    symbols: Array.isArray(raw.symbols) ? raw.symbols.map(String) : [],
    paths: Array.isArray(raw.paths) ? raw.paths.map(String) : [],
    dependencies: Array.isArray(raw.dependencies) ? raw.dependencies.map(String) : [],
    risks: Array.isArray(raw.risks) ? raw.risks.map(String) : [],
    relatedSkills: Array.isArray(raw.relatedSkills) ? raw.relatedSkills.map(String) : [],
    relatedDecrees: Array.isArray(raw.relatedDecrees) ? raw.relatedDecrees.map(String) : [],
    relatedKnowledge: Array.isArray(raw.relatedKnowledge) ? raw.relatedKnowledge.map(String) : [],
    delegationCriteria: raw.delegationCriteria ?? null,
    tests: Array.isArray(raw.tests) ? raw.tests.map(String) : [],
    owner: String(raw.owner ?? (scope === 'project' ? 'project' : 'magicarchive-core')),
    state: String(raw.state ?? raw.status ?? 'active'),
    ...(raw.lifecycleState ? { lifecycleState: String(raw.lifecycleState) } : {}),
    ...(raw.supersededBy ? { supersededBy: String(raw.supersededBy) } : {}),
    ...(raw.routingEligible !== undefined ? { routingEligible: Boolean(raw.routingEligible) } : {}),
    ...(raw.grimoireLayers ? { grimoireLayers: raw.grimoireLayers } : {}),
    ...(Array.isArray(raw.skillBindings) ? { skillBindings: raw.skillBindings } : {}),
    aliases,
    dossier: raw.dossier,
    evidenceIds: Array.isArray(raw.evidenceIds) ? raw.evidenceIds.map(String) : [],
    reviewed_commit: raw.reviewed_commit
  };
  const entryHash = raw.hash ?? hash(JSON.stringify(normalized)).slice(0, 16);
  const definition = buildAgentDefinition({ ...normalized, hash: entryHash }, { projectId });
  const projection = buildAgentProjection(definition, normalized, {
    diskSkillExists,
    diskAgentExists,
    hostDiscovered: hostDiscoveries ? Boolean(hostDiscoveries.has(entryId)) : null
  });
  return {
    ...normalized,
    hash: entryHash,
    executableMage: definition.executableMage,
    definition,
    projection
  };
}

export function loadCatalog(root, { projectId = null, hostDiscoveries = null } = {}) {
  const colmeiaPath = 'docs/colmeia/catalogo.json';
  const foundationPath = 'docs/magicarchive/guild-catalog.json';
  const extensionsPath = 'docs/magicarchive/guild-extensions.json';

  const hasColmeia = Boolean(root && existsSync(join(root, colmeiaPath)));
  const hasFoundation = Boolean(root && existsSync(join(root, foundationPath)));
  const hasExtensions = Boolean(root && existsSync(join(root, extensionsPath)));

  const path = hasColmeia ? colmeiaPath : foundationPath;
  const generalNormalized = generic.map(a =>
    normalizeEntry(a, {
      origin: 'packages/project-kit/catalog.json',
      scope: 'general',
      roleFallback: a.role,
      layer: 'general'
    })
  );

  if (!root || (!hasColmeia && !hasFoundation && !hasExtensions)) {
    return {
      origin: 'general',
      extensionOrigin: null,
      composedLayers: ['general'],
      version: 1,
      agents: generalNormalized,
      spells: [],
      dossiers: [],
      warnings: [],
      conflicts: []
    };
  }

  const seen = new Set();
  const coveredRoles = new Set();
  const coveredAliases = new Set();
  const warnings = [];
  const conflicts = [];
  const agents = [];
  const composedLayers = [];

  let baseDoc = { version: 1, agents: [], combatentes: [] };
  if (hasColmeia || hasFoundation) {
    baseDoc = JSON.parse(readFileSync(safe(root, path), 'utf8'));
    if (!Array.isArray(baseDoc.agents)) throw new Error('Invalid imported catalog');
    composedLayers.push(hasColmeia ? 'colmeia' : 'foundation');

    for (const a of baseDoc.agents) {
      const entry = normalizeEntry(a, {
        origin: path,
        scope: 'project',
        roleFallback: 'specialist',
        layer: hasColmeia ? 'colmeia' : 'foundation',
        projectId,
        root,
        hostDiscoveries
      });
      if (seen.has(entry.id)) throw new Error('Duplicate imported agent ID');
      seen.add(entry.id);
      agents.push(entry);
      if (genericRoles[entry.family]) coveredRoles.add(genericRoles[entry.family]);
      if (entry.role) coveredRoles.add(entry.role);
      if (entry.id === 'escriva-cronista') coveredRoles.add('walkthrough');
      if (entry.id === 'escriva-cartografa') coveredRoles.add('gdd');
      for (const al of entry.aliases) {
        if (coveredAliases.has(al)) {
          conflicts.push({ type: 'alias_collision', alias: al, agentId: entry.id, message: `Duplicate alias ${al} on ${entry.id}` });
        }
        coveredAliases.add(al);
      }
    }
  }

  if (hasExtensions) {
    const extDoc = JSON.parse(readFileSync(safe(root, extensionsPath), 'utf8'));
    if (!Array.isArray(extDoc.agents)) throw new Error('Invalid guild extensions catalog');
    composedLayers.push('extension');
    const hasCoordinatorAlready = agents.some(a => a.role === 'coordinator' || a.aliases.includes('guild.archmage'));

    for (const rawExt of extDoc.agents) {
      const entry = normalizeEntry(rawExt, {
        origin: extensionsPath,
        scope: 'project',
        roleFallback: 'specialist',
        layer: 'extension',
        projectId,
        root,
        hostDiscoveries
      });
      if (entry.role === 'coordinator' && hasCoordinatorAlready) {
        conflicts.push({
          type: 'duplicate_coordinator_blocked',
          agentId: entry.id,
          origin: extensionsPath,
          message: `Ignored secondary coordinator ${entry.id} from extensions because base catalog already defines a coordinator`
        });
        continue;
      }
      if (seen.has(entry.id)) {
        conflicts.push({
          type: 'precedence_override',
          agentId: entry.id,
          resolution: 'base_catalog_precedence',
          message: `Skipped extension entry ${entry.id}; ID already defined with higher precedence in ${path}`
        });
        continue;
      }
      seen.add(entry.id);
      agents.push(entry);
      if (entry.role) coveredRoles.add(entry.role);
      for (const al of entry.aliases) {
        if (coveredAliases.has(al)) {
          conflicts.push({ type: 'alias_collision', alias: al, agentId: entry.id, message: `Duplicate alias ${al} on ${entry.id}` });
        }
        coveredAliases.add(al);
      }
    }
  }

  const spells = (baseDoc.combatentes ?? []).map(x => {
    const sid = id(typeof x === 'string' ? x : x.id);
    return {
      id: sid,
      title: typeof x === 'string' ? x : (x.title ?? sid),
      type: 'spell',
      entityKind: 'spell',
      scope: 'project',
      origin: path,
      version: 1,
      hash: hash(sid).slice(0, 16)
    };
  });
  if (spells.length) coveredRoles.add('checker');

  const dossiers = agents
    .filter(a => a.dossier)
    .map(a => ({ id: a.id, path: a.dossier, paths: a.paths ?? [], reviewedCommit: a.reviewed_commit }));

  for (const d of dossiers) {
    try {
      safe(root, d.path);
    } catch {
      warnings.push('Missing dossier ' + d.path);
    }
  }

  const hasCoordinatorBase = agents.some(a => a.role === 'coordinator' || a.aliases.includes('guild.archmage'));
  const fallbackGenerals = [];
  for (const g of generalNormalized) {
    const overriddenByAlias = coveredAliases.has(g.id);
    const overriddenByRole = coveredRoles.has(g.role);
    if (seen.has(g.id) || overriddenByAlias || (g.role === 'coordinator' && hasCoordinatorBase)) {
      if (overriddenByAlias && g.id !== 'guild.archmage') {
        conflicts.push({ type: 'precedence_override', generalId: g.id, resolution: 'project_precedence' });
      }
      continue;
    }
    if (overriddenByRole) continue;
    fallbackGenerals.push(g);
  }
  composedLayers.push('general');

  const allAgents = [...agents, ...fallbackGenerals];
  const extraCollisions = detectCatalogCollisions(allAgents);
  for (const c of extraCollisions) {
    conflicts.push(c);
  }

  return {
    origin: hasColmeia ? colmeiaPath : hasFoundation ? foundationPath : extensionsPath,
    extensionOrigin: hasExtensions ? extensionsPath : null,
    composedLayers,
    projectId: projectId ?? null,
    version: baseDoc.version ?? 1,
    agents: allAgents,
    spells,
    dossiers,
    warnings,
    conflicts
  };
}
