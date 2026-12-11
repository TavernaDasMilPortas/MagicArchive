import { createHash, randomUUID } from 'node:crypto';
import { id } from './index.mjs';

const hashStr = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');

export function parseVersionTuple(v) {
  if (Number.isSafeInteger(v) && v >= 0) return [v, 0, 0];
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (m) return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
  }
  return [1, 0, 0];
}

export function compareVersions(a, b) {
  const ta = parseVersionTuple(a);
  const tb = parseVersionTuple(b);
  for (let i = 0; i < 3; i++) {
    if (ta[i] !== tb[i]) return ta[i] - tb[i];
  }
  return 0;
}

export function classifyArtifactKind(entry) {
  const kind = String(entry?.entityKind ?? '');
  const mode = String(entry?.executionMode ?? '');
  if (kind === 'skill_only' || kind === 'skill' || mode === 'skill_reference_only') return 'skill_only';
  if (kind === 'spell' || entry?.role === 'checker' || mode === 'service_checker_role') return 'service_checker';
  if (String(entry?.id ?? '').startsWith('guild.') || mode === 'primary_agent_role' || mode === 'colmeia_coordinator') return 'universal_protocol';
  return 'agent_definition';
}

export function buildAgentDefinition(entry, { projectId = null } = {}) {
  const canonicalId = id(entry.id, 'definitionId');
  const artifactKind = classifyArtifactKind(entry);
  const scope = entry.scope === 'global' || entry.scope === 'general' ? 'global' : 'local';
  const lifecycleKind = entry.lifecycleKind === 'temporary' ? 'temporary' : 'permanent';
  const executableMage = artifactKind === 'agent_definition' && entry.executionMode !== 'skill_reference_only';
  return {
    id: canonicalId,
    version: entry.version ?? 1,
    lifecycleKind,
    artifactKind,
    scope,
    projectId: scope === 'local' ? (entry.projectId ?? projectId ?? null) : null,
    role: entry.role ?? 'specialist',
    competencies: [...new Set((entry.competencies ?? []).map(String))],
    ownershipPaths: [...new Set((entry.paths ?? []).map(String))],
    ownershipMode: entry.ownershipMode ?? 'exclusive',
    permissions: [...new Set((entry.expectedPermissions ?? ['read-only']).map(String))],
    executableMage,
    definitionHash: entry.hash ?? hashStr({ id: canonicalId, version: entry.version ?? 1, artifactKind, paths: entry.paths ?? [] }).slice(0, 16)
  };
}

// Exact current local execution/projection authority. Contextual ranking is
// advisory and may choose among versions; an effect must never resolve an
// ambiguous, disabled, foreign, or mismatched identity by array order.
export function currentLocalAgentDefinition(entries,projectId,definitionId){
  if(!Array.isArray(entries)||typeof definitionId!=='string'||!definitionId||typeof projectId!=='string'||!projectId)return null;
  const folded=definitionId.toLowerCase();
  const candidates=entries.filter(e=>typeof e?.id==='string'&&e.id.toLowerCase()===folded&&e.definition?.scope==='local'&&e.definition?.projectId===projectId);
  if(candidates.length!==1)return null;
  const e=candidates[0],d=e.definition;
  if(e.id!==definitionId||d.id!==definitionId||e.projectId!=null&&e.projectId!==projectId||['global','general'].includes(e.scope)||(e.state??'active')!=='active'||['retired','historical','superseded','quarantined','disabled'].includes(e.lifecycleState)||e.routingEligible===false||d.artifactKind!=='agent_definition'||d.executableMage!==true)return null;
  return d;
}

export function buildAgentProjection(definition, entry, { diskSkillExists = false, diskAgentExists = false, hostDiscovered = null } = {}) {
  const hostSurface = definition.artifactKind === 'skill_only'
    ? 'skill_manifest'
    : definition.artifactKind === 'universal_protocol'
      ? 'primary_agent_role'
      : definition.artifactKind === 'service_checker'
        ? 'service_checker_role'
        : 'custom_agent_manifest';
  const hostPath = entry.agentPath ?? entry.skillPath ?? null;
  let hostDiscoveryStatus = 'not_tested';
  if (hostDiscovered === true) hostDiscoveryStatus = 'discovered';
  else if (diskSkillExists || diskAgentExists) hostDiscoveryStatus = 'materialized_only';

  const projectionPayload = {
    definitionId: definition.id,
    version: definition.version,
    artifactKind: definition.artifactKind,
    hostSurface,
    hostPath,
    executionMode: entry.executionMode ?? 'skill_reference_only'
  };
  return {
    definitionId: definition.id,
    version: definition.version,
    hostSurface,
    hostPath,
    projectionHash: hashStr(projectionPayload).slice(0, 16),
    hostDiscoveryStatus,
    skillMaterialized: Boolean(diskSkillExists),
    customAgentMaterialized: Boolean(diskAgentExists),
    executableInHost: hostDiscoveryStatus === 'discovered' && definition.artifactKind === 'agent_definition'
  };
}

