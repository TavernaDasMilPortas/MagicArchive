import { normalizeSafeRelPath } from '../safe-path.mjs';
import { hash } from '../../domain/index.mjs';

// Select only from the already inventoried source universe, never from arbitrary disk globs.
export function expandSplitParts(source, parts) {
  if (!Array.isArray(parts) || parts.length < 2 || parts.length > 64) throw Error('Split requires 2–64 parts');
  const universe = new Set(source.files ?? []), assigned = new Set();
  const result = parts.map(part => {
    const rootPath = normalizeSafeRelPath(part.rootPath);
    const selectors = (part.pathPrefixes ?? []).map(normalizeSafeRelPath);
    if (selectors.length > 64) throw Error('Too many split path prefixes');
    const explicit = (part.files ?? []).map(normalizeSafeRelPath);
    if (new Set(explicit).size !== explicit.length) throw Error('Duplicate split source file');
    const files = new Set(explicit);
    for (const p of selectors) {
      const matches = [...universe].filter(f => f === p || f.startsWith(p + '/'));
      if (!matches.length) throw Error('Split prefix matches no inventoried file: ' + p);
      for (const f of matches) files.add(f);
    }
    if (!files.size) throw Error('Split part has no inventoried files: ' + part.systemId);
    for (const f of files) {
      if (!universe.has(f) || assigned.has(f)) throw Error('Split must partition every observed source file exactly once: ' + f);
      assigned.add(f);
    }
    return { ...part, rootPath, files: [...files].sort() };
  });
  if (assigned.size !== universe.size) throw Error('Split must partition every observed source file exactly once; unassigned=' + [...universe].filter(f => !assigned.has(f)).slice(0, 8).join(', '));
  return result;
}

/**
 * Computes observable architectural indicators per system without relying on fixed script-count heuristics.
 */
export function computeDomainArchitectureIndicators(system, discovery = {}) {
  const edges = discovery.dependencyGraph?.edges ?? [];
  const symbols = (discovery.evidenceIndex?.symbols ?? []).filter(s => s.systemId === system.id);
  const hotDirs = new Map((discovery.git?.hotDirectories ?? []).map(h => [h.dir, h.touches]));
  const afferent = new Set(edges.filter(e => e.to === system.id && e.kind !== 'inferred_unconfirmed').map(e => e.from));
  const efferent = new Set(edges.filter(e => e.from === system.id && e.kind !== 'inferred_unconfirmed').map(e => e.to));

  const distinctNamespaces = new Set(symbols.map(s => s.namespace).filter(Boolean));
  const distinctSubdirs = new Set((system.files ?? []).map(f => {
    const rel = f.startsWith(system.rootPath + '/') ? f.slice(system.rootPath.length + 1) : f;
    return rel.includes('/') ? rel.split('/')[0] : '.';
  }));
  const methodCount = symbols.reduce((acc, s) => acc + (s.methods?.length ?? 0), 0);
  const distinctMethodVerbs = new Set(
    symbols.flatMap(s => (s.methods ?? []).map(m => String(m.name).replace(/[A-Z].*$/, '').toLowerCase() || m.name.toLowerCase()))
  );
  const hasNestedEditor = (system.files ?? []).some(f => /(?:^|\/)Editor(?:\/|$)/i.test(f)) || system.scopeKind === 'editor_tooling';
  const responsibilitySpread = Math.max(distinctNamespaces.size, distinctSubdirs.size, distinctMethodVerbs.size >= 4 ? 2 : 1);
  const coordinationCost = afferent.size + efferent.size;
  const churnTouches = [...hotDirs.entries()].filter(([dir]) => system.rootPath.startsWith(dir) || dir.startsWith(system.rootPath)).reduce((n, [, c]) => n + c, 0);

  const isMonolithicCandidate =
    (efferent.size >= 2 && responsibilitySpread >= 2) ||
    (distinctSubdirs.size >= 2 && symbols.length >= 2) ||
    (methodCount >= 4 && efferent.size >= 2);
  const isMicroResidualCandidate =
    system.scopeKind !== 'editor_tooling' &&
    system.scopeKind !== 'workspace_hygiene' &&
    (system.fileCount ?? system.files?.length ?? 0) <= 1 &&
    afferent.size <= 1 &&
    efferent.size <= 1;

  return {
    systemId: system.id,
    rootPath: system.rootPath,
    scopeKind: system.scopeKind ?? 'runtime',
    fileCount: system.fileCount ?? system.files?.length ?? 0,
    symbolCount: symbols.length,
    afferentCoupling: afferent.size,
    efferentCoupling: efferent.size,
    responsibilitySpread,
    coordinationCost,
    churnTouches,
    hasNestedEditor,
    isMonolithicCandidate,
    isMicroResidualCandidate
  };
}

/**
 * Generates >=2 plausible GuildPartitionDecision alternatives for ambiguous/monolithic/residual domains
 * and detects structural anti-patterns without inventing fake splits on trivial domains.
 */
