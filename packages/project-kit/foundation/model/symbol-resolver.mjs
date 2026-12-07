/**
 * Namespace, using-directive, assembly (.asmdef), and import-aware symbol resolver.
 * Disambiguates homonymous types across distinct namespaces and avoids false edges.
 */
export function resolveSymbolReference({
  targetName,
  fromSystemId,
  fromNamespace = null,
  usings = [],
  asmdefRefs = [],
  symbolTable = [],
  symbolByName = new Map()
}) {
  if (!targetName || typeof targetName !== 'string') {
    return { status: 'unresolved', reason: 'empty_target', matches: [] };
  }

  // 1. Direct qualified match (e.g. Game.Inventory.ItemDto)
  if (targetName.includes('.')) {
    const exact = symbolTable.filter(s => s.qualifiedName === targetName);
    if (exact.length === 1) {
      return { status: 'resolved', method: 'qualified_exact', target: exact[0], matches: exact };
    }
    if (exact.length > 1) {
      return { status: 'ambiguous', reason: 'duplicate_qualified_symbols', matches: exact };
    }
  }

  const shortName = targetName.split('.').pop();
  const candidates = symbolByName.get(shortName) ?? [];
  if (!candidates.length) {
    return { status: 'unresolved', reason: 'not_in_symbol_table', matches: [] };
  }

  // 2. Same namespace / same system match shadows external homonyms
  if (fromNamespace) {
    const sameNs = candidates.filter(c => c.namespace === fromNamespace);
    if (sameNs.length === 1) {
      return { status: 'resolved', method: 'same_namespace', target: sameNs[0], matches: sameNs };
    }
  }
  const sameSys = candidates.filter(c => c.systemId && c.systemId === fromSystemId);
  if (sameSys.length >= 1) {
    return { status: 'internal_shadowed', method: 'same_system_homonym', target: sameSys[0], matches: sameSys };
  }

  // 3. Narrow by imported `using` namespaces (e.g. `using Game.Inventory;` selects `Game.Inventory.ItemDto` over `Game.Combat.ItemDto`)
  const usingSet = new Set(usings);
  const usingFiltered = usingSet.size > 0
    ? candidates.filter(c => c.namespace && usingSet.has(c.namespace))
    : [];

  if (usingFiltered.length === 1) {
    return { status: 'resolved', method: 'using_namespace_match', target: usingFiltered[0], matches: usingFiltered };
  }
  if (usingFiltered.length > 1) {
    // Further narrow by asmdef references if available
    if (asmdefRefs.length > 0) {
      const asmSet = new Set(asmdefRefs);
      const asmFiltered = usingFiltered.filter(c => c.asmdef && asmSet.has(c.asmdef));
      if (asmFiltered.length === 1) {
        return { status: 'resolved', method: 'using_and_asmdef_match', target: asmFiltered[0], matches: asmFiltered };
      }
    }
    return { status: 'ambiguous', reason: 'multiple_using_matches', matches: usingFiltered };
  }

  // 4. Single global external match (only when unambiguous across all systems)
  const external = candidates.filter(c => c.systemId && c.systemId !== fromSystemId);
  const distinctSystems = [...new Set(external.map(c => c.systemId))];
  if (distinctSystems.length === 1 && external.length === 1) {
    return { status: 'resolved', method: 'unique_symbol_match', target: external[0], matches: external };
  }
  if (distinctSystems.length >= 1) {
    return { status: 'ambiguous', reason: 'homonymous_across_systems', matches: external };
  }
  return { status: 'unresolved', reason: 'no_external_match', matches: [] };
}

export function identifyEntryPointsAndConsumers(systems = [], edges = [], symbols = []) {
  const bySys = new Map();
  for (const sys of systems) {
    const entryPoints = new Set(sys.entryPoints ?? []);
    for (const sym of symbols.filter(s => s.systemId === sys.id)) {
      const hooks = sym.lifecycleHooks ?? [];
      if (hooks.includes('Awake') || hooks.includes('Start') || (sym.methods ?? []).some(m => m.name === 'Main' || m.name === 'startApi' || m.name === 'Open')) {
        entryPoints.add(`${sym.path}:${sym.qualifiedName}`);
      }
    }
    const consumers = [...new Set(edges.filter(e => e.to === sys.id && e.kind !== 'inferred_unconfirmed').map(e => e.from))];
    const dependencies = [...new Set(edges.filter(e => e.from === sys.id && e.kind !== 'inferred_unconfirmed').map(e => e.to))];
    bySys.set(sys.id, {
      entryPoints: [...entryPoints],
      consumers,
      dependencies
    });
  }
  return bySys;
}
