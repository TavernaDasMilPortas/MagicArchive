import {fairOrder,sampleRank,classifyPath} from './sampling.mjs';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { hash } from '../../domain/index.mjs';
import { analyzeCSharpUnityFile } from './adapters/csharp-unity.mjs';
import { analyzeJsTsFile } from './adapters/js-ts.mjs';
import { analyzeGenericCodeFile, analyzeGenericDocFile } from './adapters/generic.mjs';
import { resolveSymbolReference } from './model/symbol-resolver.mjs';
import { computeSystemCoverageAxes } from './model/coverage-axes.mjs';

const THIRD_PARTY_HINT_RE = /(?:^|\/)(?:ThirdParty|Vendor|Plugins|NavMeshPlus|TextMesh Pro|Samples|External)\//i;

function isThirdPartyPath(relPath) {
  return THIRD_PARTY_HINT_RE.test(String(relPath));
}

function makeEvidenceId(type, path, symbol) {
  return 'ev:' + hash(`${type}:${path}:${symbol ?? ''}`).slice(0, 14);
}

function makeSymbolId(path, qualifiedName) {
  return 'sym:' + hash(`${path}:${qualifiedName}`).slice(0, 14);
}

function resolveImportToSystem(fromPath, target, systemByFilePath, allFilesSet) {
  if (!target || !target.startsWith('.')) {
    // Check relative resolved path candidates
    const candidates = [
      target,
      `${target}.ts`,
      `${target}.tsx`,
      `${target}.js`,
      `${target}.mjs`,
      `${target}/index.ts`,
      `${target}/index.tsx`,
      `${target}/index.js`,
      `${target}/index.mjs`
    ];
    for (const c of candidates) {
      if (allFilesSet.has(c)) return { path: c, systemId: systemByFilePath.get(c) ?? null };
    }
  }
  return null;
}

