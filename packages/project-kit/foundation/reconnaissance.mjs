import { discoverProject } from './discovery.mjs';
import { inspectExistingFoundationEntities } from './regeneration.mjs';
import { loadCatalog } from '../importer.mjs';
import { stale } from '../knowledge.mjs';
import { compareDocumentSources } from './document-review.mjs';

export function evaluateReconnaissance(root, baselineSession, opts = {}) {
  const current = discoverProject(root, opts);
  const catalog = loadCatalog(root);
  const staleReport = stale(root);
  const prevSystems = new Map((baselineSession?.discovery?.systems ?? []).map(s => [s.id, s]));
  const prevEdgeKeys = new Set((baselineSession?.discovery?.dependencyGraph?.edges ?? []).map(e => `${e.from}->${e.to}`));

  const recommendations = [];
  const documentReview = compareDocumentSources(baselineSession?.discovery, current);
  for (const item of documentReview.items) {
    recommendations.push({
      action: 'review_documented_intention', targetId: item.reviewId,
      reason: 'Fonte documental nova, alterada ou sem comparação conclusiva; confrontar intenção com evidência observada antes de incorporar.',
      evidence: [item.path, ...(item.current?.evidenceIds ?? [])],
      reviewId: item.reviewId
    });
  }

  // 1. New systems discovered since baseline
  for (const sys of current.systems) {
    if (!prevSystems.has(sys.id) && (sys.fileCount >= 2 || sys.asmdef)) {
      recommendations.push({
        action: 'create_specialist',
        targetId: `artifice-${sys.id}`,
        systemId: sys.id,
        reason: `Novo sistema "${sys.name}" detectado (${sys.fileCount} arquivo(s) em ${sys.rootPath}).`,
        evidence: sys.sampleFiles.slice(0, 3)
      });
      recommendations.push({
        action: 'expand_library',
        targetId: sys.id,
        reason: `Nova estação/alcova recomendada para acomodar o sistema "${sys.name}".`,
        evidence: [sys.rootPath]
      });
    } else if (prevSystems.has(sys.id)) {
      const oldSys = prevSystems.get(sys.id);
      if (sys.fileCount - oldSys.fileCount >= 5) {
        recommendations.push({
          action: 'update_specialist',
          targetId: `artifice-${sys.id}`,
          systemId: sys.id,
          reason: `Sistema "${sys.name}" cresceu de ${oldSys.fileCount} para ${sys.fileCount} arquivos.`,
          evidence: sys.sampleFiles.slice(0, 3)
        });
      }
    }
  }

  // 2. Removed systems -> evaluate retirement ONLY when neither current nor baseline scan was truncated!
  const currentSystemIds = new Set(current.systems.map(s => s.id));
  const eitherTruncated = Boolean(current.completeness?.truncated || baselineSession?.discovery?.completeness?.truncated);
  if (eitherTruncated) {
    recommendations.push({
      action: 'partial_inventory_notice',
      targetId: 'discovery',
      reason: 'Varredura atual ou anterior foi truncada; sistemas ausentes na amostra não serão recomendados para aposentadoria.',
      evidence: current.completeness?.truncationReasons ?? []
    });
  } else {
    for (const [oldId, oldSys] of prevSystems.entries()) {
      if (!currentSystemIds.has(oldId)) {
        recommendations.push({
          action: 'retire_definition',
          targetId: `artifice-${oldId}`,
          reason: `Sistema "${oldSys.name}" não foi mais encontrado em ${oldSys.rootPath}.`,
          evidence: [oldSys.rootPath]
        });
      }
    }
  }

  // 3. New dependency edges -> review dossiers & decrees
  const newEdges = current.dependencyGraph.edges.filter(e => !prevEdgeKeys.has(`${e.from}->${e.to}`));
  if (newEdges.length > 0) {
    recommendations.push({
      action: 'review_dossier_or_decree',
      targetId: 'architecture-map',
      reason: `${newEdges.length} nova(s) dependência(s) arquitetônica(s) observada(s).`,
      evidence: newEdges.map(e => `${e.from} -> ${e.to} (${e.evidence})`)
    });
  }

  // 4. Stale dossiers
  for (const d of (staleReport.dossiers ?? []).filter(x => x.needsReview)) {
    recommendations.push({
      action: 'review_dossier_or_decree',
      targetId: d.id,
      reason: `Dossiê ${d.path} ficou desatualizado após alterações em caminhos associados.`,
      evidence: [d.path]
    });
  }

  // 5. Unity introduced later -> recommend Unity guardian
  const hadUnity = Boolean(baselineSession?.discovery?.stack?.engines?.some(e => e.name === 'unity'));
  const hasUnity = current.stack.engines.some(e => e.name === 'unity');
  if (!hadUnity && hasUnity) {
    recommendations.push({
      action: 'create_or_update_guardian',
      targetId: 'guardiao-unity-contratos',
      reason: 'Estrutura Unity detectada após a fundação inicial; adicionar guardião de GUIDs e .asmdef.',
      evidence: ['ProjectSettings/ProjectVersion.txt']
    });
  }

  // 6. Redundant catalog definitions check (same role + identical paths)
  const seenScopes = new Map();
  for (const a of catalog.agents.filter(x => x.scope === 'project')) {
    const key = `${a.role}:${(a.paths ?? []).slice().sort().join(',')}`;
    if (a.paths?.length && seenScopes.has(key)) {
      recommendations.push({
        action: 'consolidate_specialists',
        targetId: `${seenScopes.get(key)} + ${a.id}`,
        reason: `Dois especialistas compartilham exatamente o mesmo papel e caminhos (${key}).`,
        evidence: [seenScopes.get(key), a.id]
      });
    } else if (a.paths?.length) {
      seenScopes.set(key, a.id);
    }
  }

  // 7. Legacy foundation version detection (propose controlled regeneration without running inference)
  const inspected = inspectExistingFoundationEntities(root, baselineSession);
  if (inspected.legacyCount > 0) {
    recommendations.push({
      action: 'regenerate_foundation',
      targetId: 'foundation',
      reason: `${inspected.legacyCount} entidade(s) de versão anterior da Fundação detectada(s); executar regeneração controlada preservando personalizações.`,
      evidence: inspected.entities.filter(e => e.detectedVersion !== '0.8.0').slice(0, 5).map(e => e.relativePath)
    });
  }

  return {
    schemaVersion: 2,
    evaluatedAt: new Date().toISOString(),
    recommendations,
    documentReview,
    signalsCount: recommendations.length,
    newSystemsCount: recommendations.filter(r => r.action === 'create_specialist').length,
    newEdgesCount: newEdges.length,
    legacyEntitiesCount: inspected.legacyCount,
    metrics: current.metrics,
    currentDiscovery: current
  };
}