export function createAgentInstance({
  definition,
  projection = null,
  missionId,
  taskId = null,
  runId = null,
  observedModel = null,
  leaseId = null,
  receipts = []
}) {
  if (!definition?.id) throw new Error('AgentInstance requires an AgentDefinition');
  if (!missionId) throw new Error('AgentInstance requires missionId');
  return {
    instanceId: `inst-${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    definitionId: definition.id,
    definitionVersion: definition.version,
    lifecycleKind: definition.lifecycleKind ?? 'permanent',
    projectId: definition.projectId ?? null,
    missionId,
    taskId,
    runId,
    projectionHash: projection?.projectionHash ?? null,
    observedModel: observedModel ?? null,
    leaseId: leaseId ?? null,
    receipts: Array.isArray(receipts) ? [...receipts] : [],
    state: 'prepared',
    createdAt: new Date().toISOString()
  };
}

const insidePath = (a, b) => {
  const na = String(a ?? '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  const nb = String(b ?? '').replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
  if (!na || !nb) return false;
  return na === nb || na.startsWith(nb + '/');
};

export function detectCatalogCollisions(entries = []) {
  const collisions = [];
  const byIdProject = new Map();
  for (const e of entries) {
    const def = e.definition ?? buildAgentDefinition(e);
    const key = `${def.projectId ?? 'global'}::${def.id.toLowerCase()}`;
    const prev = byIdProject.get(key);
    if (prev) {
      collisions.push({
        type: 'definition_id_collision',
        projectId: def.projectId,
        agentId: def.id,
        versions: [prev.version, def.version],
        message: `Duplicate definition ID "${def.id}" in scope ${def.projectId ?? 'global'}`
      });
    } else {
      byIdProject.set(key, def);
    }

    if (def.artifactKind === 'skill_only' && e.executionMode === 'native_subagent') {
      collisions.push({
        type: 'skill_cannot_claim_native_subagent',
        projectId: def.projectId,
        agentId: def.id,
        message: `Skill-only entry "${def.id}" cannot claim native_subagent executionMode`
      });
    }
  }

  // Ownership path overlap across exclusive local project specialists
  const locals = entries.filter(e => {
    const def = e.definition ?? buildAgentDefinition(e);
    return def.scope === 'local' && def.ownershipMode !== 'explicit_shared' && def.ownershipPaths.length > 0 && def.role !== 'coordinator';
  });
  for (let i = 0; i < locals.length; i++) {
    for (let j = i + 1; j < locals.length; j++) {
      const a = locals[i];
      const b = locals[j];
      const da=a.definition??buildAgentDefinition(a),db=b.definition??buildAgentDefinition(b);
      if (da.projectId !== db.projectId) continue;
      if (da.id.toLowerCase() === db.id.toLowerCase()) continue;
      const pathsA = da.ownershipPaths;
      const pathsB = db.ownershipPaths;
      const overlap = pathsA.find(pa => pathsB.some(pb => insidePath(pa, pb) || insidePath(pb, pa)));
      if (overlap) {
        collisions.push({
          type: 'ownership_collision',
          projectId: da.projectId,
          agentIds: [a.id, b.id],
          path: overlap,
          message: `Exclusive ownership overlap between "${a.id}" and "${b.id}" near "${overlap}"`
        });
      }
    }
  }
  return collisions;
}

export function selectContextualMages({
  projectId,
  catalogEntries = [],
  globalEntries = [],
  targetPaths = [],
  requiredCompetencies = [],
  requireExecutableMage = false
} = {}) {
  const normTargets = targetPaths.map(p => String(p).replace(/\\/g, '/').replace(/\/$/, ''));
  const normComps = new Set(requiredCompetencies.map(c => String(c).toLowerCase()));

  // Project isolation: reject local entries belonging to a different project
  const combined = new Map();
  const ingest = (rawList, expectedScope) => {
    for (const raw of rawList) {
      const def = raw.definition ?? buildAgentDefinition(raw, { projectId: expectedScope === 'local' ? projectId : null });
      if (def.scope === 'local' && projectId && def.projectId !== projectId) continue;
      if (expectedScope === 'global' && def.scope !== 'global') continue;
      if (['superseded', 'retired', 'historical','quarantined','disabled'].includes(raw.lifecycleState) || (raw.state??'active')!=='active' || raw.routingEligible === false) continue;

      const key=def.id.toLowerCase(),existing=combined.get(key);
      // Local project definition takes precedence over global; higher version takes precedence within same scope
      if (!existing) {
        combined.set(key, { entry: raw, def, proj: raw.projection ?? buildAgentProjection(def, raw) });
      } else if (existing.def.scope === 'global' && def.scope === 'local') {
        combined.set(key, { entry: raw, def, proj: raw.projection ?? buildAgentProjection(def, raw), overridesGlobal: existing.def.version });
      } else if (existing.def.scope === def.scope && compareVersions(def.version, existing.def.version) > 0) {
        combined.set(key, { entry: raw, def, proj: raw.projection ?? buildAgentProjection(def, raw), priorVersion: existing.def.version });
      }
    }
  };
  ingest(globalEntries, 'global');
  ingest(catalogEntries, 'local');

  const ranked = [];
  for (const item of combined.values()) {
    const { entry, def, proj } = item;
    if (requireExecutableMage && (!def.executableMage || def.artifactKind === 'skill_only')) continue;
    let score = 0;
    const matchedPaths = [];
    for (const tp of normTargets) {
      if (def.ownershipPaths.some(op => insidePath(tp, op) || insidePath(op, tp))) {
        score += 5;
        matchedPaths.push(tp);
      }
    }
    const matchedCompetencies = [];
    for (const c of def.competencies) {
      if (normComps.has(c.toLowerCase())) {
        score += 3;
        matchedCompetencies.push(c);
      }
    }
    if (score > 0 || (normTargets.length === 0 && normComps.size === 0)) {
      ranked.push({
        id: def.id,
        version: def.version,
        scope: def.scope,
        projectId: def.projectId,
        artifactKind: def.artifactKind,
        executableMage: def.executableMage,
        hostDiscoveryStatus: proj.hostDiscoveryStatus,
        score,
        matchedPaths,
        matchedCompetencies,
        definition: def,
        projection: proj,
        raw: entry
      });
    }
  }
  ranked.sort((a, b) => b.score - a.score || compareVersions(b.version, a.version) || a.id.localeCompare(b.id));
  return {
    projectId: projectId ?? null,
    executableMages: ranked.filter(r => r.executableMage),
    referenceSkills: ranked.filter(r => !r.executableMage),
    all: ranked
  };
}

export function assembleDynamicTeam({
  projectId,
  catalogEntries = [],
  globalEntries = [],
  tasks = [],
  hostCustomAgentsVerified = false
} = {}) {
  const assignments = [];
  const competencyGaps = [];
  const seenPermanent = new Set();

  for (const task of tasks) {
    const tPaths = Array.isArray(task.paths) ? task.paths : [];
    const tComps = Array.isArray(task.requiredCompetencies) ? task.requiredCompetencies : [];
    const sel = selectContextualMages({
      projectId,
      catalogEntries,
      globalEntries,
      targetPaths: tPaths,
      requiredCompetencies: tComps,
      requireExecutableMage: false
    });

    const best = sel.all[0] ?? null;
    if (!best || best.score <= 0) {
      competencyGaps.push({
        taskId: task.taskId,
        paths: tPaths,
        missingCompetencies: tComps,
        recommendation: 'spawn_temporary_mage',
        reason: 'No permanent specialist covers target paths or competencies; use a bounded temporary mage instead of creating a redundant permanent agent.'
      });
      continue;
    }

    const canDispatchNative = best.executableMage && hostCustomAgentsVerified && best.hostDiscoveryStatus === 'discovered';
    const selectedMode = canDispatchNative ? 'native_custom_agent' : 'skill_reference_only';
    const redundant = seenPermanent.has(best.id);
    seenPermanent.add(best.id);

    assignments.push({
      taskId: task.taskId,
      agentId: best.id,
      version: best.version,
      artifactKind: best.artifactKind,
      selectedMode,
      hostDiscoveryStatus: best.hostDiscoveryStatus,
      score: best.score,
      matchedPaths: best.matchedPaths,
      matchedCompetencies: best.matchedCompetencies,
      reusedExistingSpecialist: redundant,
      justification: `Matched ${best.id} (score=${best.score}, paths=${best.matchedPaths.join(',') || 'none'}, competencies=${best.matchedCompetencies.join(',') || 'none'}); mode=${selectedMode}.`
    });
  }

  return {
    projectId: projectId ?? null,
    assignments,
    competencyGaps,
    requiresTemporaryMages: competencyGaps.length > 0,
    noRedundantPermanentCreated: true
  };
}