export function analyzeProjectEvidence(root, ctx) {
  const {
    allCodeFiles = [],
    docFiles = [],
    testFiles = [],
    systems = [],
    fileToSystemId = new Map(),
    cache = { files: {} },
    nextCacheFiles = {},
    state,
    readBounded,
    maxBytesPerFile = 32768,
    inspectedRevision = 'nogit'
  } = ctx;

  const allFilesSet = new Set(allCodeFiles);
  const evidences = [];
  const symbolTable = [];
  const symbolByName = new Map();
  const fileAnalyses = new Map();
  const contractCandidates = [];
  const systemStats = new Map(
    systems.map(s => [
      s.id,
      {
        totalCodeFiles: s.files.length,
        analyzedFiles: 0,
        completeFilesRead: 0,
        partialFilesRead: 0,
        skippedByBudget: 0,
        testCount: 0,
        asmdef: s.asmdef ?? null
      }
    ])
  );
  const sysAsmdefRefs = new Map(systems.map(s => [s.id, s.asmdefReferences ?? []]));

  // Order files: project code first (entrypoints & core scripts), third-party/vendor later
  const prioritizedCode = fairOrder(allCodeFiles,p=>fileToSystemId.get(p)??p,p=>(ctx.focusPaths??[]).some(f=>p===f||p.startsWith(f.replace(/\/$/,'')+'/'))?-1:sampleRank(ctx.classifications?.[p]??classifyPath(p)));

  for (const relPath of prioritizedCode) {
    const fullPath = join(root, relPath);
    let st;
    try {
      st = statSync(fullPath);
    } catch {
      continue;
    }

    const sysId = fileToSystemId.get(relPath) ?? null;
    const cached = cache.files?.[relPath];
    let analysis = null;
    let fileFingerprint = null;

    // A stat fingerprint is insufficient: users may restore timestamps or
    // replace a file with equally-sized content. Re-read the bounded sample.
    const content = readBounded(fullPath,state,Math.min(32768,maxBytesPerFile));
    if(content===null){
      if(sysId&&systemStats.has(sysId))systemStats.get(sysId).skippedByBudget++;
      continue;
    }
    const observation=state.fileReads?.[relPath];
    fileFingerprint=(observation?.sha256??hash(content)).slice(0,16);
    if(cached&&cached.contentHash===observation?.sha256&&cached.systemId===sysId&&cached.evidenceAnalysis&&observation?.complete===true){
      state.cacheHits++;
      analysis=cached.evidenceAnalysis;
    }else{
      state.cacheMisses++;
      const ext = extname(relPath).toLowerCase();
      if (ext === '.cs') {
        analysis = analyzeCSharpUnityFile(relPath, content, sysId);
      } else if (['.ts', '.tsx', '.js', '.mjs', '.cjs'].includes(ext)) {
        analysis = analyzeJsTsFile(relPath, content, sysId);
      } else {
        analysis = analyzeGenericCodeFile(relPath, content, sysId);
      }
    }

    nextCacheFiles[relPath] = {
      ...(nextCacheFiles[relPath] ?? {}),
      mtimeMs: Math.floor(st.mtimeMs),
      size: st.size,
      fingerprint: fileFingerprint,
      contentHash:observation?.complete?observation.sha256:null,
      systemId:sysId,
      evidenceAnalysis: analysis
    };

    fileAnalyses.set(relPath, { analysis, fingerprint: fileFingerprint, sysId });
    if (sysId && systemStats.has(sysId)) {
      const ss = systemStats.get(sysId);
      ss.analyzedFiles++;
      if (observation?.complete === true) ss.completeFilesRead++;
      else ss.partialFilesRead++;
      ss.testCount += (analysis.tests ?? []).length;
    }

    // Register symbols & evidence
    for (const sym of analysis.symbols ?? []) {
      const symbolId = makeSymbolId(relPath, sym.qualifiedName ?? sym.name);
      const entry = {
        symbolId,
        ...sym,
        systemId: sysId,
        asmdef: systemStats.get(sysId)?.asmdef ?? null,
        fingerprint: fileFingerprint
      };
      symbolTable.push(entry);
      const key = sym.name;
      if (!symbolByName.has(key)) symbolByName.set(key, []);
      symbolByName.get(key).push(entry);

      evidences.push({
        id: makeEvidenceId('symbol', relPath, sym.qualifiedName ?? sym.name),
        type: 'symbol_definition',
        path: relPath,
        symbol: sym.qualifiedName ?? sym.name,
        range: sym.range,
        inspectedRevision,
        fingerprint: fileFingerprint,
        discoveryMethod: analysis.discoveryMethod,
        confidence: analysis.discoveryMethod === 'generic_heuristic' ? 'heuristic_unconfirmed' : 'observed_structural',
        summary: `${sym.kind} ${sym.qualifiedName ?? sym.name} em ${relPath}:${sym.range?.startLine ?? 1}`,
        details: {
          systemId: sysId,
          baseTypes: sym.baseTypes ?? [],
          interfaces: sym.interfaces ?? [],
          lifecycleHooks: sym.lifecycleHooks ?? [],
          serializedFieldsCount: (sym.serializedFields ?? []).length
        }
      });
    }

    // Register invariants & contract candidates
    for (const inv of analysis.invariants ?? []) {
      const evId = makeEvidenceId('invariant', relPath, `${inv.component}.${inv.property}`);
      evidences.push({
        id: evId,
        type: 'contract_invariant',
        path: relPath,
        symbol: `${inv.qualifiedComponent ?? inv.component}.${inv.property}`,
        range: inv.line ? { startLine: inv.line, endLine: inv.line } : null,
        inspectedRevision,
        fingerprint: fileFingerprint,
        discoveryMethod: analysis.discoveryMethod,
        confidence: 'observed_structural',
        summary: inv.reason,
        details: inv
      });
      contractCandidates.push({
        id: 'contract:' + hash(`${relPath}:${inv.component}:${inv.property}:${inv.kind}`).slice(0, 12),
        systemId: sysId,
        path: relPath,
        component: inv.component,
        qualifiedComponent: inv.qualifiedComponent ?? inv.component,
        property: inv.property,
        kind: inv.kind,
        bindingMode: inv.bindingMode,
        minLength: inv.minLength ?? null,
        alsoChecksNullElements: Boolean(inv.alsoChecksNullElements),
        reason: inv.reason,
        evidenceIds: [evId],
        status: 'proposed'
      });
    }

    // Register runtime initializations as evidence
    for (const ri of analysis.runtimeInits ?? []) {
      const evId = makeEvidenceId('runtime', relPath, `${ri.method ?? ''}.${ri.field ?? ri.key ?? ri.kind}:${ri.line}`);
      evidences.push({
        id: evId,
        type: 'runtime_initialization',
        path: relPath,
        symbol: ri.field ?? ri.key ?? ri.method ?? relPath,
        range: ri.line ? { startLine: ri.line, endLine: ri.line } : null,
        inspectedRevision,
        fingerprint: fileFingerprint,
        discoveryMethod: analysis.discoveryMethod,
        confidence: 'observed_structural',
        summary:
          ri.kind === 'field_runtime_assignment'
            ? `${ri.field} inicializado em ${ri.method}() (${ri.expression})`
            : ri.kind === 'env_config_dependency'
            ? `Dependência de variável de ambiente process.env.${ri.key}`
            : `Inscrição de evento em ${ri.method}() (unsubscribe=${ri.hasMatchingUnsubscribe})`,
        details: ri
      });
    }

    // Register detected tests
    for (const t of analysis.tests ?? []) {
      evidences.push({
        id: makeEvidenceId('test', relPath, `${t.name}:${t.line}`),
        type: 'test_case',
        path: relPath,
        symbol: t.name,
        range: { startLine: t.line, endLine: t.line },
        inspectedRevision,
        fingerprint: fileFingerprint,
        discoveryMethod: analysis.discoveryMethod,
        confidence: 'observed_structural',
        summary: `Teste "${t.name}" (${t.framework}) em ${relPath}:${t.line}`,
        details: { systemId: sysId, framework: t.framework }
      });
    }
  }

  // Resolve cross-system typed edges from symbol references
  const typedEdges = [];
  const edgeDedup = new Set();
  const addEdge = (edge) => {
    const key = `${edge.from}|${edge.to}|${edge.kind}|${edge.symbolFrom ?? ''}|${edge.symbolTo ?? ''}`;
    if (edgeDedup.has(key)) return;
    edgeDedup.add(key);
    typedEdges.push(edge);
  };

  for (const [relPath, info] of fileAnalyses.entries()) {
    const fromSys = info.sysId;
    if (!fromSys) continue;
    for (const ref of info.analysis.references ?? []) {
      // Case A: relative JS/TS import resolved to file in another system
      if (ref.isRelative) {
        const resolved = resolveImportToSystem(relPath, ref.target, fileToSystemId, allFilesSet);
        if (resolved && resolved.systemId && resolved.systemId !== fromSys) {
          const evId = makeEvidenceId('edge', relPath, `${ref.target}:${ref.line}`);
          evidences.push({
            id: evId,
            type: 'dependency_reference',
            path: relPath,
            symbol: ref.symbolFrom ?? relPath,
            range: ref.line ? { startLine: ref.line, endLine: ref.line } : null,
            inspectedRevision,
            fingerprint: info.fingerprint,
            discoveryMethod: ref.method,
            confidence: 'confirmed_semantic',
            summary: `${relPath} importa ${resolved.path} (${resolved.systemId})`,
            details: { from: fromSys, to: resolved.systemId, kind: ref.kind }
          });
          addEdge({
            from: fromSys,
            to: resolved.systemId,
            kind: ref.kind,
            confidence: 'confirmed_semantic',
            discoveryMethod: ref.method,
            symbolFrom: ref.symbolFrom ?? relPath,
            symbolTo: resolved.path,
            evidence: relPath,
            evidenceIds: [evId]
          });
        }
        continue;
      }

      // Case B: Namespace / using / asmdef-aware symbol lookup
      const resolvedSym = resolveSymbolReference({
        targetName: ref.target,
        fromSystemId: fromSys,
        fromNamespace: info.analysis.namespaces?.[0] ?? null,
        usings: info.analysis.usings ?? [],
        asmdefRefs: sysAsmdefRefs.get(fromSys) ?? [],
        symbolTable,
        symbolByName
      });
      if (resolvedSym.status === 'unresolved' || resolvedSym.status === 'internal_shadowed') continue;

      if (resolvedSym.status === 'resolved' && resolvedSym.target?.systemId && resolvedSym.target.systemId !== fromSys) {
        const targetSym = resolvedSym.target;
        const evId = makeEvidenceId('edge', relPath, `${ref.symbolFrom ?? ''}->${targetSym.qualifiedName}:${ref.line}`);
        evidences.push({
          id: evId,
          type: 'dependency_reference',
          path: relPath,
          symbol: ref.symbolFrom ?? relPath,
          range: ref.line ? { startLine: ref.line, endLine: ref.line } : null,
          inspectedRevision,
          fingerprint: info.fingerprint,
          discoveryMethod: `${ref.method}:${resolvedSym.method}`,
          confidence: 'observed_structural',
          verificationLevel: 'observed_static',
          summary: `${ref.symbolFrom ?? relPath} referencia ${targetSym.qualifiedName} (${targetSym.path}) via ${ref.kind} (${resolvedSym.method})`,
          details: { from: fromSys, to: targetSym.systemId, kind: ref.kind, targetPath: targetSym.path, resolutionMethod: resolvedSym.method }
        });
        addEdge({
          from: fromSys,
          to: targetSym.systemId,
          kind: ref.kind,
          confidence: 'observed_structural',
          verificationLevel: 'observed_static',
          discoveryMethod: `${ref.method}:${resolvedSym.method}`,
          symbolFrom: ref.symbolFrom ?? relPath,
          symbolTo: targetSym.qualifiedName,
          evidence: `${relPath}:${ref.line ?? 1}`,
          evidenceIds: [evId]
        });
      } else if (resolvedSym.status === 'ambiguous') {
        const distinctSystems = [...new Set(resolvedSym.matches.map(m => m.systemId).filter(id => id && id !== fromSys))];
        for (const toSys of distinctSystems) {
          const evId = makeEvidenceId('ambiguous_edge', relPath, `${fromSys}->${toSys}:${ref.target}`);
          evidences.push({
            id: evId,
            type: 'ambiguous_reference',
            path: relPath,
            symbol: ref.target,
            range: ref.line ? { startLine: ref.line, endLine: ref.line } : null,
            inspectedRevision,
            fingerprint: info.fingerprint,
            discoveryMethod: ref.method,
            confidence: 'heuristic_unconfirmed',
            verificationLevel: 'heuristic_unconfirmed',
            summary: `Referência ambígua para "${ref.target}" (encontrado em múltiplos sistemas: ${distinctSystems.join(', ')})`,
            details: { from: fromSys, to: toSys, candidateSystems: distinctSystems }
          });
          addEdge({
            from: fromSys,
            to: toSys,
            kind: 'inferred_unconfirmed',
            confidence: 'heuristic_unconfirmed',
            verificationLevel: 'heuristic_unconfirmed',
            discoveryMethod: ref.method,
            symbolFrom: ref.symbolFrom ?? relPath,
            symbolTo: ref.target,
            evidence: `${relPath}:${ref.line ?? 1}`,
            evidenceIds: [evId]
          });
        }
      }
    }
  }

  // Analyze doc files for documented intentions & documented dependencies
  const docInsights = [];
  for (const docRel of docFiles.slice(0, 30)) {
    const content = readBounded(join(root, docRel), state, Math.min(8192, maxBytesPerFile));
    if (content === null) continue;
    const fp = hash(content).slice(0, 16);
    const parsed = analyzeGenericDocFile(docRel, content, systems);
    // Capture provenance at the actual parser read, not a later inventory read.
    const sourceSample = { ...state.fileReads[docRel] };
    docInsights.push({ path: docRel, ...parsed, sourceSample });
    const evId = makeEvidenceId('doc', docRel, parsed.headings[0]?.text ?? docRel);
    evidences.push({
      id: evId,
      type: 'documentation',
      path: docRel,
      symbol: parsed.headings[0]?.text ?? docRel,
      range: parsed.headings[0]?.line ? { startLine: parsed.headings[0].line, endLine: parsed.headings[0].line } : null,
      inspectedRevision,
      fingerprint: fp,
      discoveryMethod: 'generic_doc_parser',
      confidence: 'documented_only',
      summary: `Documento ${docRel} menciona ${parsed.mentionedSystems.length} sistema(s).`,
      details: { mentionedSystems: parsed.mentionedSystems, headingsCount: parsed.headings.length, sourceSample }
    });
  }

  // Compute explicit per-system investigation states and separate coverage axes (P30)
  const systemInvestigationStates = {};
  const systemCoverageAxes = {};
  for (const sys of systems) {
    const st = systemStats.get(sys.id) ?? { totalCodeFiles: sys.files.length, analyzedFiles: 0, completeFilesRead: 0, partialFilesRead: 0, skippedByBudget: 0 };
    const sysEdges = typedEdges.filter(e => e.from === sys.id || e.to === sys.id);
    const unresolvedCount = sysEdges.filter(e => e.kind === 'inferred_unconfirmed').length;
    if (st.totalCodeFiles === 0 || st.analyzedFiles === 0) {
      systemInvestigationStates[sys.id] = 'not_analyzed';
    } else if (st.completeFilesRead < st.totalCodeFiles || st.partialFilesRead > 0 || st.skippedByBudget > 0) {
      systemInvestigationStates[sys.id] = 'partial';
    } else if (sysEdges.length === 0) {
      systemInvestigationStates[sys.id] = 'no_relations_in_scope';
    } else {
      systemInvestigationStates[sys.id] = 'complete';
    }
    systemCoverageAxes[sys.id] = computeSystemCoverageAxes({
      totalEligibleFiles: st.totalCodeFiles,
      completeFilesRead: st.completeFilesRead,
      partialFilesRead: st.partialFilesRead,
      analyzedFiles: st.analyzedFiles,
      edgesCount: sysEdges.length,
      unresolvedCount,
      reviewStatus: 'pending',
      behavioralChecksPassed: 0,
      operationalHostVerified: false
    });
  }

  const globalInvestigationState =
    allCodeFiles.length === 0
      ? 'not_analyzed'
      : state.budgetExhausted || state.maxFilesReached || state.truncatedByFileSize || state.readErrors || state.unreadableDirectories || Object.values(systemInvestigationStates).some(s => s === 'partial' || s === 'not_analyzed')
      ? 'partial'
      : typedEdges.length === 0
      ? 'no_relations_in_scope'
      : 'complete';

  return {
    schemaVersion: 2,
    inspectedRevision,
    investigationState: globalInvestigationState,
    systemInvestigationStates,
    systemCoverageAxes,
    symbols: symbolTable,
    evidences,
    typedEdges,
    contractCandidates,
    docInsights,
    stats: {
      symbolsCount: symbolTable.length,
      evidencesCount: evidences.length,
      typedEdgesCount: typedEdges.length,
      contractCandidatesCount: contractCandidates.length,
      analyzedCodeFiles: fileAnalyses.size,
      totalCodeFiles: allCodeFiles.length
    }
  };
}
