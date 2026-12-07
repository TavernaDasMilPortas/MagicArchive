import { hash } from '../../../domain/index.mjs';

export const SEMANTIC_GRAPH_SCHEMA_VERSION = 2;

export const VALID_EDGE_KINDS = new Set([
  'depends_on',
  'calls',
  'subscribes_event',
  'emits_event',
  'reads_data',
  'writes_data',
  'implements_contract',
  'serializes',
  'collaborates_with',
  'editor_tooling_for',
  // Legacy / structural aliases preserved for V5 compatibility
  'static_code_dependency',
  'runtime_integration',
  'inheritance',
  'interface_consumption',
  'serialized_dependency',
  'composition',
  'inferred_unconfirmed'
]);

export const VERIFICATION_LEVELS = new Set([
  'observed_static',
  'heuristic_unconfirmed',
  'behavioral_verified'
]);

export function makeSemanticNodeId(kind, pathOrKey) {
  return `${kind}:${hash(`${kind}:${pathOrKey}`).slice(0, 14)}`;
}

export function createSemanticNode({
  id = null,
  kind,
  name,
  domainId = null,
  systemId = null,
  subsystemId = null,
  path = null,
  scopeKind = 'runtime',
  evidenceIds = [],
  metadata = {}
}) {
  const stableId = id ?? makeSemanticNodeId(kind, `${systemId ?? ''}:${path ?? name}`);
  return {
    id: stableId,
    kind,
    name,
    domainId,
    systemId,
    subsystemId,
    path,
    scopeKind,
    evidenceIds: [...new Set(evidenceIds)],
    metadata
  };
}

export function createSemanticEdge({
  from,
  to,
  kind = 'depends_on',
  confidence = 'observed_structural',
  verificationLevel = 'observed_static',
  discoveryMethod = 'semantic_analyzer',
  symbolFrom = null,
  symbolTo = null,
  evidence = null,
  evidenceIds = [],
  limitations = []
}) {
  const safeKind = VALID_EDGE_KINDS.has(kind) ? kind : 'depends_on';
  const safeLevel = VERIFICATION_LEVELS.has(verificationLevel)
    ? verificationLevel
    : (confidence === 'heuristic_unconfirmed' ? 'heuristic_unconfirmed' : 'observed_static');
  return {
    id: `edge:${hash(`${from}|${to}|${safeKind}|${symbolFrom ?? ''}|${symbolTo ?? ''}`).slice(0, 14)}`,
    from,
    to,
    kind: safeKind,
    confidence,
    verificationLevel: safeLevel,
    discoveryMethod,
    symbolFrom,
    symbolTo,
    evidence,
    evidenceIds: [...new Set(evidenceIds)],
    limitations: Array.isArray(limitations) ? limitations : []
  };
}

export function createEvidenceRecord({
  id = null,
  kind,
  path,
  lineRange = null,
  contentHash = null,
  analyzer = 'structural_adapter',
  confidence = 'observed_structural',
  verificationLevel = 'observed_static',
  state = 'active',
  limitations = [],
  summary = '',
  details = {}
}) {
  const stableId = id ?? `ev:${hash(`${kind}:${path}:${lineRange?.startLine ?? 0}:${summary}`).slice(0, 14)}`;
  return {
    id: stableId,
    hash: contentHash ?? hash(`${stableId}:${path}:${summary}`).slice(0, 16),
    path,
    lineRange,
    kind,
    analyzer,
    confidence,
    verificationLevel: VERIFICATION_LEVELS.has(verificationLevel) ? verificationLevel : 'observed_static',
    state,
    limitations: Array.isArray(limitations) ? limitations : [],
    summary,
    details
  };
}

/**
 * Builds a unified versioned semantic graph hierarchy:
 * domain -> system -> subsystem -> symbol/file/asset/evidence.
 */
export function buildSemanticGraph({
  systems = [],
  symbols = [],
  evidences = [],
  edges = []
} = {}) {
  const nodes = [];
  const nodeIds = new Set();
  const pushNode = node => {
    if (nodeIds.has(node.id)) return;
    nodeIds.add(node.id);
    nodes.push(node);
  };

  for (const sys of systems) {
    const scopeKind = sys.scopeKind ?? (/(?:^|\/)Editor(?:\/|$)/i.test(sys.rootPath ?? '') ? 'editor_tooling' : 'runtime');
    pushNode(createSemanticNode({
      id: sys.id,
      kind: sys.parentSystemId ? 'subsystem' : 'system',
      name: sys.name,
      domainId: sys.domainId ?? sys.parentSystemId ?? sys.id,
      systemId: sys.id,
      subsystemId: sys.parentSystemId ? sys.id : null,
      path: sys.rootPath,
      scopeKind,
      metadata: {
        fileCount: sys.fileCount ?? sys.files?.length ?? 0,
        asmdef: sys.asmdef ?? null,
        classification: sys.classification ?? 'authored_candidate'
      }
    }));
  }

  for (const sym of symbols) {
    pushNode(createSemanticNode({
      id: sym.symbolId ?? makeSemanticNodeId('symbol', `${sym.path}:${sym.qualifiedName ?? sym.name}`),
      kind: 'symbol',
      name: sym.qualifiedName ?? sym.name,
      systemId: sym.systemId ?? null,
      path: sym.path,
      metadata: { symbolKind: sym.kind, namespace: sym.namespace ?? null }
    }));
  }

  const normalizedEdges = [];
  const edgeKeys = new Set();
  for (const e of edges) {
    const edge = createSemanticEdge(e);
    if (edgeKeys.has(edge.id)) continue;
    edgeKeys.add(edge.id);
    normalizedEdges.push(edge);
  }

  return {
    schemaVersion: SEMANTIC_GRAPH_SCHEMA_VERSION,
    nodeCount: nodes.length,
    edgeCount: normalizedEdges.length,
    evidenceCount: evidences.length,
    nodes,
    edges: normalizedEdges
  };
}
