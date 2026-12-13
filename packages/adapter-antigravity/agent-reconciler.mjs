import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, fail } from '../domain/commands.mjs';
import { buildAgentDefinition } from '../domain/mages.mjs';
import { resolveSafeProjectPath, writeAtomicSafe } from '../project-kit/safe-path.mjs';
import {
  applyAgentMaterialization,
  listAgentMaterializations,
  previewAgentMaterialization
} from './agent-materializer.mjs';
import {
  findAgyExecutable,
  listingContains,
  runBoundedProcess
} from './cli-transport.mjs';

const OBSOLETE_STATES = new Set([
  'retired',
  'historical',
  'superseded',
  'quarantined',
  'disabled',
  'archived'
]);

const BOUNDED_AGENT_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;

function isGenericCatalogEntry(entry) {
  return (
    entry?.origin === 'general' ||
    entry?.layer === 'general' ||
    entry?.scope === 'general' ||
    entry?.id === 'guild.archmage'
  );
}

function isSkillOnlyEntry(entry) {
  return (
    entry?.artifactKind === 'skill_only' ||
    entry?.entityKind === 'skill_only' ||
    entry?.entityKind === 'skill' ||
    entry?.kind === 'skill' ||
    entry?.role === 'skill' ||
    entry?.executionMode === 'skill_reference_only'
  );
}

function isObsoleteEntry(entry) {
  return (
    OBSOLETE_STATES.has(String(entry?.state ?? '')) ||
    OBSOLETE_STATES.has(String(entry?.lifecycleState ?? ''))
  );
}

/**
 * Probes host CLI (`agy agents`) for real Custom Agent discovery.
 * Never fabricates discovery when the CLI is absent, times out, or fails.
 */
export async function probeHostAgentDiscovery({
  root,
  agentIds = [],
  runProcess = runBoundedProcess,
  findBin = findAgyExecutable,
  timeoutMs = 4000
} = {}) {
  const checkedAt = new Date().toISOString();
  const bin = findBin();
  if (!bin) {
    return {
      available: false,
      discoveredIds: [],
      checkedAt,
      reason: 'agy_cli_not_found'
    };
  }
  try {
    const res = await runProcess(bin, ['agents'], { cwd: root, timeoutMs });
    if (res.code !== 0 || res.forced) {
      return {
        available: false,
        discoveredIds: [],
        checkedAt,
        reason: res.forced ? `agy_cli_${res.forced}` : `agy_cli_exit_${res.code}`
      };
    }
    const discoveredIds = [...new Set(agentIds.filter(id => listingContains(res.stdout, 'agents', id)))];
    return {
      available: true,
      discoveredIds,
      checkedAt,
      reason: 'ok'
    };
  } catch (err) {
    return {
      available: false,
      discoveredIds: [],
      checkedAt,
      reason: err instanceof Error ? err.message : 'agy_cli_error'
    };
  }
}

/**
 * Inspects project Custom Agents across the 5 distinct truth dimensions:
 * cataloged, isSkillOnly, materialized, hostDiscovered, and executableVerified.
 */