export function generatePartitionAlternatives(discovery, { indicators: providedIndicators = null } = {}) {
  const systems = (discovery.systems ?? []).filter(s => !['external_dependency', 'example', 'generated'].includes(s.classification));
  const indicators = providedIndicators ?? systems.map(s => computeDomainArchitectureIndicators(s, discovery));
  const indById = new Map(indicators.map(i => [i.systemId, i]));

  const antiPatterns = [];
  const monolithicSystems = indicators.filter(i => i.isMonolithicCandidate);
  const microResiduals = indicators.filter(i => i.isMicroResidualCandidate);
  const editorSubsystems = systems.filter(s => s.scopeKind === 'editor_tooling');
  const unowned = systems.filter(s => s.rootPath === '.' && s.scopeKind !== 'workspace_hygiene');

  for (const m of monolithicSystems) {
    antiPatterns.push({
      kind: 'monolithic_specialist',
      systemId: m.systemId,
      reason: `System "${m.systemId}" couples to ${m.efferentCoupling} external domains with responsibilitySpread=${m.responsibilitySpread}.`
    });
  }
  if (microResiduals.length >= 2) {
    antiPatterns.push({
      kind: 'unnecessary_micro_agents',
      systemIds: microResiduals.map(m => m.systemId),
      reason: `${microResiduals.length} single-file low-coupling residual modules detected (${microResiduals.map(m => m.systemId).join(', ')}); consider coherent domain grouping instead of 1-to-1 micro-specialists.`
    });
  }
  if (unowned.length) {
    antiPatterns.push({
      kind: 'unowned_relevant_system',
      systemIds: unowned.map(u => u.id),
      reason: 'Root-level files detected outside explicit workspace_hygiene classification.'
    });
  }

  const needsAlternatives = monolithicSystems.length > 0 || microResiduals.length >= 2 || editorSubsystems.length > 0;
  if (!needsAlternatives) {
    return {
      schemaVersion: 1,
      ambiguousDomainsFound: false,
      indicators,
      antiPatterns,
      alternatives: [{
        decisionId: `part-${hash('direct:' + systems.map(s => s.id).join(',')).slice(0, 12)}`,
        strategy: 'one_specialist_per_coherent_domain',
        recommended: true,
        groups: systems.map(s => ({
          id: `artifice-${s.id}`,
          systemIds: [s.id],
          scopeKind: s.scopeKind ?? 'runtime',
          rationale: `Single coherent responsibility in ${s.rootPath} with low coupling.`
        })),
        pros: ['Zero artificial splitting', 'Direct ownership per verified domain'],
        cons: [],
        rejectedReason: null
      }]
    };
  }

  // Alternative A: Domain-Cohesive Consolidation (merges tiny micro-residuals into a coherent shared/utilities group while isolating Editor tooling)
  const altAGroups = [];
  const residualIds = new Set(microResiduals.map(m => m.systemId));
  for (const s of systems) {
    if (residualIds.has(s.id)) continue;
    altAGroups.push({
      id: `artifice-${s.id}`,
      systemIds: [s.id],
      scopeKind: s.scopeKind ?? 'runtime',
      rationale: s.scopeKind === 'editor_tooling'
        ? `Dedicated Editor tooling scope (${s.rootPath}) collaborating with runtime domain.`
        : `Cohesive core domain (${s.rootPath}) with afferent=${indById.get(s.id)?.afferentCoupling ?? 0}, efferent=${indById.get(s.id)?.efferentCoupling ?? 0}.`
    });
  }
  if (microResiduals.length >= 2) {
    altAGroups.push({
      id: 'artifice-shared-auxiliary',
      systemIds: microResiduals.map(m => m.systemId),
      scopeKind: 'runtime',
      rationale: `Consolidates ${microResiduals.length} low-coupling auxiliary modules (${microResiduals.map(m => m.systemId).join(', ')}) to avoid micro-agent proliferation.`
    });
  } else if (microResiduals.length === 1) {
    const s = systems.find(x => x.id === microResiduals[0].systemId);
    altAGroups.push({ id: `artifice-${s.id}`, systemIds: [s.id], scopeKind: s.scopeKind ?? 'runtime', rationale: `Standalone small module (${s.rootPath}).` });
  }

  // Alternative B: Fine-Grained Boundary Isolation (splits every runtime, editor, and auxiliary domain separately)
  const altBGroups = systems.map(s => ({
    id: `artifice-${s.id}`,
    systemIds: [s.id],
    scopeKind: s.scopeKind ?? 'runtime',
    rationale: `Strict 1-to-1 isolation of ${s.rootPath} (coordinationCost=${indById.get(s.id)?.coordinationCost ?? 0}).`
  }));

  return {
    schemaVersion: 1,
    ambiguousDomainsFound: true,
    indicators,
    antiPatterns,
    alternatives: [
      {
        decisionId: `part-${hash('cohesive:' + altAGroups.map(g => g.id).join(',')).slice(0, 12)}`,
        strategy: 'domain_cohesive_with_editor_separation',
        recommended: true,
        groups: altAGroups,
        pros: [
          'Separates nested Editor tooling from runtime domains (P39)',
          'Prevents unnecessary micro-agents for single-file low-coupling modules',
          'Minimizes cross-agent coordination cost'
        ],
        cons: ['Auxiliary specialist owns multiple lightweight modules under one explicit exclude/include list'],
        rejectedReason: null
      },
      {
        decisionId: `part-${hash('isolated:' + altBGroups.map(g => g.id).join(',')).slice(0, 12)}`,
        strategy: 'strict_one_to_one_isolation',
        recommended: false,
        groups: altBGroups,
        pros: ['Maximally granular write-scope isolation per folder'],
        cons: [
          microResiduals.length >= 2 ? 'Creates unnecessary micro-agents for trivial single-file systems' : 'Higher coordination overhead',
          'Increases context budget across catalog definitions'
        ],
        rejectedReason: microResiduals.length >= 2
          ? 'Produces unnecessary micro-agents across low-coupling auxiliary modules'
          : 'Higher coordination overhead without cohesion gain'
      }
    ]
  };
}