export function inspectCustomAgents({
  root,
  dataDir = null,
  projectId = null,
  catalog = { agents: [] },
  hostDiscovery = null
} = {}) {
  if (!root) fail('INVALID_INPUT', 'Project root required');
  const rawAgents = Array.isArray(catalog?.agents) ? catalog.agents : [];
  const projectEntries = rawAgents.filter(a => a && typeof a.id === 'string' && !isGenericCatalogEntry(a));

  const idGroups = new Map();
  for (const entry of projectEntries) {
    const folded = entry.id.trim().toLowerCase();
    const list = idGroups.get(folded) ?? [];
    list.push(entry);
    idGroups.set(folded, list);
  }

  const duplicateIds = [];
  const dedupedEntries = [];
  for (const [folded, list] of idGroups.entries()) {
    if (list.length > 1) {
      duplicateIds.push(list[0].id);
    }
    // Prefer an active entry if duplicates exist in raw catalog, never silently reactivating if all obsolete
    const chosen = list.find(e => !isObsoleteEntry(e)) ?? list[0];
    if (chosen) dedupedEntries.push(chosen);
  }

  const journal = dataDir && projectId ? listAgentMaterializations({ dataDir, projectId }) : [];
  const verifiedExecIds = new Set(
    journal.filter(j => j.executableVerified === true).map(j => j.definitionId)
  );

  const agents = dedupedEntries.map(entry => {
    const agentId = entry.id.trim();
    const skillOnly = isSkillOnlyEntry(entry);
    const obsolete = isObsoleteEntry(entry);
    const mdExists = !skillOnly && existsSync(join(root, '.agents', 'agents', `${agentId}.md`));
    const manifestExists = !skillOnly && existsSync(join(root, '.agents', 'agents', `${agentId}.manifest.json`));
    const materialized = mdExists && manifestExists;
    const portableMaterialized = !skillOnly && existsSync(join(root, 'docs', 'magicarchive', 'agents', `${agentId}.md`));
    const hostDiscovered = hostDiscovery?.available === true ? hostDiscovery.discoveredIds.includes(agentId) : null;
    const executableVerified = verifiedExecIds.has(agentId) || entry.executableVerified === true;

    return {
      id: agentId,
      title: entry.title || agentId,
      role: entry.role || 'specialist',
      state: entry.state || 'active',
      obsolete,
      cataloged: true,
      isSkillOnly: skillOnly,
      materialized,
      portableMaterialized,
      hostDiscovered,
      executableVerified,
      boundedIdValid: BOUNDED_AGENT_ID.test(agentId),
      ownershipPaths: Array.isArray(entry.paths) && entry.paths.length ? [...entry.paths] : ['src']
    };
  });

  // Detect orphan duplicates in .agents/agents directory (e.g., case collisions)
  const hostDir = join(root, '.agents', 'agents');
  const hostFiles = existsSync(hostDir)
    ? readdirSync(hostDir).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3))
    : [];

  const activeSpecialists = agents.filter(a => !a.isSkillOnly && !a.obsolete);
  const skillOnlyIds = agents.filter(a => a.isSkillOnly).map(a => a.id);
  const obsoleteIds = agents.filter(a => a.obsolete).map(a => a.id);
  const unprojectedActiveIds = activeSpecialists.filter(a => !a.materialized).map(a => a.id);
  const materializedCount = activeSpecialists.filter(a => a.materialized).length;

  return {
    projectId,
    archmage: {
      id: 'guild.archmage',
      role: 'orchestrator',
      preserved: true
    },
    totalCataloged: agents.length,
    activeSpecialists,
    skillOnlyIds,
    obsoleteIds,
    duplicateIds: [...new Set(duplicateIds)],
    hostFiles,
    materializedCount,
    unprojectedActiveIds,
    agents,
    hostDiscovery: hostDiscovery ?? { available: false, discoveredIds: [], checkedAt: null, reason: 'not_probed' }
  };
}

/**
 * Idempotently reconciles active project Custom Agents onto .agents/agents/<id>.md
 * and writes the portable Git-syncable registry docs/magicarchive/agents/registry.json.
 * Never rebuilds Foundation, never reactivates obsolete specialists, and never projects skill_only entries.
 */
export function reconcileActiveCustomAgents({
  root,
  dataDir,
  projectId,
  catalog = { agents: [] },
  projectToHostAgentsDir = true,
  confirm = false,
  preserveCustomizations = true,
  hostContract = { syntaxVersion: 'antigravity-documented-v1', customAgentsVerified: false },
  documentedCandidate = true,
  hostDiscovery = null
} = {}) {
  if (confirm !== true) {
    fail('LOCAL_CONFIRMATION_REQUIRED', 'Custom Agent reconciliation requires explicit local confirmation');
  }
  if (!root || !dataDir || !projectId) {
    fail('INVALID_INPUT', 'root, dataDir, and projectId are required for reconciliation');
  }

  const preInspection = inspectCustomAgents({ root, dataDir, projectId, catalog, hostDiscovery });
  const rawAgents = Array.isArray(catalog?.agents) ? catalog.agents : [];
  const rawById = new Map();
  for (const a of rawAgents) {
    if (!a || typeof a.id !== 'string' || isGenericCatalogEntry(a)) continue;
    const key = a.id.trim().toLowerCase();
    const existing = rawById.get(key);
    if (!existing || (isObsoleteEntry(existing) && !isObsoleteEntry(a))) {
      rawById.set(key, a);
    }
  }

  const materialized = [];
  const unchanged = [];
  const skippedInvalid = [];

  for (const item of preInspection.activeSpecialists) {
    if (!item.boundedIdValid) {
      skippedInvalid.push({ id: item.id, reason: 'INVALID_BOUNDED_AGENT_ID' });
      continue;
    }
    const raw = rawById.get(item.id.toLowerCase()) ?? {};
    const definition = buildAgentDefinition(
      {
        ...raw,
        id: item.id,
        version: raw.version ?? 1,
        role: raw.role ?? item.role,
        paths: item.ownershipPaths,
        competencies: Array.isArray(raw.competencies) ? raw.competencies : [],
        projectId
      },
      { projectId }
    );

    const portableRefs = Array.isArray(raw.portableRefs)
      ? raw.portableRefs.filter(r => typeof r === 'string' && r.trim() && !r.includes('..'))
      : [];

    const preview = previewAgentMaterialization({
      root,
      definition,
      toolScope: ['read_file'],
      portableRefs,
      hostContract,
      projectToHostAgentsDir,
      documentedCandidate
    });

    if (!preview.ready) {
      skippedInvalid.push({ id: item.id, reason: preview.blockedReason || 'PREVIEW_BLOCKED' });
      continue;
    }

    if (preview.files.every(f => f.action === 'unchanged')) {
      unchanged.push({ id: item.id, status: 'unchanged' });
      continue;
    }

    const applied = applyAgentMaterialization({
      root,
      dataDir,
      projectId,
      preview,
      expectedPreviewHash: preview.previewHash,
      confirm: true,
      preserveCustomizations
    });
    materialized.push({
      id: item.id,
      status: 'materialized',
      materializationId: applied.materializationId
    });
  }

  const registryPath = 'docs/magicarchive/agents/registry.json';
  const registryPayload = {
    schemaVersion: 1,
    projectId,
    archmage: { id: 'guild.archmage', role: 'orchestrator' },
    activeAgents: preInspection.activeSpecialists
      .filter(a => a.boundedIdValid)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(a => ({
        id: a.id,
        title: a.title,
        role: a.role,
        ownershipPaths: a.ownershipPaths,
        artifactKind: 'custom_agent'
      }))
  };
  const registryWithHash = {
    ...registryPayload,
    registryHash: digest(registryPayload)
  };
  const nextRegistryText = JSON.stringify(registryWithHash, null, 2) + '\n';
  const { fullPath: regFull } = resolveSafeProjectPath(root, registryPath, {
    allowedPrefixes: ['docs/magicarchive/agents/']
  });
  const currentRegText = existsSync(regFull) ? readFileSync(regFull, 'utf8') : null;
  let registryUpdated = false;
  if (currentRegText !== nextRegistryText) {
    writeAtomicSafe(root, registryPath, nextRegistryText, {
      allowedPrefixes: ['docs/magicarchive/agents/']
    });
    registryUpdated = true;
  }

  const postInspection = inspectCustomAgents({ root, dataDir, projectId, catalog, hostDiscovery });
  return {
    ok: true,
    idempotent: materialized.length === 0 && !registryUpdated,
    archmagePreserved: true,
    foundationPreserved: true,
    materialized,
    unchanged,
    skippedSkillOnly: preInspection.skillOnlyIds,
    skippedObsolete: preInspection.obsoleteIds,
    skippedInvalid,
    registryPath,
    registryUpdated,
    inspection: postInspection
  };
}
